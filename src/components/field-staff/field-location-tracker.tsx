"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, LocateFixed, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { LocationDenialSteps } from "@/components/field-staff/location-denial-help";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/interfaces/api";
import { installLocationWake } from "@/lib/location-wake";
import {
  onReading,
  pushReading,
  putBack,
  readingFrom,
  setPresenceStatus,
  takeReadings,
} from "@/lib/presence-readings";
import { sendPresenceReadings } from "@/services/field-staff-gps.service";
import { getSiteLocationPolicy } from "@/services/site-access.service";

type TrackerState = "starting" | "active" | "blocked" | "unavailable";

/**
 * How often the readings waiting on the phone go to the server (JB376). Every
 * reading is judged there (「连续3次有效定位」), so none is thrown away here;
 * the first reading after the app opens or comes back goes at once.
 */
export const SEND_EVERY_MS = 10_000;

/**
 * `watchPosition` the way the client asked (客户 12-07 事项 29: 「设置
 * enableHighAccuracy: true、maximumAge: 0」), for the watch and every fresh fix.
 */
export const WATCH_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 };

/**
 * JB434: the watch may fall silent or time out on a phone lying still indoors.
 * With a fix this recent it is started again quietly, not shown as a failure.
 */
export const RECENT_FIX_MS = 2 * 60_000;

/** What a still phone can nearly always give: Wi-Fi and masts, no satellites. */
const COARSE_OPTIONS: PositionOptions = { enableHighAccuracy: false, maximumAge: 0, timeout: 15_000 };

const QUICK_AFTER_MS = 4_000;

export function FieldLocationTracker() {
  const t = useTranslations("fieldStaffPwa.locationTracker");
  const queryClient = useQueryClient();
  const [state, setState] = useState<TrackerState>("starting");
  /**
   * Whether the block is a refusal rather than a phone that cannot see
   * the sky. Both used to show the same dialog, and only one of them has
   * a switch the reader can move (2026-09-05).
   */
  const [refused, setRefused] = useState(false);
  const [error, setError] = useState("");
  const watchId = useRef<number | null>(null);
  /** When the last real fix arrived - the watchdog asks again once it is older than the interval (JB321). */
  const lastFixAt = useRef(0);
  const sending = useRef(false);
  /** When the send in flight started: a fetch frozen with the page must not block every later one. */
  const sendStartedAt = useRef(0);
  /** The next reading goes at once: the app just opened or came back (JB321, JB376). */
  const sendAtOnce = useRef(true);
  const intervalMs = useRef(60_000);
  const mounted = useRef(true);
  /**
   * JB392 (客户 12-09 图: 「位置没有送到后台：你们公司没有开通这个模块」 on every
   * page): the company has no location module, so the server refuses every
   * report. Stop asking and say nothing - there is nothing the worker can do.
   */
  const moduleOff = useRef(false);

  const clearWatcher = useCallback(() => {
    if (watchId.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  /** `start`, for what is defined before it. */
  const restart = useRef<() => void>(() => undefined);
  const restartTimer = useRef<number | undefined>(undefined);
  const quickTimer = useRef<number | undefined>(undefined);

  const explainError = useCallback((locationError: GeolocationPositionError) => {
    // A watch that reports an error goes on running: forgetting its id left it
    // behind, one more every 30 s (JB434).
    clearWatcher();
    if (
      locationError.code !== locationError.PERMISSION_DENIED &&
      lastFixAt.current > 0 &&
      Date.now() - lastFixAt.current < RECENT_FIX_MS
    ) {
      window.clearTimeout(restartTimer.current);
      restartTimer.current = window.setTimeout(() => restart.current(), 3_000);
      return;
    }
    const key = locationError.code === locationError.PERMISSION_DENIED
      ? "permissionDenied"
      : locationError.code === locationError.POSITION_UNAVAILABLE
        ? "unavailable"
        : "timeout";
    setError(t(`error.${key}`));
    const denied = locationError.code === locationError.PERMISSION_DENIED;
    setRefused(denied);
    setState(denied ? "blocked" : "unavailable");
  }, [clearWatcher, t]);

  /**
   * Send every reading waiting, oldest first, and keep the answer for the
   * status line. A refusal is shown there - it used to be swallowed, so a
   * phone whose every report failed looked as if all was well (事项 4, ah ong).
   */
  const send = useCallback(async () => {
    if (moduleOff.current) return;
    const now = Date.now();
    if (sending.current && now - sendStartedAt.current < 30_000) return;
    const readings = takeReadings(now);
    if (!readings.length) return;
    sending.current = true;
    sendStartedAt.current = now;
    try {
      const answer = await sendPresenceReadings(readings);
      if (!mounted.current) return;
      setPresenceStatus({ answer, error: "" });
      // Walk W2-01: a project with no fence never blocks the phone. The
      // status line says 「这个项目还没有设定工地位置…」; readings go on, so the
      // first reading after the office sets the fence is judged.
      setError("");
      setState("active");
      // The fence recorded 进场 or 离开 - say so once, not every report.
      if (answer.presence) {
        toast.success(
          t(answer.presence.event === "CLOCK_IN" ? "presence.entered" : "presence.left", {
            project: answer.presence.project_name,
          }),
        );
        void queryClient.invalidateQueries({ queryKey: ["field-staff", "attendance"] });
      }
      void queryClient.invalidateQueries({ queryKey: ["field-staff-gps"] });
    } catch (sendError) {
      if (sendError instanceof ApiError && sendError.code === "company_module_switched_off") {
        moduleOff.current = true;
        clearWatcher();
        setPresenceStatus({ answer: null, error: "" });
        if (mounted.current) setState("active");
        return;
      }
      putBack(readings);
      if (!mounted.current) return;
      setPresenceStatus({
        error: sendError instanceof ApiError && sendError.message ? sendError.message : t("error.upload"),
      });
      setState("active");
    } finally {
      sending.current = false;
    }
  }, [clearWatcher, queryClient, t]);

  const start = useCallback((background = false) => {
    if (moduleOff.current) return;
    clearWatcher();
    setError("");
    if (!background) setState("starting");
    if (!("geolocation" in navigator)) {
      setError(t("error.unsupported"));
      // Not a refusal: there is no permission to grant, so the settings
      // steps would send the reader somewhere that does not exist.
      setRefused(false);
      setState("blocked");
      return;
    }

    // JB386 (客户 12-09 事项 3): quiet - read in the background on every page,
    // with its own fallback below; a refusal here popped up on every screen.
    void getSiteLocationPolicy({ silent: true })
      .then((policy) => {
        const configuredInterval = policy.location_update_interval_seconds * 1000;
        const liveHeartbeat = Math.max(
          30_000,
          Math.floor((policy.live_position_window_seconds * 1000) / 2),
        );
        intervalMs.current = Math.min(configuredInterval, liveHeartbeat);
      })
      .catch(() => {
        intervalMs.current = 60_000;
      });

    sendAtOnce.current = true;
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        lastFixAt.current = Date.now();
        // Every reading, with its own accuracy and time (JB376).
        pushReading(readingFrom(position.coords, position.timestamp));
      },
      explainError,
      WATCH_OPTIONS,
    );
    // JB434: indoors the satellites may never answer while Wi-Fi does at once.
    // With nothing after a few seconds the quick position is asked for as well;
    // it is judged by its own accuracy like any other reading.
    const asked = Date.now();
    window.clearTimeout(quickTimer.current);
    quickTimer.current = window.setTimeout(() => {
      if (!mounted.current || lastFixAt.current >= asked) return;
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!mounted.current) return;
          lastFixAt.current = Date.now();
          pushReading(readingFrom(position.coords, position.timestamp));
        },
        () => undefined,
        COARSE_OPTIONS,
      );
    }, QUICK_AFTER_MS);
  }, [clearWatcher, explainError, t]);
  useEffect(() => {
    restart.current = () => start(true);
    return () => {
      window.clearTimeout(restartTimer.current);
      window.clearTimeout(quickTimer.current);
    };
  }, [start]);

  /**
   * A fresh fix now (JB321): a still phone's watch can go quiet. An old
   * position is never sent again as if it were new - 「定位失败时…也不会用旧
   * 位置代替」 - so without a fresh fix nothing is sent.
   */
  const freshFix = useCallback(() => {
    if (!("geolocation" in navigator)) return;
    const got = (position: GeolocationPosition) => {
      lastFixAt.current = Date.now();
      sendAtOnce.current = true;
      pushReading(readingFrom(position.coords, position.timestamp));
    };
    navigator.geolocation.getCurrentPosition(
      got,
      (error) => {
        if (error.code === error.PERMISSION_DENIED) return;
        // JB434: no new precise fix - the phone's quick one, with its own
        // accuracy; failing that the watch itself is started again.
        navigator.geolocation.getCurrentPosition(
          got,
          (again) => {
            if (again.code !== again.PERMISSION_DENIED && mounted.current) restart.current();
          },
          COARSE_OPTIONS,
        );
      },
      WATCH_OPTIONS,
    );
  }, []);

  // A reading arriving after the app opened or came back goes at once.
  useEffect(
    () =>
      onReading(() => {
        if (!sendAtOnce.current) return;
        sendAtOnce.current = false;
        void send();
      }),
    [send],
  );

  // The rest go every few seconds while the app is in front.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void send();
    }, SEND_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [send]);

  useEffect(() => {
    mounted.current = true;
    const startTimer = window.setTimeout(() => start(), 0);
    // Every way a phone says "back" - and a watchdog for when it says
    // nothing (iOS unlocks a frozen page without any event) - restarts the
    // watch and asks for a fresh fix, with no tap needed (JB321).
    const remove = installLocationWake({
      doc: document,
      win: window,
      onWake: (reason) => {
        // A still phone's watch can go quiet without dying: one fresh fix.
        // Coming back from a lock or another app: the watch is restarted too.
        sendAtOnce.current = true;
        if (reason !== "stale-fix") start(true);
        freshFix();
      },
      onSleep: clearWatcher,
      lastFixAt: () => lastFixAt.current,
      intervalMs: () => intervalMs.current,
    });
    return () => {
      mounted.current = false;
      window.clearTimeout(startTimer);
      remove();
      clearWatcher();
    };
  }, [clearWatcher, freshFix, start]);

  // A time-out or no signal is retried by itself every 30 seconds; only a
  // refusal waits for the worker (the phone's setting has to change).
  useEffect(() => {
    if (state !== "unavailable") return;
    const retry = window.setTimeout(() => start(true), 30_000);
    return () => window.clearTimeout(retry);
  }, [start, state]);

  if (state === "active") return null;

  return (
    <Dialog open>
      {/* Walk W2-01: only the dialog's own ✕ is left out - the CSS that hid
          it hid every button of the sheet, 【重新检查定位】 too. */}
      <DialogContent
        showCloseButton={false}
        className="max-w-[calc(100%-2rem)] sm:max-w-md"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="items-center text-center">
          <span className={`grid size-14 place-items-center rounded-full ${state === "starting" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}>
            {state === "starting" ? <LocateFixed className="size-7" /> : <AlertTriangle className="size-7" />}
          </span>
          <DialogTitle>{state === "starting" ? t("startingTitle") : t("requiredTitle")}</DialogTitle>
          <DialogDescription className="text-center leading-6">
            {state === "starting" ? t("startingBody") : error || t("requiredBody")}
          </DialogDescription>
        </DialogHeader>
        {refused && (
          <LocationDenialSteps
            action={
              <Button className="mt-3 w-full" onClick={() => start()}>
                <RefreshCw className="size-4" />
                {t("retry")}
              </Button>
            }
          />
        )}
        {state !== "starting" && !refused && (
          <Button className="w-full" onClick={() => start()}>
            <RefreshCw className="size-4" />
            {t("retry")}
          </Button>
        )}
        {state === "starting" && <Loader2 className="mx-auto size-6 animate-spin text-primary" />}
        {/* D09: no position, no record - nothing is assumed or carried over. */}
        {state !== "starting" && (
          <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-center text-sm text-warning">{t("noPresence")}</p>
        )}
        <p className="text-center text-xs leading-5 text-muted-foreground">{t("foregroundOnly")}</p>
      </DialogContent>
    </Dialog>
  );
}

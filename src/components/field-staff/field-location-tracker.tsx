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
import { recordAutomaticFieldStaffPosition } from "@/services/field-staff-gps.service";
import { getSiteLocationPolicy } from "@/services/site-access.service";

type TrackerState = "starting" | "active" | "blocked" | "unavailable";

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
  const heartbeatTimer = useRef<number | null>(null);
  const latestPosition = useRef<GeolocationPosition | null>(null);
  const uploadInFlight = useRef(false);
  const uploadRef = useRef<
    ((position: GeolocationPosition, force?: boolean, heartbeat?: boolean) => void) | null
  >(null);
  const lastSentAt = useRef(0);
  /** When the last real fix arrived - the watchdog asks again once it is older than the interval (JB321). */
  const lastFixAt = useRef(0);
  /** When the upload in flight started: a fetch frozen with the page must not block every later report. */
  const uploadStartedAt = useRef(0);
  const freshFixRef = useRef<(() => void) | null>(null);
  const eventSequence = useRef(0);
  const intervalMs = useRef(60_000);
  const mounted = useRef(true);

  const clearWatcher = useCallback(() => {
    if (watchId.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    if (heartbeatTimer.current !== null) {
      window.clearTimeout(heartbeatTimer.current);
      heartbeatTimer.current = null;
    }
  }, []);

  const explainError = useCallback((locationError: GeolocationPositionError) => {
    watchId.current = null;
    const key = locationError.code === locationError.PERMISSION_DENIED
      ? "permissionDenied"
      : locationError.code === locationError.POSITION_UNAVAILABLE
        ? "unavailable"
        : "timeout";
    setError(t(`error.${key}`));
    const denied = locationError.code === locationError.PERMISSION_DENIED;
    setRefused(denied);
    setState(denied ? "blocked" : "unavailable");
  }, [t]);

  const upload = useCallback(async (
    position: GeolocationPosition,
    force = false,
    heartbeat = false,
  ) => {
    const now = Date.now();
    if (uploadInFlight.current && now - uploadStartedAt.current > 30_000) {
      // The page was frozen mid-upload (screen locked): that request is gone.
      uploadInFlight.current = false;
    }
    if (
      uploadInFlight.current ||
      (!force && now - lastSentAt.current < intervalMs.current)
    ) {
      return;
    }
    uploadInFlight.current = true;
    uploadStartedAt.current = now;
    const occurredAt = heartbeat ? now : position.timestamp;
    try {
      const result = await recordAutomaticFieldStaffPosition({
        latitude: position.coords.latitude.toFixed(7),
        longitude: position.coords.longitude.toFixed(7),
        accuracy_m: position.coords.accuracy.toFixed(2),
        original_occurred_at: new Date(occurredAt).toISOString(),
        client_event_id: `auto-${occurredAt}-${eventSequence.current++}`,
      });
      if (mounted.current) {
        if (!result.position) {
          setError(t("error.noProject"));
          setState("unavailable");
          return;
        }
        lastSentAt.current = now;
        setError("");
        setState("active");
        // L8: the fence recorded 进场 or 离开 - say so once, not every report.
        if (result.presence) {
          toast.success(
            t(result.presence.event === "CLOCK_IN" ? "presence.entered" : "presence.left", {
              project: result.presence.project_name,
            }),
          );
          void queryClient.invalidateQueries({ queryKey: ["field-staff", "attendance"] });
        }
        void queryClient.invalidateQueries({ queryKey: ["field-staff-gps"] });
        if (heartbeatTimer.current !== null) {
          window.clearTimeout(heartbeatTimer.current);
        }
        heartbeatTimer.current = window.setTimeout(() => {
          if (document.visibilityState === "visible") freshFixRef.current?.();
        }, intervalMs.current);
      }
    } catch (uploadError) {
      if (!mounted.current) return;
      setError(uploadError instanceof ApiError ? uploadError.message : t("error.upload"));
      setState("active");
      heartbeatTimer.current = window.setTimeout(() => {
        if (document.visibilityState === "visible") freshFixRef.current?.();
      }, Math.min(intervalMs.current, 15_000));
    } finally {
      uploadInFlight.current = false;
    }
  }, [queryClient, t]);

  useEffect(() => {
    uploadRef.current = upload;
    return () => {
      uploadRef.current = null;
    };
  }, [upload]);

  const start = useCallback((background = false) => {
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

    void getSiteLocationPolicy()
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

    let firstFix = true;
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        latestPosition.current = position;
        lastFixAt.current = Date.now();
        void upload(position, firstFix);
        firstFix = false;
      },
      explainError,
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 20_000,
      },
    );
  }, [clearWatcher, explainError, t, upload]);

  /**
   * A fresh fix now, uploaded at once (JB321). The heartbeat used to re-send
   * the last position stamped "now", so a phone whose watch had died kept
   * reporting where it was before the screen locked. Only when no fresh fix
   * comes is a recent one (under five minutes) sent as the heartbeat.
   */
  const freshFix = useCallback(() => {
    if (!("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        latestPosition.current = position;
        lastFixAt.current = Date.now();
        void upload(position, true);
      },
      () => {
        const latest = latestPosition.current;
        if (latest && Date.now() - latest.timestamp < 5 * 60_000) {
          void upload(latest, true, true);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [upload]);

  useEffect(() => {
    freshFixRef.current = freshFix;
    return () => {
      freshFixRef.current = null;
    };
  }, [freshFix]);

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
      <DialogContent
        className="max-w-[calc(100%-2rem)] sm:max-w-md [&>button]:hidden"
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

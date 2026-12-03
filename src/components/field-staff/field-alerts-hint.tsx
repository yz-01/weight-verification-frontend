"use client";

import { useQuery } from "@tanstack/react-query";
import { BellOff, BellRing, ChevronDown, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  PushTestButton,
  PushTestResult,
  usePushTest,
} from "@/components/notifications/push-test";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { isStandaloneApp } from "@/lib/auth-token";
import {
  type FieldAlertsAdvice,
  fieldAlertsAdvice,
  fieldAlertsDismissKey,
  fieldAlertsPutAway,
  isSamsungBrowser,
  localDay,
} from "@/lib/field-alerts";
import {
  detectInstallEnvironment,
  isIosEnvironment,
  type InstallEnvironment,
} from "@/lib/field-install";
import {
  enablePushNotifications,
  getPushConfig,
  PUSH_REGISTRATION_CHANGED,
  PushEnableError,
  type PushStep,
  getPushSubscriptionStatus,
  isPushSupported,
} from "@/services/push-notification.service";

function storedPutAway(advice: FieldAlertsAdvice): string | null {
  try {
    return window.localStorage.getItem(fieldAlertsDismissKey(advice));
  } catch {
    return null;
  }
}

/**
 * The phone says, plainly, what it needs for sound and the icon's number
 * (JB36, 客户 10-26 事项 11) - and offers the one tap that turns
 * notifications on. It never promises what the phone cannot do: the words
 * name the browser or system limit instead (see `lib/field-alerts`).
 *
 * JB342 D6 (客户 12-03 事项 20: 「请确保不同手机、不同账号、不同项目，在通知权限
 * 已开启的情况下……都能够稳定收到通知」): notifications must never be silently
 * off.
 * - Not allowed yet: a full-width card with one big 「打开通知」. It cannot be
 *   put away until notifications are on.
 * - Refused on the phone: a red card with the steps in the phone's own
 *   settings. 「今天先收起」 folds it to one red line for the rest of the day;
 *   it is never hidden for good.
 * - Allowed and registered: nothing.
 */
export function FieldAlertsHint() {
  const t = useTranslations("fieldAlerts");
  const words = useTranslations("jb342.alerts");
  const { user } = useAuth();
  const hasHomeScreenApp = user?.has_home_screen_app === true;
  const [advice, setAdvice] = useState<FieldAlertsAdvice[]>([]);
  const [environment, setEnvironment] = useState<InstallEnvironment>("other");
  // 「今天先收起」 on the red card: folded to one line until tomorrow.
  const [deniedFolded, setDeniedFolded] = useState(false);
  const [pending, setPending] = useState(false);
  // The step 「打开通知」 stopped at, named instead of spinning (Lucas 10-30).
  const [failed, setFailed] = useState<PushStep | null>(null);
  const [version, setVersion] = useState(0);
  // Just turned on here: offer 「发一条测试通知」 (JB156, 客户 11-10 第四批).
  const [justEnabled, setJustEnabled] = useState(false);
  const pushTest = usePushTest();
  const pushSupported = typeof window !== "undefined" && isPushSupported();
  // query-failure: an unread push setting is "not configured" - the hint then names the install / permission steps only
  const config = useQuery({
    queryKey: ["notifications", "push-config"],
    queryFn: () => getPushConfig({ silent: true }),
    enabled: pushSupported,
    staleTime: 5 * 60_000,
  });

  const configured = Boolean(config.data?.configured);
  useEffect(() => {
    let live = true;
    const subscribed = pushSupported
      ? getPushSubscriptionStatus().catch(() => false)
      : Promise.resolve(false);
    void subscribed.then((isSubscribed) => {
      if (!live) return;
      const where = detectInstallEnvironment();
      const today = localDay();
      setEnvironment(where);
      setDeniedFolded(fieldAlertsPutAway("denied", storedPutAway("denied"), today));
      setAdvice(
        fieldAlertsAdvice({
          environment: where,
          standalone: isStandaloneApp(),
          samsungBrowser: isSamsungBrowser(navigator.userAgent),
          hasHomeScreenApp,
          pushSupported,
          pushConfigured: configured,
          permission: pushSupported ? Notification.permission : "unsupported",
          subscribed: isSubscribed,
        }).filter(
          // The red card folds, it is never filtered out.
          (item) => item === "denied" || !fieldAlertsPutAway(item, storedPutAway(item), today),
        ),
      );
    });
    return () => {
      live = false;
    };
  }, [configured, hasHomeScreenApp, pushSupported, version]);

  // Opening the app registered this phone afresh, or could not - then
  // 「打开通知」 is shown again (JB156).
  useEffect(() => {
    const reread = () => setVersion((value) => value + 1);
    window.addEventListener(PUSH_REGISTRATION_CHANGED, reread);
    return () => window.removeEventListener(PUSH_REGISTRATION_CHANGED, reread);
  }, []);

  if (advice.length === 0 && !justEnabled) return null;

  const dismiss = (item: FieldAlertsAdvice) => {
    try {
      window.localStorage.setItem(fieldAlertsDismissKey(item), "1");
    } catch {
      // Storage refused: it goes for this visit only.
    }
    setAdvice((current) => current.filter((entry) => entry !== item));
  };

  const foldDenied = (fold: boolean) => {
    try {
      if (fold) window.localStorage.setItem(fieldAlertsDismissKey("denied"), localDay());
      else window.localStorage.removeItem(fieldAlertsDismissKey("denied"));
    } catch {
      // Storage refused: folded for this visit only.
    }
    setDeniedFolded(fold);
  };

  const turnOn = async () => {
    setPending(true);
    setFailed(null);
    try {
      // Inside the tap: iPhone asks for permission only from a gesture.
      // After a test that did not go, a fresh registration (JB156).
      if (await enablePushNotifications({ renew: pushTest.failed })) {
        setJustEnabled(true);
        pushTest.reset();
      }
    } catch (error) {
      setFailed(error instanceof PushEnableError ? error.step : "server");
    } finally {
      setPending(false);
      setVersion((value) => value + 1);
    }
  };

  const steps =
    isIosEnvironment(environment)
      ? [words("deniedIphone")]
      : environment === "android"
        ? [words("deniedAndroid")]
        : [words("deniedIphone"), words("deniedAndroid")];

  return (
    <div className="mx-auto w-full max-w-2xl space-y-2 px-4 pt-3" data-testid="field-alerts-hint">
      {advice.map((item) =>
        item === "turn-on" ? (
          // One big button, nothing to put it away with (JB342 D6).
          <div
            key={item}
            data-advice={item}
            className="grid gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4"
          >
            <p className="flex items-start gap-3 text-base leading-7">
              <BellRing className="mt-1 size-6 shrink-0 text-primary" />
              <span>{t("turn-on.body")}</span>
            </p>
            <Button size="lg" className="h-12 w-full text-base" disabled={pending} onClick={() => void turnOn()}>
              {pending ? <Loader2 className="animate-spin" /> : <BellRing />}
              {t("turn-on.action")}
            </Button>
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                {t(`failed.${failed}`)}
              </p>
            )}
          </div>
        ) : item === "denied" ? (
          deniedFolded ? (
            <div
              key={item}
              data-advice={item}
              data-folded="true"
              className="flex items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
            >
              <BellOff className="size-5 shrink-0 text-destructive" />
              <p className="min-w-0 flex-1 font-medium text-destructive">{words("deniedTitle")}</p>
              <Button size="sm" variant="ghost" onClick={() => foldDenied(false)}>
                <ChevronDown />
                {words("deniedHow")}
              </Button>
            </div>
          ) : (
            <div
              key={item}
              data-advice={item}
              className="grid gap-2 rounded-xl border border-destructive/50 bg-destructive/10 p-4 text-base leading-7"
            >
              <p className="flex items-center gap-2 font-semibold text-destructive">
                <BellOff className="size-6 shrink-0" />
                {words("deniedTitle")}
              </p>
              <p>{words("deniedBody")}</p>
              <ul className="grid gap-1">
                {steps.map((step) => (
                  <li key={step} className="rounded-lg bg-background/60 px-3 py-2 font-medium">
                    {step}
                  </li>
                ))}
              </ul>
              <Button size="sm" variant="ghost" className="justify-self-end" onClick={() => foldDenied(true)}>
                {words("foldToday")}
              </Button>
            </div>
          )
        ) : (
          <div
            key={item}
            data-advice={item}
            className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm"
          >
            <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1 leading-5">
              <p>{t(`${item}.body`)}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => dismiss(item)}>
              {t("dismiss")}
            </Button>
          </div>
        ),
      )}
      {justEnabled && !advice.includes("turn-on") && (
        <div
          data-advice="enabled"
          className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2.5 text-sm"
        >
          <BellRing className="mt-0.5 size-5 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 space-y-2 leading-5">
            <p>{t("enabled.body")}</p>
            <div className="flex flex-wrap gap-2">
              <PushTestButton state={pushTest.state} onSend={() => void pushTest.send()} />
              {pushTest.failed ? (
                // The way back the advice below names.
                <Button size="sm" disabled={pending} onClick={() => void turnOn()}>
                  {pending ? <Loader2 className="animate-spin" /> : null}
                  {t("turn-on.action")}
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setJustEnabled(false)}>
                  {t("dismiss")}
                </Button>
              )}
            </div>
            {failed && (
              <p role="alert" className="text-destructive">
                {t(`failed.${failed}`)}
              </p>
            )}
            <PushTestResult state={pushTest.state} button={t("turn-on.action")} />
          </div>
        </div>
      )}
    </div>
  );
}

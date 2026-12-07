"use client";

import { useQuery } from "@tanstack/react-query";
import { Camera, Loader2, LogIn, PauseCircle, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { FieldInAppHelp } from "@/components/field-staff/field-unbound-help";
import { OpenFromIcon } from "@/components/field-staff/open-from-icon";
import { ContactMse } from "@/components/platform-status/contact-mse";
import { MaintenanceBanner } from "@/components/platform-status/maintenance-banner";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/interfaces/api";
import {
  fieldSessionIssuedAt,
  getFieldBootstrapToken,
  hasFieldSession,
  isStandaloneApp,
  markFieldInstallHelp,
  setFieldBootstrapToken,
  takeFieldSignOut,
} from "@/lib/auth-token";
import { reportClientError } from "@/lib/client-error-report";
import {
  activationLinkSignedIn,
  detectInstallEnvironment,
  fieldAccessView,
  fieldSignInDestination,
  fieldSignInPath,
  linkTapLanding,
  mobileSubscriberDigits,
  signInReasonCode,
  signInWaitsForOffice,
  unboundCode,
  type InstallEnvironment,
  validBootstrap,
} from "@/lib/field-install";
import { lastFieldUser } from "@/lib/field-offline-user";
import { replacePage, safeReturnPath } from "@/lib/portal";
import { isPrivateBrowsing } from "@/lib/private-browsing";
import { cacheBranding } from "@/lib/branding";
import { cn } from "@/lib/utils";
import { usePlatformStatus } from "@/hooks/use-platform-status";
import { getMe } from "@/services/auth.service";
import {
  activateFieldDevice,
  fieldDeviceIdIsPersistent,
  fieldLogin,
  fieldSessionUserId,
  getOrCreateFieldDeviceId,
  inspectFieldInvitation,
  restoreFieldPwaSession,
} from "@/services/field-access.service";

interface BrowserContext {
  standalone: boolean;
  environment: InstallEnvironment;
}

/**
 * The phone's sign-in screen: the activation link (PIN only - the link knows
 * the person), and the one screen every home-screen icon and browser tab
 * lands on when it cannot carry on by itself.
 *
 * JB342 D4 (客户 12-03 事项 20 / 22, 图 29): that screen never says to delete
 * the icon, add it again or open a new link. It first tries, silently and
 * once, the hand-off this storage keeps (which is what lets a phone carry on
 * after the office moves or re-sends, and after a deleted account's number
 * gets a new account). Then it says why in one line and asks for the phone
 * number and the 6-digit PIN, in this same icon. The only state without
 * boxes is 停用: a PIN cannot sign a stopped account in, and after 恢复 the
 * same icon works again (JB159).
 */
export function FieldAccess() {
  const t = useTranslations("fieldAccess");
  const words = useTranslations("jb342.signIn");
  const translate = useTranslations();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();
  const token = searchParams.get("token") ?? "";
  // The installed app (or a copied workspace address) sent here with its
  // hand-off: the PIN typed here signs this page in.
  const joinLink = validBootstrap(searchParams.get("bootstrap"));
  // The icon's start page already tried the only hand-off this storage holds
  // and was refused with this (`fieldSignInPath`): not tried a second time.
  const why = signInReasonCode(searchParams.get("why"));
  const next = safeReturnPath(searchParams.get("next") ?? undefined);
  const invitation = useQuery({
    queryKey: ["field-invitation", token],
    queryFn: () => inspectFieldInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });
  // JB211 (walk F-A6): 联系 MSE, as on the office, recycler and MSE sign-in
  // pages - the same box, a line only for what MSE filled in.
  // query-failure: without an answer the page simply shows no contact lines; the PIN sign-in still works.
  const platformStatus = usePlatformStatus();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pending, setPending] = useState(false);
  // The one-line reason: why the phone is asked to sign in (the office's
  // word, a refused hand-off) or why the last try did not work.
  const [error, setError] = useState("");
  // The refusal's code: kept on the page as a data attribute and sent once
  // to the server log, never printed for the worker (JB159).
  const [refusedCode, setRefusedCode] = useState<string | null>(why);
  // True once a sign-in has proved this browser will not keep the device
  // id. Without this the refusal reads as the worker having done
  // something wrong, when the browser is discarding their identity.
  const [storageBlocked, setStorageBlocked] = useState(false);
  // Private browsing forgets the sign-in when the browser is closed, and the
  // next open asks for the PIN again (Lucas 2026-10-24). Said before the PIN
  // is typed, so the worker can open the link in a normal tab instead.
  const [privateBrowsing, setPrivateBrowsing] = useState(false);
  useEffect(() => {
    let current = true;
    void isPrivateBrowsing().then((found) => {
      if (current) setPrivateBrowsing(found);
    });
    return () => {
      current = false;
    };
  }, []);
  // Whether the stored hand-off is worth trying, decided once at mount
  // rather than set from inside the effect - the form stays hidden until the
  // attempt has failed, so the app does not flash a form the worker will
  // usually not need.
  const [resuming, setResuming] = useState(
    () => typeof window !== "undefined" && !token && !why && Boolean(resumeLink(joinLink)),
  );
  // Set once a PIN (or the stored key) has been accepted. From then on the
  // screen only says "opening" while the browser loads the next page: the
  // form must never come back for a second PIN (Lucas 2026-10-22,
  // 「我第一次输入了又跳回去输入pin的页面」).
  const [signedIn, setSignedIn] = useState(false);
  // 停用 (JB159): only the office's message and 「再试一次」 - no boxes.
  const [accountStopped, setAccountStopped] = useState(() => signInWaitsForOffice(why));
  // Browser facts, read after hydration so the server and the first client
  // render agree.
  const [context, setContext] = useState<BrowserContext | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      // A page opened with a link in its address (the app link, or the
      // activation link) is about that link: a sign-out this browser saw
      // earlier, under an older link, is not news here (Lucas 2026-10-23).
      const { message: officeReason, code: officeCode } = takeFieldSignOut();
      if (!token) {
        if (why) {
          setError((current) => current || apiWords(translate, why));
        } else if (officeReason && !joinLink) {
          setError((current) => current || officeReason);
          if (officeCode) setRefusedCode(officeCode);
          if (signInWaitsForOffice(officeCode)) setAccountStopped(true);
        }
        // The number this storage last signed in with, so an older worker
        // usually only types the PIN.
        const known = lastFieldUser()?.phone;
        if (known) setPhone((current) => current || mobileSubscriberDigits(known).slice(0, 10));
      }
      setContext({
        standalone: isStandaloneApp(),
        environment: detectInstallEnvironment(),
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [joinLink, token, translate, why]);

  // Why this storage could not carry on, once, to the server log (Lucas
  // 2026-10-23): the next time a phone lands here we can see why.
  const reported = useRef(false);
  useEffect(() => {
    if (token || !context || !refusedCode || reported.current) return;
    reported.current = true;
    reportClientError(
      {
        name: "Unbound",
        message: unboundCode({
          standalone: context.standalone,
          environment: context.environment,
          refusedCode,
          joinLink: Boolean(joinLink),
        }),
      },
      { boundary: "field-login", standalone: context.standalone, kind: "unbound" },
    );
  }, [context, joinLink, refusedCode, token]);

  useEffect(() => {
    if (!token || !invitation.data?.branding) return;
    document.title = invitation.data.branding.name;
    cacheBranding(invitation.data.branding, true);
  }, [invitation.data, token]);

  /**
   * Tapping the activation link again where this person is already signed in
   * through it skips the PIN (Lucas 2026-10-23: workers close the page and
   * open the link from WhatsApp again every time). Also when the link has
   * since run out: the session here is what counts. A browser signed in as
   * someone else gets the form (`activationLinkSignedIn`).
   *
   * JB362 (客户 12-07 事项 14 / 15): on a phone, that tap is in the browser -
   * an iPhone never opens a link in the Home Screen icon. When this account's
   * phone already has the icon, the page says in big words to open it, and
   * how (`linkTapLanding`); the web page stays one small tap away. Otherwise,
   * and whenever the server cannot say, straight to the workspace as before.
   */
  const [openIconPage, setOpenIconPage] = useState(false);
  useEffect(() => {
    if (!token || invitation.isLoading || !hasFieldSession()) return;
    const sameLink = activationLinkSignedIn({
      invitationExpired: invitation.isError,
      invitationUserId: invitation.data?.user_id,
      activatedAt: invitation.data?.activated_at,
      sessionUserId: fieldSessionUserId(),
      sessionIssuedAt: fieldSessionIssuedAt(),
    });
    if (!sameLink) return;
    let abandoned = false;
    const workspace = next ?? "/field-staff";
    const frame = window.requestAnimationFrame(() => {
      setSignedIn(true);
      const standalone = isStandaloneApp();
      const environment = detectInstallEnvironment();
      if (linkTapLanding({ standalone, environment, hasHomeScreenApp: true }) === "workspace") {
        replacePage(workspace);
        return;
      }
      getMe()
        .then((me) => {
          if (abandoned) return;
          const landing = linkTapLanding({
            standalone,
            environment,
            hasHomeScreenApp: me.has_home_screen_app === true,
          });
          if (landing === "open-icon") setOpenIconPage(true);
          else replacePage(workspace);
        })
        .catch(() => {
          if (!abandoned) replacePage(workspace);
        });
    });
    return () => {
      abandoned = true;
      window.cancelAnimationFrame(frame);
    };
  }, [invitation.data, invitation.isError, invitation.isLoading, next, token]);

  /**
   * Try the hand-off this storage keeps, once, before asking for anything.
   *
   * It is what makes the office's moves invisible to the phone: the server
   * keeps the place and its hand-off when the person changes project, gets a
   * new link, or - deleted and given a new account on the same number in the
   * same company - has the phone taken over by the new account (JB342 B / C).
   * When it fails nothing is lost: the reason and the boxes appear.
   */
  useEffect(() => {
    if (token || why) return;
    const stored = resumeLink(joinLink);
    if (!stored) return;
    let abandoned = false;
    void restoreFieldPwaSession({
      context: isStandaloneApp() ? "standalone" : "browser",
      token: stored,
      device_id: getOrCreateFieldDeviceId(),
      device_name: navigator.platform || t("thisPhone"),
    })
      .then((result) => {
        if (abandoned) return;
        setSignedIn(true);
        setUser(result.user);
        replacePage(next ?? "/field-staff");
      })
      .catch((cause: unknown) => {
        if (abandoned) return;
        if (cause instanceof ApiError && cause.code) {
          setRefusedCode(cause.code);
          if (signInReasonCode(cause.code)) setError(cause.message);
          setAccountStopped(signInWaitsForOffice(cause.code));
        }
        setResuming(false);
      });
    return () => {
      abandoned = true;
    };
  }, [joinLink, next, setUser, t, token, why]);

  const submit = async () => {
    setError("");
    setPending(true);
    try {
      const deviceId = getOrCreateFieldDeviceId();
      // Discovered by writing and reading back, so it can only be known
      // after the call above.
      setStorageBlocked(!fieldDeviceIdIsPersistent());
      const signInContext = isStandaloneApp() ? "standalone" : "browser";
      const deviceName = navigator.platform || t("thisPhone");
      const result = token
        ? await activateFieldDevice({
            token,
            pin,
            device_id: deviceId,
            device_name: deviceName,
            context: signInContext,
          })
        : // The phone number and the PIN sign this storage in where it is -
          // the installed icon too - as a new place of the account (JB342 D4).
          await fieldLogin({
            phone: `+60${phone}`,
            pin,
            device_id: deviceId,
            device_name: deviceName,
            context: signInContext,
          });
      // First, before anything re-renders: the form must not come back.
      setSignedIn(true);
      const bootstrapToken = result.pwa_bootstrap?.token ?? result.pwa_bootstrap_token;
      // The fresh hand-off replaces the old one: it is what lets this icon
      // sign itself in next time, and installing from any screen later
      // still produce an app that opens signed in.
      if (bootstrapToken) setFieldBootstrapToken(bootstrapToken);
      markFieldInstallHelp();
      openPage(
        fieldSignInDestination({
          bootstrapToken,
          next,
          standalone: isStandaloneApp(),
        }),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("failed"));
      if (cause instanceof ApiError && cause.code) setRefusedCode(cause.code);
      setAccountStopped(cause instanceof ApiError && signInWaitsForOffice(cause.code));
      setPending(false);
    }
  };

  const view = fieldAccessView({
    signedIn,
    hasInvitation: Boolean(token),
    invitationLoading: invitation.isLoading,
    invitationError: invitation.isError,
    resuming,
  });

  // JB362: the link tapped again in a phone's browser, the icon already on
  // this phone - open the icon; the web page is the small way on (no PIN).
  if (openIconPage) {
    return (
      <OpenFromIcon>
        <Button
          variant="link"
          className="h-auto whitespace-normal text-sm text-muted-foreground"
          onClick={() => replacePage(next ?? "/field-staff")}
        >
          {t("useInBrowser")}
        </Button>
      </OpenFromIcon>
    );
  }

  if (view === "opening") {
    return (
      <Centered>
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("opening")}</p>
      </Centered>
    );
  }

  if (view === "loading") {
    return <Centered><Loader2 className="size-8 animate-spin text-primary" /></Centered>;
  }

  // The installed app opening on a lapsed session. Showing the boxes while
  // the stored hand-off is still being tried would offer a form that is
  // usually about to become unnecessary.
  if (view === "resuming") {
    return (
      <Centered>
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("resuming")}</p>
      </Centered>
    );
  }

  if (view === "invalid") {
    return (
      <Centered>
        <Smartphone className="size-12 text-destructive" />
        <h1 className="text-center text-xl font-bold leading-tight">{t("invalidTitle")}</h1>
        <p className="max-w-sm text-center text-sm text-muted-foreground">{t("invalidBody")}</p>
      </Centered>
    );
  }

  // 停用: the office's word and a way to try again after 恢复 - nothing to type.
  if (!token && accountStopped) {
    return (
      <Centered>
        <div className="grid w-full max-w-sm gap-4 text-center" data-refusal={refusedCode ?? undefined} data-testid="field-sign-in-stopped">
          <PauseCircle className="mx-auto size-12 text-warning" />
          <h1 className="text-xl font-bold leading-tight">{t("loginTitle")}</h1>
          <p role="alert" className="text-base leading-7">{error || apiWords(translate, "field_account_stopped")}</p>
          <p className="text-sm leading-6 text-muted-foreground">{words("stoppedHelp")}</p>
          <Button
            size="lg"
            className="h-12 text-base"
            onClick={() => replacePage(fieldSignInPath({ next }))}
          >
            {words("tryAgain")}
          </Button>
        </div>
      </Centered>
    );
  }

  const inApp = Boolean(
    context && !context.standalone && context.environment === "ios-in-app",
  );

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <section
          className="w-full overflow-hidden surface-panel rounded-xl"
          data-testid={token ? "field-activate" : "field-sign-in"}
          data-refusal={refusedCode ?? undefined}
        >
          <div className="border-b border-panel-border bg-primary/10 px-4 py-6 sm:px-6">
            <span className="mb-4 flex size-12 items-center justify-center rounded-xl border border-panel-border bg-primary/15 text-primary shadow-glow-sm">
              <Camera className="size-7" />
            </span>
            <h1 className="text-xl font-bold leading-tight">{token ? t("activateTitle") : t("loginTitle")}</h1>
            {token ? (
              <p className="mt-1 text-sm text-muted-foreground">{invitation.data?.full_name}</p>
            ) : (
              // The one line: why, when the phone was told; else what to type.
              <p
                role={error ? "alert" : undefined}
                className={cn(
                  "mt-2 text-base leading-7",
                  error ? "font-medium text-foreground" : "text-muted-foreground",
                )}
                data-testid="field-sign-in-reason"
              >
                {error || t("loginBody")}
              </p>
            )}
          </div>
          <div className="space-y-4 p-4 sm:p-6">
            {/* 系统维护 coming or under way, before the PIN is typed (JB211). */}
            <MaintenanceBanner className="rounded-lg" />
            {token && invitation.data && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                <p className="font-medium">{invitation.data.projects.map((project) => project.name).join(", ")}</p>
                <p className="mt-1 text-muted-foreground">{invitation.data.phone}</p>
              </div>
            )}
            {/* A chat app's own browser: signing in there links only the chat app. */}
            {inApp && <FieldInAppHelp />}
            {!token && (
              <FieldWrapper label={t("phone")} required>
                <div className="flex h-12 overflow-hidden rounded-lg border border-input bg-field focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                  <span className="flex items-center border-r border-input bg-muted/40 px-3 text-base font-medium text-muted-foreground">
                    +60
                  </span>
                  <Input
                    id="field-phone"
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="tel-national"
                    placeholder="123456789"
                    className="h-full rounded-none border-0 bg-transparent text-xl focus-visible:ring-0"
                    value={phone}
                    onChange={(event) =>
                      setPhone(mobileSubscriberDigits(event.target.value).slice(0, 10))
                    }
                  />
                </div>
              </FieldWrapper>
            )}
            <FieldWrapper label={t("pin")} required>
              <Input
                id="field-pin"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="h-12 text-center text-xl"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            </FieldWrapper>
            {/* The link keeps working: tapping it again, or opening it in
                another browser on this phone, signs in with the same PIN
                (Lucas 2026-10-23). */}
            {token ? (
              <p className="rounded-lg border bg-muted/30 p-3 text-xs leading-5 text-muted-foreground">
                {t("reuseLinkTip")}
              </p>
            ) : null}
            {token && error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
            {privateBrowsing && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-muted-foreground">
                {t("privateBrowsing")}
              </p>
            )}
            {storageBlocked && (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-muted-foreground">
                {t("storageBlocked")}
              </p>
            )}
            <Button
              size="lg"
              className="h-12 w-full text-base"
              requires={token ? [[pin.length === 6, t("pin")]] : [[phone.length >= 8, t("phone")], [pin.length === 6, t("pin")]]}
              disabled={pending}
              onClick={() => void submit()}
            >
              {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
              {token ? t("bind") : t("signIn")}
            </Button>
          </div>
        </section>
        {/* JB211 (11.2.1 联络资料, walk F-A6): 联系 MSE under the card, as on
            the other sign-in pages. */}
        <ContactMse
          contact={platformStatus.data?.contact}
          className="mt-6 rounded-lg border border-panel-border px-3 py-2"
        />
      </div>
    </main>
  );
}

/**
 * A full page load, not a client-side route change, for two reasons:
 *
 * - On an iPhone, "Add to Home Screen" takes the address and manifest of the
 *   document Safari actually loaded. After a client-side change Safari could
 *   still hold the activation page's, and the installed app then opened on
 *   the PIN screen with nothing to sign in with.
 * - Nothing on this screen can cancel it half-way, which is how the PIN form
 *   came back for a second PIN on a slow line.
 */
function openPage(path: string): void {
  window.location.replace(path);
}

/** `errors.api.<code>` for one of the sign-in refusals (`FIELD_SIGN_IN_REASONS`). */
function apiWords(translate: ReturnType<typeof useTranslations>, code: string): string {
  return (translate as unknown as (key: string) => string)(`errors.api.${code}`);
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4">{children}</main>;
}

/**
 * The hand-off to sign in with before asking for anything, or null.
 *
 * With a link in the address, that link and nothing else: in the home-screen
 * app it signs in by itself; in a browser tab it needs the PIN, so nothing is
 * tried. Otherwise the one this storage keeps.
 */
function resumeLink(joinLink: string | null): string | null {
  if (joinLink) return isStandaloneApp() ? joinLink : null;
  return validBootstrap(getFieldBootstrapToken());
}

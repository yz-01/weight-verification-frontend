"use client";

import { Loader2, WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/interfaces/api";
import {
  getFieldBootstrapToken,
  hasFieldSession,
  isStandaloneApp,
  markFieldAppContext,
  setFieldBootstrapToken,
} from "@/lib/auth-token";
import {
  fieldBootstrapStep,
  fieldJoinWithPinPath,
  fieldSignInPath,
} from "@/lib/field-install";
import { replacePage } from "@/lib/portal";
import {
  getOrCreateFieldDeviceId,
  restoreFieldPwaSession,
} from "@/services/field-access.service";

/**
 * Where the home-screen icon starts: it signs itself in with the hand-off in
 * its address, and goes to work.
 *
 * JB342 (客户 12-03 事项 20: 「每部手机只需安装一次……都不需要重新安装图标、
 * 重新登录或重新授权通知」): when the server refuses that hand-off, the icon
 * never dead-ends here any more, and never says to delete it. It goes to the
 * one sign-in screen in this same icon, which shows why in one line and asks
 * for the phone number and the PIN (`fieldSignInPath`). Only when there is no
 * network does it stay here, with 「再试一次」.
 */
export function FieldPwaBootstrap({
  token,
  next,
}: {
  token: string;
  next?: string;
}) {
  const t = useTranslations("fieldAccess");
  const words = useTranslations("jb342.signIn");
  const { setUser } = useAuth();
  const started = useRef(false);
  // The server could not be reached: nothing was refused, so try again here.
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const standalone = isStandaloneApp();
    const step = fieldBootstrapStep({
      token,
      hasSession: hasFieldSession(),
      standalone,
    });
    // A phone that is already signed in keeps its session: a relaunch of the
    // installed app, or a reload, must not exchange the link again. If that
    // session turns out to be refused, the workspace comes back to the
    // sign-in screen (which tries the kept link) by itself.
    if (step === "keep-session") {
      if (token && !getFieldBootstrapToken()) setFieldBootstrapToken(token);
      markFieldAppContext();
      replacePage(next ?? "/field-staff");
      return;
    }
    // No link in the address: the sign-in screen tries the one this storage
    // keeps, then asks for the phone number and the PIN.
    if (step === "missing") {
      replacePage(fieldSignInPath({ next }));
      return;
    }
    if (step === "tab-refused") {
      // A browser tab with a link in its address (a home-screen bookmark
      // that opens in Safari, a copied workspace address): the link alone
      // does not sign a tab in, the PIN typed with it does.
      replacePage(fieldJoinWithPinPath(token, next));
      return;
    }
    void restoreFieldPwaSession({
      context: "standalone",
      token,
      device_id: getOrCreateFieldDeviceId(),
      device_name: navigator.platform || t("thisPhone"),
    })
      .then(async (result) => {
        // The app's own storage now holds the way back in, so a re-install
        // from inside the app carries it too.
        setFieldBootstrapToken(token);
        setUser(result.user);
        replacePage(next ?? "/field-staff");
      })
      .catch((cause: unknown) => {
        if (hasFieldSession()) {
          markFieldAppContext();
          replacePage(next ?? "/field-staff");
          return;
        }
        const refused =
          cause instanceof ApiError &&
          Boolean(cause.code) &&
          !cause.isNetwork &&
          cause.status < 500;
        if (!refused) {
          setOffline(true);
          return;
        }
        // A newer hand-off is held here (a PIN typed inside the app made
        // one): the sign-in screen tries it once before asking for anything.
        const stored = getFieldBootstrapToken();
        if (stored && stored !== token) {
          replacePage(fieldSignInPath({ next }));
          return;
        }
        // The only hand-off there is has just been refused: the sign-in
        // screen says why and asks for the phone number and the PIN.
        replacePage(fieldSignInPath({ why: (cause as ApiError).code, next }));
      });
  }, [next, setUser, t, token]);

  if (!offline) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4">
        <Loader2 className="size-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{t("desktopSigningIn")}</p>
      </main>
    );
  }

  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center"
      data-refusal="network"
    >
      <WifiOff className="size-12 text-muted-foreground" />
      <p className="max-w-sm text-base leading-7">{words("offline")}</p>
      <Button size="lg" className="h-12 w-full max-w-sm text-base" onClick={() => window.location.reload()}>
        {words("tryAgain")}
      </Button>
    </main>
  );
}

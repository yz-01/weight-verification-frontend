"use client";

/**
 * The sign-off PIN window a page keeps for itself (JB357-3, 客户 12-07 事项10
 * 第 3 点: 「点击新增用户后，仍然出现要求输入六位数签核密码的英文提示，没有弹出密码
 * 输入窗口」).
 *
 * The API client answers a PIN refusal with the one shared dialog
 * (`SignOffHost`, I29 / JB320). A refusal that still reaches the page - the
 * shared dialog was not there to answer it - would end as a red line with no
 * window, which is the client's picture. This window is the page's own, drawn
 * in the page's tree and worded with the page's own translator, so the PIN is
 * always asked for: the person types it and the same request goes again with
 * it. No PIN yet: 「先设定签核密码」 with the way to 我的签核密码.
 */

import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/interfaces/api";
import { pinDigits } from "@/lib/pin-digits";
import { SIGN_OFF_CODES } from "@/lib/sign-off";

const ANSWERED = new Set<string>([
  SIGN_OFF_CODES.required,
  SIGN_OFF_CODES.notSet,
  SIGN_OFF_CODES.incorrect,
  SIGN_OFF_CODES.locked,
]);

/** Whether a failure is a PIN refusal this window answers. */
export function isPinRefusal(error: unknown): error is ApiError {
  return error instanceof ApiError && error.status === 403 && ANSWERED.has(error.code);
}

interface Asked {
  code: string;
  values?: Record<string, string | number>;
}

/**
 * `ask(error)`: the PIN typed for a PIN refusal (`null` when the window was
 * closed), or `undefined` when the failure is not a PIN refusal.
 * `window`: render it once in the page.
 */
export function useSignOffFallback() {
  const t = useTranslations();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [pin, setPin] = useState("");
  const resolver = useRef<((pin: string | null) => void) | null>(null);

  const answer = useCallback((value: string | null) => {
    const resolve = resolver.current;
    resolver.current = null;
    setAsked(null);
    setPin("");
    resolve?.(value);
  }, []);

  const ask = useCallback((error: unknown): Promise<string | null> | undefined => {
    if (!isPinRefusal(error)) return undefined;
    return new Promise<string | null>((resolve) => {
      resolver.current = resolve;
      setPin("");
      setAsked({ code: error.code, values: error.values as Record<string, string | number> | undefined });
    });
  }, []);

  const words = (code: string, values?: Record<string, string | number>) => {
    const key = `errors.api.${code}`;
    try {
      return t.has(key) ? t(key, values) : t("errors.api.sign_off_pin_required");
    } catch {
      return t("errors.api.sign_off_pin_required");
    }
  };

  const notSet = asked?.code === SIGN_OFF_CODES.notSet;
  const locked = asked?.code === SIGN_OFF_CODES.locked;
  const window = asked ? (
    // Its own tooltip provider, as SignOffDialog: the greyed 【确认】 explains
    // itself in a tooltip and this window sits outside the page's provider.
    <TooltipProvider delayDuration={300}>
      <Dialog open onOpenChange={(open) => !open && answer(null)}>
        <DialogContent className="sm:max-w-md" data-sign-off-fallback>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" aria-hidden />
              {notSet ? t("signOff.setupTitle") : t("signOff.title")}
            </DialogTitle>
            <DialogDescription>{words(asked.code, asked.values)}</DialogDescription>
          </DialogHeader>
          {notSet ? (
            <p className="text-sm text-muted-foreground">
              {t("signOff.setupHelp")}{" "}
              <Link href="/profile#sign-off-pin" className="font-medium text-primary underline-offset-4 hover:underline">
                {t("signOff.profileTitle")}
              </Link>
            </p>
          ) : locked ? null : (
            <form
              id="sign-off-fallback-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (pin.length === 6) answer(pin);
              }}
            >
              <label className="mb-1 block text-sm font-medium" htmlFor="sign-off-fallback-pin">
                {t("signOff.pin")}
              </label>
              <Input
                id="sign-off-fallback-pin"
                type="password"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                maxLength={6}
                value={pin}
                onChange={(event) => setPin(pinDigits(event.target.value))}
              />
              <p className="mt-1 text-xs text-muted-foreground">{t("signOff.enterHelp")}</p>
            </form>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => answer(null)}>
              {notSet || locked ? t("signOff.close") : t("signOff.cancel")}
            </Button>
            {notSet || locked ? null : (
              <Button
                type="submit"
                form="sign-off-fallback-form"
                disabled={pin.length !== 6}
                disabledReason={t("signOff.enterHelp")}
              >
                {t("signOff.confirm")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  ) : null;

  return { ask, window };
}

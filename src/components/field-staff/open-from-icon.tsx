"use client";

import { Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { APP_NAME, APPLE_TOUCH_ICON } from "@/lib/app-identity";
import { cn } from "@/lib/utils";

/**
 * 「请从主屏幕的 MSE Trace 图标打开」, said in big words, and how (JB362, 客户
 * 12-07 事项 14 / 15).
 *
 * 图23 was the full-screen app before the switch; 图22, after it, a browser
 * page with an address bar and a toolbar - an iPhone opens every WhatsApp
 * link in Safari, never in the Home Screen icon, and the icon he already had
 * carries on by itself after a move (JB342) or a deleted account's new one on
 * the same number (JB344). So a browser page of an account whose phone has
 * the app sends him back to that icon: the picture of the icon he is looking
 * for, and 【用主屏幕图标打开】, which shows the three steps. A web page cannot
 * open the icon itself; the steps are all a page can give.
 *
 * Shown by the ready page (「已经装好」, right after the PIN) and - the steps
 * only - by the Safari page's banner at the top of the workspace. A second
 * tap of the link still goes straight to the workspace (JB18-1, Lucas 10-23,
 * kept 12-07), where that banner is the reminder.
 */
export function OpenFromIcon({
  body,
  children,
}: {
  /** One sentence under the big words. */
  body?: React.ReactNode;
  /** The small ways on (another phone, the web page for now). */
  children?: React.ReactNode;
}) {
  const words = useTranslations("jb361.openIcon");
  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center gap-5 px-4 py-10"
      data-testid="field-open-icon"
    >
      <MseIcon className="size-20" />
      <h1 className="max-w-sm text-center text-2xl font-bold leading-snug">{words("title")}</h1>
      {body ? <p className="max-w-sm text-center text-lg font-medium leading-8">{body}</p> : null}
      <OpenIconSteps />
      {children ? <div className="grid w-full max-w-sm justify-items-center gap-1">{children}</div> : null}
    </main>
  );
}

/**
 * 【用主屏幕图标打开】 and, once tapped, the three steps (close this page, the
 * Home Screen, tap the MSE Trace icon - already signed in, no PIN).
 */
export function OpenIconSteps({ compact = false }: { compact?: boolean }) {
  const words = useTranslations("jb361.openIcon");
  const [open, setOpen] = useState(false);
  const steps = [words("step1"), words("step2"), words("step3")];
  return (
    <div className={cn("grid w-full gap-3", compact ? "" : "max-w-sm")}>
      <Button
        type="button"
        size="lg"
        variant={compact ? "outline" : "default"}
        className={compact ? "h-11 text-base" : "h-14 text-lg"}
        aria-expanded={open}
        data-testid="open-icon-how"
        onClick={() => setOpen((shown) => !shown)}
      >
        <Smartphone />
        {words("how")}
      </Button>
      {open ? (
        <ol className="surface-panel grid gap-3 rounded-xl p-4" data-testid="open-icon-steps">
          {steps.map((step, index) => (
            <li key={index} className="flex items-start gap-3 text-base leading-7">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 pt-0.5">{step}</span>
              {/* The icon to look for, next to 「找到这个 MSE Trace 图标」. */}
              {index === 1 ? <MseIcon className="size-10 shrink-0" /> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** The MSE Trace Home Screen picture, as the phone shows it. */
function MseIcon({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={APPLE_TOUCH_ICON}
      alt={APP_NAME}
      width={180}
      height={180}
      className={cn("rounded-[22%] border border-panel-border shadow-glow-sm", className)}
    />
  );
}

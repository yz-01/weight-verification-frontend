"use client";

import { CheckCircle2, Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { isStandaloneApp } from "@/lib/auth-token";
import { detectInstallEnvironment, type InstallEnvironment } from "@/lib/field-install";
import { cn } from "@/lib/utils";

/** How this phone page was opened, as the 「现在打开方式」 line says it. */
export type OpenedFrom = "icon" | "iphone-page" | "page";

export function openedFrom(input: { standalone: boolean; environment: InstallEnvironment }): OpenedFrom {
  if (input.standalone) return "icon";
  // Apple gives notifications, sound and the icon's number only to the
  // home-screen app: an iPhone page, normal or private, gets none.
  return input.environment.startsWith("ios-") ? "iphone-page" : "page";
}

/**
 * 「现在打开方式：主屏幕图标 ✓」 or 「现在打开方式：网页（收不到通知）」, read-only,
 * on the phone's 通知 panel (JB342 I.4, 客户 12-03 事项 20 third paragraph):
 * a worker, or the client testing, sees at a glance where he is.
 */
export function OpenedFromLine({ className }: { className?: string }) {
  const t = useTranslations("jb342.openedFrom");
  const [where, setWhere] = useState<OpenedFrom | null>(null);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      setWhere(openedFrom({ standalone: isStandaloneApp(), environment: detectInstallEnvironment() })),
    );
    return () => window.cancelAnimationFrame(frame);
  }, []);
  if (!where) return null;
  const icon = where === "icon";
  return (
    <p
      className={cn(
        "flex items-center gap-2 text-xs font-medium",
        icon ? "text-success" : where === "iphone-page" ? "text-destructive" : "text-muted-foreground",
        className,
      )}
      data-testid="opened-from"
      data-opened-from={where}
    >
      {icon ? <CheckCircle2 className="size-4 shrink-0" /> : <Globe className="size-4 shrink-0" />}
      {t(where)}
    </p>
  );
}

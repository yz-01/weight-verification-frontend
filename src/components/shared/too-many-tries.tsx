"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";

import { waitParts } from "@/lib/retry-after";
import { cn } from "@/lib/utils";

type Translate = (key: string, values?: Record<string, string | number>) => string;

/** 「尝试次数太多，请在 m 分 s 秒后再试。」 (or just seconds under a minute). */
export function tooManyText(t: Translate, secondsLeft: number): string {
  const { minutes, seconds } = waitParts(secondsLeft);
  return minutes > 0
    ? t("jb357.tooMany.minutes", { minutes, seconds })
    : t("jb357.tooMany.seconds", { seconds });
}

/**
 * The countdown line under a form refused for too many tries (JB357, 客户
 * 12-07 事项 10 第 8 点). Nothing once the wait is over.
 */
export function TooManyTriesLine({ secondsLeft, className }: { secondsLeft: number; className?: string }) {
  const t = useTranslations();
  if (secondsLeft <= 0) return null;
  return (
    <p
      role="alert"
      data-too-many-tries
      className={cn(
        "flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm font-medium text-foreground",
        className,
      )}
    >
      <Clock className="size-4 shrink-0 text-warning" />
      <span className="tabular">{tooManyText(t, secondsLeft)}</span>
    </p>
  );
}

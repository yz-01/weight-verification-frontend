"use client";

import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/shared/page-primitives";
import type { TrialState } from "@/interfaces/subscription";

const TONES: Record<TrialState, "positive" | "warning" | "danger" | "neutral" | "info"> = {
  TRIAL: "info",
  TRIAL_ENDED: "warning",
  PAID: "positive",
  STOPPED: "danger",
};

/**
 * 「试用中 (剩 N 天) / 试用已结束 / 正式 / 已停用」 (JB339, 客户 12-03 事项 17):
 * where a company stands with its free trial, on MSE's company and
 * subscription pages. Nothing from a server before JB339.
 */
export function TrialStateBadge({
  state,
  daysLeft,
}: {
  state?: TrialState | null;
  daysLeft?: number | null;
}) {
  const t = useTranslations("jb339.trial.state");
  if (!state) return null;
  return (
    <span data-trial-state={state}>
      <StatusBadge label={t(state, { days: daysLeft ?? 0 })} tone={TONES[state]} />
    </span>
  );
}

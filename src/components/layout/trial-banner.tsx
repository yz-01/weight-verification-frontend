"use client";

import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { CurrentUser } from "@/interfaces/auth";
import { useDateFormat } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** The banner shows in the trial's last week (the server's `days_left`, today counted). */
export const TRIAL_BANNER_DAYS = 7;

/** Whether `user` sees 「试用还有 N 天」: a company admin, in the last 7 days. */
export function showsTrialBanner(user: Pick<CurrentUser, "company_trial"> | null): boolean {
  const trial = user?.company_trial;
  return Boolean(
    trial && trial.is_admin && trial.days_left >= 1 && trial.days_left <= TRIAL_BANNER_DAYS,
  );
}

/**
 * 「试用还有 N 天」 (JB339, Lucas 12-04 「自动停用，然后由我们联系客户收费」): a
 * small line under the top bar for the company's owner and admins in the last
 * week of the free trial, so its end is no surprise. Nobody else sees it.
 */
export function TrialBanner({
  user,
  className,
}: {
  user: Pick<CurrentUser, "company_trial"> | null;
  className?: string;
}) {
  const t = useTranslations("jb339.banner");
  const df = useDateFormat();
  if (!showsTrialBanner(user) || !user?.company_trial) return null;
  const trial = user.company_trial;
  return (
    <div
      role="status"
      data-trial-banner={trial.days_left}
      className={cn(
        "flex items-center gap-2 border-y border-warning/40 bg-warning/10 py-2 text-sm text-foreground",
        className,
      )}
    >
      <CalendarClock className="size-4 shrink-0 text-warning" />
      <span>
        {trial.days_left === 1
          ? t("lastDay", { date: df.date(trial.ends_on) })
          : t("daysLeft", { days: trial.days_left, date: df.date(trial.ends_on) })}
      </span>
    </div>
  );
}

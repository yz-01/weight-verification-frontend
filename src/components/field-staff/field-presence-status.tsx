"use client";

import { LocateFixed, MapPin, MapPinOff, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { useDateFormat } from "@/lib/dates";
import { presenceStatus, watchPresenceStatus } from "@/lib/presence-readings";
import type { PresenceAnswer } from "@/services/field-staff-gps.service";

/**
 * Where the server says this phone is, in plain words (JB376, 客户 12-07 事项 29).
 *
 * 「在工地内（已进场 07:12）」, 「在工地外」, 「正在确认进场（2/3）」, or - when the
 * last reading decided nothing (「定位不确定时，保持原有状态」) - 「定位不准，暂时
 * 保持在场」, with the last reading's accuracy and why it did not count. A
 * report the server refused says so here instead of nothing (事项 4).
 */
export type PresenceLine =
  | { key: "inside"; values: { time: string } }
  | { key: "outside" | "uncertainIn" | "uncertainOut"; values: Record<string, never> }
  | { key: "confirmingEntry" | "confirmingExit"; values: { count: number; needed: number } };

/** The words for one answer, as catalogue keys under `jb376.status`. */
export function presenceLine(answer: PresenceAnswer, time: (value: string) => string): PresenceLine {
  const inside = answer.state === "inside";
  const undecided = answer.last_result === "uncertain" || answer.last_result === "invalid";
  if (undecided) return { key: inside ? "uncertainIn" : "uncertainOut", values: {} };
  const { kind, count } = answer.streak;
  if (inside && kind === "outside" && count > 0) {
    return { key: "confirmingExit", values: { count, needed: answer.needed } };
  }
  if (!inside && kind === "inside" && count > 0) {
    return { key: "confirmingEntry", values: { count, needed: answer.needed } };
  }
  if (inside) return { key: "inside", values: { time: answer.since ? time(answer.since) : "" } };
  return { key: "outside", values: {} };
}

/** The second line: how accurate the last reading was, and why it did not count. */
export function accuracyLine(
  answer: PresenceAnswer,
): { key: "accuracy" | "inaccurate" | "noAccuracy" | "stale" | "clock"; values: { metres: number; cap: number } } | null {
  const metres = answer.last_accuracy_m === null ? NaN : Math.round(Number(answer.last_accuracy_m));
  const values = { metres: Number.isFinite(metres) ? metres : 0, cap: answer.accuracy_cap_m };
  switch (answer.last_problem) {
    case "inaccurate":
      return { key: "inaccurate", values };
    case "no_accuracy":
      return { key: "noAccuracy", values };
    case "stale":
      return { key: "stale", values };
    case "clock":
      return { key: "clock", values };
    default:
      return Number.isFinite(metres) ? { key: "accuracy", values } : null;
  }
}

export function FieldPresenceStatus() {
  const t = useTranslations("jb376.status");
  const df = useDateFormat();
  const { answer, error } = useSyncExternalStore(watchPresenceStatus, presenceStatus, presenceStatus);
  if (!answer && !error) return null;
  if (answer && !answer.project_id && !error) {
    // Walk W2-01: a project with no fence never blocks the phone - one line.
    return (
      <div
        role="status"
        data-testid="field-presence-status"
        className="mx-auto mt-3 flex w-full max-w-2xl items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm leading-5"
      >
        <MapPinOff className="mt-0.5 size-4 shrink-0" />
        <p>{t("noFence")}</p>
      </div>
    );
  }

  const line = answer?.project_id ? presenceLine(answer, df.time) : null;
  const second = answer?.project_id ? accuracyLine(answer) : null;
  const tone = line?.key === "inside" || line?.key === "confirmingExit"
    ? "border-success/30 bg-success/10"
    : line?.key === "uncertainIn" || line?.key === "uncertainOut"
      ? "border-warning/40 bg-warning/10"
      : "border-border bg-muted/40";
  const Icon = !line
    ? TriangleAlert
    : line.key === "inside" || line.key === "confirmingExit"
      ? MapPin
      : line.key === "uncertainIn" || line.key === "uncertainOut"
        ? LocateFixed
        : MapPinOff;

  return (
    <div
      role="status"
      data-testid="field-presence-status"
      className={`mx-auto mt-3 flex w-full max-w-2xl items-start gap-2 rounded-lg border px-3 py-2 text-sm leading-5 ${tone}`}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {line && (
          <p className="font-medium">
            {t(line.key, line.values)}
            {answer?.project_name ? <span className="font-normal text-muted-foreground"> · {answer.project_name}</span> : null}
          </p>
        )}
        {second && <p className="text-xs text-muted-foreground">{t(second.key, second.values)}</p>}
        {error && <p className="text-xs text-destructive">{t("notSent", { reason: error })}</p>}
      </div>
    </div>
  );
}

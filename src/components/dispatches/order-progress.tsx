"use client";

/**
 * 派车进度 + 实时位置 on one order (JB414, 客户 12-14 图10 「派车记录 & 司机到场
 * 状态（实时）」).
 *
 * Six boxes in a row - 已派车 → 司机出发 → 司机到场 → 正在过磅（入磅）→ 出磅 →
 * 已完成交易 - each with its time and who; done ones filled, the current one
 * lit, the rest grey. Beside them a small map with the lorry's latest GPS
 * point, 更新时间 and today's route, asked again every 15 s while the trip
 * runs. Read from `GET /api/order-progress/<id>/get_progress/`; the order's
 * own vertical 时间线 below stays as it was.
 *
 * Both sides see it: the builder already receives this order's route and
 * latest position on the order page (the same samples), so nothing new is
 * shown to anyone. The GPS sample has no speed, so none is shown.
 */

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronRight, Circle, CircleDot, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";

import { LocationMap } from "@/components/shared/location-map";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { ShellPanel } from "@/components/shared/record-detail-shell";
import type { OrderLocation, OrderProgress, OrderStep } from "@/interfaces/jb414";
import { useDateFormat } from "@/lib/dates";
import { MAP_COLORS } from "@/lib/map-palette";
import { trackPaths } from "@/lib/track-paths";
import { cn } from "@/lib/utils";
import { getOrderProgress, orderProgressKey } from "@/services/jb414.service";

/** How often the page asks again while the lorry is on the road. */
export const PROGRESS_POLL_MS = 15_000;

/** Ask again every 15 s only while the trip runs. */
export function progressPollInterval(progress: OrderProgress | undefined): number | false {
  return progress?.location.in_transit ? PROGRESS_POLL_MS : false;
}

export function OrderProgressPanel({ dispatchId }: { dispatchId: string }) {
  const t = useTranslations("jb414");
  const progress = useQuery({
    queryKey: orderProgressKey(dispatchId),
    queryFn: () => getOrderProgress(dispatchId),
    refetchInterval: (query) => progressPollInterval(query.state.data),
  });
  if (!progress.data) {
    return progress.isError ? <QueryFailedNote query={progress} what={t("what.progress")} /> : null;
  }
  return (
    <ShellPanel title={t("progress.title")} data-jb414-progress>
      <OrderProgressView progress={progress.data} />
    </ShellPanel>
  );
}

/** The step bar and the map card (tested on its own). */
export function OrderProgressView({ progress }: { progress: OrderProgress }) {
  const t = useTranslations("jb414");
  return (
    <div className="space-y-4">
      {progress.cancelled ? (
        <p className="text-sm text-destructive" data-jb414-cancelled>
          {t("progress.cancelled")}
        </p>
      ) : null}
      <OrderStepBar steps={progress.steps} />
      <OrderLocationCard location={progress.location} />
    </div>
  );
}

function whoText(
  step: OrderStep,
  t: ReturnType<typeof useTranslations>,
  lorry?: ReturnType<typeof useTranslations>,
) {
  const text = whoWords(step, t);
  // JB426 walk fix (「每一车独立关联车牌、司机…」): which 第N车 on an order with several.
  if (step.trip_no && lorry) {
    const no = lorry("tripNo", { no: step.trip_no });
    return text ? `${no} · ${text}` : no;
  }
  return text;
}

function whoWords(step: OrderStep, t: ReturnType<typeof useTranslations>) {
  if (!step.by) return null;
  switch (step.key) {
    case "DISPATCHED":
      return t("progress.by.DISPATCHED", { name: step.by });
    case "DEPARTED":
    case "ARRIVED":
      return t("progress.by.driver", { name: step.by });
    case "WEIGH_IN":
    case "WEIGH_OUT":
      return t("progress.by.plate", { name: step.by });
    default:
      return t("progress.by.COMPLETED", { name: step.by });
  }
}

export function OrderStepBar({ steps }: { steps: OrderStep[] }) {
  const t = useTranslations("jb414");
  const lorry = useTranslations("jb426");
  const df = useDateFormat();
  return (
    <ol className="flex flex-col gap-2 md:flex-row md:items-stretch md:gap-1" data-jb414-steps>
      {steps.map((step, index) => {
        const done = step.status === "done";
        const current = step.status === "current";
        const who = whoText(step, t, lorry);
        return (
          <li key={step.key} className="flex min-w-0 flex-1 items-stretch gap-1">
            <div
              className={cn(
                "min-w-0 flex-1 rounded-lg border px-2.5 py-2",
                done && "border-success/40 bg-success/10",
                current && "border-primary bg-primary/10 ring-2 ring-primary/30",
                !done && !current && "border-dashed border-panel-border bg-muted/30 text-muted-foreground",
              )}
              data-step={step.key}
              data-status={step.status}
              aria-current={current ? "step" : undefined}
            >
              <p className={cn("flex items-center gap-1 text-sm font-semibold", done && "text-success", current && "text-primary")}>
                {done ? (
                  <CheckCircle2 className="size-4 shrink-0" />
                ) : current ? (
                  <CircleDot className="size-4 shrink-0" />
                ) : (
                  <Circle className="size-4 shrink-0" />
                )}
                <span className="min-w-0">{t(`progress.step.${step.key}`)}</span>
              </p>
              <p className="mt-1 text-xs tabular">
                {step.at
                  ? df.dateTime(step.at)
                  : done
                    ? t("progress.noRecord")
                    : current
                      ? t("progress.now")
                      : t("progress.notYet")}
              </p>
              {/* JB426 re-walk: the lorry and driver words wrap, never cut off. */}
              {who ? <p className="break-words text-xs text-muted-foreground">{who}</p> : null}
              {step.stored_tare ? <p className="text-xs text-muted-foreground">{t("progress.storedTare")}</p> : null}
            </div>
            {index < steps.length - 1 ? (
              <ChevronRight aria-hidden className="hidden size-4 shrink-0 self-center text-muted-foreground md:block" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function OrderLocationCard({ location }: { location: OrderLocation }) {
  const t = useTranslations("jb414");
  const lorry = useTranslations("jb426");
  const df = useDateFormat();
  // JB426 walk fix: every lorry of an order with several on the map, not one.
  const others = (location.lorries ?? []).filter(
    (row) => row.task_id !== location.task_id && row.latest,
  );
  const latest = location.latest;
  const latitude = latest ? Number(latest.latitude) : NaN;
  const longitude = latest ? Number(latest.longitude) : NaN;
  const located = Number.isFinite(latitude) && Number.isFinite(longitude);
  const plate = location.vehicle_plate;

  return (
    <div className="rounded-lg border p-3" data-jb414-location>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          <MapPin className="size-4 text-primary" />
          {t("location.title")}
        </p>
        <p className="text-xs text-muted-foreground">
          {[
            location.trip_no ? lorry("tripNo", { no: location.trip_no }) : "",
            plate ? t("location.plate", { plate }) : "",
            location.driver_name ? t("location.driver", { name: location.driver_name }) : "",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {located && latest ? (
        <div className="space-y-2">
          <LocationMap
            markers={[
              {
                id: "lorry",
                latitude,
                longitude,
                label: plate || location.driver_name || t("location.title"),
                detail: location.driver_name,
                icon: "truck",
              },
              ...others.map((row) => ({
                id: `lorry-${row.task_id}`,
                latitude: Number(row.latest!.latitude),
                longitude: Number(row.latest!.longitude),
                label: [row.trip_no ? lorry("tripNo", { no: row.trip_no }) : "", row.vehicle_plate]
                  .filter(Boolean)
                  .join(" "),
                detail: row.driver_name,
                icon: "truck" as const,
              })),
            ]}
            paths={
              location.route.length > 1
                ? trackPaths({
                    id: "route",
                    points: location.route.map((point) => ({
                      latitude: point.latitude,
                      longitude: point.longitude,
                      occurredAt: point.occurred_at,
                    })),
                    color: MAP_COLORS[1],
                    label: plate,
                    gapLabel: (minutes) => t("location.routeGap", { minutes }),
                  })
                : []
            }
            className="rounded-lg"
            ariaLabel={t("location.map")}
            preserveViewOnDataUpdate
          />
          <p className="text-xs text-muted-foreground" data-jb414-updated>
            {t("location.updatedAt", { time: df.dateTime(latest.occurred_at) })}
            {" · "}
            {location.in_transit ? t("location.live") : t("location.ended")}
            {location.route.length > 1 ? ` · ${t("location.routeToday")}` : ""}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground" data-jb414-no-gps>
          {t("location.noGps")}
        </p>
      )}
      {(location.lorries ?? []).length > 1 ? (
        <div className="mt-3 border-t pt-2" data-lorry-positions="">
          <p className="mb-1 text-xs font-medium text-muted-foreground">{lorry("location.title")}</p>
          <ul className="space-y-1 text-xs">
            {(location.lorries ?? []).map((row) => (
              <li key={row.task_id} className="flex flex-wrap gap-x-2">
                <span className="font-semibold">
                  {row.trip_no ? lorry("tripNo", { no: row.trip_no }) : lorry("trips.noNumber")}
                </span>
                <span className="tabular">{row.vehicle_plate}</span>
                <span>{row.driver_name}</span>
                <span className="text-muted-foreground">
                  {row.latest
                    ? lorry("location.updatedAt", { time: df.dateTime(row.latest.occurred_at) })
                    : lorry("location.noGps")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

"use client";

/**
 * JB413 - the 地磅单 laid out like the client's 图11 (客户 12-14 事项 2
 * 「图2-图11可以参考过磅的地磅单和cctv，ANPR，回收商建筑商双边同步」).
 *
 * Pieces the ticket page (`weigh-ticket.tsx`) places: the step bar
 * ① 入磅（毛重）→ ② 出磅（皮重）→ ③ 交易完成; under each pass its 车头 /
 * 车尾 / 仪表 pictures, 车牌识别（ANPR）with 识别时间 and 置信度, 重量稳定,
 * 仪表编号 / 地磅编号 / 称重模式 / 稳定范围 / 通讯状态 and its own weight curve
 * with the 稳定区间; and the 操作日志. Read-only: every weight still comes
 * from the indicator, and a slot with no picture says so calmly.
 */

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, CircleDot } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import { GRID_PROPS, LINE_PROPS, X_AXIS_PROPS, Y_AXIS_PROPS } from "@/components/charts/chart-theme";
import { LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { PhotoLink } from "@/components/shared/photo-link";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  OperationLogEntry,
  WeighPhotoView,
  WeighTicket,
  WeighTicketCameraPhoto,
  WeighTicketPass,
} from "@/interfaces/weigh-ticket";
import { useDateFormat } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getSessionTrace } from "@/services/weighing.service";

const SLOTS: { view: WeighPhotoView; key: "front" | "rear" | "indicator" }[] = [
  { view: "FRONT", key: "front" },
  { view: "REAR", key: "rear" },
  { view: "INDICATOR", key: "indicator" },
];

/** 「10:23:41」 - the clock part of a precise stamp, in the company's format. */
export function clockOf(df: ReturnType<typeof useDateFormat>, value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  return df.precise(value).slice(df.date(value).length).trim();
}

/** A pass's pictures with their slot; an older answer's plate photos go in 车头. */
export function passPhotos(pass: WeighTicketPass): WeighTicketCameraPhoto[] {
  if (pass.camera_photos) return pass.camera_photos;
  return pass.photos.map((photo) => ({ ...photo, view: "FRONT" as const }));
}

function Picture({ photo, label }: { photo: WeighTicketCameraPhoto; label: string }) {
  const df = useDateFormat();
  if (!photo.url) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
        {label}
      </div>
    );
  }
  return (
    <PhotoLink href={photo.url} label={`${label} ${df.precise(photo.captured_at)}`} image>
      {/* eslint-disable-next-line @next/next/no-img-element -- a camera's signed link, not a static asset */}
      <img
        src={photo.url}
        alt={label}
        loading="lazy"
        className="aspect-video w-full rounded-lg bg-muted object-cover ring-1 ring-panel-border"
      />
    </PhotoLink>
  );
}

/** 车头照片 / 车尾照片 / 仪表照片 (+ 其他照片), each with a calm placeholder. */
export function PassPhotos({ pass }: { pass: WeighTicketPass }) {
  const t = useTranslations();
  const photos = passPhotos(pass);
  const others = photos.filter((photo) => photo.view === "OTHER");
  const uploaded = photos.some((photo) => photo.source === "upload");
  return (
    <div className="space-y-2" data-jb413-photos>
      <div className="grid grid-cols-3 gap-2">
        {SLOTS.map(({ view, key }) => {
          const inSlot = photos.filter((photo) => photo.view === view);
          const label = t(`jb413.photo.${key}`);
          return (
            <div key={view} className="min-w-0 space-y-1" data-jb413-slot={view}>
              <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
              {inSlot.length === 0 ? (
                <div
                  className="flex aspect-video items-center justify-center rounded-lg border border-dashed bg-muted/40 px-1 text-center text-xs text-muted-foreground"
                  data-jb413-empty-slot
                >
                  {view === "FRONT" ? t("jb409.ticket.noPhoto") : t("jb413.photo.none")}
                </div>
              ) : (
                <div className="space-y-1">
                  {inSlot.map((photo) => (
                    <Picture key={photo.id} photo={photo} label={label} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {others.length > 0 && (
        <div className="space-y-1" data-jb413-slot="OTHER">
          <p className="text-xs font-medium text-muted-foreground">{t("jb413.photo.other")}</p>
          <div className="grid grid-cols-3 gap-2">
            {others.map((photo) => (
              <Picture key={photo.id} photo={photo} label={t("jb413.photo.other")} />
            ))}
          </div>
        </div>
      )}
      {uploaded && <p className="text-xs text-muted-foreground">{t("jb409.ticket.uploadedPhoto")}</p>}
    </div>
  );
}

/** 车牌识别（ANPR）: plate, 识别时间, 置信度 - or that there was no camera read. */
export function PassAnpr({ pass }: { pass: WeighTicketPass }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const anpr = pass.anpr;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-jb413-anpr>
      <span className="text-sm font-medium">{t("jb413.anpr.title")}</span>
      {anpr ? (
        <>
          <span className="tabular rounded-md border border-success/40 bg-success/10 px-2 py-0.5 text-base font-semibold text-success">
            {anpr.plate}
          </span>
          <span className="text-xs text-muted-foreground">
            {t("jb413.anpr.readAt")}：{df.precise(anpr.read_at)}
          </span>
          {anpr.confidence !== null && anpr.confidence !== "" && (
            <span className="text-xs text-muted-foreground">
              {t("jb413.anpr.confidence")}：
              {formatter.number(Number(anpr.confidence), { maximumFractionDigits: 0 })}%
            </span>
          )}
        </>
      ) : (
        <span className="text-xs text-muted-foreground">{t("jb413.anpr.none")}</span>
      )}
    </div>
  );
}

/** 仪表编号 · 地磅编号 · 称重模式 · 稳定范围 · 通讯状态 (a cell only when known). */
export function PassFacts({ pass }: { pass: WeighTicketPass }) {
  const t = useTranslations();
  const formatter = useFormatter();
  const facts = pass.facts;
  if (!facts) return null;
  const cells: { key: string; label: string; value: React.ReactNode }[] = [];
  if (facts.instrument_no) cells.push({ key: "instrument", label: t("jb413.facts.instrumentNo"), value: facts.instrument_no });
  cells.push({ key: "scale", label: t("jb413.facts.scaleCode"), value: facts.scale_code });
  if (facts.weighing_mode === "TWO_PASS" || facts.weighing_mode === "STORED_TARE") {
    cells.push({ key: "mode", label: t("jb413.facts.mode"), value: t(`jb413.facts.modeName.${facts.weighing_mode}`) });
  }
  if (facts.stable_range_kg) {
    cells.push({
      key: "range",
      label: t("jb413.facts.stableRange"),
      value: `±${formatter.number(Number(facts.stable_range_kg), { maximumFractionDigits: 3 })} kg`,
    });
  }
  cells.push({
    key: "comm",
    label: t("jb413.facts.communication"),
    value: (
      <span className={facts.communication_ok ? "text-success" : "text-warning"}>
        ● {facts.communication_ok ? t("jb413.facts.ok") : t("jb413.facts.broken")}
      </span>
    ),
  });
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5" data-jb413-facts>
      {cells.map((cell) => (
        <div key={cell.key} className="min-w-0 rounded-md border px-2 py-1.5" data-jb413-fact={cell.key}>
          <dt className="truncate text-xs text-muted-foreground">{cell.label}</dt>
          <dd className="truncate text-sm font-medium">{cell.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 重量稳定 under the big weight (the pass has a settled weight). */
export function StableMark({ pass }: { pass: WeighTicketPass }) {
  const t = useTranslations();
  if (!pass.weight_kg || pass.stored) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-success" data-jb413-stable>
      <CheckCircle2 className="size-3.5" />
      {t("jb413.weight.stable")}
    </span>
  );
}

/** The pass's own weight curve with its 稳定区间 (the same readings as 称重证据). */
export function PassCurve({ sessionId }: { sessionId: string }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const trace = useQuery({
    queryKey: ["weigh-sessions", "trace", sessionId],
    queryFn: () => getSessionTrace(sessionId),
  });
  const points = useMemo(
    () =>
      (trace.data?.readings ?? []).map((reading) => ({
        ts: reading.device_ts,
        weight: Number(reading.weight_kg),
      })),
    [trace.data],
  );
  const from = trace.data?.measurement_from_ts ?? null;
  const to = trace.data?.measurement_to_ts ?? null;
  return (
    <div className="space-y-1" data-jb413-curve>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">{t("jb413.curve.title")}</p>
        <p className="text-xs text-muted-foreground">{t("jb413.curve.unit")}</p>
      </div>
      {trace.isError ? (
        <LoadFailed onRetry={() => void trace.refetch()} />
      ) : trace.isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : points.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("jb413.curve.none")}</p>
      ) : (
        <div className="h-40 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid {...GRID_PROPS} />
              <XAxis
                {...X_AXIS_PROPS}
                dataKey="ts"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(value: number) => clockOf(df, value)}
                minTickGap={24}
              />
              <YAxis
                {...Y_AXIS_PROPS}
                tickFormatter={(value: number) => formatter.number(value, { maximumFractionDigits: 0 })}
                width={52}
              />
              {from !== null && to !== null && (
                <ReferenceArea
                  x1={from}
                  x2={to}
                  fill="var(--viz-1)"
                  fillOpacity={0.1}
                  label={{ value: t("jb413.curve.stableZone"), position: "insideTop", fontSize: 11 }}
                />
              )}
              <Line
                {...LINE_PROPS}
                dataKey="weight"
                isAnimationActive={false}
                stroke="var(--viz-1)"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

/** Everything 图11 shows under one pass, after its weight and time. */
export function PassDetail({ pass }: { pass: WeighTicketPass }) {
  return (
    <div className="space-y-3" data-jb413-pass>
      <PassPhotos pass={pass} />
      <PassAnpr pass={pass} />
      <PassFacts pass={pass} />
      {pass.session_id && <PassCurve sessionId={pass.session_id} />}
    </div>
  );
}

type StepState = "done" | "current" | "todo";

/** ① 入磅（毛重）→ ② 出磅（皮重）→ ③ 交易完成, each with its time. */
export function ticketSteps(ticket: WeighTicket): { key: "gross" | "tare" | "done"; state: StepState; at: string | null; stored?: boolean }[] {
  const grossDone = Boolean(ticket.gross_pass.weight_kg);
  const tare = ticket.tare_pass;
  const tareDone = Boolean(tare?.weight_kg);
  const outbound = ticket.purpose === "OUTBOUND";
  const platformLoad = Boolean(ticket.order) && !outbound;
  let doneAt: string | null = null;
  let finished = false;
  if (ticket.ticket_status !== "VOIDED") {
    if (platformLoad) {
      if (ticket.settlement?.state === "LOCKED") {
        finished = true;
        doneAt = ticket.settlement.locked_at ?? null;
      } else if (ticket.settlement_waived) {
        finished = true;
        doneAt = ticket.settlement_waived.at;
      }
    } else if (ticket.ticket_status === "CONFIRMED") {
      finished = true;
      doneAt = ticket.confirmed_at ?? null;
    }
  }
  const states: StepState[] = [grossDone, grossDone && tareDone, finished].map((done) => (done ? "done" : "todo"));
  const firstOpen = states.indexOf("todo");
  if (firstOpen >= 0 && ticket.ticket_status !== "VOIDED") states[firstOpen] = "current";
  return [
    { key: "gross", state: states[0], at: ticket.gross_pass.weighed_at },
    { key: "tare", state: states[1], at: tare?.stored ? null : (tare?.weighed_at ?? null), stored: Boolean(tare?.stored) },
    { key: "done", state: states[2], at: doneAt },
  ];
}

export function TicketSteps({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const df = useDateFormat();
  const steps = ticketSteps(ticket);
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 px-6 pb-4" data-jb413-steps>
      {steps.map((step, index) => {
        const Icon = step.state === "done" ? CheckCircle2 : step.state === "current" ? CircleDot : Circle;
        return (
          <li key={step.key} className="flex items-center gap-2" data-jb413-step={step.key} data-state={step.state}>
            {index > 0 && <span aria-hidden className="hidden h-px w-8 bg-border sm:block" />}
            <Icon
              className={cn(
                "size-5 shrink-0",
                step.state === "done" ? "text-success" : step.state === "current" ? "text-primary" : "text-muted-foreground",
              )}
            />
            <div className="leading-tight">
              <p className={cn("text-sm", step.state === "todo" ? "text-muted-foreground" : "font-medium")}>
                {index + 1}. {t(`jb413.steps.${step.key}`)}
              </p>
              <p className="text-xs text-muted-foreground">
                {step.state === "done"
                  ? step.stored
                    ? t("jb413.steps.storedTare")
                    : step.at
                      ? df.dateTime(step.at)
                      : t("jb413.steps.done")
                  : step.state === "current"
                    ? t("jb413.steps.now")
                    : t("jb413.steps.todo")}
              </p>
            </div>
          </li>
        );
      })}
      {ticket.ticket_status === "VOIDED" && (
        <li className="ml-2">
          <StatusBadge label={t("jb413.steps.voided")} tone="danger" />
        </li>
      )}
    </ol>
  );
}

function logLine(entry: OperationLogEntry, t: ReturnType<typeof useTranslations>, formatter: ReturnType<typeof useFormatter>) {
  const lines: string[] = [];
  if (entry.weight_kg) {
    lines.push(t("jb413.log.weight", { weight: formatter.number(Number(entry.weight_kg), { maximumFractionDigits: 0 }) }));
  }
  if (entry.amount) {
    lines.push(
      t("jb413.log.amount", {
        amount: `${entry.currency ?? ""} ${formatter.number(Number(entry.amount), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim(),
      }),
    );
  }
  if (entry.reason) lines.push(t("jb413.log.reason", { reason: entry.reason }));
  return lines;
}

/** 操作日志: time · what happened · who, oldest first. */
export function OperationLog({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const entries = ticket.operation_log ?? [];
  return (
    <section className="surface-panel rounded-xl px-6 py-4" data-jb413-log>
      <h3 className="panel-title mb-2">{t("jb413.log.title")}</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("jb413.log.empty")}</p>
      ) : (
        <ol className="space-y-3 border-l pl-4">
          {entries.map((entry, index) => {
            const weighbridge = entry.kind === "GROSS_WEIGHED" || entry.kind === "TARE_WEIGHED" || entry.kind === "NET_DONE";
            // JB431 (客户 12-17 事项 6): confirmed by the system, not by a person.
            const auto = entry.kind === "CONFIRMED" && Boolean(entry.auto ?? (!entry.who && ticket.auto_confirmed));
            const who = auto
              ? t("jb431.ticket.auto")
              : entry.who || (weighbridge ? t("jb413.log.byWeighbridge") : "");
            return (
              <li key={`${entry.kind}-${entry.at}-${index}`} className="relative" data-jb413-log-entry={entry.kind}>
                <span aria-hidden className="absolute -left-5 top-1.5 size-2.5 rounded-full bg-primary" />
                <p className="text-xs text-muted-foreground tabular">{df.precise(entry.at)}</p>
                <p className="text-sm font-medium">
                  {auto
                    ? t("jb431.ticket.autoLog")
                    : t(`jb413.log.kind.${entry.kind}`, { no: entry.reweigh_of_no ?? "" })}
                </p>
                {logLine(entry, t, formatter).map((line) => (
                  <p key={line} className="text-xs text-muted-foreground">
                    {line}
                  </p>
                ))}
                {who && <p className="text-xs text-muted-foreground">{t("jb413.log.who", { name: who })}</p>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

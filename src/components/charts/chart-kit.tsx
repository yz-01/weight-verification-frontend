"use client";

import { ChartNoAxesColumn } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useId, useSyncExternalStore, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/* ---- motion ------------------------------------------------------------- */

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCED);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}

/** True when the reader's device asks for less motion: charts then draw at once. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(REDUCED).matches : false),
    () => false,
  );
}

/* ---- numbers ------------------------------------------------------------ */

/**
 * Number helpers in the reader's language: `full` with thousand separators,
 * `axis` compact once the axis reaches 10,000 (12K / 1.2万), whole otherwise.
 */
export function useChartNumber(max = 0) {
  const format = useFormatter();
  const full = useCallback(
    (value: unknown, digits = 2) => {
      const number = Number(value);
      if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return "—";
      return format.number(number, { maximumFractionDigits: digits });
    },
    [format],
  );
  const axis = useCallback(
    (value: unknown) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return "";
      if (max >= 10_000) return format.number(number, { notation: "compact", maximumFractionDigits: 1 });
      return format.number(number, { maximumFractionDigits: 2 });
    },
    [format, max],
  );
  return { full, axis };
}

/* ---- tooltip ------------------------------------------------------------ */

type TooltipItem = {
  name?: unknown;
  value?: unknown;
  color?: string;
  fill?: string;
  stroke?: string;
  dataKey?: unknown;
  payload?: Record<string, unknown> & { fill?: string };
  hide?: boolean;
};

export type ChartTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipItem>;
  label?: unknown;
  /** Shown after each value (t, kg, RM …), unless `valueFormatter` is given. */
  unit?: string;
  valueFormatter?: (value: unknown, item: TooltipItem) => ReactNode;
  nameFormatter?: (name: unknown, item: TooltipItem) => ReactNode;
  labelFormatter?: (label: unknown, items: ReadonlyArray<TooltipItem>) => ReactNode;
  /** `line` keys for line/area charts, `square` for bars and slices. */
  indicator?: "line" | "square";
  hideLabel?: boolean;
};

/**
 * The hover card: frosted, rounded, every series at that point, the value
 * strong and the name soft. Pass as `<Tooltip content={<ChartTooltip />} />`.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  unit,
  valueFormatter,
  nameFormatter,
  labelFormatter,
  indicator = "line",
  hideLabel = false,
}: ChartTooltipProps) {
  const { full } = useChartNumber();
  const items = (payload ?? []).filter((item) => !item.hide);
  if (!active || items.length === 0) return null;
  const heading = labelFormatter ? labelFormatter(label, items) : (label as ReactNode);
  return (
    <div
      className="min-w-36 rounded-xl border border-border bg-[var(--viz-tooltip)] px-3 py-2 text-xs shadow-lg backdrop-blur-md"
      data-slot="chart-tooltip"
    >
      {!hideLabel && heading !== undefined && heading !== null && heading !== "" ? (
        <p className="mb-1 font-medium text-muted-foreground">{heading}</p>
      ) : null}
      <ul className="space-y-1">
        {items.map((item, index) => {
          const color = item.color || item.payload?.fill || item.fill || item.stroke || "var(--viz-1)";
          const value = valueFormatter
            ? valueFormatter(item.value, item)
            : `${full(item.value)}${unit ? ` ${unit}` : ""}`;
          const name = nameFormatter ? nameFormatter(item.name, item) : (item.name as ReactNode);
          return (
            <li key={`${String(item.dataKey ?? item.name)}-${index}`} className="flex items-center gap-2">
              <span
                aria-hidden
                className={cn("shrink-0", indicator === "line" ? "h-0.5 w-3 rounded-full" : "size-2.5 rounded-sm")}
                style={{ background: color }}
              />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{name}</span>
              <span className="ml-3 font-semibold tabular-nums text-foreground">{value}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---- legend ------------------------------------------------------------- */

type LegendItem = { value?: unknown; color?: string; dataKey?: unknown; inactive?: boolean };

export type ChartLegendProps = {
  payload?: ReadonlyArray<LegendItem>;
  /** `line` keys for line/area charts, `square` for bars. */
  indicator?: "line" | "square";
};

/**
 * The series names above the plot: a colour key beside each word, wrapping
 * onto a second row on a narrow screen. Pass as
 * `<Legend verticalAlign="top" align="left" content={<ChartLegend />} />`.
 */
export function ChartLegend({ payload, indicator = "line" }: ChartLegendProps) {
  if (!payload || payload.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-3 text-xs text-muted-foreground" data-slot="chart-legend">
      {payload.map((item, index) => (
        <li key={`${String(item.dataKey ?? item.value)}-${index}`} className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn("shrink-0", indicator === "line" ? "h-1 w-3.5 rounded-full" : "size-2.5 rounded-sm")}
            style={{ background: item.color }}
          />
          <span>{item.value as ReactNode}</span>
        </li>
      ))}
    </ul>
  );
}

/** The same legend, for a chart drawn without Recharts (or outside it). */
export function ChartKeyList({
  items,
  indicator = "square",
  className,
}: {
  items: ReadonlyArray<{ key: string; label: ReactNode; color: string }>;
  indicator?: "line" | "square";
  className?: string;
}) {
  return (
    <ChartLegendList className={className}>
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-2">
          <span
            aria-hidden
            className={cn("shrink-0", indicator === "line" ? "h-1 w-3.5 rounded-full" : "size-2.5 rounded-sm")}
            style={{ background: item.color }}
          />
          <span>{item.label}</span>
        </li>
      ))}
    </ChartLegendList>
  );
}

function ChartLegendList({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground", className)} data-slot="chart-legend">
      {children}
    </ul>
  );
}

/* ---- empty -------------------------------------------------------------- */

/**
 * In place of a chart whose every value is zero or missing: a calm line
 * instead of an empty box with a flat line on the floor.
 */
export function ChartEmpty({ message, className }: { message?: ReactNode; className?: string }) {
  const t = useTranslations("charts");
  return (
    <div
      className={cn(
        "flex h-full min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border/70 text-center text-sm text-muted-foreground",
        className,
      )}
      data-slot="chart-empty"
    >
      <ChartNoAxesColumn className="size-6 opacity-50" aria-hidden />
      <p>{message ?? t("empty")}</p>
    </div>
  );
}

/* ---- gradients ---------------------------------------------------------- */

/** A per-chart id prefix that is safe inside `url(#…)`. */
export function useGradientId(prefix = "viz"): string {
  const id = useId();
  return `${prefix}-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * Vertical gradient washes for area fills, one per colour: the series hue at
 * `opacity` along the line, fading to nothing at the baseline. Place inside
 * the chart and fill an Area with `url(#${id}-${index})`.
 */
export function SeriesGradients({
  id,
  colors,
  opacity = 0.22,
}: {
  id: string;
  colors: ReadonlyArray<string>;
  opacity?: number;
}) {
  return (
    <defs>
      {colors.map((color, index) => (
        <linearGradient key={`${color}-${index}`} id={`${id}-${index}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={opacity} />
          <stop offset="95%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      ))}
    </defs>
  );
}

"use client";

import type { ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  ANIMATION,
  BAR_CURSOR,
  CHART_MARGIN,
  COLUMN_RADIUS,
  GRID_PROPS,
  LINE_CURSOR,
  LINE_PROPS,
  MAX_BAR_SIZE,
  SERIES,
  X_AXIS_PROPS,
  Y_AXIS_PROPS,
  activeDot,
  allZero,
  largest,
} from "@/components/charts/chart-theme";
import {
  ChartEmpty,
  ChartLegend,
  ChartTooltip,
  SeriesGradients,
  useChartNumber,
  useGradientId,
  useReducedMotion,
} from "@/components/charts/chart-kit";

export type KitSeries = {
  /** The field in each row. */
  key: string;
  /** The words in the legend and the tooltip. */
  name: string;
  /** A theme colour; defaults to the next series slot. */
  color?: string;
};

type Row = Record<string, unknown>;

type CommonProps = {
  rows: ReadonlyArray<Row>;
  xKey: string;
  series: ReadonlyArray<KitSeries>;
  /** After each tooltip value (t, kg, RM …). */
  unit?: string;
  valueFormatter?: (value: unknown) => ReactNode;
  /** Extra space between x labels, for long day-by-day axes. */
  minTickGap?: number;
  /** Words when every value is zero; defaults to 「这段时间还没有数据」. */
  emptyMessage?: ReactNode;
};

function colorsOf(series: ReadonlyArray<KitSeries>) {
  return series.map((item, index) => item.color ?? SERIES[index % SERIES.length]);
}

/**
 * Change over time: one or more smooth lines, each with a soft wash under
 * it, a legend above when there is more than one, a crosshair and a frosted
 * tooltip. Fills its parent's height. All zero → a calm empty note.
 */
export function TrendChart({
  rows,
  xKey,
  series,
  unit,
  valueFormatter,
  minTickGap,
  emptyMessage,
}: CommonProps) {
  const reduced = useReducedMotion();
  const gradient = useGradientId("trend");
  const keys = series.map((item) => item.key);
  const { axis } = useChartNumber(largest(rows, keys));
  if (allZero(rows, keys)) return <ChartEmpty message={emptyMessage} />;
  const colors = colorsOf(series);
  // Many lines over each other: a lighter wash so the fills never muddy.
  const wash = series.length > 2 ? 0.1 : 0.22;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={rows as Row[]} margin={CHART_MARGIN}>
        <SeriesGradients id={gradient} colors={colors} opacity={wash} />
        <CartesianGrid {...GRID_PROPS} />
        <XAxis dataKey={xKey} {...X_AXIS_PROPS} minTickGap={minTickGap ?? X_AXIS_PROPS.minTickGap} />
        <YAxis {...Y_AXIS_PROPS} tickFormatter={axis} />
        <Tooltip
          cursor={LINE_CURSOR}
          content={<ChartTooltip unit={unit} valueFormatter={valueFormatter} indicator="line" />}
        />
        {series.length > 1 ? (
          <Legend verticalAlign="top" align="left" content={<ChartLegend indicator="line" />} />
        ) : null}
        {series.map((item, index) => (
          <Area
            key={item.key}
            {...LINE_PROPS}
            dataKey={item.key}
            name={item.name}
            stroke={colors[index]}
            fill={`url(#${gradient}-${index})`}
            activeDot={activeDot(colors[index])}
            isAnimationActive={!reduced}
            {...ANIMATION}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

/**
 * Amounts side by side: rounded column tops on a single baseline, a soft
 * hover band and the frosted tooltip. Fills its parent's height.
 */
export function ColumnChart({
  rows,
  xKey,
  series,
  unit,
  valueFormatter,
  minTickGap,
  emptyMessage,
}: CommonProps) {
  const reduced = useReducedMotion();
  const keys = series.map((item) => item.key);
  const { axis } = useChartNumber(largest(rows, keys));
  if (allZero(rows, keys)) return <ChartEmpty message={emptyMessage} />;
  const colors = colorsOf(series);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={rows as Row[]} margin={CHART_MARGIN} barCategoryGap="28%" barGap={2}>
        <CartesianGrid {...GRID_PROPS} />
        <XAxis dataKey={xKey} {...X_AXIS_PROPS} minTickGap={minTickGap ?? X_AXIS_PROPS.minTickGap} />
        <YAxis {...Y_AXIS_PROPS} tickFormatter={axis} />
        <Tooltip
          cursor={BAR_CURSOR}
          content={<ChartTooltip unit={unit} valueFormatter={valueFormatter} indicator="square" />}
        />
        {series.length > 1 ? (
          <Legend verticalAlign="top" align="left" content={<ChartLegend indicator="square" />} />
        ) : null}
        {series.map((item, index) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            name={item.name}
            fill={colors[index]}
            radius={COLUMN_RADIUS}
            maxBarSize={MAX_BAR_SIZE}
            activeBar={{ fillOpacity: 0.85 }}
            isAnimationActive={!reduced}
            {...ANIMATION}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

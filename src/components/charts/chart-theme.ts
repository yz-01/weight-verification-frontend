/**
 * One look for every chart in the system (JB415, Lucas 12-14: 「整个系统的所有
 * graphs图…审美要在线」). Presets only: each chart keeps its own data, series
 * and words, and spreads these onto its Recharts parts.
 *
 * Colours are theme variables from `globals.css`, so light and dark each get
 * their own validated step:
 *   --viz-1..6   series colours in a fixed order (cyan, amber, blue, green,
 *                violet, pink) - a chart takes them from slot 1 up, never cycled
 *   --viz-grid   the faint solid gridline
 *   --viz-cursor the hover band behind a bar
 */

export const SERIES = [
  "var(--viz-1)",
  "var(--viz-2)",
  "var(--viz-3)",
  "var(--viz-4)",
  "var(--viz-5)",
  "var(--viz-6)",
] as const;

/** Smooth, but never above or below the points it passes through. */
export const CURVE = "monotoneX" as const;

/** Room round the plot so no tick or dot is cut at the edge. */
export const CHART_MARGIN = { top: 12, right: 16, bottom: 4, left: 4 } as const;

export const AXIS_TICK = {
  fontSize: 11,
  fill: "var(--muted-foreground)",
  fontVariantNumeric: "tabular-nums",
} as const;

/** Very faint solid horizontals only. */
export const GRID_PROPS = {
  vertical: false,
  stroke: "var(--viz-grid)",
  strokeDasharray: undefined,
} as const;

/** The category / time axis: no line, no ticks, soft words. */
export const X_AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: AXIS_TICK,
  tickMargin: 10,
  minTickGap: 16,
  interval: "preserveStartEnd",
} as const;

/** The value axis: no line, about five clean ticks, sized to its numbers. */
export const Y_AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: AXIS_TICK,
  tickMargin: 6,
  tickCount: 5,
  width: "auto",
} as const;

/** The value axis of a horizontal bar chart (names down the side). */
export const CATEGORY_Y_AXIS_PROPS = {
  tickLine: false,
  axisLine: false,
  tick: { fontSize: 11, fill: "var(--muted-foreground)" },
  tickMargin: 8,
} as const;

/** The crosshair on line and area charts. */
export const LINE_CURSOR = {
  stroke: "var(--muted-foreground)",
  strokeOpacity: 0.35,
  strokeWidth: 1,
} as const;

/** The soft band behind a hovered bar. */
export const BAR_CURSOR = { fill: "var(--viz-cursor)", radius: 6 } as const;

/** A line: 2px, round ends and joins. */
export const LINE_PROPS = {
  type: CURVE,
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  dot: false,
} as const;

/** The dot that shows where the pointer is, ringed in the card colour. */
export function activeDot(color: string) {
  return { r: 4.5, fill: color, stroke: "var(--card)", strokeWidth: 2 };
}

/** Column ends: 4px round at the top, square on the baseline, never fat. */
export const COLUMN_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
export const BAR_RADIUS: [number, number, number, number] = [0, 4, 4, 0];
export const MAX_BAR_SIZE = 24;

/** Entrance animation: short and calm; off when the reader asks for less motion. */
export const ANIMATION = { animationDuration: 700, animationEasing: "ease-out" } as const;

/** Every value in the rows is missing or zero: nothing to draw yet. */
export function allZero(
  rows: ReadonlyArray<Record<string, unknown>> | undefined | null,
  keys: ReadonlyArray<string>,
): boolean {
  if (!rows || rows.length === 0) return true;
  return rows.every((row) =>
    keys.every((key) => {
      const value = Number(row[key] ?? 0);
      return !Number.isFinite(value) || value === 0;
    }),
  );
}

/** Largest absolute value in the rows, for choosing compact axis numbers. */
export function largest(
  rows: ReadonlyArray<Record<string, unknown>> | undefined | null,
  keys: ReadonlyArray<string>,
): number {
  let max = 0;
  for (const row of rows ?? []) {
    for (const key of keys) {
      const value = Math.abs(Number(row[key] ?? 0));
      if (Number.isFinite(value) && value > max) max = value;
    }
  }
  return max;
}

/**
 * Where each slice of a ring starts and how long it is, on a circle of
 * `circumference`, with a small gap of the card colour between slices (no
 * gap when only one slice has a value, so a single slice is a whole ring).
 */
export function ringSegments(
  values: ReadonlyArray<number>,
  circumference: number,
  gap = 1.6,
): Array<{ length: number; offset: number }> {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  const filled = values.filter((value) => value > 0).length;
  const space = filled > 1 ? gap : 0;
  let start = 0;
  return values.map((value) => {
    const share = total > 0 ? Math.max(0, value) / total : 0;
    const full = share * circumference;
    const length = full > 0 ? Math.max(full - space, Math.min(full, 0.5)) : 0;
    const segment = { length, offset: -(start + (full > 0 ? space / 2 : 0)) };
    start += full;
    return segment;
  });
}

/** An SVG line path ("M x,y L x,y …") closed down to the baseline, for an area wash. */
export function areaUnder(path: string, baseline: number): string {
  const points = [...path.matchAll(/[ML]\s*(-?[\d.]+),(-?[\d.]+)/g)];
  if (points.length < 2) return "";
  const first = points[0][1];
  const last = points[points.length - 1][1];
  return `${path} L${last},${baseline} L${first},${baseline} Z`;
}

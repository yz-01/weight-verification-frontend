/**
 * 允许偏差 (JB349 / JB350, 客户 12-07 事项 2、3): 「现场实际收货数量，尤其是混凝土，不一定与
 * 批准数量完全一致，允许正负3%至5%的数量偏差」「保留实际收货数量及超量、不足的差额，不修改
 * 原始数据」「具体允许偏差比例可按材料类别设定为3%至5%」.
 *
 * The server decides (`material_request_receipts.bounds` / `execution_lines`):
 * each MR line carries its `tolerance_percent`, bounds, the signed
 * `difference` and whether it is `line_complete` / `over_tolerance`. Here only
 * which words go beside 「已收 x / 批准 y」:
 *
 * - 「不足 1.500（在允许偏差 5% 内）」 - short, received in full;
 * - 「超量 1.000（在允许偏差内）」 - over, within the tolerance;
 * - 「超量 1.000（超出允许偏差）」 - over the tolerance (still complete: nothing
 *   is left to receive), said as a warning;
 * - 「还差 1.000」 - not received in full yet.
 *
 * Plain functions, no React, so vitest holds them.
 */

/** The choices 分类管理 offers (the server takes 3.0-5.0, one decimal). */
export const TOLERANCE_CHOICES = ["3.0", "4.0", "5.0"] as const;
/** Every material starts here (the client's 混凝土 28.500 / 30.000 is exactly -5 %). */
export const DEFAULT_TOLERANCE = "5.0";

export type DifferenceKind = "short" | "overWithin" | "overBeyond" | "stillToCome";

export interface ToleranceLine {
  difference?: string;
  line_complete?: boolean;
  over_tolerance?: boolean;
  tolerance_percent?: string;
}

/**
 * Which words a line takes, or `null` - received exactly what was approved,
 * or a server from before JB349 that sends no difference (the caller keeps
 * its older words then).
 */
export function differenceKind(line: ToleranceLine): DifferenceKind | null {
  if (line.difference === undefined || line.line_complete === undefined) return null;
  const value = Number(line.difference);
  if (!Number.isFinite(value) || value === 0) return null;
  if (!line.line_complete) return "stillToCome";
  if (value < 0) return "short";
  return line.over_tolerance ? "overBeyond" : "overWithin";
}

/** The difference without its sign, as the server wrote it (three decimals). */
export function differenceQuantity(line: ToleranceLine): string {
  return String(line.difference ?? "").replace(/^-/, "");
}

/** 「5」 for 5.0, 「4.5」 for 4.5 - as the setting reads. */
export function percentText(value: string | number | null | undefined): string {
  const number = Number(value ?? DEFAULT_TOLERANCE);
  if (!Number.isFinite(number)) return percentText(DEFAULT_TOLERANCE);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

/** The words for one line, given the `jb349` translator. */
export function differenceWords(
  line: ToleranceLine,
  t: (key: DifferenceKind, values: { quantity: string; percent: string }) => string,
): { kind: DifferenceKind; text: string } | null {
  const kind = differenceKind(line);
  if (!kind) return null;
  return { kind, text: t(kind, { quantity: differenceQuantity(line), percent: percentText(line.tolerance_percent) }) };
}

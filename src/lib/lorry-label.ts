/**
 * 「第2车 · WXX 1234」 beside an order number (JB432, 客户 12-17 事项 9): which
 * lorry of an order with several a settlement or a 扣杂 is of. Empty for a
 * one-lorry order, which has nothing to tell apart.
 */
export function lorryLabel(
  t: (key: string, values?: Record<string, string | number>) => string,
  row: { trip_no?: number | null; vehicle_plate?: string | null; task?: string | null },
): string {
  if (!row.trip_no || row.task === null) return "";
  return [t("jb426.tripNo", { no: row.trip_no }), row.vehicle_plate].filter(Boolean).join(" · ");
}

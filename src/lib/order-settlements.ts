import type { WasteCollectionTask, WasteSettlementSummary } from "@/interfaces/waste-outgoing";

/**
 * An order's settlements (JB432, 客户 12-17 事项 9 「每辆车独立生成地磅单及账单，
 * 关联原有订单编号即可」): one per lorry on an order with several, by 第N车; the
 * one settlement of a one-lorry order as before.
 */
export function orderSettlements(order: {
  settlement?: WasteSettlementSummary | null;
  settlements?: WasteSettlementSummary[] | null;
}): WasteSettlementSummary[] {
  const rows = order.settlements?.length
    ? [...order.settlements]
    : order.settlement
      ? [order.settlement]
      : [];
  return rows.sort((a, b) => (a.trip_no ?? 0) - (b.trip_no ?? 0));
}

/** The lorries still on the order (a cancelled or failed trip is not). */
export function countedLorries(tasks: WasteCollectionTask[] | null | undefined): WasteCollectionTask[] {
  return (tasks ?? [])
    .filter((task) => !["CANCELLED", "FAILED"].includes(task.state))
    .sort((a, b) => (a.trip_no ?? 0) - (b.trip_no ?? 0));
}

/**
 * The lorries with no settlement yet. A settlement that names no lorry was
 * issued before JB432 for the whole order, so nothing is left to settle.
 */
export function unsettledLorries(
  tasks: WasteCollectionTask[] | null | undefined,
  settlements: WasteSettlementSummary[],
): WasteCollectionTask[] {
  const issued = settlements.filter((row) => row.id);
  if (issued.some((row) => !row.trip_no)) return [];
  const billed = new Set(issued.map((row) => row.trip_no));
  return countedLorries(tasks).filter((task) => !billed.has(task.trip_no));
}

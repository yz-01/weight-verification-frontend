/**
 * JB404 (客户 12-12 事项 7): 「取消付款金额超过未付金额的拦截机制。无论客户实际
 * 支付多少，系统只负责如实记录付款金额、付款凭证及实际差额」.
 *
 * A settlement's 差额 from its total and what was paid: 已付清 when equal,
 * 未付 RM X when less was paid, 多付 RM X when more - always a positive
 * number, never a negative 未付. Worked in cents so 0.1 + 0.2 stays exact.
 */
export type SettlementBalanceKind = "PAID_IN_FULL" | "UNPAID" | "OVERPAID";

export interface SettlementBalance {
  kind: SettlementBalanceKind;
  /** Always positive, two decimals ("0.00" when paid in full). */
  amount: string;
}

function cents(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) : null;
}

export function settlementBalance(
  total: string | number | null | undefined,
  paid: string | number | null | undefined,
): SettlementBalance | null {
  const owed = cents(total);
  if (owed === null) return null;
  const left = owed - (cents(paid) ?? 0);
  if (left === 0) return { kind: "PAID_IN_FULL", amount: "0.00" };
  return {
    kind: left > 0 ? "UNPAID" : "OVERPAID",
    amount: (Math.abs(left) / 100).toFixed(2),
  };
}

const BALANCE_KEY: Record<SettlementBalanceKind, string> = {
  PAID_IN_FULL: "jb404.balance.paidInFull",
  UNPAID: "jb404.balance.unpaid",
  OVERPAID: "jb404.balance.overpaid",
};

/** The 差额 in words: 「已付清」 / 「未付 MYR 12.00」 / 「多付 MYR 3.50」. */
export function balanceText(
  t: (key: string, values?: Record<string, string | number>) => string,
  total: string | number | null | undefined,
  paid: string | number | null | undefined,
  currency: string | null | undefined,
): string | null {
  const balance = settlementBalance(total, paid);
  if (!balance) return null;
  return t(BALANCE_KEY[balance.kind], {
    currency: currency || "MYR",
    amount: balance.amount,
  });
}

/** 已付款 when paid ≥ total (an overpayment is paid too), never 部分付款. */
export function paymentStatus(
  total: string | number | null | undefined,
  paid: string | number | null | undefined,
): "PAID" | "PARTIAL" | "UNPAID" {
  const owed = cents(total) ?? 0;
  const given = cents(paid) ?? 0;
  if (given <= 0) return "UNPAID";
  return owed > 0 && given >= owed ? "PAID" : "PARTIAL";
}

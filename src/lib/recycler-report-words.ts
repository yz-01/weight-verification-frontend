/**
 * The words of a recycler 交易报表 row (JB365 walk 12-07 W1-05: 「METAL」
 * 「WEIGHED」 on a Chinese screen). Each report's columns carry codes from a
 * different vocabulary; this says, per report, where in the catalogue each
 * column's words live. Looked up in the root catalogue, in order; a code with
 * no words anywhere is shown as it is (never expected - the test walks them).
 */

import type { RecyclerReportType } from "@/interfaces/recycler-report";

type Column = "category" | "party" | "status";

export const REPORT_VOCABULARY: Record<RecyclerReportType, Partial<Record<Column, string[]>>> = {
  orders: { category: ["dispatches.wasteType"], status: ["dispatches.state"] },
  weights: { category: ["dispatches.wasteType"], status: ["recyclerReports.source"] },
  sources: { category: ["recyclerReports.source"], party: ["dispatches.wasteType"], status: ["jb365.report.status"] },
  commission: { category: ["billing.kind"], status: ["billing.state"] },
  weighing: { category: ["weighing.direction"], status: ["weighing.ticketStatus"] },
  inventory: { category: ["dispatches.wasteType"], party: ["recyclerReports.source"], status: ["recyclerBusiness.movementKind"] },
  outbound: { category: ["dispatches.wasteType"], status: ["recyclerBusiness.outboundState"] },
  customers: { category: ["jb365.report.customerType"], status: ["jb365.report.status"] },
  fleet: { status: ["tasks.state"] },
  exceptions: {
    category: ["jb365.report.exception"],
    status: ["adminCwe.anomaly", "weighing.ticketStatus", "deductions.state", "recyclerReports.source", "jb365.report.status"],
  },
};

type Translator = { (key: string): string; has(key: string): boolean };

export function reportWord(t: Translator, report: RecyclerReportType, column: Column, value: string): string {
  if (!value) return value;
  for (const namespace of REPORT_VOCABULARY[report]?.[column] ?? []) {
    const key = `${namespace}.${value}`;
    if (t.has(key)) return t(key);
  }
  return value;
}

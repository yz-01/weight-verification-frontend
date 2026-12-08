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

/** Every word of one column's codes for this report, first namespace winning (W1-20). */
export function reportValueWords(
  t: Translator & { raw(key: string): unknown },
  report: RecyclerReportType,
  column: Column,
): Record<string, string> {
  const words: Record<string, string> = {};
  for (const namespace of [...(REPORT_VOCABULARY[report]?.[column] ?? [])].reverse()) {
    if (!t.has(namespace)) continue;
    const block = t.raw(namespace);
    if (!block || typeof block !== "object") continue;
    for (const [code, word] of Object.entries(block as Record<string, unknown>)) {
      if (typeof word === "string") words[code] = word;
    }
  }
  return words;
}

const EXPORT_COLUMNS = ["reference", "date", "category", "party", "status", "quantity", "detail"] as const;
const INFO_KEYS = [
  "sheet", "field", "value", "company", "systemNo", "report", "period", "filters", "generatedAt", "generatedBy", "none", "empty",
] as const;

/**
 * The words the 交易报表 file is written in (W1-20, walk 12-07: the Excel was
 * all English for a Chinese reader): the report's name, the screen's column
 * headings, the words of the codes in each column and the information sheet's
 * labels. `t` is the root translator.
 */
export function reportExportWords(
  t: Translator & { raw(key: string): unknown },
  report: RecyclerReportType,
  filtersText: string,
) {
  return {
    title: t(`recyclerReports.type.${report}`),
    filters_text: filtersText,
    columns: EXPORT_COLUMNS.map((key) => {
      const column: { key: string; label: string; values?: Record<string, string> } = {
        key,
        label: t(`recyclerReports.column.${key}`),
      };
      if (key === "category" || key === "party" || key === "status") {
        const values = reportValueWords(t, report, key);
        if (Object.keys(values).length) column.values = values;
      }
      return column;
    }),
    info: Object.fromEntries(INFO_KEYS.map((key) => [key, t(`w120.exportInfo.${key}`)])),
  };
}

/**
 * JB365 walk 12-07 W1-05: the recycler 交易报表 printed 「METAL」「WEIGHED」 -
 * the words were asked of a translator scoped to recyclerReports, so they
 * were never found. Every code each report can send now has words, per
 * report (src/lib/recycler-report-words.ts). Codes copied from the server's
 * enumerations (reports/views.py RecyclerReportCenterViewSet._rows).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import type { RecyclerReportType } from "@/interfaces/recycler-report";
import { reportWord } from "@/lib/recycler-report-words";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const WASTE = ["MIXED", "CONCRETE", "METAL", "TIMBER", "PLASTIC", "PAPER", "SOIL", "HAZARDOUS", "OTHER"];
const SOURCE = ["PLATFORM", "PRIVATE"];
const TICKET = ["WEIGHING", "PENDING_CONFIRMATION", "CONFIRMED", "VOIDED"];
const ANOMALY = [
  "SINGLE_READING_ONLY", "NO_CONTINUOUS_STREAM", "SUDDEN_DROP", "SUDDEN_RISE", "STREAM_INTERRUPTED",
  "MID_SESSION_TARE", "WEIGHT_FREEZE", "DUPLICATE_WEIGHING", "DISPATCH_REQUIRED", "REWEIGH_LIMIT",
  "ZERO_RETURN_FAILED", "SEQ_GAP", "STABLE_FLAG_MISMATCH", "SIGNATURE_INVALID", "CLOCK_SKEW",
  "FRAME_PARSE_FAILED", "FRAME_MISMATCH", "PLATE_MISMATCH",
];
const DEDUCTION = ["AUTO_ACCEPTED", "PENDING", "ACCEPTED", "REJECTED", "RECHECK", "WITHDRAWN"];

const CODES: Record<RecyclerReportType, Partial<Record<"category" | "party" | "status", string[]>>> = {
  orders: {
    category: WASTE,
    status: ["PENDING_ACCEPTANCE", "ACCEPTED", "RELEASED", "COLLECTED", "WEIGHED", "SETTLED", "CANCELLED"],
  },
  weights: { category: WASTE, status: SOURCE },
  sources: { category: SOURCE, party: WASTE, status: ["SUMMARY"] },
  commission: {
    category: ["SAAS", "COMMISSION"],
    status: ["DRAFT", "ISSUED", "PAID", "PARTIALLY_PAID", "OVERDUE", "CANCELLED", "WRITTEN_OFF"],
  },
  weighing: { category: ["GROSS", "TARE"], status: TICKET },
  inventory: { category: WASTE, party: SOURCE, status: ["INBOUND", "OUTBOUND", "ADJUSTMENT"] },
  outbound: { category: WASTE, status: ["DRAFT", "CONFIRMED", "CANCELLED"] },
  customers: { category: SOURCE, status: ["ACTIVE", "INACTIVE"] },
  fleet: {
    status: ["ASSIGNED", "ACCEPTED", "EN_ROUTE", "ARRIVED", "LOADED", "RETURNING", "DELIVERED", "COMPLETED", "CANCELLED", "FAILED"],
  },
  exceptions: {
    category: ["WEIGHING_ANOMALY", "REWEIGH", "VOIDED_TICKET", "INVENTORY_ADJUSTMENT", "DEDUCTION_CONFIRMATION"],
    status: [...ANOMALY, "RECORDED", ...TICKET, ...SOURCE, ...DEDUCTION],
  },
};

describe("交易报表 rows in the reader's words", () => {
  for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
    it(`every code each report sends has words (${locale})`, () => {
      const t = createTranslator({ locale, messages });
      for (const [report, columns] of Object.entries(CODES)) {
        for (const [column, codes] of Object.entries(columns)) {
          for (const code of codes) {
            const word = reportWord(t as never, report as RecyclerReportType, column as "status", code);
            expect(word, `${report} ${column} ${code}`).not.toBe(code);
          }
        }
      }
    });
  }

  it("the walk's row reads in Chinese", () => {
    const t = createTranslator({ locale: "zh", messages: zh });
    expect(reportWord(t as never, "orders", "category", "METAL")).toBe(zh.dispatches.wasteType.METAL);
    expect(reportWord(t as never, "orders", "status", "WEIGHED")).toBe(zh.dispatches.state.WEIGHED);
  });

  it("the page asks the root catalogue, not the report's own scope", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/reports/recycler-report-center.tsx"), "utf8");
    expect(source).not.toContain("displayStatus(");
    expect(source).toContain('reportWord(root, shownType, "status", row.status)');
    expect(source).toContain('label: reportWord(root, filters.report_type, "status", value)');
  });
});

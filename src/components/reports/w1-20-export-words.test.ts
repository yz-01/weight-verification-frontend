/**
 * W1-20 (walk 12-07): Rosli (中文) exported 交易报表 › 订单报表 and the Excel was
 * all English - 「Report information」, 「Reference … Status」, 「METAL」
 * 「SETTLED」. The page now sends the file's words: the report's name, the
 * screen's headings, the words of each column's codes and the information
 * sheet's labels (src/lib/recycler-report-words.ts `reportExportWords`).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { reportExportWords } from "@/lib/recycler-report-words";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

describe("交易报表 export in the reader's words", () => {
  it("a Chinese reader's 订单报表 file", () => {
    const t = createTranslator({ locale: "zh", messages: zh });
    const words = reportExportWords(t as never, "orders", "状态: 已结算");
    expect(words.title).toBe("订单报表");
    expect(words.filters_text).toBe("状态: 已结算");
    const columns = Object.fromEntries(words.columns.map((column) => [column.key, column]));
    expect(columns.reference.label).toBe(zh.recyclerReports.column.reference);
    expect(columns.quantity.label).toBe(zh.recyclerReports.column.quantity);
    expect(columns.category.values?.METAL).toBe(zh.dispatches.wasteType.METAL);
    expect(columns.status.values?.SETTLED).toBe(zh.dispatches.state.SETTLED);
    expect(columns.status.values?.WEIGHED).toBe(zh.dispatches.state.WEIGHED);
    expect(words.info.sheet).toBe("报表资料");
    expect(words.info.generatedBy).toBe("生成人");
  });

  for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
    it(`every word of the file exists (${locale})`, () => {
      const t = createTranslator({ locale, messages });
      const words = reportExportWords(t as never, "weighing", "");
      for (const value of [words.title, ...words.columns.map((column) => column.label), ...Object.values(words.info)]) {
        expect(value).not.toMatch(/^(recyclerReports|w120)\./);
        expect(value).not.toBe("");
      }
      expect(words.columns.find((column) => column.key === "status")?.values?.CONFIRMED).toBeTruthy();
    });
  }

  it("the page sends them with the export", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/reports/recycler-report-center.tsx"), "utf8");
    expect(source).toContain("exportRecyclerReport(filters, format, reportExportWords(root, filters.report_type, filtersText()))");
    const service = readFileSync(path.join(process.cwd(), "src/services/recycler-report.service.ts"), "utf8");
    expect(service).toContain("title: filters.report_type, ...words }");
  });
});

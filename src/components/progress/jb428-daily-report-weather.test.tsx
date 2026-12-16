/**
 * JB428 (客户 12-17 事项 1, 图 1): the 日报天气 line is the system's alone.
 *
 * 「* 累计下雨天数、下雨次数、总时长及当天实时天气，必须由系统自动生成。
 * * 此栏必须锁定为只读，不允许用户手动修改、删除或覆盖。
 * * 用户需要补充天气情况，可以在下方报告正文中填写。
 * 确保系统自动生成的天气数据保持真实性及可追溯性。」
 *
 * It takes the place of jb400-daily-report-weather.test (客户 12-12 事项 3
 * 「保留人工修改功能」), which the client has now reversed. The server makes the
 * line and ignores what a page sends (`contractor_ops.tests.
 * test_jb428_weather_locked`). The dialog is a portal and is not drawn
 * without a DOM: its wiring is read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const form = read("src/components/progress/daily-reports.tsx");
const service = read("src/services/progress-reports.service.ts");
const line = form.slice(form.indexOf('data-slot="report-weather"'), form.indexOf('<FieldWrapper label={t("reports.body")}>'));

describe("「此栏必须锁定为只读」", () => {
  it("is shown, with a lock - no box, no button, nothing to type or clear", () => {
    expect(line).toContain("<output");
    expect(line).toContain("<Lock");
    expect(line).toContain("{weatherLine ||");
    for (const gone of ["<Input", "<textarea", "<Button", "onChange", "onClick"]) expect(line).not.toContain(gone);
  });

  it("is never sent: the server makes it at every save", () => {
    expect(form).not.toContain("setName");
    expect(form).not.toMatch(/name: name/);
    expect(read("src/interfaces/progress-reports.ts")).toMatch(
      /export interface DailyReportPayload \{\n {2}project: string;\n {2}\/\*\*[^\n]*\*\/\n {2}lang\?: string;\n {2}body: string;/,
    );
    expect(form).toContain("return report ? updateDailyReport(report.id, payload) : createDailyReport({ ...payload, project });");
    expect(form).toContain("lang: locale,\n        body,");
  });

  it("is not required of the writer", () => {
    expect(form).toMatch(/requires=\{\[\n\s+\[project, t\("project"\)\],\n\s+\[from, t\("dateFrom"\)\],\n\s+\]\}/);
  });
});

describe("「必须由系统自动生成」: the server's line, whatever the days chosen", () => {
  it("is asked for the project - and the report when one is changed - in the reader's language", () => {
    expect(service).toContain('api.get<DailyReportWeatherLine>("/api/daily-reports/get_weather/", query, { silent: true });');
    expect(form).toContain('queryKey: ["daily-reports", "weather", project, report?.id ?? "", locale],');
    expect(form).toContain("queryFn: () => getDailyReportWeather({ project, report: report?.id, lang: locale }),");
  });

  it("says when an earlier line stays, and which typed words are replaced", () => {
    expect(line).toContain('t428(weather.data?.kept ? "kept" : "hint")');
    expect(line).toContain('t428("replaces", { line: weather.data.replaces })');
  });
});

describe("the opened report", () => {
  it("takes the focus itself, so no greyed button's reason covers the line", () => {
    expect(form).toMatch(/onOpenAutoFocus=\{\(event\) => \{\n\s+event\.preventDefault\(\);\n\s+contentRef\.current\?\.focus\(\);/);
  });

  it("its 修改记录 calls the line 日报天气, other records' 名称 stays", () => {
    const history = read("src/components/shared/record-correction.tsx");
    expect(history).toContain("const fieldLabel = useFieldLabel(kind);");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.recordCorrection.fieldOfKind.DAILY_REPORT.name).toBe(messages.progressPage.reports.name);
      expect(messages.jb347.auditField.daily_report_no).toBeTruthy();
    }
    expect(zh.recordCorrection.field.name).toBe("名称");
  });
});

describe("the words", () => {
  it("say it cannot be changed and where to write more, in four languages", () => {
    expect(zh.jb428.hint).toContain("不能修改");
    // The box under it, by its own name.
    for (const messages of [zh, zhTW, en, ms]) {
      for (const key of ["hint", "kept", "replaces"] as const) {
        expect(messages.jb428[key]).toMatch(new RegExp(`[「"]${messages.progressPage.reports.body}[」"]`));
      }
    }
    expect(zh.jb428.hint).not.toContain("可以自己改");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(Object.keys(messages.jb428).sort()).toEqual(["hint", "kept", "loading", "none", "replaces"]);
      expect(messages.jb428.replaces).toContain("{line}");
      expect(messages.jb347.auditField.report_weather).toBeTruthy();
      expect(messages.jb347.auditField.rain_records_counted).toBeTruthy();
      expect(Object.keys(messages)).not.toContain("jb400");
    }
    expect(JSON.stringify([zh.jb428, zhTW.jb428])).not.toContain("您");
  });
});

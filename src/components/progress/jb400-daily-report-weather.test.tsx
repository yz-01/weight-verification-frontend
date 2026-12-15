/**
 * JB400 (客户 12-12 事项 3, 图 2): 日报天气 from the project's rain records.
 *
 * 「请优化日报告的天气自动关联功能，根据所选日期范围，自动关联现有雨天记录，
 * 统计下雨天数、次数及累计下雨时长。没有雨天记录的日期默认显示晴天，今天则自动
 * 带入实时天气。保留人工修改功能，无需强制填写天气资料。」
 *
 * The server builds the line (`contractor_ops/daily_report_weather.py`, its
 * tests in `test_jb400_daily_report_weather`); the form asks for it for the
 * days chosen, shows it until the writer types, and does not require it. The
 * dialog is a portal and is not drawn without a DOM: its wiring is read in the
 * source, as in jb352-daily-report-choices.test.tsx.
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

describe("「无需强制填写天气资料」: 日报天气 is not required", () => {
  it("has no * and is not among what Save asks for", () => {
    expect(form).toContain('<FieldWrapper label={t("reports.name")}>');
    expect(form).not.toContain('<FieldWrapper label={t("reports.name")} required>');
    expect(form).not.toContain('[nameGiven, t("reports.name")]');
    expect(form).toMatch(/requires=\{\[\n\s+\[project, t\("project"\)\],\n\s+\[from, t\("dateFrom"\)\],\n\s+\]\}/);
  });
});

describe("「根据所选日期范围，自动关联现有雨天记录」: the line follows the days", () => {
  it("asks the server for the project, the first and the last day, in the reader's language", () => {
    expect(service).toContain(
      'api.get<DailyReportWeatherLine>("/api/daily-reports/get_weather/", query, { silent: true });',
    );
    expect(service).toMatch(/project: string;\n\s+date_from: string;\n\s+date_to: string;\n\s+lang: string;/);
    expect(form).toContain(
      "queryFn: () => getDailyReportWeather({ project, date_from: from, date_to: weatherLast, lang: locale }),",
    );
  });

  it("a new report refills when a day or the project changes (they are in the query's key)", () => {
    expect(form).toContain('queryKey: ["daily-reports", "weather", project, from, weatherLast, locale],');
    expect(form).toContain("const [autoWeather, setAutoWeather] = useState(!report || !report.name.trim());");
    expect(form).toContain("const followsDays = autoWeather && typedName === null;");
    expect(form).toContain('const weatherWords = followsDays ? (weather.data?.text ?? "") : "";');
    expect(form).toContain("const name = typedName ?? offeredName;");
  });
});

describe("「保留人工修改功能」: what was typed or saved is never overwritten silently", () => {
  it("typing stops the following; a saved line stays until 【按雨天记录重新带入】", () => {
    expect(form).toContain("onChange={(event) => setName(event.target.value)}");
    // A saved report with a line starts with that line, not the server's.
    expect(form).toContain("const offeredName = report && !autoWeather ? reportWeather(report) : weatherWords;");
    // The button: shown only while the box is not following the days; it
    // drops what was typed and follows them again.
    expect(form).toContain("{!followsDays ? (");
    expect(form).toMatch(/onClick=\{\(\) => \{\n\s+setName\(null\);\n\s+setAutoWeather\(true\);\n\s+\}\}/);
    expect(form).toContain('{t400("refill")}');
    // A saved report left alone keeps its line as saved.
    expect(form).toContain("typedName === null && !autoWeather ? payload : { ...payload, name: name.trim() },");
  });

  it("says where the line came from, or that there was nothing to bring in", () => {
    expect(form).toContain('{weatherWords ? t400("hint") : t400("none")}');
  });
});

describe("the words", () => {
  it("are in all four languages, plain, with 你 not 您", () => {
    // JB423 (客户 12-15 事项 1 「雨天统计从该项目首次雨天记录的日期开始持续累计」).
    expect(zh.jb400.hint).toBe("按这个项目的雨天记录，从第一次下雨那天累计到今天，再加上今天的实时天气，可以自己改。");
    expect(zh.jb400.refill).toBe("按雨天记录重新带入");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(Object.keys(messages.jb400).sort()).toEqual(["hint", "none", "refill"]);
      for (const value of Object.values(messages.jb400)) expect(value).toBeTruthy();
    }
    expect(JSON.stringify([zh.jb400, zhTW.jb400])).not.toContain("您");
  });
});

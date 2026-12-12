/**
 * JB186 (客户 11-13): 「图1-图3 日报名称改为日报天气，右上角报告上面能否页面的
 * 天气局气象报告」.
 *
 * In 图1 he had typed 「2026-11-13 日报告 天气：雨天」 into the report's name by
 * hand. Lucas 11-13 chose: the box is named 日报天气; a new report's starts
 * with the weather the dashboard shows, read at the report's own project -
 * and can still be changed; the PDF prints it at its top right. Since JB352
 * (客户 12-07 「避免日期及天气资料重复显示」) the box holds the weather alone,
 * 「27°C 毛毛雨」, not 「<日期> 日报告 天气：27°C 毛毛雨」.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { reportTakesWeather, weatherWordKey } from "@/lib/weather-words";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const SRC = path.resolve(__dirname, "..");
const read = (relative: string) =>
  readFileSync(path.join(SRC, relative), "utf8").replace(/\r\n/g, "\n");

describe("the word for a weather reading", () => {
  it("is one rule for the dashboard and the daily report", () => {
    expect(weatherWordKey(0)).toBe("clear");
    expect(weatherWordKey(2)).toBe("partly");
    expect(weatherWordKey(3)).toBe("cloudy");
    expect(weatherWordKey(45)).toBe("fog");
    expect(weatherWordKey(51)).toBe("drizzle");
    expect(weatherWordKey(63)).toBe("rain");
    expect(weatherWordKey(81)).toBe("rain");
    expect(weatherWordKey(73)).toBe("snow");
    expect(weatherWordKey(95)).toBe("storm");
    // A code the list does not know reads as 阴, as it always did.
    expect(weatherWordKey(4)).toBe("cloudy");
    const dashboard = read("components/dashboard/headquarters-reference.tsx");
    expect(dashboard).toContain("const key = weatherWordKey(code);");
    // Since JB400 the daily report's line is built by the server, whose
    // ``daily_report_weather.weather_word_key`` is this same list.
    const form = read("components/progress/daily-reports.tsx");
    expect(form).toContain('const weatherWords = followsDays ? (weather.data?.text ?? "") : "";');
  });

  it("has a word in every language for each of them", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const words = messages.headquarters.reference.weather as Record<string, string>;
      for (const key of ["clear", "partly", "cloudy", "fog", "drizzle", "rain", "snow", "storm"]) {
        expect(words[key], key).toBeTruthy();
      }
    }
  });
});

describe("which report starts with the weather", () => {
  it("a new report of today", () => {
    expect(reportTakesWeather({ editing: false, firstDay: "2026-11-13", today: "2026-11-13" })).toBe(true);
  });

  it("not a day already past being written up late: the reading is the weather now", () => {
    expect(reportTakesWeather({ editing: false, firstDay: "2026-11-12", today: "2026-11-13" })).toBe(false);
  });

  it("not a saved report being changed: its line is what was saved", () => {
    expect(reportTakesWeather({ editing: true, firstDay: "2026-11-13", today: "2026-11-13" })).toBe(false);
  });
});

describe("日报天气: the box, the list, the report centre", () => {
  it("is named 日报天气 where it was 日报名称, in four languages", () => {
    expect(zh.progressPage.reports.name).toBe("日报天气");
    expect(zhTW.progressPage.reports.name).toBe("日報天氣");
    expect(en.progressPage.reports.name).toBe("Report weather");
    expect(ms.progressPage.reports.name).toBe("Cuaca laporan");
    // 报表中心 › 工程进度 › 日报告's column, and what its keyword box says it searches.
    expect(zh.contractorReports.column.name).toBe("日报天气");
    expect(zhTW.contractorReports.column.name).toBe("日報天氣");
    expect(zh.contractorReports.filter.keywordPlaceholder.daily_report).toBe("日报天气、内容或撰写人");
    expect(JSON.stringify([zh.progressPage, zh.contractorReports])).not.toContain("日报名称");
    expect(JSON.stringify([zhTW.progressPage, zhTW.contractorReports])).not.toContain("日報名稱");
  });

  it("offers the weather alone - 「27°C 毛毛雨」 - the days being their own boxes (JB352)", () => {
    // 客户 12-07 「避免日期及天气资料重复显示」: the box no longer starts with
    // 「2026-11-13 日报告 天气：」 - the date is the 开始日期 / 结束日期 above it.
    const weather = `${zh.headquarters.reference.temperature.replace("{value}", "27")} ${zh.headquarters.reference.weather.drizzle}`;
    expect(weather).toBe("27°C 毛毛雨");
    const form = read("components/progress/daily-reports.tsx");
    // Since JB400 the server builds the line (rain records, 晴天, today's weather).
    expect(form).toContain("const offeredName = report && !autoWeather ? reportWeather(report) : weatherWords;");
    expect(form).not.toContain('t("reports.defaultNameWeather"');
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.progressPage.reports.weatherFilled).toBeTruthy();
      expect(messages.progressPage.reports.weatherMissing).toBeTruthy();
      expect(messages.jb352.weatherPastDay).toBeTruthy();
    }
  });
});

describe("the form", () => {
  const form = read("components/progress/daily-reports.tsx");

  it("reads the line at the report's own project for the days chosen (JB400, was: today only)", () => {
    // 客户 12-12 事项 3 「根据所选日期范围，自动关联现有雨天记录」 replaced
    // JB186 「开始日期不是今天就不带」: every range is filled, by the server.
    expect(form).toContain('queryKey: ["daily-reports", "weather", project, from, weatherLast, locale],');
    expect(form).toContain("enabled: followsDays && Boolean(project && from),");
    expect(form).not.toContain("reportTakesWeather(");
  });

  it("shows the line offered until the writer types, then leaves the box to him", () => {
    expect(form).toContain("const [typedName, setName] = useState<string | null>(null);");
    expect(form).toContain("const name = typedName ?? offeredName;");
  });

  it("says where the weather came from, or that none could be read", () => {
    expect(form).toContain('{weatherWords ? t400("hint") : t400("none")}');
  });
});

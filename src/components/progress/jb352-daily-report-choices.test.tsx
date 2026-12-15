/**
 * JB352 (客户 12-07 事项 5, 图 7): 日报告 - tick photos and site records again;
 * the title says the date and the weather once.
 *
 * 「刚才验收发现，日报告目前无法勾选照片及相关现场记录。
 * 请检查并恢复原有的资料勾选功能，确保选中的照片及现场记录能够完整显示在日报告预览、
 * PDF 导出及打印文件中。
 * 同时请优化日报告标题字体，避免日期及天气资料重复显示。
 * 保留现有文字编辑工具栏及电子签名功能。」
 *
 * B17 (客户 10-03 「填写日报内容 → 勾选相关照片 → 填写日报名称 → 保存」) ticked
 * photographs; H15 (客户 10-11 「日报告必须要有所有的照片与记录，不能选择」) took
 * the ticks away. Now everything collected starts ticked - saved untouched, the
 * report H15 made - and the writer unticks what should not go in.
 *
 * JB423 (客户 12-15 事项 1) takes the ticks away again: 「用户只需选择日报告的开始
 * 及结束日期，系统自动关联该日期范围内的全部施工记录、备注及照片。取消逐条记录及
 * 照片的人工勾选、全选及全不选操作。用户调整日期范围后，系统自动更新关联的记录、
 * 备注及照片。」 The tests of the tick boxes (and of `lib/daily-report-choice`,
 * removed) are replaced by tests that the form has none; the title and
 * weather-once tests are as before.
 *
 * Rendered to static markup (no DOM): the form's list of records and photos
 * with their boxes, and the lines under an opened report's title. The dialogs
 * themselves are portals and are not drawn here; their wiring is read in the
 * source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { DailyReportEntry, ProgressPhoto } from "@/interfaces/progress-reports";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "LILY TAN", company_preferences: { date_format: "DD/MM/YYYY", time_format: "24H" } },
    can: () => true,
  }),
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

const { EntryList, ReportFacts, reportWeather } = await import("@/components/progress/daily-reports");

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function photo(id: string, extra: Partial<ProgressPhoto> = {}): ProgressPhoto {
  return {
    id,
    image: `https://files.test/${id}.jpg`,
    watermarked: null,
    caption: "",
    captured_at: "2026-12-07T01:00:00Z",
    latitude: null,
    longitude: null,
    project: "p-1",
    project_name: "OIL & GAS",
    progress: "r",
    phase: null,
    phase_name: "Slab",
    percent_complete: null,
    description: "",
    ...extra,
  };
}

function entry(id: string, photos: ProgressPhoto[], extra: Partial<DailyReportEntry> = {}): DailyReportEntry {
  return {
    id,
    record_no: `PG-PRJ-0004-${id}`,
    captured_at: "2026-12-07T01:00:00Z",
    phase: null,
    phase_name: "Slab",
    percent_complete: null,
    description: `${id} note`,
    status: "SUBMITTED",
    recorded_by_name: "ong",
    photos,
    ...extra,
  };
}

/** Two records: A with photos a1, a2; B with photo b1. */
const A = entry("A", [photo("a1"), photo("a2")]);
const B = entry("B", [photo("b1")]);
const DAYS = [A, B];

function render(node: React.ReactNode, messages: Record<string, unknown> = zh) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={messages} timeZone="Asia/Kuala_Lumpur">
      <TooltipProvider>{node}</TooltipProvider>
    </NextIntlClientProvider>,
  );
}

describe("JB423 「取消逐条记录及照片的人工勾选、全选及全不选操作」: no boxes", () => {
  it("the form's list shows every record with its note and photos, without a box", () => {
    const html = render(<EntryList entries={DAYS} />);
    const words = text(html);
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain("report-choice");
    expect(html).not.toContain("data-chosen");
    expect(words).not.toContain("全选");
    expect(words).not.toContain("全不选");
    expect(words).toContain("A note");
    expect(words).toContain("B note");
    // Every photo, none dimmed or 「不选这张」.
    expect(html.match(/files\.test\/(a1|a2|b1)\.jpg/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(html).not.toContain('aria-label="选这张"');
    expect(html).not.toContain('aria-label="不选这张"');
    // JB346: the record still opens from its entry.
    expect(words).toContain("PG-PRJ-0004-A");
  });
});

describe("「避免日期及天气资料重复显示」: the date and the weather once", () => {
  const OLD = {
    report_date: "2026-12-04",
    end_date: null,
    name: "2026-12-04 日报告 天气：28°C 毛毛雨",
    weather: "28°C 毛毛雨",
  };

  it("under the title: one 日期 line, one 日报天气 line, no 「2026-12-04 日报告」", () => {
    const words = text(render(<ReportFacts report={OLD} />));
    expect(words).toBe("日期： 04/12/2026 日报天气： 28°C 毛毛雨");
    expect(words.match(/28°C 毛毛雨/g)).toHaveLength(1);
    expect(words).not.toContain("日报告");
    expect(text(render(<ReportFacts report={{ ...OLD, name: "2026-10-11 日报告", weather: "" }} />))).toContain(
      "日报天气： —",
    );
  });

  it("an older server without `weather`: the line as saved", () => {
    expect(reportWeather({ name: "28°C 毛毛雨" })).toBe("28°C 毛毛雨");
    expect(reportWeather({ name: OLD.name, weather: OLD.weather })).toBe("28°C 毛毛雨");
  });
});

describe("the wiring, read in the source", () => {
  const form = read("src/components/progress/daily-reports.tsx");

  it("the form reads a saved report's collection and sends no ticks (JB423)", () => {
    expect(form).toContain("queryFn: () => getDailyReportForForm(report!.id),");
    expect(form).not.toContain("chosenIds");
    expect(form).not.toContain("chosen_record_ids");
    expect(form).not.toContain("daily-report-choice");
    expect(form).not.toContain("<Checkbox");
    expect(form).toContain("<EntryList entries={entries} />");
    expect(form).toContain('{t("reports.content")} · {t("reports.counts", counts)}');
    expect(form).toContain('{t423("autoHint")}');
    // 「重新整理」 stays.
    expect(form).toContain('{t("reports.recollect")}');
    expect(form).toContain('<DialogDescription>{t352("help")}</DialogDescription>');
    expect(read("src/services/progress-reports.service.ts")).toContain(
      'api.get<DailyReport>(`/api/daily-reports/${id}/get_report/`, { candidates: "1" });',
    );
  });

  it("the 日报天气 box holds the weather alone and a saved line left alone is kept", () => {
    // Since JB400 the line can be brought in again from the rain records.
    expect(form).toContain("const offeredName = report && !autoWeather ? reportWeather(report) : weatherWords;");
    expect(form).toContain("typedName === null && !autoWeather ? payload : { ...payload, name: name.trim() },");
    expect(form).not.toContain('t("reports.defaultNameWeather"');
  });

  it("the opened report: a plain, larger title; the file named by number and days", () => {
    expect(form).toContain('<DialogTitle className="text-2xl font-bold" data-slot="report-title">');
    expect(form).toContain('{t352("titleWithProject", { project: report.project_name })}');
    expect(form).toContain("<ReportFacts report={report} />");
    expect(form).toContain("title: reference(report),");
    expect(form).not.toContain("<DialogTitle>{report.name}</DialogTitle>");
    // The list: the 日报天气 column without the date; the export's column too.
    expect(form).toContain('{reportWeather(row) || "—"}');
    expect(form).toContain('{ key: "weather", label: t("reports.name") },');
  });

  it("the toolbar and the signature stay (JB336)", () => {
    expect(form).toContain("<ReportEditor");
    expect(form).toContain("<FieldSignaturePad");
    expect(form).toContain("<ReportSignatureView report={report} />");
  });

  it("the photo wall's hint and a progress record's link to its report", () => {
    expect(read("src/components/progress/progress-page.tsx")).toContain('{t352("photosHint")}');
    expect(read("src/components/contractor-ops/office-module-lists.tsx")).toContain(
      '{[report.record_no, report.report_date ? df.date(report.report_date) : ""]',
    );
  });
});

describe("the words, in four languages", () => {
  const catalogues = { zh, "zh-TW": zhTW, en, ms } as const;

  it("every jb352 word is in all four and says 你, never 您", () => {
    const keys = Object.keys(zh.jb352).sort();
    for (const messages of Object.values(catalogues)) {
      expect(Object.keys(messages.jb352).sort()).toEqual(keys);
      for (const value of Object.values(messages.jb352)) expect(value).toBeTruthy();
      expect(messages.errors.api.daily_report_choice_invalid).toBeTruthy();
      // JB423: the form's words no longer ask to tick or untick.
      expect(messages.jb423.autoHint).toBeTruthy();
    }
    for (const messages of [zh, zhTW]) expect(JSON.stringify(messages.jb352)).not.toContain("您");
    expect(zh.jb352.help).toContain("不用勾选");
    expect(zh.jb352.help).not.toContain("取消勾选");
    expect(zh.jb352.photosHint).not.toContain("取消勾选");
    expect(zh.jb423.autoHint).toContain("改了日期会自动更新");
  });

  it("the package's field is 日报天气, the client's own word (11-13)", () => {
    expect(zh.mySubmissions.field.report_name).toBe(zh.progressPage.reports.name);
    expect(zhTW.mySubmissions.field.report_name).toBe(zhTW.progressPage.reports.name);
    expect(en.mySubmissions.field.report_name).toBe(en.progressPage.reports.name);
    expect(ms.mySubmissions.field.report_name).toBe(ms.progressPage.reports.name);
  });
});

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
import {
  NOTHING_UNTICKED,
  chosenCounts,
  chosenEntries,
  chosenIds,
  photoLocked,
  photoTicked,
  recordLocked,
  recordTicked,
  tickAll,
  tickGroup,
  togglePhoto,
  toggleRecord,
  untickAll,
  untickGroup,
  untickedFrom,
} from "@/lib/daily-report-choice";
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

describe("「日报告目前无法勾选照片及相关现场记录」: every record and photo has its box", () => {
  it("everything starts ticked: saved untouched it is the whole collection, as before", () => {
    expect(chosenIds(NOTHING_UNTICKED, DAYS)).toEqual({
      chosen_record_ids: ["A", "B"],
      chosen_photo_ids: ["a1", "a2", "b1"],
    });
    expect(chosenCounts(NOTHING_UNTICKED, DAYS)).toEqual({ records: 2, photos: 3, allRecords: 2, allPhotos: 3 });
  });

  it("a record unticked takes its photos out; ticked again they come back as they were", () => {
    const noA2 = togglePhoto(NOTHING_UNTICKED, A, A.photos[1]);
    const out = toggleRecord(noA2, A);
    expect(recordTicked(out, A)).toBe(false);
    expect(photoTicked(out, A, A.photos[0])).toBe(false);
    expect(chosenIds(out, DAYS)).toEqual({ chosen_record_ids: ["B"], chosen_photo_ids: ["b1"] });
    const back = toggleRecord(out, A);
    expect(chosenIds(back, DAYS)).toEqual({ chosen_record_ids: ["A", "B"], chosen_photo_ids: ["a1", "b1"] });
  });

  it("a photo ticked under an unticked record brings that record back with that photo only", () => {
    const out = toggleRecord(NOTHING_UNTICKED, A);
    const one = togglePhoto(out, A, A.photos[1]);
    expect(chosenIds(one, DAYS)).toEqual({ chosen_record_ids: ["A", "B"], chosen_photo_ids: ["a2", "b1"] });
  });

  it("a ticked record whose photos are all unticked stays, with its note", () => {
    const notes = untickGroup(NOTHING_UNTICKED, A);
    const noteOnly = toggleRecord(notes, A);
    expect(chosenIds(noteOnly, DAYS)).toEqual({ chosen_record_ids: ["A", "B"], chosen_photo_ids: ["b1"] });
    expect(chosenEntries(noteOnly, DAYS)[0]).toMatchObject({ id: "A", description: "A note", photos: [] });
  });

  it("【全选】【全不选】 of one record, and of everything", () => {
    const none = untickAll(NOTHING_UNTICKED, DAYS);
    expect(chosenIds(none, DAYS)).toEqual({ chosen_record_ids: [], chosen_photo_ids: [] });
    const onlyB = tickGroup(none, B);
    expect(chosenIds(onlyB, DAYS)).toEqual({ chosen_record_ids: ["B"], chosen_photo_ids: ["b1"] });
    expect(chosenIds(untickGroup(onlyB, B), DAYS)).toEqual({ chosen_record_ids: [], chosen_photo_ids: [] });
    expect(chosenIds(tickAll(none, DAYS), DAYS)).toEqual(chosenIds(NOTHING_UNTICKED, DAYS));
  });
});

describe("「请检查并恢复原有的资料勾选功能」: a saved report, 重新整理, deleted records", () => {
  it("a saved report opens with its own ticks", () => {
    const candidates = [
      entry("A", [photo("a1", { chosen: true }), photo("a2", { chosen: false })], { chosen: true }),
      entry("B", [photo("b1", { chosen: false })], { chosen: false }),
    ];
    const saved = untickedFrom(candidates);
    expect(chosenIds(saved, candidates)).toEqual({ chosen_record_ids: ["A"], chosen_photo_ids: ["a1"] });
    // B was left out whole: ticked again, it comes back with its photo.
    expect(chosenIds(toggleRecord(saved, candidates[1]), candidates)).toEqual({
      chosen_record_ids: ["A", "B"],
      chosen_photo_ids: ["a1", "b1"],
    });
  });

  it("重新整理: what is new comes in ticked, what was unticked stays unticked", () => {
    const unticked = toggleRecord(togglePhoto(NOTHING_UNTICKED, A, A.photos[1]), B);
    // The days read again: a new photo on A, a new record C.
    const live = [entry("A", [photo("a1"), photo("a2"), photo("a3")]), B, entry("C", [photo("c1")])];
    expect(chosenIds(unticked, live)).toEqual({
      chosen_record_ids: ["A", "C"],
      chosen_photo_ids: ["a1", "a3", "c1"],
    });
  });

  it("deleted since it was saved (D4): may stay ticked or be unticked, never ticked again", () => {
    const gone = entry("D", [photo("d1", { is_deleted: true })], { is_deleted: true });
    const days = [A, gone];
    expect(chosenIds(NOTHING_UNTICKED, days).chosen_record_ids).toEqual(["A", "D"]);
    const out = toggleRecord(NOTHING_UNTICKED, gone);
    expect(recordLocked(out, gone)).toBe(true);
    expect(toggleRecord(out, gone)).toBe(out);
    expect(tickGroup(out, gone)).toBe(out);
    expect(togglePhoto(out, gone, gone.photos[0])).toBe(out);
    const photoOut = togglePhoto(NOTHING_UNTICKED, gone, gone.photos[0]);
    expect(photoLocked(photoOut, gone, gone.photos[0])).toBe(true);
    expect(chosenIds(tickAll(photoOut, days), days).chosen_photo_ids).toEqual(["a1", "a2"]);
  });
});

describe("the form's list, rendered", () => {
  it("each record and each photo has a box; a record left out says so", () => {
    const unticked = togglePhoto(toggleRecord(NOTHING_UNTICKED, B), A, A.photos[1]);
    const html = render(<EntryList entries={DAYS} choice={{ unticked, onChange: () => undefined }} />);
    const words = text(html);
    // The record's own box (A ticked, B not), its words, and B's 「不放进日报告」.
    expect(html.match(/data-slot="report-choice-record"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="勾选这条记录"');
    expect(html.match(/role="checkbox"/g)?.length).toBe(5);
    expect(words).toContain("不放进日报告");
    expect(html).toContain('data-chosen="false"');
    expect(html).toContain("border-dashed");
    // Each record's 【全选】【全不选】 and how many of its photos are ticked.
    expect(html.match(/data-slot="report-choice-group-all"/g)).toHaveLength(2);
    expect(html.match(/data-slot="report-choice-group-none"/g)).toHaveLength(2);
    expect(words).toContain("照片：已勾选 1 / 2 张");
    expect(words).toContain("照片：已勾选 0 / 1 张");
    // The photo boxes: a1 ticked, a2 and b1 not.
    expect(html).toContain('aria-label="不选这张"');
    expect(html.match(/aria-label="选这张"/g)).toHaveLength(2);
    // JB346: the record still opens from its entry.
    expect(words).toContain("PG-PRJ-0004-A");
  });

  it("an opened report shows its records without boxes", () => {
    const html = render(<EntryList entries={DAYS} />);
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain("report-choice-group");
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

  it("the form reads a saved report's candidates and sends the ticked ids", () => {
    expect(form).toContain("queryFn: () => getDailyReportForForm(report!.id),");
    expect(form).toContain("...(ticksReady ? chosenIds(unticked, entries) : {}),");
    expect(form).toContain('<EntryList entries={entries} choice={{ unticked, onChange: setUnticked }} />');
    expect(form).toContain("onClick={() => setUnticked(tickAll(unticked, entries))}");
    expect(form).toContain("onClick={() => setUnticked(untickAll(unticked, entries))}");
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
    }
    for (const messages of [zh, zhTW]) expect(JSON.stringify(messages.jb352)).not.toContain("您");
    expect(zh.jb352.help).toContain("默认全部勾选");
    expect(zh.errors.api.daily_report_choice_invalid).toContain("重新整理");
  });

  it("the package's field is 日报天气, the client's own word (11-13)", () => {
    expect(zh.mySubmissions.field.report_name).toBe(zh.progressPage.reports.name);
    expect(zhTW.mySubmissions.field.report_name).toBe(zhTW.progressPage.reports.name);
    expect(en.mySubmissions.field.report_name).toBe(en.progressPage.reports.name);
    expect(ms.mySubmissions.field.report_name).toBe(ms.progressPage.reports.name);
  });
});

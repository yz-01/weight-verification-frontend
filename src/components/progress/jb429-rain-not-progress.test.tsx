/**
 * JB429 (客户 12-17 事项 2, 图 2): 「雨天记录及相关照片保留在独立的「雨天记录」栏目，不再
 * 重复显示于工程进度记录清单……雨天记录不得参与施工分类权重、Package进度及项目总进度
 * 百分比的计算。」
 *
 * The server's half: `contractor_ops.tests.test_jb429_rain_not_progress`. Here:
 * 进度记录, 照片 and their files ask for the records without rain, the 施工分类
 * filter does not offer 「Rainy Weather」, and 施工分类 shows it without a weight.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { activityHref } from "@/lib/activity-href";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const lists = read("src/components/contractor-ops/office-module-lists.tsx");
const office = lists.slice(lists.indexOf("export function SiteProgressOffice"));
const page = read("src/components/progress/progress-page.tsx");

describe("工程时间轴 → 进度记录 and 照片", () => {
  it("list and export without the rain records", () => {
    expect(office).toContain('getSiteProgressRecords({ ...list.query, rain: "0" })');
    expect(office).toContain('query: { ...list.query, rain: "0" },');
    expect(page).toContain('getProgressPhotos({ ...list.filters, search, rain: "0", page: list.page, page_size: WALL_PAGE })');
    expect(page).toContain('query: { ...list.filters, search, rain: "0" },');
  });

  it("do not offer 「Rainy Weather」 in the 施工分类 filter", () => {
    for (const source of [office, page]) {
      expect(source).toContain("options={(phases.data?.results ?? []).filter((phase) => !phase.is_rain).map((phase) => ({");
    }
  });

  it("雨天记录 keeps asking for its own", () => {
    expect(read("src/services/rain-records.service.ts")).toContain('{ ...query, rain: "1" }');
  });
});

describe("no weight", () => {
  it("施工分类 shows no weight for it and says why; its dialog has no weight to type", () => {
    expect(read("src/components/progress/phase-tab.tsx")).toContain('{phase.is_rain ? "—" : phase.planned_weight}');
    const dialog = read("src/components/contractor-ops/operations-workspaces.tsx");
    expect(dialog).toContain("planned_weight: phase.is_rain ? undefined : weight,");
    expect(dialog).toContain('{phase?.is_rain ? (');
    for (const messages of [zh, zhTW, en, ms]) expect(messages.jb429.rainPhase).toBeTruthy();
  });

  it("施工计划 does not offer it as a Package", () => {
    expect(read("src/components/schedule-planning/task-phase.tsx")).toContain(
      ".filter((phase) => !phase.is_rain || phase.id === value)",
    );
  });
});

describe("项目仪表板 → 最新现场照片记录", () => {
  it("tags a rain photograph 「雨天记录」", () => {
    expect(read("src/components/dashboard/project-reference.tsx")).toContain('{row.is_rain ? t("rainRecords") :');
    expect(zh.projectReference.rainRecords).toBe("雨天记录");
  });
});

describe("the dashboard's 现场动态", () => {
  it("opens the record itself, so a rain record is still one click away", () => {
    expect(activityHref({ kind: "SITE_PROGRESS", id: "r1" })).toBe("/progress?record=r1");
  });
});

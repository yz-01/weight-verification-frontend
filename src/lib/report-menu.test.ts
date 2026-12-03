/**
 * D6 (Q16, Q17): what sits under each report in 【选择报表】, and where a
 * pick at any level leads. B12 / X15: the toolbar's page switcher stays off
 * the pages that carry the menu.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

import type { ReportLevelRow } from "@/interfaces/contractor-report";
import { isRouteAllowed, navLeaves, visibleNavigation } from "@/lib/navigation";
import {
  PHOTO_CATEGORIES,
  PROGRESS_MENU,
  isReportCenterPage,
  materialExportSubtitle,
  photoCategoryLabel,
  photoCategoryValue,
  photoOriginKey,
  levelRowName,
  wordPhotoCategories,
  progressMenuHref,
  reportHref,
  reportMenuKind,
} from "@/lib/report-menu";

function reportLeaves(permissions: string[]) {
  const entry = visibleNavigation(
    "MSE_TRACE",
    ["report_center", "material_quantity_report", "material_cost_report"],
    permissions,
  )
    .flatMap((group) => group.items)
    .find((item) => item.feature === "report_center");
  return navLeaves(entry?.children);
}

describe("the report menu's levels (D6 table)", () => {
  it("gives every report the level the spec lists, and the rest none", () => {
    const levels = Object.fromEntries(
      reportLeaves(["report.view", "document.view"]).map((leaf) => {
        const kind = reportMenuKind(leaf.href);
        return [
          leaf.href,
          kind.kind === "categories"
            ? [kind.label, kind.childLabel ?? null]
            : kind.kind,
        ];
      }),
    );
    expect(levels).toEqual({
      "/reports/material-quantity": "material",
      "/reports/material-cost": "material",
      "/reports/contractor/progress": ["reportSelector.level.progress", null],
      "/reports/contractor/safety": ["reportSelector.level.safety", null],
      "/reports/contractor/consultant": ["reportSelector.level.consultant", null],
      "/reports/contractor/attendance": "none",
      // 设备名称, one level (JB96, 客户 11-03 第 1 点).
      "/reports/contractor/equipment": ["reportSelector.level.equipment", null],
      "/reports/contractor/recycling": ["reportSelector.level.recycling", null],
      // I11 (ID27): the four new reports; two open at their categories.
      "/reports/contractor/field_tasks": "none",
      "/reports/contractor/material_outgoing": [
        "reportSelector.level.materialOutgoing",
        "reportSelector.level.subcategory",
      ],
      "/reports/contractor/claims": [
        "reportSelector.level.claims",
        "reportSelector.level.subcategory",
      ],
      "/reports/contractor/sundry_claims": "none",
      // J29: filtered by supplier, material and specification, no levels.
      "/reports/contractor/material_returns": "none",
      "/reports/contractor/material_rejections": "none",
      // JB330 / JB334: filtered by their own bars, no levels.
      "/reports/contractor/equipment_inspections": "none",
      "/reports/contractor/material_samples": "none",
      "/reports/contractor/documents": [
        "reportSelector.level.documents",
        "reportSelector.level.documentSubcategory",
      ],
      "/reports/contractor/target": "none",
      // JB259: 项目现场费用总览, by project and dates only.
      "/reports/site-cost-overview": "none",
      "/reports/contractor/history": "none",
    });
  });

  it("opens 文件资料 (JB60) at the document archive, only for its readers", () => {
    const withArchive = reportLeaves(["report.view", "document.view"]);
    const project = withArchive.find((leaf) => leaf.labelKey === "nav.submodule.documentRecords");
    expect(project?.href).toBe("/reports/contractor/documents");
    expect(withArchive.map((leaf) => leaf.href)).toContain("/reports/contractor/target");

    const without = reportLeaves(["report.view"]).map((leaf) => leaf.href);
    expect(without).not.toContain("/reports/contractor/documents");
    expect(without).toContain("/reports/contractor/target");
  });
});

describe("工程进度's own reports (I8, ID24)", () => {
  it("are 日报告, 往日报告, 施工计划, 项目进度摘要 - in the client's order", () => {
    expect(PROGRESS_MENU.map((entry) => entry.key)).toEqual([
      "dailyReport",
      "pastDailyReports",
      "schedule",
      "progressSummary",
    ]);
    const names = PROGRESS_MENU.map((entry) =>
      entry.labelKey.split(".").reduce<unknown>(
        (node, part) => (node as Record<string, unknown>)[part],
        zh,
      ),
    );
    expect(names).toEqual(["日报告", "往日报告", "施工计划", "项目进度摘要"]);
  });

  it("moved 施工计划 off the first level, and every one of them still opens", () => {
    const first = reportLeaves(["report.view", "document.view"]).map((leaf) => leaf.href);
    expect(first).not.toContain("/reports/contractor/schedule");
    expect(first).not.toContain("/reports/contractor/daily_report");
    expect(first).not.toContain("/reports/contractor/progress_summary");
    expect(first).toContain("/reports/contractor/progress");
    for (const entry of PROGRESS_MENU) {
      expect(isRouteAllowed("MSE_TRACE", ["report_center"], entry.href), entry.href).toBe(true);
    }
  });

  it("opens 日报告 on its latest day and 往日报告 asking for the days", () => {
    const here = new URLSearchParams("project=p1&date_from=2026-10-01&date_to=2026-10-07&category=x");
    const [daily, past, schedule, summary] = PROGRESS_MENU;
    expect(progressMenuHref(daily, here)).toBe("/reports/contractor/daily_report?project=p1&latest=1");
    expect(progressMenuHref(past, here)).toBe(
      "/reports/contractor/daily_report?project=p1&date_from=2026-10-01&date_to=2026-10-07&range=1",
    );
    expect(progressMenuHref(schedule, here)).toBe(
      "/reports/contractor/schedule?project=p1&date_from=2026-10-01&date_to=2026-10-07",
    );
    expect(progressMenuHref(summary, new URLSearchParams())).toBe("/reports/contractor/progress_summary");
  });
});

describe("where a pick leads", () => {
  const here = new URLSearchParams(
    "project=p1&date_from=2026-10-01&date_to=2026-10-07&category=old&supplier=s0&page=3",
  );

  it("keeps the reader's project and dates and sets exactly the level picked", () => {
    expect(reportHref("/reports/contractor/progress", {}, here)).toBe(
      "/reports/contractor/progress?project=p1&date_from=2026-10-01&date_to=2026-10-07",
    );
    expect(
      reportHref(
        "/reports/contractor/equipment",
        { category: "major", subcategory: "minor" },
        here,
      ),
    ).toBe(
      "/reports/contractor/equipment?project=p1&date_from=2026-10-01&date_to=2026-10-07&category=major&subcategory=minor",
    );
    expect(
      reportHref("/reports/material-quantity", { category: "c1", supplier: "s1" }, new URLSearchParams()),
    ).toBe("/reports/material-quantity?category=c1&supplier=s1");
  });
});

describe("the page switcher stays off report pages (X15)", () => {
  it("knows the pages that carry 【选择报表】", () => {
    expect(isReportCenterPage("/reports/material-quantity")).toBe(true);
    expect(isReportCenterPage("/reports/material-cost")).toBe(true);
    expect(isReportCenterPage("/reports/contractor/documents")).toBe(true);
    expect(isReportCenterPage("/reports/contractor/history")).toBe(true);
    expect(isReportCenterPage("/receipts")).toBe(false);
    expect(isReportCenterPage("/reports/search")).toBe(false);
  });
});

function row(value: string, label: string, project_code = ""): ReportLevelRow {
  return { value, label, project_code, has_children: false };
}

describe("rows as the menu names them", () => {
  // JB29 (客户 10-26 事项 5): 「Applicationattachment、Fieldtaskphoto、
  // Recordattachment、Recordmessage 等系统内部英文名称，不应显示在客户页面」.
  const tZh = createTranslator({ locale: "zh", messages: zh });
  const translate = (key: string) => tZh(key as never);

  it("words every photo category itself, whatever label the server sends", () => {
    const worded = wordPhotoCategories(
      [
        row("MATERIAL_RECEIPT", "Material receiving"),
        row("PROGRESS", "Progress"),
        row("OTHER", "Other photos"),
      ],
      translate,
    );
    expect(worded.map((entry) => [entry.value, entry.label])).toEqual([
      ["MATERIAL_RECEIPT", "材料进场"],
      ["PROGRESS", "工程进度"],
      ["OTHER", "其他照片"],
    ]);
  });

  it("never shows a table's name: an unknown value is 「其他照片」, listed once", () => {
    const worded = wordPhotoCategories(
      [
        row("consultant_workflow.applicationattachment", "Applicationattachment"),
        row("contractor_ops.recordmessage", "Recordmessage"),
        row("future_app.newphoto", "Newphoto"),
      ],
      translate,
    );
    // The first is a table an old server named; it is 顾问申请 now.
    expect(worded.map((entry) => [entry.value, entry.label])).toEqual([
      ["CONSULTANT", "顾问申请"],
      ["OTHER", "其他照片"],
    ]);
  });

  it("guards the label: no input makes it print a table's name", () => {
    const tableLike = /^[a-z_]+\.[a-z_]+$|^(Applicationattachment|Fieldtaskphoto|Recordattachment|Recordmessage)$/;
    const inputs = [
      ...PHOTO_CATEGORIES,
      "consultant_workflow.applicationattachment",
      "contractor_ops.fieldtaskphoto",
      "contractor_ops.recordattachment",
      "contractor_ops.recordmessage",
      "Applicationattachment",
      "Recordmessage",
      "",
      "something.else",
    ];
    for (const input of inputs) {
      for (const messages of [zh, en, ms, zhTW]) {
        const t = createTranslator({ locale: "zh", messages });
        const label = photoCategoryLabel(input, (key) => t(key as never));
        expect(label, input).not.toMatch(tableLike);
        expect(label, input).not.toContain("photoCategory");
        expect(label.toLowerCase(), input).not.toContain("attachment.");
      }
    }
    expect(photoCategoryLabel("contractor_ops.recordattachment", translate)).toBe("其他照片");
  });

  it("names every category and origin in all four languages", () => {
    for (const messages of [zh, en, ms, zhTW]) {
      const t = createTranslator({ locale: "zh", messages });
      for (const key of PHOTO_CATEGORIES) {
        expect(t.has(`contractorReports.photoCategory.${key}` as never), key).toBe(true);
      }
      for (const key of ["SITE", "OFFICE", "ATTACHMENT", "MESSAGE", "OTHER"]) {
        expect(t.has(photoOriginKey(key) as never), key).toBe(true);
      }
    }
    expect(photoOriginKey("weird")).toBe("contractorReports.photoOrigin.OTHER");
  });

  it("reads an address naming tables (the client's screenshot) as their category", () => {
    expect(photoCategoryValue("receiving.receiptphoto,receiving.deliverynoteevidence")).toBe(
      "MATERIAL_RECEIPT",
    );
    expect(
      photoCategoryValue("site_operations.progressupdate,contractor_ops.siteprogressphoto"),
    ).toBe("PROGRESS");
    expect(photoCategoryValue("EQUIPMENT,WASTE")).toBe("EQUIPMENT,WASTE");
    expect(photoCategoryValue("haulage.taskphoto")).toBe("HAULAGE");
  });

  it("names the project beside a name two projects share, only with no project chosen", () => {
    const rows = [row("a", "打桩", "P1"), row("b", "打桩", "P2"), row("c", "屋顶", "P1")];
    expect(rows.map((entry) => levelRowName(entry, rows, false))).toEqual([
      "打桩 · P1",
      "打桩 · P2",
      "屋顶",
    ]);
    expect(levelRowName(rows[0], rows, true)).toBe("打桩");
  });
});

describe("a material report's export says what it was narrowed to (B3 #15)", () => {
  const t = createTranslator({ locale: "zh", messages: zh }) as unknown as (
    key: string,
    values?: Record<string, string>,
  ) => string;

  it("names the period and the material and supplier chosen", () => {
    expect(
      materialExportSubtitle(t, {
        level: "混凝土 › 南方建材",
        dateFrom: "2026-10-01",
        dateTo: "2026-10-07",
      }),
    ).toBe("期间：2026-10-01 至 2026-10-07 · 混凝土 › 南方建材");
  });

  it("leaves the period out when no dates are chosen, and marks an open end", () => {
    expect(materialExportSubtitle(t, { level: "全部材料 › 全部供应商" })).toBe(
      "全部材料 › 全部供应商",
    );
    expect(
      materialExportSubtitle(t, { level: "混凝土 › 全部供应商", dateFrom: "2026-10-01" }),
    ).toBe("期间：2026-10-01 至 … · 混凝土 › 全部供应商");
  });
});

describe("materialOptions (I19)", () => {
  it("lists materials only: a specification, 其他 included, is not a material", async () => {
    const { materialOptions } = await import("@/lib/report-menu");
    expect(
      materialOptions([
        { id: "rebar", name: "钢筋", parent: null },
        { id: "y12", name: "Y12", parent: "rebar" },
        { id: "other", name: "其他", parent: "rebar" },
        { id: "sand", name: "沙" },
      ]),
    ).toEqual([
      { value: "rebar", label: "钢筋" },
      { value: "sand", label: "沙" },
    ]);
  });
});

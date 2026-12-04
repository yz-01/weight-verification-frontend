/**
 * JB324 / JB325 / JB327–JB333 (客户 12-03 事项 2, 3, 5, 6, 7, 9, 10, 11): Multi
 * Engine packs each record's own complete PDF; 施工准证 is 施工准证 in packs
 * and in 报表中心.
 *
 * 「目前施工准证打包后显示为「整改」，请修正业务类型名称」「将资料包类型中的「安全
 * 事故证据」调整为「安全管理资料」，涵盖施工准证、整改记录及安全事故证据」.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { packageKindKey, packageKindName } from "@/lib/package-items";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;

function words(catalogue: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalogue);
}

const fake = (catalogue: unknown) => {
  const t = ((key: string) => String(words(catalogue, `multiEngine.${key}`))) as ((key: string) => string) & {
    has: (key: string) => boolean;
  };
  t.has = (key: string) => typeof words(catalogue, `multiEngine.${key}`) === "string";
  return t;
};

describe("JB327: a packed 施工准证 is named 施工准证, not 整改", () => {
  it("reads hazard_kind PERMIT as 施工准证 and a rectification as 整改", () => {
    expect(packageKindKey({ record_kind: "HAZARD", hazard_kind: "PERMIT" })).toBe("PERMIT");
    expect(packageKindKey({ record_kind: "HAZARD", hazard_kind: "HAZARD" })).toBe("HAZARD");
    expect(packageKindKey({ record_kind: "HAZARD" })).toBe("HAZARD");
    // A 材料出场 is never a permit, whatever it carries.
    expect(packageKindKey({ record_kind: "MATERIAL_OUTGOING", hazard_kind: "PERMIT" })).toBe("MATERIAL_OUTGOING");
    expect(packageKindName(fake(zh), { record_kind: "HAZARD", hazard_kind: "PERMIT" })).toBe("施工准证");
    expect(packageKindName(fake(zh), { record_kind: "HAZARD", hazard_kind: "HAZARD" })).toBe("整改");
  });

  it("has the word in all four languages, the same as the record centre's", () => {
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      expect(typeof words(catalogue, "multiEngine.kind.PERMIT"), locale).toBe("string");
      expect(words(catalogue, "multiEngine.kind.PERMIT"), locale).toBe(words(catalogue, "archiveQueue.kind.PERMIT"));
    }
    expect(en.multiEngine.kind.PERMIT).toBe("Permit to work");
  });

  it("every screen that lists a package's records passes the item whole to packageKindName", () => {
    for (const file of [
      "src/components/contractor-ops/multi-engine.tsx",
      "src/components/contractor-ops/package-review.tsx",
      "src/components/contractor-ops/package-exchange.tsx",
      "src/components/package-link/package-link.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toMatch(/packageKindName\((t|kinds), item\)/);
    }
  });
});

describe("JB327: 「安全事故证据」 is now 「安全管理资料」", () => {
  it("renames the type in all four languages and keeps its code", () => {
    expect(zh.multiEngine.type.SAFETY_INCIDENT).toBe("安全管理资料");
    expect(zhTW.multiEngine.type.SAFETY_INCIDENT).toBe("安全管理資料");
    expect(en.multiEngine.type.SAFETY_INCIDENT).toBe("Safety management records");
    expect(ms.multiEngine.type.SAFETY_INCIDENT).toBe("Rekod pengurusan keselamatan");
    expect(read("src/interfaces/contractor-ops.ts")).toContain('"SAFETY_INCIDENT"');
  });

  it("says what it covers under the type picker when it is chosen", () => {
    expect(zh.jb331.safetyTypeHint).toBe("施工准证、整改记录及安全事故证据");
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      expect(typeof words(catalogue, "jb331.safetyTypeHint"), locale).toBe("string");
    }
    const source = read("src/components/contractor-ops/multi-engine.tsx");
    expect(source).toMatch(/value === "SAFETY_INCIDENT" && \(\s*<p[^>]*data-safety-type-hint/);
  });
});

describe("JB329b: 报表中心 › 施工准证 has a permit's own columns", () => {
  const PERMIT_COLUMNS = [
    "permit_no",
    "application_no",
    "permit_work_name",
    "permit_status",
    "permit_valid_period",
    "permit_approved_by",
    "permit_approved_at",
    "applicant",
    "project",
  ];
  const lookup = (catalogue: unknown, key: string): string | null => {
    const value = words(catalogue, key);
    return typeof value === "string" ? value : null;
  };
  const codesOf = (catalogue: unknown) => (namespace: string) => {
    const node = words(catalogue, namespace);
    return node && typeof node === "object" ? Object.keys(node) : [];
  };

  it("labels every permit column in four languages", () => {
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      for (const key of PERMIT_COLUMNS) {
        expect(typeof words(catalogue, `contractorReports.column.${key}`), `${locale} ${key}`).toBe("string");
      }
    }
    expect(zh.contractorReports.column.permit_no).toBe("准证编号");
    expect(zh.contractorReports.column.application_no).toBe("申请编号");
    expect(zh.contractorReports.column.permit_work_name).toBe("施工事项名称");
    expect(zh.contractorReports.column.permit_valid_period).toBe("有效期限");
    expect(zh.contractorReports.column.permit_approved_by).toBe("批准人");
    expect(zh.contractorReports.column.permit_approved_at).toBe("批准时间");
  });

  it("words the status in permit words, in the preview and in the file", async () => {
    const { reportColumnValues, reportValueKey } = await import("@/lib/report-preview");
    expect(reportValueKey("safety", "permit_status", "VERIFIED", {})).toBe("permits.status.VERIFIED");
    const values = reportColumnValues("safety", PERMIT_COLUMNS, (key) => lookup(zh, key), codesOf(zh));
    expect(values.permit_status.VERIFIED).toBe("已批准");
    expect(values.permit_status.RECTIFICATION_SUBMITTED).toBe("待审批");
    expect(values.permit_status.RETURNED).toBe("已退回");
    // Not a rectification's 已验收.
    expect(Object.values(values.permit_status)).not.toContain(zh.safetyRectification.status.VERIFIED);
  });

  it("shows 批准时间 as a date and time", () => {
    const source = read("src/components/contractor-ops/contractor-report-workspace.tsx");
    const set = source.slice(source.indexOf("REPORT_DATE_TIME_COLUMNS"), source.indexOf("]);", source.indexOf("REPORT_DATE_TIME_COLUMNS")));
    expect(set).toContain('"permit_approved_at"');
  });
});

describe("JB331: a package takes each record's own complete PDF", () => {
  const source = read("src/components/contractor-ops/multi-engine.tsx");

  it("no longer offers per-part ticks for a packed record or when adding records", () => {
    // The package row's 「选择」 (the tick dialog's door) is gone.
    expect(source).not.toMatch(/onClick=\{\(\) => setTicking\(item\)\}/);
    // The add dialog's 照片 / DO / 文件 boxes are gone.
    expect(source).not.toMatch(/label=\{t\("include\.title"\)\}/);
    expect(source).not.toMatch(/setInclude\(/);
  });

  it("says in one line that each record goes in as its own complete PDF", () => {
    expect(zh.jb331.wholePdf).toBe("每笔记录会放进它原有的完整 PDF");
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      expect(typeof words(catalogue, "jb331.wholePdf"), locale).toBe("string");
    }
    // In the package's 内容 (a draft) and in the add dialog.
    expect(source.match(/data-whole-pdf-note/g)?.length).toBe(2);
    expect(source).toMatch(/\{isDraft && \(\s*<p[^>]*data-whole-pdf-note>\s*\{jb331\("wholePdf"\)\}/);
  });

  it("keeps add / remove / reorder of whole records", () => {
    expect(source).toContain("{moveButtons(index)}");
    expect(source).toContain("remove.mutate(item.id)");
    expect(source).toContain("addPackageItems(packageId, kind, picked, include)");
  });
});

describe("JB331-7: the package's PDF is made in the background (Lucas 12-04)", () => {
  const panel = read("src/components/contractor-ops/multi-engine.tsx");
  const review = read("src/components/contractor-ops/package-review.tsx");

  it("says 「PDF 生成中…好了会通知你」 and 「PDF 没有生成成功」 in four languages", () => {
    expect(zh.jb331.pdfBuilding).toBe("PDF 生成中…好了会通知你");
    expect(zh.jb331.pdfFailed).toBe("PDF 没有生成成功");
    expect(zh.jb331.rebuild).toBe("重新生成");
    for (const [locale, catalogue] of Object.entries(CATALOGUES)) {
      for (const key of [
        "jb331.pdfBuilding",
        "jb331.pdfFailed",
        "jb331.pdfBuildingReader",
        "jb331.pdfFailedReader",
        "jb331.rebuild",
        "jb331.rebuilding",
        "jb331.buildFailed",
        "errors.api.package_pdf_building",
        "errors.api.package_pdf_copy_building",
        "errors.api.package_pdf_failed",
        "audit.operation.package_pdf_rebuilt",
      ]) {
        expect(typeof words(catalogue, key), `${locale} ${key}`).toBe("string");
      }
    }
  });

  it("holds back 预览 / 导出 / 打印 / 发送 with the reason while it is made or failed", async () => {
    const { packagePdfPending } = await import("@/interfaces/contractor-ops");
    expect(packagePdfPending({ pdf_state: "BUILDING" })).toBe(true);
    expect(packagePdfPending({ pdf_state: "FAILED" })).toBe(true);
    expect(packagePdfPending({ pdf_state: "READY" })).toBe(false);
    expect(packagePdfPending({ pdf_state: "" })).toBe(false);
    expect(packagePdfPending({})).toBe(false);
    // The office's file buttons and its 发送, and the consultant's.
    expect(panel).toMatch(/omit=\{\["share"\]\}\s*disabled=\{pdfWaiting\}\s*disabledReason=\{pdfWaiting \? pdfReason : undefined\}/);
    expect(panel).toMatch(/disabled=\{Boolean\(packageSend\.busy\) \|\| pdfWaiting\}/);
    expect(review).toMatch(/disabled=\{pdfWaiting\}\s*disabledReason=\{pdfWaiting \? pdfReason : undefined\}/);
  });

  it("updates by itself while it is made, and offers 【重新生成】 to whoever may confirm", () => {
    for (const source of [panel, review]) {
      expect(source).toContain('refetchInterval: (query) => (query.state.data?.pdf_state === "BUILDING" ? 4000 : false)');
    }
    expect(panel).toMatch(/data-package-pdf-state="BUILDING"[\s\S]*jb331\("pdfBuilding"\)/);
    expect(panel).toMatch(/data-package-pdf-state="FAILED"[\s\S]*can\("package\.manage"\)[\s\S]*rebuild\.mutate\(\)/);
    expect(read("src/services/contractor-ops.service.ts")).toContain("/api/evidence-packages/${id}/rebuild_pdf/");
  });

  it("words the owner link's 「PDF 正在生成」 instead of 「找不到」", () => {
    const service = read("src/services/package-link.service.ts");
    expect(service).toMatch(/body\.code\.startsWith\("package_pdf_"\)/);
  });
});

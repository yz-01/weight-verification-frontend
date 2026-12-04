/**
 * JB330 (客户 12-03 事项 8): 设备检验 straight from the equipment list.
 *
 * 「在设备清单选择设备，点击「设备检验」，直接进入检验填写页面，无需先建立文档档案」
 * 「填写检验结果（合格／不合格）、检验人员、检验日期、有效期限，并上传检验报告及相关
 * 附件」「核对资料后，输入六位数密码确认归档，无需电子签名」「设备清单：自动同步最新
 * 检验结果、有效期限及过期状态，点击检验状态可查看完整检验资料」「设备档案：利用现有
 * 右侧空白区域，显示完整检验资料、报告附件及历史检验记录」「报表中心：支持按设备、检验
 * 结果及日期筛选、统计和导出」. Rendered to static markup (the runner has no DOM),
 * or read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { InspectionCounts } from "@/components/contractor-ops/report-counts";
import {
  canInspect,
  InspectionStateBadge,
  InspectionSummary,
  missingFields,
  validityOf,
} from "@/components/document-workflow/equipment-inspection";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { InspectionInfo, InspectionWithFiles } from "@/interfaces/document-workflow";
import { REPORT_FILTERS } from "@/lib/report-filters";
import { reportValueKey } from "@/lib/report-preview";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u1", role: "r1" }, can: () => true }),
}));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
      <TooltipProvider>{node}</TooltipProvider>
    </NextIntlClientProvider>,
  );
}

const inspection: InspectionWithFiles = {
  id: "i1",
  document: "d1",
  document_no: "DOC-016",
  target: "EQUIPMENT",
  equipment: "e1",
  equipment_no: "EQ0008",
  equipment_name: "Excavator",
  material: null,
  material_name: "",
  spec: null,
  spec_name: "",
  receipt: null,
  inspection_no: "INS-PRJ-0003-001",
  inspected_on: "2026-11-30",
  inspector: "safety officer",
  result: "PASS",
  report_date: null,
  valid_until: "2027-11-30",
  expiry: null,
  created_by_name: "mike",
  created_at: "2026-11-30T15:32:00Z",
  note: "boom checked",
  validity: "VALID",
  confirmed_by_name: "mike",
  confirmed_at: "2026-11-30T15:32:00Z",
  files: [
    {
      id: "v1",
      document: "d1",
      version_number: 1,
      file: "",
      original_name: "report.pdf",
      content_type: "application/pdf",
      byte_size: 10,
      sha256: "",
      note: "",
      created_by: null,
      uploaded_by_name: "mike",
      created_at: "2026-11-30T15:32:00Z",
    } as unknown as InspectionWithFiles["files"][number],
  ],
};

describe("what 【确认归档】 waits for", () => {
  const full = {
    result: "PASS" as const,
    inspector: "SIRIM",
    inspectedOn: "2026-12-01",
    validUntil: "2027-12-01",
    reports: [new File(["x"], "r.pdf")],
    checked: true,
  };
  it("is ready when everything is filled and ticked", () => {
    expect(missingFields(full)).toEqual([]);
  });
  it("needs 有效期限 for 合格 only", () => {
    expect(missingFields({ ...full, validUntil: "" })).toEqual(["valid_until"]);
    expect(missingFields({ ...full, result: "FAIL", validUntil: "" })).toEqual([]);
  });
  it("needs a report file and the tick 「我已核对资料」", () => {
    expect(missingFields({ ...full, reports: [] })).toEqual(["report_files"]);
    expect(missingFields({ ...full, checked: false })).toEqual(["confirmed"]);
    expect(missingFields({ ...full, result: "", inspector: " ", inspectedOn: "" })).toEqual([
      "result",
      "inspector",
      "inspected_on",
    ]);
  });
});

describe("the state shown on the list", () => {
  it("reads 有效 / 30 天内到期 / 已过期 / 不合格", () => {
    expect(validityOf({ ...inspection, validity: undefined, expiry: null })).toBe("VALID");
    expect(validityOf({ ...inspection, validity: undefined, expiry: "EXPIRING" })).toBe("EXPIRING");
    expect(validityOf({ ...inspection, validity: undefined, result: "FAIL" })).toBe("FAIL");
    const markup = render(<InspectionStateBadge inspection={{ ...inspection, validity: "EXPIRED" }} />);
    expect(markup).toContain("已过期");
    expect(markup).toContain("有效期至");
  });
  it("opens the whole record when clicked", () => {
    const markup = render(<InspectionStateBadge inspection={inspection} onOpen={() => undefined} />);
    expect(markup).toContain("<button");
    expect(markup).toContain(zh.jb330.open);
  });
  it("only a machine on site takes an inspection (JB54 kept)", () => {
    expect(canInspect({ status: "ON_SITE" })).toBe(true);
    expect(canInspect({ status: "MAINTENANCE" })).toBe(true);
    expect(canInspect({ status: "OFF_SITE" })).toBe(false);
  });
});

describe("设备档案's right-hand side", () => {
  it("shows every field, the confirmer and time, and the report files", () => {
    const markup = render(<InspectionSummary inspection={inspection} onOpen={() => undefined} />);
    for (const text of ["INS-PRJ-0003-001", "合格", "safety officer", "boom checked", "mike", "report.pdf", "DOC-016"]) {
      expect(markup).toContain(text);
    }
    expect(markup).toContain(zh.jb330.confirmedBy);
  });
  it("is drawn in the 设备档案 and the list has the button and the state", () => {
    const lists = read("src/components/contractor-ops/office-module-lists.tsx");
    const dialog = lists.slice(lists.indexOf("export function MachineRecordDialog("), lists.indexOf("function refreshEquipment("));
    expect(dialog).toContain("aside={");
    expect(dialog).toContain("<EquipmentInspectionPanel");
    expect(dialog).toContain("<EquipmentInspectionDialog machine={machine}");
    expect(dialog).toContain("<DocumentInPlace");
    expect(lists).toContain("<EquipmentInspectionButton machine={row.original}");
    expect(lists).toContain('can("inspection.record")');
    expect(lists).toContain("onOpen={(inspection) => setInspectionDocument(inspection.document)}");
  });
  it("files in one step and sends the PIN request to the server", () => {
    const source = read("src/components/document-workflow/equipment-inspection.tsx");
    expect(source).toContain('form.append("target", "EQUIPMENT")');
    expect(source).toContain('form.append("report_files", file)');
    expect(source).toContain('form.append("confirmed", checked ? "true" : "")');
    expect(source).toContain("fileInspection(form)");
    // No drawn signature (「无需电子签名」).
    expect(source).not.toContain("SignaturePad");
    const service = read("src/services/document-workflow.service.ts");
    expect(service).toContain('"/api/documents/file_inspection/"');
    expect(service).toContain('"/api/documents/equipment_inspections/"');
  });
});

describe("报表中心 → 设备检验", () => {
  it("filters by 设备, 检验结果 and 有效状态 and words the codes", () => {
    expect(REPORT_FILTERS.equipment_inspections).toEqual(["equipment", "result", "validity"]);
    expect(reportValueKey("equipment_inspections", "validity", "EXPIRING", {})).toBe("jb330.state.EXPIRING");
    expect(reportValueKey("equipment_inspections", "result", "FAIL", {})).toBe("documents.inspection.result.FAIL");
  });
  it("shows the counts", () => {
    const markup = render(<InspectionCounts counts={{ total: 4, pass: 3, fail: 1, expiring: 2, expired: 0 }} />);
    expect(markup).toContain("检验统计");
    expect(markup).toContain("30 天内到期");
  });
  it("is in the menu and the route list", () => {
    expect(read("src/lib/navigation.ts")).toContain('"/reports/contractor/equipment_inspections"');
    expect(read("src/app/(dashboard)/reports/contractor/[reportType]/page.tsx")).toContain('"equipment_inspections"');
  });
});

describe("words in four languages", () => {
  const keys = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`))
      : [prefix];
  it("has the same jb330 keys everywhere, and says 你 never 您", () => {
    const expected = keys(zh.jb330).sort();
    for (const messages of [zhTW, en, ms]) expect(keys(messages.jb330).sort()).toEqual(expected);
    expect(JSON.stringify(zh.jb330)).not.toContain("您");
    expect(JSON.stringify(zhTW.jb330)).not.toContain("您");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.contractorReports.type.equipment_inspections).toBeTruthy();
      expect(messages.contractorReports.column.validity).toBeTruthy();
      expect(messages.errors.api.inspection_incomplete).toBeTruthy();
    }
  });
  it("renders in English too", () => {
    const markup = render(<InspectionStateBadge inspection={inspection} />, en, "en");
    expect(markup).toContain("Valid");
  });
  it("is the same InspectionInfo the list already reads", () => {
    const row: InspectionInfo = inspection;
    expect(row.document).toBe("d1");
  });
});

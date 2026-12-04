/**
 * JB334 (客户 12-03 事项 12): 材料取样 and its 检测.
 *
 * 「进场时取样：…同时通过独立的取样拍照区域记录样品」「后期取样：选择原有材料进场记录，
 * 单独拍摄取样照片及填写备注，无需重新填写收货数量」「在材料管理下设置独立的「材料取样
 * （Material Sampling）」栏目」「支持按材料名称、规格、供应商、取样日期、进场编号及检测
 * 结果搜索」「勾选对应记录，点击「材料检测」…输入六位数密码确认归档」「同一笔取样记录
 * 支持多份检测报告」. Rendered to static markup (the runner has no DOM), or read in
 * the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { SampleCounts } from "@/components/contractor-ops/report-counts";
import { missingTestFields, oneProject, suggestedPlace } from "@/components/document-workflow/material-test";
import { DeliverySampling, emptySample, receiptLabel } from "@/components/field-staff/material-sampling";
import { SampleReports, SampleStateBadge, testRefusal } from "@/components/receipts/material-samples";
import { materialTabClosed, materialTabHref } from "@/components/receipts/material-tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MaterialSample } from "@/interfaces/material-sample";
import { REPORT_FILTERS } from "@/lib/report-filters";
import { reportValueKey } from "@/lib/report-preview";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { appendDeliverySamples } from "@/services/material-sample.service";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u1", role: "r1" }, can: () => true }),
}));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const sample = (over: Partial<MaterialSample> = {}): MaterialSample => ({
  id: "s1",
  sample_no: "SMP-PRJ-0003-001",
  project: "p1",
  project_name: "PUTRA_MAS",
  receipt: "r1",
  receipt_no: "MI-PRJ-0003-042",
  receipt_at: "2026-12-01T08:00:00Z",
  supplier_name: "BRC Sdn Bhd",
  line: null,
  material_name: "Concrete",
  material_specification: "G30",
  source: "AT_DELIVERY",
  quantity: "6",
  unit: "cube",
  note: "",
  taken_at: "2026-12-01T08:00:00Z",
  taken_by_name: "ali",
  latitude: "3.1",
  longitude: "101.6",
  test_state: "PARTIAL",
  reports: [
    {
      id: "a", document: "d7", document_no: "DOC-020", inspection_no: "INS-PRJ-0003-004", result: "FAIL",
      inspector: "SIRIM", inspected_on: "2026-12-08", report_date: "2026-12-08", note: "",
      confirmed_by_name: "mike", confirmed_at: "2026-12-08T10:00:00Z",
    },
    {
      id: "b", document: "d28", document_no: "DOC-031", inspection_no: "INS-PRJ-0003-009", result: "PASS",
      inspector: "SIRIM", inspected_on: "2026-12-29", report_date: "2026-12-29", note: "",
      confirmed_by_name: "mike", confirmed_at: "2026-12-29T10:00:00Z",
    },
  ],
  photo_count: 2,
  ...over,
});

describe("进场时取样 on the delivery's form", () => {
  it("is its own optional box, sent with the delivery only when a sample has photos", () => {
    const data = new FormData();
    appendDeliverySamples(data, [emptySample("TONNE")]);
    expect(data.get("samples")).toBeNull();
    const photo = new File(["x"], "s.jpg", { type: "image/jpeg" });
    appendDeliverySamples(data, [{ photos: [photo], quantity: "2", unit: "bag", note: "slump" }]);
    expect(JSON.parse(String(data.get("samples")))).toEqual([{ quantity: "2", unit: "bag", note: "slump", line: "1" }]);
    expect(data.getAll("sample_photos_0")).toHaveLength(1);
    const markup = render(<DeliverySampling value={[]} onChange={() => undefined} unit="TONNE" />);
    expect(markup).toContain("取样拍照（可选）");
    expect(markup).toContain("加一个取样");
  });
  it("sits under the delivery's photos and goes in the same submission (offline queue included)", () => {
    const panel = read("src/components/field-staff/field-records-panel.tsx");
    const photos = panel.indexOf("<DeliveryNoteReadStatus reader={ocr} />");
    const box = panel.indexOf("<DeliverySampling value={samples} onChange={setSamples} unit={unit} />");
    expect(photos).toBeGreaterThan(0);
    expect(box).toBeGreaterThan(photos);
    expect(panel).toContain("        samples,\n      });");
    expect(read("src/services/contractor.service.ts")).toContain("appendDeliverySamples(data, payload.samples);");
    expect(read("src/services/offline-sync.service.ts")).toContain("samples: job.payload.samples?.map(");
  });
});

describe("后期取样 from 现场记录", () => {
  it("is a tile with its own screen, and asks no delivery quantity", () => {
    const panel = read("src/components/field-staff/field-records-panel.tsx");
    expect(panel).toContain('{ key: "sampling", permission: "receipt.create"');
    expect(panel).toContain("<LaterSamplePanel");
    const later = read("src/components/field-staff/material-sampling.tsx");
    const screen = later.slice(later.indexOf("export function LaterSamplePanel("));
    expect(screen).toContain('form.append("receipt"');
    expect(screen).not.toContain('"quantity_received"');
    expect(screen).toContain("<LocationField");
  });
  it("names each delivery by number, material and date", () => {
    expect(
      receiptLabel(
        { id: "r", receipt_no: "MI-1", material_name: "Sand", material_specification: "", supplier_name: "", captured_at: "2026-12-01", lines: [] },
        (value) => value.slice(0, 10),
      ),
    ).toBe("MI-1 · Sand · 2026-12-01");
  });
});

describe("材料管理 → 材料取样", () => {
  it("is a menu entry and a tab of 材料管理, with its own page", () => {
    expect(read("src/lib/navigation.ts")).toContain('"/material-samples"');
    expect(materialTabHref("samples", undefined)).toBe("/material-samples");
    expect(materialTabClosed("samples", undefined)).toBe(false);
    expect(read("src/app/(dashboard)/material-samples/page.tsx")).toContain("<MaterialSamples />");
  });
  it("filters by 材料名称、规格、供应商、取样日期、进场编号 and 检测结果", () => {
    const page = read("src/components/receipts/material-samples.tsx");
    for (const key of ['"material"', '"spec"', '"supplier"', '"receipt_no"', '"date_from"', '"date_to"', '"test_state"']) {
      expect(page).toContain(key);
    }
  });
  it("tests ticked samples of one project", () => {
    const t = (key: string) => key;
    expect(testRefusal([], t)).toBe("tickFirst");
    expect(testRefusal([sample(), sample({ id: "s2", project: "p2" })], t)).toBe("oneProject");
    expect(testRefusal([sample(), sample({ id: "s2" })], t)).toBeUndefined();
    expect(oneProject([sample()])).toBe(true);
  });
  it("shows every report of a sample in date order, each opening its document", () => {
    const markup = render(<SampleReports sample={sample()} onOpenDocument={() => undefined} />);
    expect(markup.indexOf("INS-PRJ-0003-004")).toBeLessThan(markup.indexOf("INS-PRJ-0003-009"));
    expect(render(<SampleStateBadge state="PARTIAL" />)).toContain("部分");
    expect(render(<SampleStateBadge state="UNTESTED" />)).toContain("未检测");
  });
  it("shows the delivery's own samples on its record", () => {
    expect(read("src/components/receipts/view-receipt.tsx")).toContain("<ReceiptSamples receiptId={data.id} />");
  });
});

describe("材料检测", () => {
  it("suggests 报告与检测 and waits for every field, the report and the tick", () => {
    const place = suggestedPlace(
      [{ id: "c1", code: "DOC-REPORT", name: "报告与检测" }],
      [{ id: "s1", category: "c1", needs_inspection: true }],
    );
    expect(place).toEqual({ category: "c1", subcategory: "s1" });
    const full = {
      category: "c1", subcategory: "s1", result: "PASS" as const, inspector: "SIRIM", reportDate: "2026-12-08",
      reports: [new File(["x"], "r.pdf")], checked: true,
    };
    expect(missingTestFields(full)).toEqual([]);
    expect(missingTestFields({ ...full, reports: [], checked: false })).toEqual(["report_files", "confirmed"]);
  });
  it("sends the samples to the one-step filing (photos by reference, PIN from the server)", () => {
    const source = read("src/components/document-workflow/material-test.tsx");
    expect(source).toContain('form.append("target", "MATERIAL")');
    expect(source).toContain('form.append("samples", sample.id)');
    expect(source).not.toContain("sample_photos");
    expect(source).not.toContain("SignaturePad");
  });
});

describe("报表中心 → 材料取样", () => {
  it("filters and words the 检测结果, and shows the counts", () => {
    expect(REPORT_FILTERS.material_samples).toEqual(["material", "specification", "supplier", "test_state"]);
    expect(reportValueKey("material_samples", "test_state", "PARTIAL", {})).toBe("jb334.state.PARTIAL");
    const markup = render(<SampleCounts counts={{ total: 3, untested: 1, pass: 1, fail: 0, partial: 1 }} />);
    expect(markup).toContain("检测统计");
  });
});

describe("words in four languages", () => {
  const keys = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`))
      : [prefix];
  it("has the same jb334 keys everywhere, and says 你 never 您", () => {
    const expected = keys(zh.jb334).sort();
    for (const messages of [zhTW, en, ms]) expect(keys(messages.jb334).sort()).toEqual(expected);
    expect(JSON.stringify(zh.jb334)).not.toContain("您");
    expect(zh.jb334.menu).toBe("材料取样（Material Sampling）");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.contractorReports.type.material_samples).toBeTruthy();
      expect(messages.errors.api.sample_incomplete).toBeTruthy();
    }
  });
});

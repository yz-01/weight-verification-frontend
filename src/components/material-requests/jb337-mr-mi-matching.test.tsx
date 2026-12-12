/**
 * JB337 / JB338 / JB341 (客户 12-03 事项 15, 16, 19).
 *
 * 事项 15: 「根据项目、材料名称、规格及单位，自动推荐符合条件的MR，由工作人员确认关联。」
 * 「完全不匹配的MR，禁止关联及归档。」「没有MR的实际收货，应允许通过授权确认后独立归档，
 * 不需要强行关联其他MR。」
 * 事项 16: 「已归档的MI允许授权人员更正材料名称、规格、数量、遗漏材料及错误的MR关联，通过
 * 六位数密码确认。」
 * 事项 19: 「尚未确认验收的数量，不得计入实际签收数量及扣减尚未收货数量。」「不得强制关联或
 * 阻止正常收货确认。」
 *
 * The server holds every rule (backend `test_jb337_mr_mi_matching`); here the
 * screens show it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { LinkableRequest } from "@/interfaces/material-request-link";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-office", full_name: "mike", is_field_staff: false },
    can: () => true,
  }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/receipts",
}));

const { RequestLinkPicker } = await import("@/components/material-requests/request-links");

function render(node: React.ReactNode, seed?: (client: QueryClient) => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["material-units", "active"], []);
  client.setQueryData(["material-units", "all"], []);
  seed?.(client);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function request(overrides: Partial<LinkableRequest> = {}): LinkableRequest {
  return {
    id: "mr-11",
    request_no: "MR-PRJ-0003-011",
    request_type: "MATERIAL",
    request_kind_name: "",
    subject: "",
    material_name: "BRC",
    specification: "A8",
    quantity: "100.000",
    unit: "PIECE",
    lines: [
      { material_name: "BRC", specification: "A8", quantity: "100.000", unit: "PIECE" },
      { material_name: "BRC", specification: "A7", quantity: "50.000", unit: "PIECE" },
    ],
    status: "APPROVED",
    execution_status: "IN_PROGRESS",
    execution_lines: null,
    created_at: "2026-12-01T07:53:00Z",
    project: "p-3",
    ...overrides,
  };
}

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("关联申请: recommended first, the completely unmatched refused (事项 15)", () => {
  const mr001 = request({
    id: "mr-1",
    request_no: "MR-PRJ-0003-001",
    material_name: "钢筋",
    specification: "Y32",
    lines: [{ material_name: "钢筋", specification: "Y32", quantity: "300.000", unit: "TONNE" }],
    fit: "none",
    matched_lines: [],
  });
  const mr011 = request({
    fit: "recommended",
    matched_lines: [{ material_name: "BRC", specification: "A7", unit: "PIECE", quantity: "50.000" }],
  });

  it("marks the matching MR 推荐 with its matching line, greys the one holding none of it", () => {
    const html = render(<RequestLinkPicker project="p-3" value={[]} onChange={() => {}} record="mi-42" />, (client) =>
      client.setQueryData(["material-request-links", "options", "p-3", "mi-42"], { results: [mr001, mr011] }),
    );
    expect(html).toContain(zh.jb337.fit.recommended);
    expect(html).toContain("相符：BRC A7 50.000");
    expect(html).toContain(zh.jb337.fit.recommendedHelp);
    expect(html).toContain(zh.jb337.fit.none);
    // The unmatched MR is last and cannot be ticked; nothing is ticked for the person.
    expect(html.indexOf("MR-PRJ-0003-011")).toBeLessThan(html.indexOf("MR-PRJ-0003-001"));
    const refused = html.slice(html.indexOf('data-request-fit="none"'));
    expect(refused).toContain("disabled");
    expect(html).not.toContain('aria-checked="true"');
  });

  it("the phone form judges the list by the material it will send, never ticks or requires one", () => {
    const form = source("src/components/field-staff/field-records-panel.tsx");
    expect(form).toContain("materials={fitMaterials}");
    expect(form).toContain('tLink337("phoneHelp")');
    expect(form).toContain('useDraftState<string[]>("materialRequests", [])');
    expect(source("src/components/material-requests/request-links.tsx")).toContain(
      'record={kind === "MATERIAL_RECEIPT" ? recordId : undefined}',
    );
    expect(source("src/services/material-request-link.service.ts")).toContain("materials: JSON.stringify(fitFor.materials)");
  });
});

describe("确认归档: an unmatched link blocks, no MR may be archived on its own (事项 15, 19)", () => {
  const panel = source("src/components/shared/record-closure.tsx");

  it("lists 「关联的 MR 里没有…」 and offers 「没有对应的 MR，确认独立归档」 with a reason", () => {
    expect(panel).toContain('code === "mr_no_match"');
    expect(panel).toContain('t337("noMatch")');
    expect(panel).toContain("state.data.standalone_allowed");
    expect(panel).toContain('t337("standaloneOption")');
    expect(panel).toContain('t337("standaloneDefault")');
    expect(panel).toContain('t337("standaloneDone"');
    expect(source("src/services/contractor-ops.service.ts")).toContain(
      "without_request: true, without_request_reason: standalone.reason",
    );
    expect(zh.jb337.archive.standaloneOption).toBe("没有对应的 MR，确认独立归档");
    expect(zh.jb337.archive.standaloneDefault).toBe("没有 MR 的实际收货");
  });

  it("the record list shows 「无 MR」", () => {
    expect(source("src/components/receipts/receipts.tsx")).toContain('t("jb337.list.noMr")');
    expect(zh.jb337.list.noMr).toBe("无 MR");
  });
});

describe("授权更正 of an archived MI (事项 16)", () => {
  it("is offered on an archived 材料进场 to whoever corrects deliveries, in the office", () => {
    const page = source("src/components/receipts/view-receipt.tsx");
    expect(page).toContain(
      'archived && can("receipt.update") && !data.superseded_by && data.movement_type === "ENTRY"',
    );
    expect(page).toContain("<ArchivedCorrectionDialog");
    const dialog = source("src/components/receipts/archived-correction-dialog.tsx");
    expect(dialog).toContain("correctArchivedReceipt(");
    // JB406: the links stay as they are with MR／其他申请 switched off.
    expect(dialog).toContain("requests: requestsOff ? undefined : value");
    expect(dialog).toContain("<MaterialLinesEditor");
    expect(dialog).toContain("materials={fitMaterials}");
    expect(source("src/services/material-request-link.service.ts")).toContain("/correct_archived/");
    // The phone never shows it.
    expect(source("src/components/field-staff/field-records-panel.tsx")).not.toContain("ArchivedCorrectionDialog");
  });

  it("names the link change in the history", () => {
    expect(zh.recordCorrection.field.material_requests).toBe("关联申请");
  });
});

describe("申请累计: only accepted deliveries count (事项 19)", () => {
  it("shows a waiting quantity apart, under MI, and says the page counts by project", () => {
    const tab = source("src/components/material-requests/totals-tab.tsx");
    expect(tab).toContain('tRoot("jb337.totals.pending"');
    expect(tab).toContain("row.mi_pending_quantity");
    expect(tab).toContain('tRoot("jb337.totals.byProject")');
    expect(tab).toContain('tRoot("jb337.totals.notCounted")');
    expect(zh.jb337.totals.pending.replace("{quantity}", "30.000").replace("{unit}", "吨")).toBe("另有 30.000 吨待验收");
  });
});

describe("words", () => {
  it("are in four languages with the same placeholders, 你 never 您", () => {
    const keys = (tree: Record<string, unknown>, prefix = ""): string[] =>
      Object.entries(tree).flatMap(([key, value]) =>
        value && typeof value === "object" ? keys(value as Record<string, unknown>, `${prefix}${key}.`) : [`${prefix}${key}`],
      );
    const base = keys(zh.jb337).sort();
    for (const catalogue of [zhTW, en, ms]) {
      expect(keys(catalogue.jb337).sort()).toEqual(base);
    }
    for (const catalogue of [zh, zhTW, en, ms]) {
      expect(catalogue.errors.api.material_request_no_match).toContain("{reference}");
      for (const code of ["receipt_standalone_reason_required", "receipt_standalone_linked", "receipt_not_archived"] as const) {
        expect(catalogue.errors.api[code]).toBeTruthy();
      }
      for (const op of ["receipt_archived_without_request", "receipt_archived_corrected"] as const) {
        expect(catalogue.audit.operation[op]).toBeTruthy();
      }
      expect(catalogue.jb337.totals.pending).toContain("{quantity}");
      expect(catalogue.jb337.archive.standaloneDone).toContain("{name}");
    }
    expect(JSON.stringify(zh.jb337) + JSON.stringify(zhTW.jb337)).not.toMatch(/您/);
  });
});

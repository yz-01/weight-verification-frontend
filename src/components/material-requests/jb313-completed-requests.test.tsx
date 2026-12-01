/**
 * JB313 (客户 11-30 事项 3, 图 2、图 3): 「已完成的MR应自动从手机端待关联列表消失，避免重复收货或
 * 错误关联。后台继续保留完整历史记录，供日后查询及追溯。」
 *
 * The server leaves a 已完成 request out of the picker and refuses a new link
 * to it; here: the picker shows each request's 执行状态 and 「已收 x / 批准 y」,
 * keeps a record's own links (the office window) even once 已完成, and the
 * forms read the list again after the refusal.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/interfaces/api";
import type { LinkableRequest } from "@/interfaces/material-request-link";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-site", full_name: "ah ong", is_field_staff: true },
    can: () => true,
  }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/field",
}));

const { RequestLinkPicker, refreshLinkOptionsAfter } = await import("@/components/material-requests/request-links");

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
    id: "mr-9",
    request_no: "MR-PRJ-0003-009",
    request_type: "MATERIAL",
    request_kind_name: "",
    subject: "",
    material_name: "BRC",
    specification: "A7",
    quantity: "12.000",
    unit: "TONNE",
    lines: [{ material_name: "BRC", specification: "A7", quantity: "12.000", unit: "TONNE" }],
    status: "APPROVED",
    execution_status: "PENDING",
    execution_lines: [
      { material_name: "BRC", specification: "A7", unit: "TONNE", approved_quantity: "12.000", received_quantity: "0.000" },
    ],
    created_at: "2026-11-29T07:53:00Z",
    project: "p-3",
    ...overrides,
  };
}

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("the phone's 关联申请 list (JB313)", () => {
  it("shows 已批准 with the 执行状态 and how much is received of what was approved", () => {
    const html = render(<RequestLinkPicker project="p-3" value={[]} onChange={() => {}} />, (client) =>
      client.setQueryData(["material-request-links", "options", "p-3"], { results: [request()] }),
    );
    expect(html).toContain(zh.materialRequest.status.APPROVED);
    expect(html).toContain(zh.materialRequest.execution.PENDING);
    expect(html).toContain('data-execution-status="PENDING"');
    expect(html).toContain("已收 0.000 / 批准 12.000");
  });

  it("the office window keeps a record's own link to a 已完成 request, to be taken off", () => {
    const done = request({ id: "mr-8", request_no: "MR-PRJ-0003-008", execution_status: "COMPLETED" });
    const html = render(
      <RequestLinkPicker project="p-3" value={["mr-8"]} onChange={() => {}} pinned={[done]} />,
      (client) => client.setQueryData(["material-request-links", "options", "p-3"], { results: [request()] }),
    );
    expect(html).toContain("MR-PRJ-0003-008");
    expect(html).toContain(zh.materialRequest.execution.COMPLETED);
    expect(html).toContain("MR-PRJ-0003-009");
    expect(html.match(/role="checkbox"/g)?.length).toBe(2);
    expect(source("src/components/material-requests/request-links.tsx")).toContain("pinned={data.links}");
  });

  it("a request ticked on a form left open that is 已完成 now: said so, with one press to untick", () => {
    const html = render(<RequestLinkPicker project="p-3" value={["mr-9", "mr-7"]} onChange={() => {}} />, (client) =>
      client.setQueryData(["material-request-links", "options", "p-3"], { results: [request()] }),
    );
    expect(html).toContain('data-slot="request-link-dropped"');
    expect(html).toContain("你勾的申请里有 1 张已经收齐（已完成），不能再关联。");
    expect(html).toContain(zh.jb279.link.completedUntick);
  });

  it("a 材料退场 / 领用 is still offered a 已完成 MR, marked so (audit A1)", () => {
    const done = request({ id: "mr-8", request_no: "MR-PRJ-0003-008", execution_status: "COMPLETED" });
    const html = render(
      <RequestLinkPicker project="p-3" value={["mr-8"]} onChange={() => {}} kind="MATERIAL_OUTGOING" />,
      (client) => client.setQueryData(["material-request-links", "options", "p-3", "MATERIAL_OUTGOING"], { results: [done] }),
    );
    expect(html).toContain("MR-PRJ-0003-008");
    expect(html).toContain(zh.materialRequest.execution.COMPLETED);
    expect(html).not.toContain('data-slot="request-link-dropped"');
    for (const form of [
      "src/components/contractor-ops/operations-workspaces.tsx",
      "src/components/contractor-ops/material-issue.tsx",
    ]) {
      expect(source(form), form).toContain('kind="MATERIAL_OUTGOING"');
    }
    expect(source("src/components/field-staff/field-records-panel.tsx")).not.toContain('kind="MATERIAL_OUTGOING"');
    expect(source("src/services/material-request-link.service.ts")).toContain("{ project, kind }");
  });

  it("reads the list again when the server refused a request that became 已完成", () => {
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    refreshLinkOptionsAfter(client, new ApiError("x", 409, {}, "material_request_completed", { reference: "MR-PRJ-0003-007" }));
    expect(spy).toHaveBeenCalledWith({ queryKey: ["material-request-links", "options"] });
    spy.mockClear();
    refreshLinkOptionsAfter(client, new ApiError("x", 400, {}, "material_request_link_invalid"));
    expect(spy).not.toHaveBeenCalled();
    for (const form of [
      "src/components/field-staff/field-records-panel.tsx",
      "src/components/contractor-ops/operations-workspaces.tsx",
      "src/components/contractor-ops/material-issue.tsx",
    ]) {
      expect(source(form), form).toContain("refreshLinkOptionsAfter(");
    }
  });

  it("is worded in four languages, 你 not 您", () => {
    for (const catalogue of [zh, zhTW, en, ms]) {
      expect(catalogue.errors.api.material_request_completed).toContain("{reference}");
      expect(catalogue.jb279.link.completedDropped).toContain("{count}");
      expect(catalogue.jb279.link.completedUntick).toBeTruthy();
    }
    expect(zh.errors.api.material_request_completed).toContain("已经收齐（已完成），不能再关联");
    expect(zh.errors.api.material_request_completed + zh.jb279.link.completedDropped).not.toContain("您");
  });
});

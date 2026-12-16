/**
 * JB414 (客户 12-14 图10 / 图11): 交易资料 on the 地磅单 - 地磅单, 转账凭证
 * （回收商上传）and e-Invoice（建筑商上传）. The server side is
 * settlement.tests.test_jb414_einvoice.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { TicketEInvoiceCard } from "@/interfaces/jb414";
import type { WeighTicket } from "@/interfaces/weigh-ticket";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { TicketDocuments, TicketDocumentsView } = await import("@/components/weighing/ticket-documents");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function leaves(tree: unknown, prefix = ""): string[] {
  if (typeof tree !== "object" || tree === null) return [prefix];
  return Object.entries(tree).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key));
}

const TICKET = {
  id: "g-1",
  opened_id: "g-1",
  viewer: "RECYCLER",
  waiting_for_recycler: false,
  session_no: "SC-01-261214-001",
  ticket_status: "CONFIRMED",
  order: {
    id: "d-1",
    dispatch_no: "DS-PRJ-0003-001",
    contractor_name: "ABC建筑有限公司",
    project_name: "PUTRA_MAS",
    project_code: "PRJ-0003",
    state: "WEIGHED",
  },
  settlement: null,
} as unknown as WeighTicket;

const NOTHING: TicketEInvoiceCard = {
  session_id: "g-1",
  viewer: "RECYCLER",
  current: null,
  history: [],
  can_upload: false,
  upload_blocked_reason: "not_builder",
};

const ROW = {
  id: "e-2",
  invoice_no: "EINV-2026-0002",
  document: "https://cdn.example/einvoice-2.pdf",
  file_name: "einvoice-2.pdf",
  notes: "",
  replaces: "e-1",
  created_at: "2026-12-14T06:30:00Z",
  uploaded_by_name: "李经理",
  uploaded_by_company: "ABC建筑有限公司",
};

describe("JB414 交易资料 on the 地磅单", () => {
  it("shows the three cards, the recycler waiting for both uploads and no upload button", () => {
    const html = render(<TicketDocumentsView ticket={TICKET} card={NOTHING} />);
    expect(html).toContain("交易资料");
    expect(html).toContain("待完善资料");
    expect(html).toContain("地磅单");
    expect(html).toContain("已确认");
    expect(html).toContain("转账凭证（回收商上传）");
    expect(html).toContain("等待回收商上传");
    expect(html).toContain("e-Invoice（建筑商上传）");
    expect(html).toContain("等待 ABC建筑有限公司 上传 e-Invoice");
    expect(html).not.toContain("data-jb414-upload");
  });

  it("says the 地磅单 is made only after two weighings (客户 12-17 事项 6)", () => {
    const pending = { ...TICKET, ticket_status: "PENDING_CONFIRMATION" } as WeighTicket;
    const html = render(<TicketDocumentsView ticket={pending} card={NOTHING} />);
    expect(html).toContain("两次过磅后自动生成");
    expect(html).toContain('data-done="false" data-jb414-doc="ticket"');
  });

  it("gives the builder 【上传 e-Invoice】", () => {
    const builder = { ...TICKET, viewer: "CONTRACTOR" } as WeighTicket;
    const html = render(
      <TicketDocumentsView
        ticket={builder}
        card={{ ...NOTHING, viewer: "CONTRACTOR", can_upload: true, upload_blocked_reason: null }}
      />,
    );
    expect(html).toContain("上传 e-Invoice");
    expect(html).toMatch(/<button[^>]*data-jb414-upload[^>]*>/);
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-jb414-upload/);
  });

  it("greys the builder's button with the reason when the account may not upload", () => {
    const builder = { ...TICKET, viewer: "CONTRACTOR" } as WeighTicket;
    const html = render(
      <TicketDocumentsView
        ticket={builder}
        card={{ ...NOTHING, viewer: "CONTRACTOR", can_upload: false, upload_blocked_reason: "no_permission" }}
      />,
    );
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>/);
    expect(html).toContain("你的账号不能上传 e-Invoice，请找公司管理员开通");
  });

  it("shows the slips, the e-Invoice in force with its number, time and who, and the earlier one", () => {
    const paid = {
      ...TICKET,
      viewer: "CONTRACTOR",
      settlement: {
        id: "s-1",
        state: "ISSUED",
        currency: "MYR",
        payments: [
          { id: "p-1", amount: "12750.00", paid_on: "2026-12-14", method: "BANK_TRANSFER", reference: "", document: "https://cdn.example/slip.jpg", notes: "", created_at: "", settlement: "s-1" },
        ],
      },
    } as unknown as WeighTicket;
    const html = render(
      <TicketDocumentsView
        ticket={paid}
        card={{
          ...NOTHING,
          viewer: "CONTRACTOR",
          can_upload: true,
          upload_blocked_reason: null,
          current: ROW,
          history: [{ ...ROW, id: "e-1", invoice_no: "EINV-2026-0001", replaces: null }],
        }}
      />,
    );
    expect(html).toContain("资料已齐全");
    expect(html).toContain("EINV-2026-0002");
    expect(html).toContain("李经理 · ABC建筑有限公司");
    expect(html).toContain("上传时间");
    expect(html).toContain("重新上传");
    expect(html).toContain("之前上传的（已被替换，仍可查看）");
    expect(html).toContain("EINV-2026-0001");
    expect(html).toContain("https://cdn.example/slip.jpg");
    expect(html).not.toContain("等待回收商上传");
  });

  it("is not drawn for a weighing with no builder order or an outbound one", () => {
    expect(render(<TicketDocuments ticket={{ ...TICKET, order: null } as WeighTicket} />)).toBe("");
    expect(render(<TicketDocuments ticket={{ ...TICKET, purpose: "OUTBOUND" } as WeighTicket} />)).toBe("");
  });

  it("has every word in all four languages, and the refusals under errors.api", () => {
    const keys = leaves((zh as Record<string, unknown>).jb414).sort();
    expect(keys.length).toBeGreaterThan(40);
    for (const catalogue of [en, ms, zhTW]) {
      expect(leaves((catalogue as Record<string, unknown>).jb414).sort()).toEqual(keys);
    }
    for (const catalogue of [en, ms, zhTW, zh]) {
      const api = (catalogue as { errors: { api: Record<string, string> } }).errors.api;
      for (const code of ["einvoice_not_builder", "einvoice_ticket_not_confirmed", "einvoice_no_order"]) {
        expect(api[code]).toBeTruthy();
      }
    }
  });

  it("sits right after the payments on the 地磅单, added by one import and one line", () => {
    const source = read("src/components/weighing/weigh-ticket.tsx");
    const lines = source.split("\n").filter((line) => line.includes("JB414"));
    expect(lines).toHaveLength(2);
    expect(source).toMatch(
      /\{platformLoad && <SettlementSection ticket=\{ticket\} onChanged=\{refresh\} \/>\}\n\s*(?:\{!voided && )?<TicketDocuments ticket=\{ticket\} \/>\}?\{\/\* JB414 \*\/\}/,
    );
  });
});

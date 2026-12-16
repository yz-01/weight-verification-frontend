/**
 * JB409 (客户 12-12b 事项 4 / 6 / 7): one complete 地磅单 page - weighing,
 * plate-camera photos, 扣杂 inline, 结算, 付款凭证 and 归档 - the builder
 * reading the same ticket once confirmed, and the weighbridge set-up hidden
 * from recyclers. The server side is weighing.tests.test_jb409_ticket_page.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { WeighTicket } from "@/interfaces/weigh-ticket";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { isRouteAllowed, navLeaves, visibleNavigation } from "@/lib/navigation";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { TicketFacts, PassesSection, DeductionsSection, SettlementSection } = await import(
  "@/components/weighing/weigh-ticket"
);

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

const allow = { allowed: true, reason: null };
const TICKET = {
  id: "g-1",
  opened_id: "g-1",
  viewer: "RECYCLER",
  waiting_for_recycler: false,
  recycler_company_name: "MSE MOUNTAIN STEEL SDN BHD",
  session_no: "SC-01-261212-001",
  ticket_status: "CONFIRMED",
  direction: "GROSS",
  state: "COMPLETED",
  verdict: "VALID",
  site: "s-1",
  order: {
    id: "d-1",
    dispatch_no: "DS-PRJ-0003-001",
    contractor_name: "MSE Constructor",
    project_name: "PUTRA_MAS",
    project_code: "PRJ-0003",
    state: "WEIGHED",
  },
  vehicle_plate: "WGS 1001",
  waste_type: "METAL",
  gross_pass: {
    session_id: "g-1",
    session_no: "SC-01-261212-001",
    weight_kg: "26000.000",
    weighed_at: "2026-12-12T02:00:00Z",
    photos: [{ id: "p-1", url: "https://cdn.example/g.jpg", captured_at: "2026-12-12T01:59:00Z", source: "camera" }],
  },
  tare_pass: {
    session_id: "t-1",
    session_no: "SC-01-261212-002",
    weight_kg: "9000.000",
    weighed_at: "2026-12-12T02:30:00Z",
    photos: [],
    stored: false,
    stored_on: null,
  },
  net_weight_kg: "17000.000",
  deductions: [
    {
      id: "x-1",
      kind: "CONTAMINATION",
      weight_kg: "900.000",
      reason: "Concrete blocks under the metal",
      state: "PENDING",
      is_open: true,
      is_counted: false,
      inspected_by_name: "Yard Boss",
      inspected_at: "2026-12-12T03:00:00Z",
      response_note: "",
      photos: [],
    },
  ],
  deduction_weight_kg: "0",
  open_deductions: 1,
  settled_weight_kg: "17000.000",
  confirmed_by_name: "Yard Boss",
  confirmed_at: "2026-12-12T02:40:00Z",
  settlement: null,
  settlement_waived: null,
  actions: {
    confirm: { allowed: false, reason: "ticket_not_pending" },
    add_deduction: allow,
    respond_deduction: { allowed: false, reason: "no_permission" },
    settle: { allowed: false, reason: "deductions_open" },
    record_payment: { allowed: false, reason: "settlement_not_issued" },
    archive: { allowed: false, reason: "settlement_not_issued" },
    print: allow,
  },
} as unknown as WeighTicket;

describe("事项 6.3 地磅单: every field the client listed, in his words", () => {
  it("回收商公司名称 · 地磅单编号 · 订单编号 · 建筑商及项目名称 · 车牌号码 · 废料种类", () => {
    const html = render(<TicketFacts ticket={TICKET} />);
    for (const words of [
      "回收商", "MSE MOUNTAIN STEEL SDN BHD",
      "地磅单编号", "SC-01-261212-001",
      "订单编号", "DS-PRJ-0003-001",
      "建筑商", "MSE Constructor",
      "项目名称", "PUTRA_MAS",
      "车牌号码", "WGS 1001",
      "废料种类",
    ]) {
      expect(html, words).toContain(words);
    }
  });

  it("walk 12-12b: a 出货 ticket shows the materials ticked at the gate as 出货材料", () => {
    const outbound = {
      ...TICKET,
      purpose: "OUTBOUND",
      order: null,
      waste_type: null,
      outbound_summary: { buyer_name: "大成钢铁贸易", materials: ["METAL", "PLASTIC"] },
    } as unknown as WeighTicket;
    const html = render(<TicketFacts ticket={outbound} />);
    expect(html).toContain("出货材料");
    expect(html).toContain("废金属、塑料");
    expect(html).not.toContain("废料种类");
    // Inbound unchanged.
    expect(render(<TicketFacts ticket={TICKET} />)).not.toContain("出货材料");
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.jb409.ticket as Record<string, string>).outboundMaterials).toBeTruthy();
    }
  });

  it("重车毛重 / 空车皮重 with 称重时间 and the camera photo; 实际净重 automatic; no box to type a weight", () => {
    const html = render(<PassesSection ticket={TICKET} />);
    for (const words of ["重车毛重", "26,000 kg", "空车皮重", "9,000 kg", "称重时间", "实际净重", "17,000 kg", "系统自动计算"]) {
      expect(html, words).toContain(words);
    }
    expect(html).toContain("https://cdn.example/g.jpg");
    // The tare pass had no camera: the slot says so.
    expect(html).toContain("没有车牌摄像头照片");
    // 「毛重及皮重必须由地磅仪表自动传输，不允许人工输入或修改」.
    expect(html).not.toContain("<input");
    expect(html).toContain("不能手动输入或修改");
  });

  it("a stored tare says 固定皮重 with its date, no photo", () => {
    const stored = { ...TICKET, tare_pass: { ...TICKET.tare_pass!, session_id: null, stored: true, stored_on: "2026-11-01T02:00:00Z", photos: [] } };
    const html = render(<PassesSection ticket={stored as WeighTicket} />);
    expect(html).toContain("固定皮重");
    expect(html).toContain("2026");
  });
});

describe("事项 6.4 扣杂 inside the ticket", () => {
  it("the recycler has 【加扣杂】 on the ticket; the row shows weight, reason and state", () => {
    const html = render(<DeductionsSection ticket={TICKET} onChanged={() => {}} />);
    expect(html).toContain("加扣杂");
    expect(html).toContain("900 kg");
    expect(html).toContain("Concrete blocks under the metal");
    expect(html).toContain("等产废方回应");
    expect(html).not.toContain("不同意");
  });

  it("the builder answers 同意 / 不同意 on the same block", () => {
    const builder = {
      ...TICKET,
      viewer: "CONTRACTOR",
      actions: { ...TICKET.actions, add_deduction: { allowed: false, reason: "no_permission" }, respond_deduction: allow },
    } as WeighTicket;
    const html = render(<DeductionsSection ticket={builder} onChanged={() => {}} />);
    expect(html).toContain("同意");
    expect(html).toContain("不同意");
    expect(html).not.toContain("加扣杂");
  });

  it("the old 扣杂 page link is gone from the weighing page; the inline form uses the same endpoints", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).not.toContain("/deductions/create");
    expect(page).toContain("createDeduction({");
    expect(page).toContain("addDeductionPhoto(deduction.id, photo");
    expect(page).toContain("respondToDeduction(deduction.id, decision");
  });
});

describe("事项 7 结算 / 付款 / 归档 on the ticket", () => {
  it("单价 → 结算金额 automatic → 【出结算单】 locked with the reason while a 扣杂 waits", () => {
    const html = render(<SettlementSection ticket={TICKET} onChanged={() => {}} />);
    expect(html).toContain("单价（RM／吨）");
    expect(html).toContain("结算金额");
    expect(html).toContain("出结算单");
    expect(html).toContain("还有扣杂在等建筑商回应。");
    expect(html).toContain("记录付款");
    expect(html).toContain("归档");
    expect(html).toContain("先出结算单。");
  });

  it("an issued settlement shows its money and every payment with its slip, to both sides", () => {
    const settlement = {
      id: "st-1",
      settlement_no: "ST-001",
      state: "LOCKED",
      currency: "MYR",
      unit_price: "800.00",
      total_amount: "13600.00",
      amount_paid: "13600.00",
      outstanding: "0.00",
      overpaid_amount: "0.00",
      locked_at: "2026-12-12T05:00:00Z",
      payments: [
        { id: "pay-1", amount: "13600.00", paid_on: "2026-12-12", method: "BANK_TRANSFER", reference: "TT-9", document: "https://cdn.example/slip.jpg" },
      ],
    };
    const builder = {
      ...TICKET,
      viewer: "CONTRACTOR",
      settlement,
      actions: { ...TICKET.actions, settle: { allowed: false, reason: "settlement_issued" }, archive: { allowed: false, reason: "settlement_archived" } },
    } as unknown as WeighTicket;
    const html = render(<SettlementSection ticket={builder} onChanged={() => {}} />);
    for (const words of ["ST-001", "MYR 800.00", "MYR 13,600.00", "已付金额", "银行转账", "TT-9", "https://cdn.example/slip.jpg", "归档时间"]) {
      expect(html, words).toContain(words);
    }
    // Read-only for the builder: no office buttons.
    expect(html).not.toContain("记录付款");
    expect(html).not.toContain("出结算单");
  });

  it("the 付款状态 list names the 地磅单 and the order and opens the ticket", () => {
    const list = read("src/components/settlements/settlements.tsx");
    expect(list).toContain('accessorKey: "session_no"');
    expect(list).toContain('t("jb409.ticket.orderNo")');
    expect(list).toContain("`/weighing/${row.session}`");
    expect(list).toContain("router.push(settlementHref(row, mse))");
    // 「无需重复填写资料」: /settlements/create?dispatch=<id> starts on that load.
    expect(read("src/components/settlements/create-settlement.tsx")).toContain('useSearchParams().get("dispatch")');
  });

  it("归档 is the word on the company screens", () => {
    const settlements = (zh as unknown as { settlements: { lock: { confirm: string }; state: { LOCKED: string } } }).settlements;
    expect(settlements.lock.confirm).toBe("归档");
    expect(settlements.state.LOCKED).toBe("已归档");
  });
});

describe("事项 6.5 the builder sees the same ticket once it is confirmed", () => {
  it("a company opens the 地磅单; MSE keeps its technical page", () => {
    const view = read("src/components/weighing/view-weigh-session.tsx");
    expect(view).toContain("if (!user.is_platform_staff) return <WeighTicketPage id={id} />;");
    expect(view).toContain("return <WeighSessionTechnical id={id} />;");
  });

  it("before the ticket is made the builder reads that it waits, with no PDF", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).toMatch(/if \(data\.waiting_for_recycler\) \{[\s\S]{0,600}jb409\.ticket\.waitingTitle/);
    expect(zh.jb409.ticket.waitingTitle).toBe("地磅单还没出来"); // 客户 12-17 事项 6: nobody confirms it any more
    // The print / PDF buttons are the server's `print` action: CONFIRMED only.
    expect(page).toContain("ticket.actions.print.allowed ? (");
  });

  it("the builder's 出场 tracking opens the ticket and prints only a confirmed one", () => {
    const tracking = read("src/components/contractor-ops/waste-outgoing-workspace.tsx");
    expect(tracking).toContain("<TraceLink href={`/weighing/${data.weighing.session_id}`}>");
    expect(tracking).toMatch(/data\.weighing\.ticket_status === "CONFIRMED" \? \(\s*<PrintTicketButton/);
    const order = read("src/components/dispatches/view-dispatch.tsx");
    expect(order).toMatch(/execution\.weighing\.ticket_status === "CONFIRMED" && \(\s*<div className="mt-3"><PrintTicketButton/);
  });

  it("the paper carries the client's words and the new parts", () => {
    const button = read("src/components/weighing/print-ticket-button.tsx");
    for (const key of ['["field.dispatchNo", "orderNo"]', '["field.grossPass", "gross"]', '["field.tarePass", "tare"]', '["field.confirmedBy", "confirmedBy"]', '["section.settlement", "section.settlement"]', '["column.slip", "payment.slip"]']) {
      expect(button, key).toContain(key);
    }
  });
});

describe("事项 4 the weighbridge set-up is hidden from a recycler", () => {
  const ADMIN = ["dashboard", "yards", "weighbridges", "weighing_records", "payment_status"];
  const pages = visibleNavigation("MSE_SCRAP", ADMIN, ["weighing.operate"]).flatMap((group) =>
    group.items.flatMap((item) => (item.children?.length ? navLeaves(item.children).map((leaf) => leaf.href) : [item.href])),
  );

  it("称重记录 holds 称重记录 and 付款状态 - no 地磅, no 扣杂", () => {
    expect(pages).toContain("/weighing");
    expect(pages).toContain("/settlements");
    expect(pages).not.toContain("/scales");
    expect(pages).not.toContain("/deductions");
    expect(isRouteAllowed("MSE_SCRAP", ADMIN, "/scales")).toBe(false);
    // An old 「请确认扣杂」 link still opens.
    expect(isRouteAllowed("MSE_SCRAP", ADMIN, "/deductions")).toBe(true);
  });

  it("the 回收场 form has no weighing rules; the ticket has no rule settings; nobody uploads an ANPR photo", () => {
    const site = read("src/components/sites/create-site.tsx");
    expect(site).not.toContain('name="weighing_mode"');
    expect(site).not.toContain('name="requires_dispatch"');
    expect(site).not.toContain('name="pairing_window_hours"');
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).not.toContain("ruleset_snapshot");
    expect(page).not.toContain("weighingRules.param");
    expect(page).toContain("params={{}}");
    expect(page).toMatch(/<details[\s\S]{0,120}data-jb409-evidence/);
    expect(read("src/components/weighing/view-weigh-session.tsx")).toContain('(["LOADING", "WEIGHBRIDGE", "CCTV", "OTHER"] as const)');
  });
});

describe("事项 6 the 称重记录 list is the 地磅单 list", () => {
  it("one row a ticket, the client's columns, a date range, row click opens it", () => {
    const list = read("src/components/weighing/weigh-sessions.tsx");
    expect(list).toContain('tickets_only: "1"');
    for (const column of ["session_no", "dispatch_no", "contractor_name", "vehicle_plate", "waste_type", "net_weight_kg", "settled_weight_kg", "ticket_status", "started_at"]) {
      expect(list, column).toContain(`accessorKey: "${column}"`);
    }
    expect(list).toContain('list.setFilter("date_from"');
    expect(list).toContain('list.setFilter("date_to"');
    expect(list).toContain("onRowClick={(row) => router.push(`/weighing/${row.id}`)}");
  });
});

describe("words", () => {
  it("every jb409 word is in all four languages, and the Chinese say 你 not 您", () => {
    const keys = leaves((zh as Record<string, unknown>).jb409).sort();
    expect(keys.length).toBeGreaterThan(50);
    for (const [locale, messages] of Object.entries({ "zh-TW": zhTW, en, ms })) {
      expect(leaves((messages as Record<string, unknown>).jb409).sort(), locale).toEqual(keys);
    }
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify((messages as Record<string, unknown>).jb409)).not.toContain("您");
    }
  });
});

describe("Lucas 12-12 (B): MSE Admin sets each yard's weighing rules", () => {
  it("a 「回收场称重规则」 card on a recycler's company page, with 【修改】 and one line on each rule", () => {
    const page = read("src/components/companies/view-company.tsx");
    expect(page).toContain("<CompanyYardWeighingRulesPanel company={data} />");
    const panel = read("src/components/companies/company-yard-weighing-rules-panel.tsx");
    expect(panel).toContain('if (company.type !== "RECYCLER") return null;');
    expect(panel).toContain("getSites({ company: company.id");
    expect(read("src/services/weigh-ticket.service.ts")).toContain("`/api/sites/${siteId}/update_weighing_rules/`");
    const words = zh.jb409.yardRules;
    expect(words.title).toBe("回收场称重规则");
    expect(words.help.twoPass).toBe("两次过磅：重车、空车各称一次。");
    expect(words.help.storedTare).toBe("固定皮重：空车只称一次，以后用这个数。");
    expect(words.help.requiresDispatch).toBe(
      // 客户 12-17 事项 8: matched by the plate, not clicked.
      "必须先登记订单：上磅前车牌要先对上订单，没对上的称重作废。",
    );
    expect(words.help.window).toBe("配对时间：两次过磅要在几小时内完成。");
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages as unknown as { audit: { operation: Record<string, string> } }).audit.operation.site_weighing_rules_updated).toBeTruthy();
    }
  });
});

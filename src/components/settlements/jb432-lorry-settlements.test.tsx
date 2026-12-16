/**
 * JB432 (客户 12-17 事项 9): 「每辆车独立生成地磅单及账单，关联原有订单编号即可，
 * 不需要将两辆车的净重相加。请保持原有业务流程，不要增加不必要的功能。」
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { SettlementLorry } from "@/interfaces/recycler";
import type { WasteCollectionTask, WasteSettlementSummary } from "@/interfaces/waste-outgoing";
import { lorryLabel } from "@/lib/lorry-label";
import { orderSettlements, unsettledLorries } from "@/lib/order-settlements";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-1", full_name: "Yard Boss" }, can: () => true }),
}));

const { LorrySettlement } = await import("@/components/settlements/create-settlement");
const { OrderTicketList } = await import("@/components/tasks/order-trips");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const t = createTranslator({ locale: "zh", messages: zh }) as never;

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const LORRY: SettlementLorry = {
  task: "t-1",
  trip_no: 1,
  vehicle_plate: "WXX 1",
  driver_name: "Ali",
  session_id: "s-1",
  session_no: "SC-001",
  net_weight_kg: "10000.000",
  deduction_weight_kg: "200.000",
  settled_weight_kg: "9800.000",
  open_deductions: 0,
  settlement: null,
};

const task = (trip_no: number, extra: Partial<WasteCollectionTask> = {}) =>
  ({ id: `t-${trip_no}`, trip_no, state: "COMPLETED", vehicle_plate: `WXX ${trip_no}`, ...extra }) as WasteCollectionTask;
const settled = (trip_no: number | null) => ({ id: `s-${trip_no}`, trip_no }) as WasteSettlementSummary;

describe("开结算单: each lorry on its own", () => {
  it("a weighed lorry has its own weights, price and 【开结算单】", () => {
    const html = render(<LorrySettlement dispatch="d-1" lorry={LORRY} />);
    for (const words of ["第1车 · WXX 1", "Ali", "SC-001", "10,000 kg", "−200 kg", "9,800 kg", "开结算单"]) {
      expect(html, words).toContain(words);
    }
  });

  it("a lorry not weighed twice waits by itself; a billed one shows its 结算单", () => {
    const waiting = render(<LorrySettlement dispatch="d-1" lorry={{ ...LORRY, net_weight_kg: null, settled_weight_kg: null }} />);
    expect(waiting).toContain("这辆车两次过磅后才能开结算单");
    expect(waiting).not.toContain("<button");
    const billed = render(
      <LorrySettlement dispatch="d-1" lorry={{ ...LORRY, settlement: { id: "x", settlement_no: "ST-9", state: "ISSUED", total_amount: "1470.00" } }} />,
    );
    expect(billed).toContain("结算单 ST-9 已开出");
    expect(billed).not.toContain("<button");
  });

  it("扣杂 waiting for the builder holds only that lorry", () => {
    const html = render(<LorrySettlement dispatch="d-1" lorry={{ ...LORRY, open_deductions: 1 }} />);
    expect(html).toContain("disabled");
    const source = read("src/components/settlements/create-settlement.tsx");
    expect(source).toContain("...(lorry.task ? { task: lorry.task } : {}), unit_price");
    // One lorry: the form, its button and its call are as before.
    expect(source).toContain("issueSettlement({ dispatch, unit_price: unitPrice, notes: notes.trim() })");
  });
});

describe("the order's settlements", () => {
  it("one per lorry in order, or the one of a one-lorry order", () => {
    expect(orderSettlements({ settlement: null, settlements: [settled(2), settled(1)] }).map((row) => row.trip_no)).toEqual([1, 2]);
    expect(orderSettlements({ settlement: settled(null) })).toHaveLength(1);
    expect(orderSettlements({ settlement: null })).toEqual([]);
  });

  it("knows the lorries left to settle; an older whole-order 结算单 leaves none", () => {
    const tasks = [task(1), task(2), task(3, { state: "CANCELLED" })];
    expect(unsettledLorries(tasks, [settled(1)]).map((row) => row.trip_no)).toEqual([2]);
    expect(unsettledLorries(tasks, [{ ...settled(1), id: undefined }]).map((row) => row.trip_no)).toEqual([1, 2]);
    expect(unsettledLorries(tasks, [settled(null)])).toEqual([]);
  });
});

describe("where an order number is shown, the lorry is too", () => {
  it("第N车 + plate, nothing for a one-lorry order", () => {
    expect(lorryLabel(t, { task: "t", trip_no: 2, vehicle_plate: "WXX 2" })).toBe("第2车 · WXX 2");
    expect(lorryLabel(t, { task: null, trip_no: null, vehicle_plate: null })).toBe("");
    for (const file of ["settlements", "payment-proofs", "view-settlement"]) {
      expect(read(`src/components/settlements/${file}.tsx`), file).toContain("lorryLabel(t, ");
    }
  });

  it("称重结果 lists each ticket and adds nothing up", () => {
    const html = render(
      <OrderTicketList
        tasks={[
          task(1, { weighing: { session_id: "a", session_no: "SC-1", net_weight_kg: "10400.000", ticket_status: "CONFIRMED", weighed_at: null } }),
          task(2, { weighing: { session_id: "b", session_no: "SC-2", net_weight_kg: null, ticket_status: "WEIGHING", weighed_at: null } }),
        ]}
      />,
    );
    expect(html).toContain("10,400 kg");
    expect(html).toContain("已记录毛重，等第二次过磅");
    expect(html).not.toContain("合计");
  });

  it("the order page and tracking write weights like the ticket, and photo kinds in words", () => {
    for (const file of ["dispatches/view-dispatch", "contractor-ops/waste-outgoing-workspace"]) {
      const source = read(`src/components/${file}.tsx`);
      expect(source, file).toContain("lorryKg(settlement.settled_weight_kg, formatter)");
      expect(source, file).not.toMatch(/(net|first|second|settled)_weight_kg\} kg/);
      expect(source, file).not.toMatch(/(photo|one)\.caption \|\| (photo|one)\.kind/);
    }
    for (const locale of [zh, zhTW, en, ms]) {
      for (const kind of ["ARRIVAL", "LOADING", "LOADED", "GATEPASS", "PLATE", "ISSUE", "OTHER"]) {
        expect((locale.dispatches.photoKind as Record<string, string>)[kind], kind).toBeTruthy();
      }
    }
  });

  it("the ticket settles and deducts for its own lorry", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).toContain("...(ticket.order_lorries ? { session: ticket.id } : {})");
    expect(page).toContain("...(task ? { task } : {}), unit_price: unitPrice");
    // The ticket names its trip; the order's lorries are asked for only when it does not.
    expect(page).toContain("ticket.task ?? lorry?.task ?? undefined");
    expect(page).toContain("several && !ticket.task && !issued");
    expect(read("src/components/deductions/create-deduction.tsx")).toContain("several ? { ...value, task } : value");
  });

  it("the builder's 出场 tracking and order page list every lorry's 结算单", () => {
    expect(read("src/components/contractor-ops/waste-outgoing-workspace.tsx")).toContain("orderSettlements(data).map((settlement) =>");
    expect(read("src/components/dispatches/view-dispatch.tsx")).toContain("data-order-settlements");
  });
});

describe("words", () => {
  it("are in all four languages", () => {
    for (const locale of [zh, zhTW, en, ms]) {
      expect(Object.keys(locale.jb432.settlement).sort()).toEqual(Object.keys(zh.jb432.settlement).sort());
      expect(locale.errors.api.settlement_covers_order).toContain("{settlement_no}");
      expect(locale.contractorOps.event.SETTLEMENT_ISSUED).toBeTruthy();
    }
  });
});

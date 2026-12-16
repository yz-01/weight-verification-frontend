/**
 * JB431 (客户 12-17 事项 5 / 6 / 8).
 *
 * 「已安装ANPR：系统自动识别车牌号码。未安装ANPR：操作员只需人工输入车牌号码。
 * 系统根据车牌号码自动匹配订单编号、车次及称重状态，自动判断第一次或第二次过磅。…
 * 不需要人工选择订单、车次、称重次数，也不需要人工确认正常地磅单。」
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { GateArrival, GateBinding } from "@/interfaces/recycler";
import type { WeighTicket } from "@/interfaces/weigh-ticket";
import { ANOMALY_CODES } from "@/interfaces/weighing";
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

const { ArrivalRow, matchedText, weighingText } = await import("@/components/gate/gate-console");
const { confirmedByWords, offersRedo, VoidedNote } = await import("@/components/weighing/weigh-ticket");
const { OperationLog } = await import("@/components/weighing/ticket-detail");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const gate = read("src/components/gate/gate-console.tsx");
const inbound = gate.slice(gate.indexOf("function InboundPanel("), gate.indexOf("function OutboundPanel("));

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const t = createTranslator({ locale: "zh", messages: zh }) as never;

const ROW: GateArrival = {
  id: "d-1",
  dispatch_no: "DS-PRJ-0003-001",
  contractor_name: "MSE Constructor",
  project_name: "PUTRA_MAS",
  vehicle_plate: "WXX 1001",
  driver_name: "Ali",
  waste_type: "METAL",
  state: "COLLECTED",
  can_weigh: true,
  next_pass: "GROSS",
  queued: false,
  task_id: "t-2",
  trip_no: 2,
};

describe("地磅门口 → 进货: one plate box", () => {
  it("has a plate box and 【上磅】, and nothing to choose", () => {
    expect(inbound).toContain("queueByPlate({ scale: scaleId, vehicle_plate: plate.trim().toUpperCase() })");
    expect(inbound).toContain('t("jb431.gate.weigh")');
    expect(zh.jb431.gate.weigh).toBe("上磅");
    // One button only, and no order / lorry / pass picker.
    expect(inbound.match(/<Button\b/g)).toHaveLength(1);
    expect(inbound).not.toContain("<Select");
    expect(inbound).not.toContain("onWeigh");
    expect(inbound).not.toContain("direction:");
    expect(zh.jb431.gate.how).toContain("摄像头自动认车牌，不用按");
  });

  it("says what the plate was matched to: order, 第N车, which weighing", () => {
    const binding = { dispatch_no: "DS-1", trip_no: 2, direction: "GROSS" } as GateBinding;
    expect(matchedText(t, binding)).toBe("DS-1 · 第2车 · 第一次过磅（重车，记毛重）");
    expect(matchedText(t, { ...binding, trip_no: null, direction: "TARE" })).toBe(
      "DS-1 · 第二次过磅（空车，记皮重）",
    );
    // In the banner, so a camera's match reads the same as a typed one.
    expect(gate.slice(0, gate.indexOf("function InboundPanel("))).toContain("matchedText(t, waiting)");
  });

  it("says 正在过磅 while a lorry stands on the deck, not 现在没有车要上磅", () => {
    expect(weighingText(t, "WXX 1001")).toBe("WXX 1001 正在过磅");
    expect(weighingText(t, null)).toBe("正在过磅");
    // The running session itself says so, and only while the indicator is heard.
    expect(gate).toContain('state: "ON_SCALE"');
    expect(gate).toContain("live.data?.online ?");
    expect(gate).toContain("waiting === null && onDeck ? null");
  });

  it("the board is read-only and says where each lorry is", () => {
    const first = render(<ArrivalRow row={ROW} />);
    for (const words of ["WXX 1001", "DS-PRJ-0003-001", "第2车", "Ali", "等第一次过磅"]) {
      expect(first, words).toContain(words);
    }
    expect(first).not.toContain("<button");

    const second = render(
      <ArrivalRow
        row={{ ...ROW, next_pass: "TARE", gross_weight_kg: "12340.000", gross_weighed_at: new Date(Date.now()).toISOString() }}
      />,
    );
    expect(second).toMatch(/已记录毛重 12,340 kg（\d\d:\d\d），等第二次过磅/);
    expect(second).not.toContain("等第一次过磅");

    expect(render(<ArrivalRow row={{ ...ROW, queued: true }} />)).toContain("已排上地磅");
    expect(render(<ArrivalRow row={{ ...ROW, can_weigh: false }} />)).toContain("司机还没按【装好货了】");
  });
});

describe("地磅单: the system confirms a normal ticket", () => {
  const TICKET = { ticket_status: "CONFIRMED", auto_confirmed: true, confirmed_by_name: null } as WeighTicket;

  it("确认人员 reads 系统自动确认, a person's name otherwise", () => {
    expect(confirmedByWords(TICKET, t)).toBe("系统自动确认");
    expect(confirmedByWords({ ...TICKET, auto_confirmed: false, confirmed_by_name: "Boss" } as WeighTicket, t)).toBe("Boss");
    expect(confirmedByWords({ ...TICKET, ticket_status: "WEIGHING" } as WeighTicket, t)).toBe("两次过磅后系统自动确认");
    expect(confirmedByWords({ ...TICKET, ticket_status: "PENDING_CONFIRMATION" } as WeighTicket, t)).toBe("还没确认");
  });

  it("【确认地磅单】 only on a ticket the system left to a person", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).toContain("const mayConfirm = recycler && pending && ticket.actions.confirm.allowed;");
    expect(page).toContain("{mayConfirm && (\n              <Button");
  });

  it("作废 / 重新过磅 follow their own actions, greyed with the reason", () => {
    expect(offersRedo({ allowed: true, reason: null })).toBe(true);
    expect(offersRedo({ allowed: false, reason: "settlement_issued" })).toBe(true);
    expect(offersRedo({ allowed: false, reason: "no_permission" })).toBe(false);
    expect(offersRedo({ allowed: false, reason: "ticket_not_voidable" })).toBe(false);
    expect(offersRedo(undefined)).toBe(false);
    for (const locale of [zh, zhTW, en, ms]) {
      for (const reason of ["outbound_recorded", "intake_recorded", "einvoice_uploaded", "stock_used", "ticket_not_voidable"]) {
        expect((locale.jb409.reason as Record<string, string>)[reason], reason).toBeTruthy();
      }
    }
  });

  it("操作日志 writes the automatic confirmation as the system's", () => {
    const html = render(
      <OperationLog
        ticket={{ ...TICKET, operation_log: [{ at: "2026-12-17T03:45:00Z", kind: "CONFIRMED", who: "", auto: true }] } as WeighTicket}
      />,
    );
    expect(html).toContain("地磅单自动生成");
    expect(html).toContain("操作人：系统自动确认");
  });
});

describe("a voided 地磅单", () => {
  const VOIDED = {
    ticket_status: "VOIDED", confirmed_at: "2026-12-17T03:45:00Z", confirmed_by_name: null, void_reason: "Wrong lorry", operation_log: [],
  } as unknown as WeighTicket;

  it("says so plainly, and that a new weighing replaces it only when one was asked for", () => {
    const html = render(<VoidedNote ticket={VOIDED} />);
    expect(html).toContain("这张地磅单已经作废，不能用来结算。");
    expect(html).toContain("Wrong lorry");
    expect(html).not.toContain("以新的地磅单为准");
    const again = { ...VOIDED, operation_log: [{ at: "", kind: "REWEIGH_REQUESTED", who: "" }] } as WeighTicket;
    expect(render(<VoidedNote ticket={again} />)).toContain("以新的地磅单为准");
  });

  it("names who confirmed it beside the time it was confirmed", () => {
    expect(confirmedByWords(VOIDED, t)).toBe("系统自动确认");
    expect(confirmedByWords({ ...VOIDED, confirmed_by_name: "Boss" } as WeighTicket, t)).toBe("Boss");
    expect(confirmedByWords({ ...VOIDED, confirmed_at: null } as WeighTicket, t)).toBe("还没确认");
  });

  it("has no 扣杂, 最终结算重量, 结算, 付款 or documents block, and no settled weight in the list", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).toContain("const platformLoad = Boolean(ticket.order) && !outbound && !voided;");
    expect(page).toContain("{!voided && <TicketDocuments");
    expect(read("src/components/weighing/weigh-sessions.tsx")).toContain(
      'row.original.ticket_status === "VOIDED" ? null : row.original.settled_weight_kg',
    );
    for (const locale of [zh, zhTW, en, ms]) expect(locale.jb409.reason.ticket_voided).toBeTruthy();
  });
});

describe("words", () => {
  it("every reason a weighing was rejected has words in all four languages", () => {
    for (const locale of [zh, zhTW, en, ms]) {
      for (const code of ANOMALY_CODES) {
        expect((locale.weighing.anomaly as Record<string, string>)[code], code).toBeTruthy();
      }
    }
  });

  const keys = (value: object, prefix = ""): string[] =>
    Object.entries(value).flatMap(([key, child]) =>
      typeof child === "object" && child !== null ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`],
    );

  it("every jb431 word and every new refusal is in all four languages", () => {
    for (const locale of [zh, zhTW, en, ms]) {
      expect(keys(locale.jb431).sort()).toEqual(keys(zh.jb431).sort());
      const api = locale.errors.api as Record<string, string>;
      for (const code of [
        "plate_no_waiting_order", "plate_matches_several_orders", "plate_on_weighbridge_now", "weigh_ticket_not_voidable",
        "weigh_ticket_settled", "weigh_ticket_on_outbound", "weigh_ticket_on_intake",
        "weigh_ticket_has_einvoice", "weigh_ticket_stock_used",
      ]) {
        expect(api[code], code).toBeTruthy();
      }
      expect(locale.audit.operation.auto_confirm_weigh_ticket).toBeTruthy();
      expect(locale.audit.operation.queue_by_plate).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb431)).not.toContain("您");
  });

  it("no screen still calls confirming the ticket a normal step", () => {
    expect(JSON.stringify(zh)).not.toContain("等确认地磅单");
    expect(JSON.stringify(zh)).not.toContain("合计净重（");
    expect(JSON.stringify(zh)).not.toContain("这辆车上磅");
    expect(zh.jb426.trips.weighedWaiting).toBe("已记录毛重，等第二次过磅");
  });
});

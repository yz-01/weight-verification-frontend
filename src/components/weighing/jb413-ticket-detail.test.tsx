/**
 * JB413 (客户 12-14 图10 / 图11): the 地磅单 laid out like the client's sample -
 * the step bar, each pass's 车头 / 车尾 / 仪表 pictures, 车牌识别 with 置信度,
 * 重量稳定, the 仪表 facts, its own curve, and the 操作日志; the builder reads
 * the same page once the recycler has confirmed. The server side is
 * weighing.tests.test_jb413_ticket_gate.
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

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { PassesSection } = await import("@/components/weighing/weigh-ticket");
const { OperationLog, TicketSteps, ticketSteps, passPhotos } = await import("@/components/weighing/ticket-detail");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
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
const FACTS = {
  instrument_no: "XK3190-A9+",
  scale_code: "SCALE-001",
  weighing_mode: "TWO_PASS",
  stable_range_kg: "10",
  communication_ok: true,
  stable: true,
};
const TICKET = {
  id: "g-1",
  opened_id: "g-1",
  viewer: "RECYCLER",
  waiting_for_recycler: false,
  recycler_company_name: "ABC Recycling",
  session_no: "SC-01-261214-001",
  ticket_status: "CONFIRMED",
  direction: "GROSS",
  purpose: "INBOUND",
  order: { id: "d-1", dispatch_no: "OD-1", contractor_name: "ABC Build", project_name: "KL", project_code: "P", state: "WEIGHED" },
  vehicle_plate: "VKE 1234",
  gross_pass: {
    session_id: "g-1",
    session_no: "SC-01-261214-001",
    weight_kg: "12580.000",
    weighed_at: "2026-12-14T02:23:45Z",
    photos: [{ id: "p-1", url: "https://cdn.example/front.jpg", captured_at: "2026-12-14T02:23:41Z", source: "camera" }],
    camera_photos: [
      { id: "p-1", url: "https://cdn.example/front.jpg", captured_at: "2026-12-14T02:23:41Z", source: "camera", view: "FRONT" },
      { id: "p-2", url: "https://cdn.example/rear.jpg", captured_at: "2026-12-14T02:23:42Z", source: "camera", view: "REAR" },
    ],
    anpr: { plate: "VKE1234", read_at: "2026-12-14T02:23:41Z", confidence: "98.00" },
    facts: FACTS,
  },
  tare_pass: {
    session_id: "t-1",
    session_no: "SC-01-261214-002",
    weight_kg: "2180.000",
    weighed_at: "2026-12-14T03:05:32Z",
    photos: [],
    stored: false,
    stored_on: null,
    camera_photos: [
      { id: "p-3", url: "https://cdn.example/meter.jpg", captured_at: "2026-12-14T03:05:30Z", source: "camera", view: "INDICATOR" },
      { id: "p-4", url: "https://cdn.example/odd.jpg", captured_at: "2026-12-14T03:05:31Z", source: "camera", view: "OTHER" },
    ],
    anpr: null,
    facts: { ...FACTS, stable_range_kg: null, communication_ok: false },
  },
  net_weight_kg: "10400.000",
  deductions: [],
  deduction_weight_kg: "0",
  open_deductions: 0,
  settled_weight_kg: "10400.000",
  confirmed_by_name: "Yard Boss",
  confirmed_at: "2026-12-14T03:06:00Z",
  settlement: null,
  settlement_waived: null,
  actions: {
    confirm: { allowed: false, reason: "ticket_not_pending" },
    add_deduction: allow,
    respond_deduction: { allowed: false, reason: "no_permission" },
    settle: allow,
    record_payment: { allowed: false, reason: "settlement_not_issued" },
    archive: { allowed: false, reason: "settlement_not_issued" },
    print: allow,
  },
  operation_log: [
    { at: "2026-12-14T02:23:45Z", kind: "GROSS_WEIGHED", who: "", weight_kg: "12580.000" },
    { at: "2026-12-14T03:05:32Z", kind: "TARE_WEIGHED", who: "", weight_kg: "2180.000" },
    { at: "2026-12-14T03:05:32Z", kind: "NET_DONE", who: "", weight_kg: "10400.000" },
    { at: "2026-12-14T03:06:00Z", kind: "CONFIRMED", who: "Yard Boss" },
    { at: "2026-12-14T06:30:22Z", kind: "PAYMENT_RECORDED", who: "Yard Boss", amount: "12750.00", currency: "MYR" },
  ],
} as unknown as WeighTicket;

describe("图11 each pass: 车头 / 车尾 / 仪表照片, 车牌识别, 重量稳定, 仪表 facts, its curve", () => {
  it("three labelled slots per pass, each with its picture or a calm placeholder", () => {
    const html = render(<PassesSection ticket={TICKET} />);
    for (const words of ["车头照片", "车尾照片", "仪表照片", "其他照片", "https://cdn.example/front.jpg", "https://cdn.example/rear.jpg", "https://cdn.example/meter.jpg", "https://cdn.example/odd.jpg"]) {
      expect(html, words).toContain(words);
    }
    // Gross has no 仪表 picture; tare no 车头 / 车尾: placeholders, never an error.
    expect(html).toContain("未接摄像头 / 没有照片");
    expect(html).toContain("没有车牌摄像头照片");
    expect(html).not.toContain("<input");
  });

  it("车牌识别（ANPR） with 识别时间 and 置信度; a pass without a camera read says so", () => {
    const html = render(<PassesSection ticket={TICKET} />);
    for (const words of ["车牌识别（ANPR）", "VKE1234", "识别时间", "置信度", "98%", "没有车牌识别记录"]) {
      expect(html, words).toContain(words);
    }
  });

  it("the weights big with 重量稳定, and 仪表编号 / 地磅编号 / 称重模式 / 稳定范围 / 通讯状态", () => {
    const html = render(<PassesSection ticket={TICKET} />);
    for (const words of ["12,580 kg", "2,180 kg", "重量稳定", "仪表编号", "XK3190-A9+", "地磅编号", "SCALE-001", "称重模式", "两次过磅", "稳定范围", "±10 kg", "通讯状态", "正常", "中途断过", "重量曲线"]) {
      expect(html, words).toContain(words);
    }
    // 稳定范围 only where it is known: once (gross), not on the tare.
    expect(html.match(/稳定范围/g)?.length).toBe(1);
  });

  it("an older answer (no camera_photos) keeps every plate photo, in 车头", () => {
    const old = { ...TICKET.gross_pass, camera_photos: undefined };
    expect(passPhotos(old).map((photo) => photo.view)).toEqual(["FRONT"]);
    const legacy = {
      ...TICKET,
      gross_pass: { ...old, anpr: undefined, facts: undefined },
      tare_pass: { ...TICKET.tare_pass!, camera_photos: undefined, anpr: undefined, facts: undefined },
    } as WeighTicket;
    const html = render(<PassesSection ticket={legacy} />);
    expect(html).toContain("https://cdn.example/front.jpg");
    expect(html).not.toContain("仪表编号");
  });
});

describe("图11 step bar ① 入磅（毛重）→ ② 出磅（皮重）→ ③ 交易完成", () => {
  it("a confirmed platform load waits for 归档 to be 交易完成", () => {
    expect(ticketSteps(TICKET).map((step) => step.state)).toEqual(["done", "done", "current"]);
    const archived = { ...TICKET, settlement: { state: "LOCKED", locked_at: "2026-12-14T07:00:00Z" } } as unknown as WeighTicket;
    const steps = ticketSteps(archived);
    expect(steps.map((step) => step.state)).toEqual(["done", "done", "done"]);
    expect(steps[2].at).toBe("2026-12-14T07:00:00Z");
  });

  it("only the gross pass so far: ② is now; a private load is complete when confirmed; a void ticket has no current step", () => {
    const half = { ...TICKET, tare_pass: null, ticket_status: "PENDING_CONFIRMATION" } as unknown as WeighTicket;
    expect(ticketSteps(half).map((step) => step.state)).toEqual(["done", "current", "todo"]);
    const privateLoad = { ...TICKET, order: null } as unknown as WeighTicket;
    expect(ticketSteps(privateLoad).map((step) => step.state)).toEqual(["done", "done", "done"]);
    const voided = { ...TICKET, ticket_status: "VOIDED" } as unknown as WeighTicket;
    expect(ticketSteps(voided).map((step) => step.state)).toEqual(["done", "done", "todo"]);
    expect(render(<TicketSteps ticket={voided} />)).toContain("这张地磅单已作废");
  });

  it("each step in words, with its time", () => {
    const html = render(<TicketSteps ticket={TICKET} />);
    for (const words of ["入磅（毛重）", "出磅（皮重）", "交易完成", "正在进行"]) {
      expect(html, words).toContain(words);
    }
  });
});

describe("图11 操作日志", () => {
  it("time, what happened in words, the weight or amount, and who", () => {
    const html = render(<OperationLog ticket={TICKET} />);
    for (const words of ["操作日志", "入磅称重（毛重）", "重量：12,580 kg", "出磅称重（皮重）", "净重计算完成", "重量：10,400 kg", "确认地磅单", "操作人：Yard Boss", "记录付款", "金额：MYR 12,750.00", "操作人：地磅自动"]) {
      expect(html, words).toContain(words);
    }
  });

  it("an empty log says so; an older answer without a log too", () => {
    expect(render(<OperationLog ticket={{ ...TICKET, operation_log: [] } as WeighTicket} />)).toContain("还没有记录");
    expect(render(<OperationLog ticket={{ ...TICKET, operation_log: undefined } as WeighTicket} />)).toContain("还没有记录");
  });
});

describe("the ticket page places them; the builder still waits for the recycler", () => {
  it("weigh-ticket.tsx shows the step bar, each pass's detail and the log, and keeps the folded 称重证据", () => {
    const page = read("src/components/weighing/weigh-ticket.tsx");
    expect(page).toContain("<TicketSteps ticket={ticket} />");
    expect(page).toContain("<PassDetail pass={gross} />");
    expect(page).toContain("<PassDetail pass={tare} />");
    expect(page).toContain("<OperationLog ticket={ticket} />");
    expect(page).toMatch(/<details[\s\S]{0,120}data-jb409-evidence/);
    // 「等待回收商确认」 is still all the builder sees before the confirmation.
    expect(page).toMatch(/if \(data\.waiting_for_recycler\) \{[\s\S]{0,800}jb409-waiting/);
    expect(page).not.toContain("ruleset_snapshot");
  });
});

describe("MSE sets what a weighbridge camera looks at", () => {
  it("the device dialog has 「这个摄像头拍哪里」 for a camera on a weighbridge, sent only when changed", () => {
    const page = read("src/components/integrations/integrations.tsx");
    expect(page).toContain("data-jb413-camera-view");
    expect(page).toContain("...(cameraView !== savedView ? { settings: { ...device.settings, view: cameraView } } : {}),");
    expect(zh.jb413.device.view).toBe("这个摄像头拍哪里");
  });
});

describe("words", () => {
  it("every jb413 word is in all four languages, and the Chinese say 你 not 您", () => {
    const keys = leaves((zh as Record<string, unknown>).jb413).sort();
    expect(keys.length).toBeGreaterThan(60);
    for (const [locale, messages] of Object.entries({ "zh-TW": zhTW, en, ms })) {
      expect(leaves((messages as Record<string, unknown>).jb413).sort(), locale).toEqual(keys);
    }
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify((messages as Record<string, unknown>).jb413)).not.toContain("您");
    }
  });

  it("an English screen shows no Chinese", () => {
    const html = render(<PassesSection ticket={TICKET} />, en, "en");
    expect(html).toContain("Front of lorry");
    expect(html).toContain("Confidence");
    expect(html).not.toMatch(/[一-鿿]/);
  });
});

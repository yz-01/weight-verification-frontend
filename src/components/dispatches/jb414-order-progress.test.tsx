/**
 * JB414 (客户 12-14 图10 「派车记录 & 司机到场状态（实时）」): the order's
 * step bar and its live-position card. The server side is
 * waste.tests.test_jb414_order_progress.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { OrderLocation, OrderProgress, OrderStep } from "@/interfaces/jb414";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { OrderProgressView, OrderStepBar, OrderLocationCard, progressPollInterval, PROGRESS_POLL_MS } = await import(
  "@/components/dispatches/order-progress"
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

const STEPS: OrderStep[] = [
  { key: "DISPATCHED", status: "done", at: "2026-12-14T01:15:00Z", by: "管理员" },
  { key: "DEPARTED", status: "done", at: "2026-12-14T01:20:00Z", by: "张师傅" },
  { key: "ARRIVED", status: "done", at: "2026-12-14T02:05:00Z", by: "张师傅" },
  { key: "WEIGH_IN", status: "current", at: null, by: "" },
  { key: "WEIGH_OUT", status: "todo", at: null, by: "" },
  { key: "COMPLETED", status: "todo", at: null, by: "" },
];

const NO_GPS: OrderLocation = {
  task_id: "t-1",
  task_state: "ACCEPTED",
  driver_name: "张师傅",
  vehicle_plate: "VKE 1234",
  in_transit: true,
  latest: null,
  route: [],
};

const ON_ROAD: OrderLocation = {
  ...NO_GPS,
  task_state: "EN_ROUTE",
  latest: {
    latitude: "3.1390000",
    longitude: "101.6869000",
    accuracy_m: "8.00",
    occurred_at: "2026-12-14T02:20:35Z",
    uploaded_at: "2026-12-14T02:20:36Z",
  },
  route: [
    { latitude: "3.1300000", longitude: "101.6800000", occurred_at: "2026-12-14T02:18:00Z" },
    { latitude: "3.1390000", longitude: "101.6869000", occurred_at: "2026-12-14T02:20:35Z" },
  ],
};

describe("JB414 派车进度 step bar", () => {
  it("draws the six steps in the client's order: done filled, current lit, future grey", () => {
    const html = render(<OrderStepBar steps={STEPS} />);
    const order = ["已派车", "司机出发", "司机到场", "正在过磅（入磅）", "出磅", "已完成交易"].map((word) => html.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain('data-step="DISPATCHED" data-status="done"');
    expect(html).toContain('data-step="WEIGH_IN" data-status="current" aria-current="step"');
    expect(html).toContain('data-step="COMPLETED" data-status="todo"');
    expect(html).toContain("派车人：管理员");
    expect(html).toContain("司机：张师傅");
    expect(html).toContain("进行中");
    expect(html).toContain("还没到这一步");
  });

  it("says 没有记录 on a step the order got past without its own record, and names the stored tare", () => {
    const html = render(
      <OrderStepBar
        steps={[
          { key: "DISPATCHED", status: "done", at: null, by: "" },
          { key: "WEIGH_OUT", status: "done", at: "2026-12-14T03:00:00Z", by: "VKE 1234", stored_tare: true },
        ]}
      />,
    );
    expect(html).toContain("没有记录");
    expect(html).toContain("车牌：VKE 1234");
    expect(html).toContain("用固定皮重，不用再过磅");
  });

  it("says a cancelled order is cancelled", () => {
    const progress: OrderProgress = {
      dispatch_id: "d-1",
      dispatch_no: "DS-1",
      cancelled: true,
      steps: STEPS.map((step) => ({ ...step, status: step.status === "current" ? "todo" : step.status })),
      location: NO_GPS,
    };
    expect(render(<OrderProgressView progress={progress} />)).toContain("这张订单已取消");
  });
});

describe("JB414 实时位置 card", () => {
  it("says the driver has not started sharing when there is no GPS point", () => {
    const html = render(<OrderLocationCard location={NO_GPS} />);
    expect(html).toContain("实时位置");
    expect(html).toContain("司机还没有开始分享位置");
    expect(html).toContain("车牌：VKE 1234");
  });

  it("shows the map with 更新时间 and the live note while the lorry is on the road", () => {
    const html = render(<OrderLocationCard location={ON_ROAD} />);
    expect(html).toContain("更新时间：");
    expect(html).toContain("每 15 秒自动更新");
    expect(html).toContain("线条是今天走过的路线");
    expect(html).not.toContain("司机还没有开始分享位置");
    // No speed is invented: the GPS sample has none.
    expect(html).not.toMatch(/km\/h/);
  });

  it("stops asking once the trip is over and says it is the last position", () => {
    const ended = { ...ON_ROAD, in_transit: false, task_state: "COMPLETED" };
    expect(render(<OrderLocationCard location={ended} />)).toContain("行程已结束，显示最后的位置");
    const progress = (location: OrderLocation): OrderProgress => ({
      dispatch_id: "d-1",
      dispatch_no: "DS-1",
      cancelled: false,
      steps: STEPS,
      location,
    });
    expect(progressPollInterval(progress(ON_ROAD))).toBe(PROGRESS_POLL_MS);
    expect(PROGRESS_POLL_MS).toBe(15_000);
    expect(progressPollInterval(progress(ended))).toBe(false);
    expect(progressPollInterval(undefined)).toBe(false);
  });

  it("sits on the shared order page and keeps the Google Maps link and the timeline", () => {
    const source = read("src/components/dispatches/view-dispatch.tsx");
    expect(source).toContain('{data.state !== "DRAFT" && <OrderProgressPanel dispatchId={data.id} />}');
    expect(source).toContain("https://www.google.com/maps/search/?api=1&query=");
    expect(source).toContain('title={t("dispatches.section.timeline")}');
    // The builder opens the same order in its window (JB405).
    expect(read("src/components/contractor-ops/jb405-recycling-orders.tsx")).toContain(
      '<ViewDispatch id={id} presentation="dialog" onClose={onClose} />',
    );
  });
});

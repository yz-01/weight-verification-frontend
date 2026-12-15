/**
 * JB426 (客户 12-15 事项 5).
 *
 * 「请优化回收商的派车流程及重复派车拦截逻辑。1. 同一个订单编号允许安排多辆车及多趟
 * 运输，无需重新创建订单。2. 系统自动按照第1车、第2车、第3车依次编号，操作保持简单。
 * 3. 每一车独立关联车牌、司机、司机链接、运输记录及地磅单。4. 同一辆车完成上一趟任务
 * 后，可以继续接受相同项目或其他项目的运输任务。5. 仅拦截同一辆车尚未完成当前任务时的
 * 重复派车，不得影响其他车辆正常派车。6. 所有车次的重量及交易金额自动汇总至原有订单
 * 编号。原有订单编号保持不变，其他业务流程及数据关联逻辑全部保留。」
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const trips = read("src/components/tasks/order-trips.tsx");
const order = read("src/components/dispatches/view-dispatch.tsx");
const incoming = read("src/components/incoming/incoming.tsx");
const gate = read("src/components/gate/gate-console.tsx");
const tripLink = read("src/components/tasks/trip-link.tsx");
const ticket = read("src/components/weighing/weigh-ticket.tsx");
const driverLink = read("src/components/driver/driver-task-link.tsx");
const progress = read("src/components/dispatches/order-progress.tsx");
const driverLinkPage = driverLink;

describe("同一订单多车多趟 (事项 5)", () => {
  it("lists 第1车、第2车… on the order with plate, driver, state and each lorry's own ticket", () => {
    expect(order).toContain("<OrderTrips");
    expect(trips).toContain('t("tripNo", { no: task.trip_no })');
    expect(trips).toContain("task.vehicle_plate");
    expect(trips).toContain("task.driver_name");
    expect(trips).toContain("root(`tasks.state.${task.state}`)");
    expect(trips).toContain("ticket.session_no");
    expect(zh.jb426.tripNo).toBe("第{no}车");
  });

  it("adds a lorry to the same order with one button, only for whoever may dispatch", () => {
    expect(trips).toContain('t("trips.add")');
    expect(trips).toContain('can("task.assign")');
    expect(trips).toContain('["ACCEPTED", "RELEASED", "COLLECTED", "WEIGHED"]');
    expect(incoming).toContain("<AddLorryButton order={load} />");
    expect(zh.jb426.trips.add).toBe("加派一车");
    expect(zh.jb426.trips.addDescription).toContain("订单编号不变");
  });

  it("makes each lorry's driver link on its own line", () => {
    expect(trips).toContain("<RegenerateTripLinkButton dispatchId={order.id} taskId={task.id} />");
    expect(tripLink).toContain("trip.data?.results.find((row) => row.id === taskId)");
  });

  it("shows the order's total of all lorries", () => {
    expect(trips).toContain("weighing?.total_net_weight_kg");
    expect(ticket).toContain("ticket.order_lorries.order_net_weight_kg");
  });

  // Walk fix round (lead's browser walk 12-15).
  it("walk fix 4: whole kilograms with separators, and 「2 车」 only when both are confirmed", () => {
    expect(trips).toContain("maximumFractionDigits: 0");
    expect(trips).not.toContain("{ticket.net_weight_kg} kg");
    expect(ticket).toContain('t("jb426.ticket.orderTotalPartial"');
    expect(ticket).toContain("kgText(ticket.order_lorries.order_net_weight_kg, formatter)");
    expect(zh.jb426.ticket.orderTotalPartial).toBe("整张订单合计净重（{count} 车中 {confirmed} 车已确认）");
  });

  it("walk fix 5: names the lorry - settle refusal, result panel, timeline, 称重结果, 派车进度", () => {
    expect(ticket).toContain('t("jb426.ticket.tripsUnfinished"');
    expect(tripLink).toContain('lorry("tripNo", { no: task.trip_no })');
    expect(order).toContain("event.payload?.trip_no");
    expect(order).toContain("<OrderTicketList");
    expect(progress).toContain('lorry("tripNo", { no: step.trip_no })');
    expect(zh.errors.api.vehicle_on_trip).toContain("订单 {dispatch_no} 第{trip_no}车");
  });

  it("walk fix 2: one lorry cancelled reads as that lorry, not the order", () => {
    for (const locale of [en, ms, zhTW, zh]) {
      expect(locale.contractorOps.event.TRIP_CANCELLED).toBeTruthy();
    }
    expect(zh.contractorOps.event.TRIP_CANCELLED).not.toContain("订单已取消");
  });

  it("re-walk: order-wide final weight, lorry state from its ticket, 无须结算 held, words wrap", () => {
    expect(ticket).toContain('t("jb426.ticket.orderFinal"');
    expect(zh.jb426.ticket.orderFinal).toContain("整张订单最终结算重量");
    expect(trips).toContain('t("trips.weighedWaiting")');
    expect(order).toContain("disabledReason={closeUnsettledBlocked}");
    expect(order).toContain("photoKindWord(photo.kind)");
    expect(zh.dispatches.photoKind.GATEPASS).toBe("出门证");
    expect(progress).not.toContain('className="truncate text-xs text-muted-foreground" title={who}');
    expect(driverLinkPage).toContain('t("closedLorryBody")');
    expect(zh.driverTaskLink.closedLorryBody).not.toContain("已经称重或已取消");
  });

  it("re-check: 无须结算 held says why on screen, in words about closing the order", () => {
    expect(order).toContain('t("jb426.ticket.closeHeld"');
    expect(order).toContain('data-testid="close-unsettled-held"');
    expect(zh.jb426.ticket.closeHeld).toContain("才能结束订单");
    expect(zh.jb426.ticket.closeHeld).not.toContain("结算单");
  });

  it("walk fix 3: every lorry's position under the order's map", () => {
    expect(progress).toContain("location.lorries");
    expect(progress).toContain('lorry("location.updatedAt"');
  });

  it("names the lorry at the weighbridge gate and sends which one drives on", () => {
    expect(gate).toContain("scanDispatch({ scale: scaleId, dispatch_no: dispatchNo, task })");
    expect(gate).toContain('t("jb426.tripNo", { no: row.trip_no })');
  });

  it("shows 第N车 on the driver's link page", () => {
    expect(driverLink).toContain('lorry("tripNo", { no: trip.data.trip_no })');
  });

  it("has every word in all four languages, refusals included", () => {
    const keys = (value: object, prefix = ""): string[] =>
      Object.entries(value).flatMap(([key, child]) =>
        typeof child === "object" && child !== null
          ? keys(child, `${prefix}${key}.`)
          : [`${prefix}${key}`],
      );
    for (const locale of [en, ms, zhTW, zh]) {
      expect(keys(locale.jb426).sort()).toEqual(keys(zh.jb426).sort());
      expect(locale.errors.api.dispatch_trip_not_chosen).toContain("{dispatch_no}");
      expect(locale.errors.api.settlement_trips_unfinished).toContain("{trips}");
      expect(locale.jb409.reason.trips_unfinished).toBeTruthy();
    }
    expect(zh.errors.api.settlement_trips_unfinished).toContain("第{trips}车");
  });
});

/**
 * JB421 (客户 12-14b 事项 9).
 *
 * 「请完善现有派车流程，允许回收商在称重完成前重新生成司机链接及二维码，原有链接自动
 * 失效，订单编号及已有业务记录保持不变。」 - 【重新生成司机链接及二维码】 on the order
 * (回收订单 window and the order page), behind one confirmation that says the
 * old link stops working; the driver's page turns into 「链接已失效」 at once.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const tripLink = read("src/components/tasks/trip-link.tsx");
const incoming = read("src/components/incoming/incoming.tsx");
const order = read("src/components/dispatches/view-dispatch.tsx");
const driverLink = read("src/components/driver/driver-task-link.tsx");

describe("重新生成司机链接及二维码 (事项 9)", () => {
  it("is on the order window and the order page, for whoever may dispatch", () => {
    expect(incoming).toContain("<RegenerateTripLinkButton dispatchId={load.id} />");
    expect(order).toContain("<RegenerateTripLinkButton dispatchId={data.id} />");
    expect(order).toContain('can("task.assign")');
    // Only before the weighing.
    expect(order).toContain("!execution.weighing?.net_weight_kg");
  });

  it("makes the new link on the order's running trip and shows it with its QR code", () => {
    expect(tripLink).toContain('getTasks({ dispatch: dispatchId, running: "true", page_size: 1 })');
    expect(tripLink).toContain("sendTaskLink(task!.id, linkRulePayload(DEFAULT_LINK_RULE))");
    expect(tripLink).toContain("<TripLinkShare task={issued} linkUrl={issued.link_url} />");
  });

  it("says the old link stops working before it is made", () => {
    expect(tripLink).toContain('t("warning")');
    expect(zh.jb421.link.action).toBe("重新生成司机链接及二维码");
    expect(zh.jb421.link.warning).toContain("旧链接和旧二维码会马上失效");
    expect(zh.jb421.link.warning).toContain("订单编号");
  });

  it("an old link's step or photo turns the driver's page into the plain closed screen", () => {
    expect(driverLink).toContain("whenGone(advanceLinkedTask(token, device, input))");
    expect(driverLink).toContain("whenGone(addLinkedTaskPhoto(token, device, file, kind, position))");
    expect(zh.driverTaskLink.invalidBody).toContain("换新");
  });

  it("has every word in all four languages", () => {
    for (const locale of [en, ms, zhTW, zh]) {
      expect(Object.keys(locale.jb421.link).sort()).toEqual(Object.keys(zh.jb421.link).sort());
    }
  });
});

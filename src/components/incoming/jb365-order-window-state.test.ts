/**
 * JB365 walk 12-07 W1-03: the yard's order window said 「先提议回收时间；建筑商
 * 确认后才能安排司机」 with the time already agreed, kept 【派车 / 约收运时间】
 * after the driver was sent, and printed times as 「2026/12/8 09:00:00」.
 * Server side: `driver_sent` (haulage.tests.test_jb365_trip_notices
 * ...test_w1_03_*).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("the yard's order window follows the order", () => {
  it("says the step that is next, in four languages", () => {
    const source = read("src/components/incoming/incoming.tsx");
    expect(source).toContain('t("jb365.order.descriptionSent", { order: load.dispatch_no })');
    expect(source).toContain('t("jb365.order.descriptionArrange", { order: load.dispatch_no })');
    for (const messages of [zh, zhTW, en, ms]) {
      const order = (messages as unknown as { jb365: { order: Record<string, string> } }).jb365.order;
      expect(order.descriptionArrange).toContain("{order}");
      expect(order.descriptionSent).toContain("{order}");
    }
    expect(zh.jb365.order.descriptionArrange).not.toContain("先提议");
  });

  it("offers 【派车】 only while no driver is out, on the list and in the order window", () => {
    expect(read("src/components/incoming/incoming.tsx")).toContain("!row.original.driver_sent ? (");
    expect(read("src/components/dispatches/view-dispatch.tsx")).toContain("!data.driver_sent;");
  });

  it("prints times the way every other screen does", () => {
    expect(read("src/components/incoming/incoming.tsx")).not.toContain("toLocaleString()");
  });
});

/**
 * JB365 walk 12-07 W1-04 / W2-04 (客户 12-07 事项 18, the contractor ↔
 * recycler flow): the order window's 订单时间线 read 「Order created · Driver
 * assigned」 on both sides. It asked the catalogue for `dispatches.event.*`,
 * which no message file has, and fell back to the server's English.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import { dispatchEventWords, type Translate } from "@/lib/dispatch-words";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8").replace(/\r\n/g, "\n");

const translator = (messages: unknown, locale: string) =>
  createTranslator({ locale, messages: messages as never }) as unknown as Translate;

describe("订单时间线 words", () => {
  it("reads every event in Chinese, never the server's English", () => {
    const t = translator(zh, "zh");
    expect(dispatchEventWords(t, "DISPATCH_CREATED", "Order created")).toBe("已建立订单");
    expect(dispatchEventWords(t, "DRIVER_ASSIGNED", "Driver assigned")).toBe("已指派司机");
    expect(dispatchEventWords(t, "DISPATCH_RELEASED", "Released from site")).toBe("已从工地出场");
    expect(dispatchEventWords(t, "LOAD_COLLECTED", "Load collected by recycler")).toBe("已收货");
  });

  it("has the same event words in all four languages", () => {
    const events = Object.keys(
      (zh as unknown as { contractorOps: { event: Record<string, string> } }).contractorOps.event,
    );
    expect(events.length).toBeGreaterThanOrEqual(26);
    for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
      const t = translator(messages, locale);
      for (const event of events) {
        const words = dispatchEventWords(t, event, "SERVER");
        expect(words, `${locale} ${event}`).not.toBe("SERVER");
        expect(words, `${locale} ${event}`).not.toContain("contractorOps.");
      }
    }
  });

  it("the order window words its timeline through the catalogue", () => {
    const source = read("components/dispatches/view-dispatch.tsx");
    expect(source).toContain("dispatchEventWords(t, event.event_type, event.event_label)");
    expect(source).not.toContain("dispatches.event.");
  });
});

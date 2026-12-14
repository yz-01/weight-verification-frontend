/**
 * JB420 (客户 12-14b 事项 8).
 *
 * 「即使尚未安装或连接地磅，车辆到达回收厂后，也必须自动显示在待称重清单中。地磅是否
 * 连接，只影响重量数据的自动传输，不应影响待称重车辆及订单的显示。」 - the 地磅门口
 * reads its list with no weighbridge chosen, marks the lorries at the yard, and
 * says calmly that the weights come in once the weighbridge is connected.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const gate = read("src/components/gate/gate-console.tsx");
const service = read("src/services/recycler.service.ts");

describe("地磅门口 lists the lorries at the yard with or without a weighbridge", () => {
  it("reads the list without waiting for a weighbridge", () => {
    const query = gate.slice(gate.indexOf('queryKey: ["gate-arrivals"'));
    const block = query.slice(0, query.indexOf("});"));
    expect(block).not.toContain("enabled");
    expect(service).toContain("scale: scaleId || undefined");
  });

  it("marks the lorry at the yard with its arrival time and yard", () => {
    expect(gate).toContain('t("jb420.gate.arrived")');
    expect(gate).toContain('"jb420.gate.arrivedAtSite"');
    expect(zh.jb420.gate.arrived).toBe("已到回收场，等待称重");
  });

  it("a missing weighbridge is a calm note and a reason on the button, never a hidden lorry", () => {
    expect(gate).toContain('t("jb420.gate.noScaleNote")');
    expect(gate).toContain('t("jb420.gate.weighNeedsScale")');
    expect(zh.jb420.gate.noScaleNote).toContain("重量会自动传进来");
  });

  it("has every word in all four languages", () => {
    for (const locale of [en, ms, zhTW, zh]) {
      expect(Object.keys(locale.jb420.gate).sort()).toEqual(
        Object.keys(zh.jb420.gate).sort(),
      );
    }
  });
});

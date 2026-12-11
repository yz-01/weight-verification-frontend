/**
 * JB404 (客户 12-12 事项 6): 「msetrace Admin … 不应该参与任何客户的日常业务操作，
 * 包括称重、输入毛重及皮重」「回收商的称重数据必须由地磅仪表自动传输 … 不允许任何
 * 人员手动输入或修改原始称重数据」「测试阶段应由开发团队模拟地磅仪表自动传输数据」.
 * Lucas 12-12: the test weighbridge sends the weight by itself after the lorry
 * is registered at the 地磅门口; a stored tare only from the weighbridge.
 * The server side: weighing.tests.test_jb404_test_weighbridge.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function leaves(tree: unknown, prefix = ""): string[] {
  if (typeof tree !== "object" || tree === null) return [prefix];
  return Object.entries(tree).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key));
}

type Messages = Record<string, unknown> & {
  errors: { api: Record<string, string> };
  audit: { operation: Record<string, string> };
  mySubmissions: { field: Record<string, string> };
};

describe("JB404 recycler weights only from the weighbridge", () => {
  it("MSE's 测试称重 window and its calls are gone", () => {
    expect(existsSync(path.join(process.cwd(), "src/components/weighing/test-weighing-panel.tsx"))).toBe(false);
    expect(read("src/components/weighing/admin-cwe-workspace.tsx")).not.toContain("TestWeighingPanel");
    const service = read("src/services/weighing.service.ts");
    expect(service).not.toContain("run_test_weighing");
    expect(service).not.toContain("get_test_weighing_options");
  });

  it("the fleet page shows the tare read-only, with where it came from", () => {
    const fleet = read("src/components/fleet/vehicles.tsx");
    expect(fleet).not.toContain("TareDialog");
    expect(fleet).not.toContain("setVehicleTare");
    expect(fleet).not.toContain('can("fleet.set_tare")');
    expect(fleet).not.toContain("<Input");
    expect(fleet).toContain('t("jb404.tare.fromTicket", { no: row.original.tare_source_session_no })');
    expect(fleet).toContain('t("jb404.tare.manualOld")');
    expect(read("src/services/recycler.service.ts")).not.toContain("set_tare");
  });

  it("the 地磅门口 says the test weighbridge sends the weight by itself", () => {
    const gate = read("src/components/gate/gate-console.tsx");
    expect(gate).toContain("waiting.test_weighbridge_seconds ? (");
    expect(gate).toContain('t("jb404.gate.testWeighbridge", {');
    expect(zh.jb404.gate.testWeighbridge.replace("{seconds}", "10")).toBe(
      "测试地磅：登记后约 10 秒自动送出重量",
    );
  });

  it("the 测试用回收商 switch describes the automatic test weighbridge", () => {
    const panel = read("src/components/companies/company-test-recycler-panel.tsx");
    expect(panel).toContain('{automatic("help")}');
    expect(panel).toContain('label={automatic("switch")}');
    expect(zh.jb404.testRecycler.help).toContain("自己送出重量");
    expect(zh.jb404.testRecycler.help).not.toContain("测试称重");
  });

  it("every word is in all four languages, and the Chinese say 你 not 您", () => {
    const all = { zh, "zh-TW": zhTW, en, ms } as unknown as Record<string, Messages>;
    const keys = leaves(all.zh.jb404).sort();
    for (const [locale, messages] of Object.entries(all)) {
      expect(leaves(messages.jb404).sort(), locale).toEqual(keys);
      expect(messages.errors.api.vehicle_tare_from_weighbridge_only, locale).toBeTruthy();
      expect(messages.audit.operation.test_weighbridge, locale).toBeTruthy();
      expect(messages.mySubmissions.field.overpaid_amount, locale).toBeTruthy();
    }
    for (const messages of [all.zh, all["zh-TW"]]) {
      expect(JSON.stringify(messages.jb404)).not.toContain("您");
      expect(messages.errors.api.vehicle_tare_from_weighbridge_only).not.toContain("您");
    }
  });
});

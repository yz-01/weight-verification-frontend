/**
 * JB365 测试称重 (客户 12-07 事项 18: 「我们现在准备开始测试回收商后台及双方的
 * 完整业务对接流程」; Lucas 12-07 「全部按你的建议执行」). MSE switches a
 * recycler to 「测试用回收商」 on its company page, weighs its queued order in
 * 云端称重 › 当前称重状态, and every ticket / settlement it makes says 测试.
 * The server decides who may (weighing.tests.test_jb365_test_weighing).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TestChip } from "@/components/weighing/test-chip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
      {node}
    </NextIntlClientProvider>,
  );
}

function leaves(tree: unknown, prefix = ""): string[] {
  if (typeof tree !== "object" || tree === null) return [prefix];
  return Object.entries(tree).flatMap(([key, value]) => leaves(value, prefix ? `${prefix}.${key}` : key));
}

describe("测试称重", () => {
  it("a test ticket or settlement says 测试; a real one says nothing", () => {
    expect(render(<TestChip isTest />)).toContain("测试");
    expect(render(<TestChip isTest long />)).toContain("测试（不计入佣金账单）");
    expect(render(<TestChip isTest={false} />)).toBe("");
    expect(render(<TestChip />)).toBe("");
  });

  it("the chip is on every list and window a test record shows in", () => {
    for (const file of [
      "src/components/settlements/settlements.tsx",
      "src/components/settlements/view-settlement.tsx",
      "src/components/settlements/payment-proofs.tsx",
      "src/components/weighing/weigh-sessions.tsx",
      "src/components/weighing/view-weigh-session.tsx",
      "src/components/weighing/admin-cwe-workspace.tsx",
      "src/components/contractor-ops/waste-outgoing-workspace.tsx",
    ]) {
      expect(read(file), file).toMatch(/<TestChip isTest=\{[^}]*is_test\}/);
    }
  });

  it("the switch is on MSE's company page and the weighing in 当前称重状态", () => {
    expect(read("src/components/companies/view-company.tsx")).toContain("<CompanyTestRecyclerPanel company={data} />");
    const workspace = read("src/components/weighing/admin-cwe-workspace.tsx");
    const live = workspace.slice(workspace.indexOf("function LiveWeighing()"), workspace.indexOf("function AnomalyLedger()"));
    expect(live).toContain("<TestWeighingPanel />");
    expect(read("src/components/weighing/print-ticket-button.tsx")).toContain('testWeighing: t("jb365.testWeighing.ticketLine")');
  });

  it("every word is in all four languages, and the Chinese say 你 not 您", () => {
    const keys = leaves((zh as Record<string, unknown>).jb365).sort();
    for (const [locale, messages] of Object.entries({ "zh-TW": zhTW, en, ms })) {
      expect(leaves((messages as Record<string, unknown>).jb365).sort(), locale).toEqual(keys);
    }
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify((messages as Record<string, unknown>).jb365)).not.toContain("您");
    }
    for (const code of [
      "test_weighing_not_allowed",
      "test_weighing_not_test_recycler",
      "test_weighing_no_waiting_order",
      "test_recycler_not_recycler",
    ]) {
      for (const messages of [zh, zhTW, en, ms]) {
        expect((messages as { errors: { api: Record<string, string> } }).errors.api[code], code).toBeTruthy();
      }
    }
  });
});

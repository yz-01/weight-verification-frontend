/**
 * JB365 walk 12-07 W1-09: 记录付款 took 675.00 on a 644.99 settlement →
 * 「未付 -30.01」 and the contractor read 已付款. The server now refuses a
 * payment above what is still owed (settlement_payment_over_outstanding, with
 * the amount left - weighing.tests.test_jb365_test_weighing.
 * PaymentNeverAboveOutstandingTests); the form starts at that amount.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

describe("记录付款 never above what is owed", () => {
  it("the refusal says how much is still owed, in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const words = (messages as { errors: { api: Record<string, string> } }).errors.api
        .settlement_payment_over_outstanding;
      expect(words).toContain("{outstanding}");
      expect(words).toContain("{currency}");
    }
    expect(zh.errors.api.settlement_payment_over_outstanding).not.toContain("您");
  });

  it("the 金额 box starts at the amount still owed", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/settlements/view-settlement.tsx"), "utf8");
    expect(source).toContain("outstanding={data.outstanding}");
    expect(source).toContain('const [amount, setAmount] = useState(outstanding ?? "");');
  });
});

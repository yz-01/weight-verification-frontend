/**
 * JB419 (客户 12-14b 事项 4).
 *
 * 「请在【调整库存】功能的最终确认操作中设置六位数签核密码，验证通过后才允许调整库存。
 * 必须保留调整前后的库存重量、调整原因、操作人员、时间及签核记录。原有地磅记录及库存
 * 流水不得修改。」 - the server asks for the PIN (the shared dialog names the
 * operation), and the 库存流水 shows 调整前库存 and 签核人 beside the time, the
 * reason, the change, the total after and 操作人.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const inventory = read("src/components/recycler-business/recycler-inventory-workspace.tsx");

describe("调整库存 is signed with the six-digit PIN (事项 4)", () => {
  it("the dialog names the operation in all four languages", () => {
    expect(zh.signOff.action.inventory_adjust).toBe("调整库存");
    for (const locale of [en, ms, zhTW]) {
      expect(locale.signOff.action.inventory_adjust).toBeTruthy();
    }
  });

  it("the adjustment window says the PIN comes on the final confirm", () => {
    expect(inventory).toContain('adj("pinNote")');
    expect(zh.jb419.inventory.pinNote).toContain("六位数签核密码");
  });

  it("the ledger shows the stock before and who signed", () => {
    expect(inventory).toContain('accessorKey: "balance_before_kg"');
    expect(inventory).toContain('accessorKey: "signed_by_name"');
    // The existing columns stay: time, reason, change, total after, operator.
    for (const kept of [
      'accessorKey: "occurred_at"',
      'accessorKey: "quantity_kg"',
      'accessorKey: "company_balance_after_kg"',
      'accessorKey: "operator_name"',
      'row.kind === "ADJUSTMENT" ? row.reason', // JB431: in MovementTicket now
    ]) {
      expect(inventory).toContain(kept);
    }
    expect(zh.jb419.inventory.balanceBefore).toBe("调整前库存");
    expect(zh.jb419.inventory.signedBy).toBe("签核人");
  });

  it("has every word in all four languages", () => {
    for (const locale of [en, ms, zhTW, zh]) {
      expect(Object.keys(locale.jb419.inventory).sort()).toEqual(
        Object.keys(zh.jb419.inventory).sort(),
      );
    }
  });
});

/**
 * JB410 (客户 12-12b 事项 6 第 2 点 / 事项 9; Lucas 12-12 新增出货过磅).
 *
 * 「目前页面上的「当前等待」「排入这车货」「出场单编号」分别有什么用途？我们面对的是
 * 普通回收场」 - the 地磅门口 lists the orders, one 【这辆车上磅】 per lorry, and a
 * 【出货】 tab for a buyer's lorry (空车上磅 → 装货后上磅). 库存管理: one company
 * total, cumulative 平台来源 / 私人客户 inbound, amounts, 重量报表. The outbound form
 * picks its weigh ticket; no 业务来源, no typed weight.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import { groupMoney } from "@/components/contractor-ops/category-management";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const gate = read("src/components/gate/gate-console.tsx");
const inventory = read("src/components/recycler-business/recycler-inventory-workspace.tsx");
const outbound = read("src/components/recycler-business/recycler-outbound-workspace.tsx");

function keys(value: unknown, prefix = ""): string[] {
  if (value === null || typeof value !== "object") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    keys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("地磅门口 is simple (事项 6 第 2 点)", () => {
  it("drops the queue words the client asked about", () => {
    for (const gone of [
      't("gate.waiting")', // 当前等待
      't("gate.scan")', // 排入这车货
      't("gate.field.dispatchNo")', // 出场单号
      't("gate.sequenceTitle")', // 两次过磅顺序
      't("gate.field.scannedBy")', // 扫码人
    ]) {
      expect(gate).not.toContain(gone);
    }
    expect(gate).not.toContain("scanned_by_name");
  });

  it("lists the orders with one big button each, plus a search for a lorry not listed", () => {
    expect(gate).toContain("getGateArrivals(scaleId)");
    expect(gate).toContain('t("jb410.gate.weighThis")');
    expect(gate).toContain('t("jb410.gate.weighTyped", { no: search.trim() })');
    expect(gate).toContain("scanDispatch({ scale: scaleId, dispatch_no: dispatchNo })");
    expect(zh.jb410.gate.weighThis).toBe("这辆车上磅");
    expect(zh.jb410.gate.subtitle).toBe("车子一压上地磅就开始自动称重，所以要先点这辆车。");
  });

  it("shows the weighbridge picker only with more than one weighbridge", () => {
    expect(gate).toContain("{scales.length > 1 && (");
  });

  it("says plainly which lorry may drive on, for orders and for buyers", () => {
    const t = createTranslator({ locale: "zh", messages: zh });
    expect(t("jb410.gate.bannerInbound", { plate: "WTW 1001", no: "DS-P-1" })).toBe(
      "请 WTW 1001 开上地磅（订单 DS-P-1）",
    );
    expect(t("jb410.gate.bannerOutboundEmpty", { plate: "BUY 1", buyer: "Steel" })).toBe(
      "请 BUY 1 空车开上地磅（买家 Steel）",
    );
    expect(gate).toContain('"jb410.gate.bannerOutboundEmpty"');
    expect(gate).toContain('"jb410.gate.bannerOutboundLoaded"');
  });

  it("weighs a buyer's lorry empty first, then loaded", () => {
    expect(gate).toContain("queueOutbound({ scale: scaleId, buyer, vehicle_plate: plate.trim(), materials })");
    expect(gate).toContain("queueOutboundLoaded(scaleId, row.id)");
    expect(gate).toContain('t("jb410.gate.emptyOn")');
    expect(gate).toContain('t("jb410.gate.loadedOn")');
    expect(gate).toContain('t("jb410.gate.waitingRow", { plate: row.vehicle_plate })');
    expect(zh.jb410.gate.waitingRow).toBe("等 {plate} 装好货再上磅");
    // 【新增买家】 only for someone who may add buyers.
    expect(gate).toContain('can("outbound.manage") && (');
  });

  it("refreshes the order rows the moment the weighbridge takes the selected lorry (12-12b walk)", () => {
    expect(gate).toContain("lastWaitingId.current !== waitingId");
    expect(gate).toMatch(/useEffect\(\(\) => \{\s*if \(lastWaitingId[\s\S]*?queryKey: \["gate-arrivals"\]/);
  });

  it("keeps the test weighbridge note (JB404)", () => {
    expect(gate).toContain("waiting.test_weighbridge_seconds ? (");
  });
});

describe("库存管理 (事项 9)", () => {
  it("writes every weight like the other pages (25,819.714 kg), never the raw API decimal (12-12b walk)", () => {
    expect(inventory).toContain("maximumFractionDigits: 3");
    expect(inventory).not.toMatch(/\$\{totals\.\w+_weight_kg \?\? "0\.000"\} kg/);
    expect(inventory).toContain("{kg(row.original.quantity_kg)} kg");
    expect(inventory).toContain('{kg(row[column.key as Exclude<typeof column.key, "period">])} kg');
  });
  it("renames 平台库存 and shows the cumulative and company figures", () => {
    expect(zh.recyclerBusiness.inventory.platform).toBe("平台来源库存");
    expect(zhTW.recyclerBusiness.inventory.platform).toBe("平台來源庫存");
    for (const name of [
      "platform_weight_kg",
      "private_weight_kg",
      "outbound_weight_kg",
      "total_weight_kg",
      "inbound_amount_rm",
      "outbound_amount_rm",
    ]) {
      expect(inventory).toContain(`totals.${name}`);
    }
    // No per-material / per-source balances table any more.
    expect(inventory).not.toContain("current_weight_kg");
  });

  it("ledger: type, source, ticket link, weight, company total, amount, operator", () => {
    expect(inventory).toContain("href={`/weighing/${row.original.weigh_session}`}");
    expect(inventory).toContain("company_balance_after_kg");
    expect(inventory).toContain("setInventoryAmount(movement.id");
    expect(inventory).toContain("operator_name");
  });

  it("adjustment has no 业务来源", () => {
    expect(inventory).not.toContain("business_source: \"PLATFORM\"");
    expect(inventory).not.toContain('t("field.source")');
  });

  it("has a 重量报表 by day, month and date range with export", () => {
    expect(inventory).toContain("getWeightReport(query)");
    expect(inventory).toContain("exportWeightReport(query, format");
    expect(zh.jb410.inventory.report.byDay).toBe("按日");
    expect(zh.jb410.inventory.report.byMonth).toBe("按月");
    expect(zh.jb410.inventory.report.closing).toBe("期末总库存");
  });
});

describe("出货 picks its weigh ticket (事项 9 第 3 / 5 点)", () => {
  it("has no 业务来源 and no typed weight", () => {
    expect(outbound).not.toContain("outbound.sourceHelp");
    expect(outbound).not.toContain("weight_kg: event.target.value");
    expect(outbound).toContain('purpose: "OUTBOUND", direction: "GROSS", ticket_status: "CONFIRMED"');
    expect(outbound).toContain("<Input readOnly");
    expect(zh.jb410.outbound.legacy).toBe("旧记录（手填重量）");
  });

  it("the private intake never offers an outbound ticket", () => {
    const customers = read("src/components/recycler-business/recycler-customers-workspace.tsx");
    expect(customers).toContain('purpose: "INBOUND"');
  });
});

describe("words", () => {
  it("every jb410 key exists in all four languages, and errors are translated", () => {
    const zhKeys = keys(zh.jb410).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys(other.jb410).sort()).toEqual(zhKeys);
    }
    for (const code of [
      "outbound_tare_not_waiting",
      "outbound_ticket_required",
      "outbound_ticket_invalid",
      "outbound_ticket_used",
      "inventory_insufficient",
      "inventory_amount_not_allowed",
    ]) {
      for (const catalogue of [zh, zhTW, en, ms]) {
        expect((catalogue.errors.api as Record<string, string>)[code]).toBeTruthy();
      }
    }
    expect(zh.errors.api.inventory_insufficient).toContain("{available_kg}");
    // Walk 12-12b: an order weighed both ways is refused with its number,
    // and the gate list reloads so the row goes away.
    for (const catalogue of [zh, zhTW, en, ms]) {
      expect(catalogue.errors.api.dispatch_already_weighed).toContain("{dispatch_no}");
    }
    expect(zh.errors.api.dispatch_already_weighed).toContain("你");
    expect(zh.errors.api.dispatch_already_weighed).not.toContain("您");
    expect(gate).toContain('failure.code === "dispatch_already_weighed"');
    // 你, never 您.
    expect(JSON.stringify(zh.jb410)).not.toContain("您");
  });
});


describe("walk 12-12b: numbers read like the other pages", () => {
  it("等装货的车 writes the empty weight with grouping (8,450.095 kg)", () => {
    expect(gate).not.toContain("${row.tare_weight_kg} kg");
    expect(gate).toContain(
      "format.number(Number(row.tare_weight_kg), { maximumFractionDigits: 3 })",
    );
  });

  it("库存管理 and 出货 write money as RM 7,045.99", () => {
    expect(groupMoney("7045.99")).toBe("7,045.99");
    expect(groupMoney("9270.00")).toBe("9,270.00");
    expect(inventory).toContain('`RM ${groupMoney(totals.inbound_amount_rm ?? "0.00")}`');
    expect(inventory).toContain('`RM ${groupMoney(totals.outbound_amount_rm ?? "0.00")}`');
    expect(inventory).toContain("`RM ${groupMoney(row.original.amount_rm)}`");
    expect(outbound).toContain("`RM ${groupMoney(row.original.amount_rm)}`");
    expect(outbound).toContain("`RM ${groupMoney(current.amount_rm)}`");
    for (const source of [inventory, outbound]) {
      expect(source).not.toMatch(/`RM \$\{(totals|row\.original|current)\.\w+( \?\? "0\.00")?\}`/);
    }
  });
});

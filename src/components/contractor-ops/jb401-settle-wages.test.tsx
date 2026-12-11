/**
 * JB401 walk (12-12): on the 结算 tab the internal wages check (OPW, kind WAGES)
 * was grouped and labelled with the builder's own name, 「Hours Construction 1
 * 次」, together with its 工时结算单. The server now answers it as its own party
 * `wages:self` with no name (site_operations.tests.test_jb401_operator_wages,
 * test_the_settle_tab_shows_internal_wages_as_their_own_company); the screen
 * words it 「本公司（内部工资）」, as in 核对.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { WAGES_COMPANY_KEY } from "@/services/operator-hours.service";

const source = readFileSync(path.join(process.cwd(), "src/components/contractor-ops/return-checks.tsx"), "utf8").replace(
  /\r\n/g,
  "\n",
);

describe("JB401 walk: 结算 tab shows internal wages as 本公司（内部工资）", () => {
  it("names the wages:self party on the settle picker", () => {
    expect(WAGES_COMPANY_KEY).toBe("wages:self");
    const picker = source.slice(source.indexOf("function SettlePicker("));
    const head = picker.slice(0, picker.indexOf("const [picked, setPicked]"));
    expect(head).toContain(
      'kind === "OPERATOR" && row.id === WAGES_COMPANY_KEY && !row.name ? { ...row, name: t401("checkCompany") } : row',
    );
    // The buttons and the title under them read the mapped name.
    expect(picker).toContain('<span className="text-base font-semibold">{row.name}</span>');
    expect(picker).toContain('tj("settleChecksTitle", { name: party.name })');
  });

  it("is worded in all four languages", () => {
    expect(zh.jb401.checkCompany).toBe("本公司（内部工资）");
    for (const messages of [zhTW, en, ms]) expect(messages.jb401.checkCompany).toBeTruthy();
  });
});

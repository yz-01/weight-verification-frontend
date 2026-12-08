/**
 * JB379 (Lucas 12-07 22:00 「B」, 客户 12-07 事项32 「下拉菜单只显示本公司及相关劳务分包商」):
 * the 人员名单's own 「所属公司」 (新增人员 / 修改资料 and 批量登记) lists only the
 * suppliers ticked 劳务分包商 - the server filters ``get_company_options``
 * (``accounts.tests.test_jb379_employer.RosterCompanyListTests``); the pickers
 * say so under the box and keep the typed-in entry. Source text (no DOM).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("人员名单 「所属公司」 lists 劳务分包商 only", () => {
  it("both pickers carry the hint and keep the typed-in company", () => {
    for (const file of ["src/components/site-workers/worker-form.tsx", "src/components/site-workers/worker-bulk.tsx"]) {
      const source = read(file);
      expect(source).toContain('hint={root("jb379.rosterListHint")}');
      expect(source).toContain('t("field.companyNote")');
    }
  });

  it("has the words in four languages", () => {
    expect(zh.jb379.rosterListHint).toBe("名单只列供应商资料里勾了「劳务分包商」的公司。");
    for (const messages of [zhTW, en, ms]) {
      expect(messages.jb379.rosterListHint).toBeTruthy();
    }
    // The refusal no longer names 人员所属雇主: the roster's 所属公司 gets it too.
    expect(zh.errors.api.employer_not_labour).not.toContain("人员所属雇主");
    expect(zh.errors.api.employer_not_labour).toContain("劳务分包商");
  });
});

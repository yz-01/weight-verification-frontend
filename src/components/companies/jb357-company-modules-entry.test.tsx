/**
 * JB357-2 (客户 12-07 事项10 第 2 点): 「三个点操作菜单已经恢复，业务模块独立配置入口
 * 仍未看到，请检查。」
 *
 * 公司订阅管理's 「⋮」 ends with 【业务模块配置】 on every row (JB319) for whoever
 * reads companies; the company's own page now has the same entry at the top,
 * opening the same window. Both need only 「查看公司」 - the platform
 * administrator has it (``companies.tests.test_jb357_admin_pages``). Read in
 * the source (the runner has no DOM; the menu is a portal).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("业务模块配置 is found where the client looks", () => {
  it("is the last item of every subscription row's 「⋮」", () => {
    const menu = read("src/components/subscriptions/company-subscriptions.tsx");
    expect(menu).toContain('const rowCanModules = can("company.view");');
    expect(menu).toContain("data-subscription-modules");
    expect(menu).toContain('{words("modulesMenu")}');
    expect(menu).toContain("<CompanyModulesDialog company={modulesFor}");
  });

  it("is at the top of the company's own page, opening the same window", () => {
    const page = read("src/components/companies/view-company.tsx");
    expect(page).toMatch(/\{can\("company\.view"\) \? \(\s*<Button[\s\S]*?data-company-modules-entry/);
    expect(page).toContain('{t("jb319.modulesMenu")}');
    expect(page).toContain("company={modulesOpen ? { id: data.id, name: data.name } : null}");
    // The panel further down stays as it was.
    expect(page).toContain("<CompanyModulesPanel companyId={data.id} />");
  });

  it("is named the same in four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages as typeof zh).jb319.modulesMenu).toBeTruthy();
    }
    expect(zh.jb319.modulesMenu).toBe("业务模块配置");
  });
});

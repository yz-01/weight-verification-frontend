/**
 * JB319 (客户 11-30 事项 9, 图 12): MSE Admin's 公司订阅管理.
 *
 * 1. 「更换套餐、延长或续费、设置账号额度、暂停订阅等功能只能查看，无法点击操作，并弹出
 *    「出了点问题」」: each window sends what the server takes (the server's side:
 *    ``companies.tests.test_jb319_subscription_actions``), closes and refreshes
 *    the list on success, and on a refusal says why inside the window - the
 *    server's reason, or that the server did not finish; 更换套餐 with no other
 *    package says so; the package list failing is said in the window, not as a
 *    bare 「出了点问题」 over the page.
 * 2. 「仍未找到针对单独客户公司开启或关闭业务模块的配置功能」: 业务模块配置 on every
 *    row of 公司订阅管理 (「⋮」) and of 公司管理 (an icon), opening the company
 *    page's own panel; its title is the client's words.
 *
 * Rendered to static markup (the runner has no DOM; a window's portal is not
 * drawn there), or read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { CompanyModulesPanel } from "@/components/companies/company-modules-panel";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/interfaces/api";
import { saveRefusalLine } from "@/lib/save-refusal";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "mse" }, can: () => true }),
}));

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function renderPanel(inDialog: boolean) {
  const client = new QueryClient();
  client.setQueryData(["companies", "modules", "c1"], {
    company: "c1",
    choices: ["projects", "field_tasks"],
    always_on: ["dashboard"],
    disabled: [],
    not_in_plan: [],
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh}>
        <TooltipProvider>
          <CompanyModulesPanel companyId="c1" inDialog={inDialog} />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("业务模块配置 where the client looked for it", () => {
  it("is titled in the client's words, in four languages", () => {
    expect(zh.jb250.title).toBe("业务模块配置（按公司开启 / 关闭）");
    expect(zhTW.jb250.title).toBe("業務模組配置（按公司開啟 / 關閉）");
    expect(en.jb250.title).toContain("per company");
    expect(ms.jb250.title).toContain("syarikat");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb319.modulesMenu).toBeTruthy();
      expect(messages.jb319.notDone).toBeTruthy();
      expect(messages.jb319.noOtherPlan).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb319)).not.toContain("您");
  });

  it("is on the company page with its heading, and in the window without a second one", () => {
    const page = renderPanel(false);
    expect(page).toContain('id="company-modules"');
    expect(page).toContain("业务模块配置（按公司开启 / 关闭）");
    const inWindow = renderPanel(true);
    expect(inWindow).not.toContain('id="company-modules"');
    expect(inWindow).not.toContain("<h2");
    expect(inWindow).toContain("保存模块");
  });

  it("opens from every row of 公司订阅管理 and of 公司管理", () => {
    const subscriptions = read("src/components/subscriptions/company-subscriptions.tsx");
    expect(subscriptions).toContain('words("modulesMenu")');
    expect(subscriptions).toContain("setModulesFor({ id: row.original.id, name: row.original.company_name })");
    expect(subscriptions).toContain("<CompanyModulesDialog company={modulesFor}");
    const companies = read("src/components/companies/companies.tsx");
    expect(companies).toContain('title={t("jb319.modulesMenu")}');
    expect(companies).toContain("setModulesFor({ id: company.id, name: company.name })");
    expect(companies).toContain("<CompanyModulesDialog company={modulesFor}");
    const dialog = read("src/components/companies/company-modules-dialog.tsx");
    expect(dialog).toContain("<CompanyModulesPanel companyId={company.id} inDialog />");
  });
});

describe("the subscription windows", () => {
  const dialog = read("src/components/subscriptions/subscription-action-dialog.tsx");

  it("say why a save did not go through, inside the window", () => {
    expect(dialog).toContain('saveRefusalLine(mutation.error, words("notDone"))');
    expect(dialog).toContain("data-subscription-action-error");
    expect(dialog).toContain('error={fieldError("reason")}');
    // A refusal is its own reason; a 500 says the server did not finish.
    expect(saveRefusalLine(new ApiError("这个订阅已经结束了。", 409, {}, "subscription_already_ended"), zh.jb319.notDone)).toBe(
      "这个订阅已经结束了。",
    );
    expect(saveRefusalLine(new ApiError("出了点问题。", 500), zh.jb319.notDone)).toBe(zh.jb319.notDone);
  });

  it("refresh the list after a change and close", () => {
    expect(dialog).toMatch(/onSuccess: \(\) => \{\s*\/\/[^\n]*\n\s*onOpenChange\(false\);\s*void queryClient\.invalidateQueries\(\{ queryKey: \["subscriptions"\] \}\);/);
  });

  it("say when there is no other package to change to", () => {
    expect(dialog).toContain('const noOtherPlan = mode === "plan" && availablePlans.length === 0;');
    expect(dialog).toContain('{words("noOtherPlan")}');
  });

  it("read the package list quietly - a failure is said in 更换套餐's window", () => {
    const subscriptions = read("src/components/subscriptions/company-subscriptions.tsx");
    expect(subscriptions).toContain('getSubscriptionPlans({ page_size: 100, sort_by: "sort_order" }, { silent: true })');
    expect(subscriptions).toContain('plansFailed={<QueryFailedNote query={plans} what={t("what.plans")} />}');
  });
});

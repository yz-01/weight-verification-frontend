/**
 * 客户 12-15 事项 4 = JB425:
 * 「目前在建筑商总部后台「用户 → 角色与权限 → 编辑角色」中，没有找到「金额查看」权限选项……
 * 请明确告知「金额查看」权限的具体设置位置及操作步骤。……确保仪表盘及总部大屏的费用金额
 * 按照授权范围显示。」
 *
 * Lucas 12-15: 「只告诉位置」 - 金额查看 stays each person's own switch (编辑用户 →
 * 权限 → 项目后台 → 金额查看); the builder's role editor says so in one line.
 * The signed-in 总部大屏 of a reader with 金额查看 off has no cost part.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { PermissionEntry } from "@/interfaces/auth";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const { PermissionMatrix } = await import("@/components/roles/permission-matrix");

const CATALOGUE: PermissionEntry[] = [
  { group: "user", code: "user.view", page: "hq_reserved", audiences: ["CONTRACTOR"] },
  { group: "receipt", code: "receipt.view", page: "project", audiences: ["CONTRACTOR"] },
  { group: "finance", code: "finance.view_amounts", page: "project", audiences: ["CONTRACTOR"], switch_only: true },
];

function render(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["permissions", "catalogue"], CATALOGUE);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const src = (file: string) => readFileSync(path.join(__dirname, "..", "..", file), "utf8");

describe("JB425 金额查看: where it is set", () => {
  it("a builder's office role (总部角色 or 项目角色) says where 金额查看 is, editing or viewing", () => {
    for (const kind of ["head_office", "project"] as const) {
      for (const readOnly of [false, true]) {
        const html = render(<PermissionMatrix selected={[]} onChange={() => {}} kind={kind} readOnly={readOnly} />);
        expect(html).toContain("data-amounts-where");
        expect(html).toContain("用户 → 用户管理 → 点这个人的【编辑】→「权限」→「项目后台」→「金额查看」");
      }
    }
  });

  it("is still not a role tick, and a recycler's / MSE's / the phone's role has no such line", () => {
    const html = render(<PermissionMatrix selected={[]} onChange={() => {}} kind="project" initialPage="project" />);
    expect(html).toContain('data-default-on="receipt.view"');
    expect(html).not.toContain('data-default-on="finance.view_amounts"');
    for (const kind of ["plain", "phone"] as const) {
      expect(render(<PermissionMatrix selected={[]} onChange={() => {}} kind={kind} />)).not.toContain("data-amounts-where");
    }
  });

  it("names the menus and the switch as each language's screen does", () => {
    for (const messages of [en, zh, zhTW, ms]) {
      const line = messages.jb425.amountsWhere;
      for (const word of [
        messages.nav.users,
        messages.nav.submodule.userManagement,
        messages.common.edit,
        messages.users.section.access,
        messages.users.switches.project,
        messages.users.switches.amounts,
        messages.common.save,
      ]) {
        expect(line).toContain(word);
      }
    }
  });

  it("the signed-in 总部大屏 reads costs only for a reader who sees amounts", () => {
    const wall = src("components/dashboard/headquarters-wall.tsx");
    expect(wall).toContain("const showsCosts = seesCosts && seesAmounts;");
    expect(wall).toContain("...(showsCosts");
    expect(wall).toContain("{showsCosts && <WallCostRangeButton");
    expect(wall).not.toMatch(/\.\.\.\(seesCosts|\{seesCosts &&/);
  });
});

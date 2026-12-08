/**
 * JB387 (客户 12-09 事项 4): the company's own 公司管理员 gets his role back.
 *
 * 「原有账号本身是公司管理员，我在测试时将角色调整为经理，现在却无法重新选择公司管理员。
 * 请检查并修复角色切换权限，确保原公司管理员经过身份验证后，可以恢复自己的公司管理员身份，
 * 而不需要重新注册或新增用户。」
 *
 * The page's half (the server's is ``accounts.tests.test_jb387_restore_admin``):
 * on 编辑用户 of himself, the account that opened the company
 * (``restore_admin_role``) sees the built-in 公司管理员 offered - not greyed
 * 「（请公司管理员来给）」 - and a line saying how (总部 → 公司管理员（系统内置）→
 * 保存 → his own PIN). Everybody else's dropdown is as before. The built-in
 * role is first and marked 「（系统内置）」, so a role the company named
 * 「公司管理员」 (图3) is never mistaken for it. Static markup (no DOM) or source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { InviteOptions, PermissionEntry, PermissionSwitchState, Role, UserDetail } from "@/interfaces/auth";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/users/mike/edit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/shared/dialog-navigation", async (original) => ({
  ...(await original<typeof import("@/components/shared/dialog-navigation")>()),
  useFinishForm: () => vi.fn(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  CURRENT_USER_KEY: ["auth", "me"],
  useAuth: () => ({
    user: { id: "mike", company: "c1", portal: "MSE_TRACE" },
    can: () => true,
    refresh: vi.fn(),
  }),
}));

const { InviteUser, presetOptions, isBuiltInAdmin } = await import("@/components/users/invite-user");

const role = (over: Partial<Role>): Role => ({
  id: "r", company: "c1", code: "ROLE-0001", name: "x", description: "", permissions: [],
  is_system: false, created_at: "", updated_at: "", ...over,
});
const ADMIN = role({ id: "admin", code: "company_admin", name: "Company Administrator", kind: "head_office", is_system: true, can_give: false });
// 图3: the company's own role, named 「公司管理员」.
const LOOKALIKE = role({ id: "look", code: "ROLE-0101", name: "公司管理员", kind: "head_office", can_give: true });
const MANAGER = role({ id: "mgr", code: "ROLE-0102", name: "经理", kind: "head_office", can_give: true });

const OPTIONS: InviteOptions = {
  roles: [LOOKALIKE, ADMIN, MANAGER],
  locked_on: [],
  available_projects: [{ id: "p1", code: "P-T", name: "Tower" }],
  link_valid_hours: 168,
  remaining_user_seats: null,
};
const CATALOGUE: PermissionEntry[] = [
  { group: "user", code: "user.update", page: "hq_reserved", area: "hq", kind: "operate", audiences: ["CONTRACTOR"] },
];
const MIKE = {
  id: "mike", email: "mike@bmb.test", full_name: "mike chong", phone: "", role: "mgr",
  role_code: "ROLE-0102", role_name: "经理", language: "zh", timezone: "Asia/Kuala_Lumpur",
  company: "c1", status: "ACTIVE", created_at: "2026-12-01T00:00:00Z",
  projects: { all: true, assigned: [] }, permission_switches: { switchable: true },
} as unknown as UserDetail;
const switches = (restore: string | null): PermissionSwitchState => ({
  switchable: true, uses_switches: true, project_user: false,
  on: ["user.update", "project.view_all"], off: [],
  projects: { all: true, chosen: [] }, available_projects: OPTIONS.available_projects, locked_on: [],
  admin_account: false, restore_admin_role: restore,
});

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");
const name = (r: Role) => (r.code === "company_admin" ? zh.roles.system_.company_admin : r.name);
const WORDS = { builtIn: zh.jb387.builtIn, notYours: zh.users.field.roleNotYours };

function page(restore: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["permissions", "catalogue"], CATALOGUE);
  client.setQueryData(["users", "invite-options"], OPTIONS);
  return text(
    renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <TooltipProvider>
            <InviteUser member={{ user: MIKE, switches: switches(restore) }} />
          </TooltipProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

describe("the 常用权限 dropdown (图2, 图3)", () => {
  it("before: the opener saw 公司管理员 greyed 「（请公司管理员来给）」 - still so for anybody else", () => {
    const options = presetOptions([LOOKALIKE, ADMIN, MANAGER], name, WORDS, "mgr", null);
    const admin = options.find((option) => option.value === "admin");
    expect(admin).toEqual({ value: "admin", label: "公司管理员（系统内置） （请公司管理员来给）", disabled: true });
  });

  it("the opener editing himself: the built-in 公司管理员 is his to pick, no 「请公司管理员来给」", () => {
    const options = presetOptions([LOOKALIKE, ADMIN, MANAGER], name, WORDS, "mgr", "admin");
    expect(options.find((option) => option.value === "admin")).toEqual({
      value: "admin", label: "公司管理员（系统内置）", disabled: false,
    });
  });

  it("the built-in one comes first and is marked; the company's own 「公司管理员」 is left as named", () => {
    const options = presetOptions([LOOKALIKE, ADMIN, MANAGER], name, WORDS, "mgr", null);
    expect(options.map((option) => option.label)).toEqual([
      "公司管理员（系统内置） （请公司管理员来给）",
      "公司管理员",
      "经理",
    ]);
    expect(isBuiltInAdmin(ADMIN)).toBe(true);
    expect(isBuiltInAdmin(LOOKALIKE)).toBe(false);
    // An administrator choosing for somebody else: offered, marked.
    const mine = presetOptions([LOOKALIKE, { ...ADMIN, can_give: true }], name, WORDS);
    expect(mine[0]).toEqual({ value: "admin", label: "公司管理员（系统内置）", disabled: false });
  });
});

describe("编辑用户 of himself says how", () => {
  it("the opener reads the line; anybody else does not", () => {
    expect(page("admin")).toContain(zh.jb387.restoreHint);
    expect(page(null)).not.toContain(zh.jb387.restoreHint);
  });

  it("the words are plain, in four languages, 你 never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb387.builtIn).toBeTruthy();
      expect(messages.jb387.restoreHint).toBeTruthy();
      expect(messages.signOff.action.user_restore_admin).toBeTruthy();
      expect(messages.audit.operation.company_admin_restored).toBeTruthy();
    }
    expect(zh.jb387.restoreHint).not.toContain("您");
    expect(zhTW.jb387.restoreHint).not.toContain("您");
    expect(zh.jb387.restoreHint).toContain(`公司管理员${zh.jb387.builtIn}`);
    expect(zh.jb387.restoreHint).toContain(zh.jb242.headOffice);
    expect(zh.jb387.restoreHint).toContain(zh.common.save);
  });

  it("after the restore his own menus follow at once", () => {
    const source = read("src/components/users/invite-user.tsx");
    expect(source).toContain("if (restoreAdmin && presetId === restoreAdmin) await refresh();");
  });
});

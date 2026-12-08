/**
 * JB359 (客户 12-07 事项12): 新增用户, 编辑用户 (铅笔) and 查看用户 (眼睛) are one
 * page.
 *
 * 「以目前新版「新增用户」页面为标准，统一基本资料、总部／项目选择、所属项目及权限设置。
 * 编辑及查看页面必须准确显示用户现有的资料和权限，并保留原有的编辑入口、签核密码管理及
 * 登录活动记录。请同步优化，确保三个页面的资料及权限设置保持一致。」
 *
 * One person read once: 编辑用户 opens 新增用户's page filled with what the
 * server holds and saves with ``edit_member`` (same rules - the server's half
 * is ``accounts.tests.test_jb359_user_pages``); 查看用户 shows the same blocks
 * read only, through the same reading (``memberStateOf``), and keeps 【编辑】,
 * 我的签核密码 and 活动记录. Static markup (no DOM) or source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { InviteOptions, PermissionEntry, PermissionSwitchState, Role, UserDetail } from "@/interfaces/auth";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/users/u1/edit",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/shared/dialog-navigation", async (original) => ({
  ...(await original<typeof import("@/components/shared/dialog-navigation")>()),
  useFinishForm: () => vi.fn(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  CURRENT_USER_KEY: ["auth", "me"],
  useAuth: () => ({ user: { id: "boss", company: "c1", portal: "MSE_TRACE" }, can: () => true }),
}));

const { InviteUser, memberStateOf } = await import("@/components/users/invite-user");
const { MemberAccess } = await import("@/components/users/view-user");

const entry = (
  group: string,
  code: string,
  page: PermissionEntry["page"],
  area: "hq" | "project" = "hq",
  kind: PermissionEntry["kind"] = "operate",
): PermissionEntry => ({ group, code, page, area, kind, audiences: ["CONTRACTOR"] });

const CATALOGUE: PermissionEntry[] = [
  entry("user", "user.update", "hq_reserved"),
  entry("project", "project.view_all", "hq_reserved", "project", "scope"),
  entry("supplier", "supplier.create", "hq_grantable"),
  entry("receipt", "receipt.view", "project", "project"),
  entry("receipt", "receipt.update", "project", "project"),
];

const role = (over: Partial<Role>): Role => ({
  id: "r", company: "c1", code: "ROLE-0001", name: "x", description: "", permissions: [],
  is_system: false, created_at: "", updated_at: "", ...over,
});
const SITE = role({ id: "site", code: "ROLE-0002", name: "工地主管", kind: "project", permissions: ["supplier.create"] });
const HR = role({ id: "hr", code: "ROLE-0003", name: "人事", kind: "head_office" });

const OPTIONS: InviteOptions = {
  roles: [HR, SITE],
  locked_on: [],
  available_projects: [
    { id: "p1", code: "P-T", name: "Tower" },
    { id: "p2", code: "P-M", name: "Mall" },
  ],
  link_valid_hours: 168,
  remaining_user_seats: null,
};

/** One person, as ``get_user`` and ``get_permission_switches`` answer. */
const USER = {
  id: "u1", email: "ming@359.test", full_name: "阿明", phone: "0123456789", role: "site",
  role_code: "ROLE-0002", role_name: "工地主管", language: "zh", timezone: "Asia/Kuala_Lumpur",
  company: "c1", status: "ACTIVE", created_at: "2026-12-01T00:00:00Z",
  projects: { all: false, assigned: [{ id: "p1", code: "P-T", name: "Tower" }] },
  permission_switches: { switchable: true },
} as unknown as UserDetail;
const SWITCHES: PermissionSwitchState = {
  switchable: true, uses_switches: true, project_user: true,
  on: ["receipt.view", "supplier.create"], off: ["project.view_all", "receipt.update", "user.update"],
  projects: { all: false, chosen: ["p1"] }, available_projects: OPTIONS.available_projects, locked_on: [],
};

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["permissions", "catalogue"], CATALOGUE);
  client.setQueryData(["users", "invite-options"], OPTIONS);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

function ViewBlocks() {
  const t = useTranslations();
  const tSwitches = useTranslations("users.switches");
  return (
    <MemberAccess user={USER} switches={SWITCHES} catalogue={CATALOGUE} roleName="工地主管" t={t} tSwitches={tSwitches} />
  );
}

describe("one reading of one person", () => {
  it("reads 总部 / 项目, the 常用权限, the switches and the projects from the server's answers", () => {
    const state = memberStateOf(USER, SWITCHES);
    expect(state.workplace).toBe("project");
    expect(state.presetId).toBe("site");
    expect([...state.off].sort()).toEqual(["receipt.update", "user.update"]);
    expect(state.allProjects).toBe(false);
    expect([...state.chosen]).toEqual(["p1"]);
    // Invited without a 常用权限: the hidden starting role reads 「不用，按系统默认」.
    expect(memberStateOf({ role: "start", role_code: "invite_project" }, SWITCHES).presetId).toBe("");
  });
});

describe("编辑用户 is 新增用户's page, filled", () => {
  it("shows the same blocks in the same order, with what the person holds now", () => {
    const html = wrap(<InviteUser member={{ user: USER, switches: SWITCHES }} />);
    const words = text(html);
    let at = 0;
    for (const word of ["基本资料", "姓名", "电子邮箱", "电话", "这个人在哪里工作", "所属项目", "从常用权限开始", "权限"]) {
      const next = words.indexOf(word, at);
      expect(next, word).toBeGreaterThanOrEqual(0);
      at = next;
    }
    expect(html).toContain('value="阿明"');
    expect(html).toContain('value="ming@359.test"');
    expect(html).toMatch(/aria-checked="true"[^>]*data-invite-place="project"/);
    // (The 常用权限 select is a Radix Select: no value in static markup - its
    // starting value is `memberStateOf`'s presetId, tested above.)
    expect(words).toContain(zh.users.editTitle);
    expect(words).toContain(zh.common.save);
    // Not an invitation: no 7-day link line, no 【邀请】.
    expect(words).not.toContain(zh.users.invite.hint);
  });

  it("saves through edit_member with the same body as 邀请用户", () => {
    const page = read("src/components/users/invite-user.tsx");
    expect(page).toMatch(/if \(member\) \{\s*await editMember\(member\.user\.id, body\);/);
    expect(page).toContain("const body = invitePayload(value, workplace, presetId, off, allProjects, chosen);");
    expect(read("src/services/users.service.ts")).toContain("`/api/users/${id}/edit_member/`");
    expect(read("src/components/users/edit-user.tsx")).toContain(
      'if (switchable && me?.portal === "MSE_TRACE") return <EditMember user={data} />;',
    );
  });
});

describe("查看用户 shows the same blocks, read only, and keeps its three", () => {
  it("shows 项目, the 常用权限, the projects and the switches as held", () => {
    const html = wrap(<ViewBlocks />);
    const words = text(html);
    expect(html).toContain('data-member-workplace="project"');
    expect(words).toContain(zh.jb242.project);
    expect(words).toContain("工地主管");
    expect(words).toContain("Tower");
    expect(words).not.toContain("Mall");
    // Read only: every switch is greyed.
    expect(html).toContain("data-member-switches");
    expect(html).not.toMatch(/role="switch"(?![^>]*disabled)[^>]*>/);
  });

  it("keeps 【编辑】, 我的签核密码 and 活动记录", () => {
    const view = read("src/components/users/view-user.tsx");
    expect(view).toContain("<Link href={`/users/${data.id}/edit`}>");
    expect(view).toContain("<SignOffPinSection user={data}");
    expect(view).toContain('<FormSection title={t("users.section.activity")}>');
    expect(view).toContain("const state = memberStateOf(user, switches);");
  });
});

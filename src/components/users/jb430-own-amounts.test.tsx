/**
 * JB430 (客户 12-17 事项 4, 图4 图5): 「公司管理员关闭自己的「金额查看」权限后，现在想
 * 重新开启，却无法开启，开关已经被锁定……确保公司管理员可以自行关闭及重新开启自己的
 * 金额查看权限。」
 *
 * laoya's 公司管理员 is the role his company made and named so (图5: no
 * 「（系统内置）」), so with the switch off he no longer held the permission and
 * the page greyed it. The server now leaves his own 金额查看, switched off by
 * himself, out of `locked_on` for himself (``accounts.tests.
 * test_jb430_own_amounts``); 编辑用户 reads that list, not the one for new people.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { InviteOptions, PermissionEntry, PermissionSwitchState, UserDetail } from "@/interfaces/auth";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  usePathname: () => "/users/laoya/edit",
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
    user: { id: "laoya", company: "c1", portal: "MSE_TRACE" },
    can: () => true,
    refresh: vi.fn(),
  }),
}));

const { InviteUser } = await import("@/components/users/invite-user");

const AMOUNTS = "finance.view_amounts";
const CATALOGUE: PermissionEntry[] = [
  { group: "finance", code: AMOUNTS, page: "project", area: "project", kind: "amounts", audiences: ["CONTRACTOR"], switch_only: true },
  { group: "evidence", code: "evidence.manage", page: "project", area: "project", kind: "operate", audiences: ["CONTRACTOR"] },
];
const OPTIONS: InviteOptions = {
  roles: [],
  // For somebody new: nothing he does not hold himself.
  locked_on: [AMOUNTS, "evidence.manage"],
  available_projects: [],
  link_valid_hours: 168,
  remaining_user_seats: null,
};
const LAOYA = {
  id: "laoya", email: "laoya@bmb.test", full_name: "laoya", phone: "", role: "own",
  role_code: "ROLE-0101", role_name: "公司管理员", language: "zh", timezone: "Asia/Kuala_Lumpur",
  company: "c1", status: "ACTIVE", created_at: "2026-12-01T00:00:00Z",
  projects: { all: true, assigned: [] }, permission_switches: { switchable: true },
} as unknown as UserDetail;

/** The switch of 金额查看 on 编辑用户, the server's `locked_on` for this person given. */
function amountsSwitch(lockedOn: string[], offByOther = false): string {
  const state: PermissionSwitchState = {
    switchable: true, uses_switches: true, project_user: false,
    on: ["project.view_all"], off: [AMOUNTS, "evidence.manage"],
    projects: { all: true, chosen: [] }, available_projects: [], locked_on: lockedOn,
    amounts_off_by_other: offByOther,
    admin_account: false, restore_admin_role: null,
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["permissions", "catalogue"], CATALOGUE);
  client.setQueryData(["users", "invite-options"], OPTIONS);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>
          <InviteUser member={{ user: LAOYA, switches: state }} />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return html.match(new RegExp(`<label[^>]*data-switch="${AMOUNTS}".*?</label>`))?.[0] ?? "";
}

describe("编辑用户 of himself: his own 金额查看", () => {
  it("switched off by himself: off, and his to switch on again", () => {
    const html = amountsSwitch(["evidence.manage"]);
    expect(html).toContain('aria-checked="false"');
    expect(html).not.toContain("data-switch-locked");
  });

  it("switched off by somebody else: greyed as before", () => {
    expect(amountsSwitch([AMOUNTS, "evidence.manage"])).toContain("data-switch-locked");
  });

  it("says under the switch that somebody else switched it off - only then", () => {
    const why = "这个开关是别人帮你关掉的，请他或系统内置的公司管理员打开。";
    expect(amountsSwitch([AMOUNTS], true)).toContain(why);
    expect(amountsSwitch([AMOUNTS], false)).not.toContain(why);
    expect(amountsSwitch([], false)).not.toContain(why);
  });

  it("after saving his own switches the money shows or hides at once", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/users/invite-user.tsx"), "utf8");
    expect(source).toMatch(/else if \(member\.user\.id === me\?\.id\) \{\s+await refresh\(\);\s+void queryClient\.invalidateQueries\(\);/);
  });
});

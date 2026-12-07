/**
 * JB339 (客户 12-03 事项 17; Lucas 12-04 「做B」「试用default是30天…superadmin
 * 可以管理和调整每个客户的设置」): MSE Admin's 注册申请 and 试用管理.
 *
 * - 公司管理 › 注册申请: 待审核 / 已通过 / 已拒绝, newest first, searched by
 *   company / e-mail / phone; a row opens every field; 【通过】 with the plan,
 *   the days (or the last day) and the modules; 【拒绝】 with a reason.
 * - 公司订阅管理: the 「试用 / 正式」 column; 延长试用 and 转正式 on a trial row.
 * The PIN dialog opens by itself on `sign_off_pin_required` (api-client).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ post: vi.fn(async () => ({})), get: vi.fn(async () => ({})) }));
vi.mock("@/services/api-client", () => ({
  api: { post: calls.post, get: calls.get, list: calls.get },
  toastSuccess: () => undefined,
  download: () => undefined,
}));

import { SIGNUP_TABS, trialLastDay } from "@/components/companies/signup-applications";
import { PORTAL_NAVIGATION } from "@/lib/navigation";
import zh from "@/messages/zh.json";
import {
  approveSignup,
  getSignupApplications,
  rejectSignup,
  setSignupTrialDays,
} from "@/services/signup.service";
import { convertTrial, extendTrial } from "@/services/subscription.service";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("注册申请", () => {
  it("is under 公司管理 in MSE Admin", () => {
    const company = PORTAL_NAVIGATION.MSE_ADMIN.find((item) => item.feature === "company_management");
    expect(company?.children?.some((child) => child.href === "/companies/admin/signups")).toBe(true);
    expect(zh.nav.submodule.companySignups).toBe("注册申请");
  });

  it("has the three tabs and asks the server for one at a time", async () => {
    expect(SIGNUP_TABS).toEqual(["PENDING", "APPROVED", "REJECTED"]);
    expect(zh.jb339.admin.tab).toEqual({ PENDING: "待审核", APPROVED: "已通过", REJECTED: "已拒绝" });
    await getSignupApplications({ status: "REJECTED", search: "0123" });
    expect(calls.get).toHaveBeenCalledWith("/api/signup-applications/get_applications/", {
      status: "REJECTED",
      search: "0123",
    });
  });

  it("shows every field, the 「可能重复」 flag, and opens a row on click", () => {
    const source = read("src/components/companies/signup-applications.tsx");
    for (const field of ["registration_no", "designation", "address", "state", "project_count", "staff_count", "agreed_terms_at"]) {
      expect(source).toContain(`application.${field}`);
    }
    expect(source).toContain("possible_duplicate");
    expect(source).toContain("onRowClick={(row) => setOpenId(row.id)}");
    expect(zh.jb339.admin.duplicate).toBe("可能重复");
  });

  it("approves with the plan, the days or the last day, and the modules", async () => {
    await approveSignup("a1", { plan: "p1", trial_days: 30, trial_ends_on: null, disabled_modules: ["gate_records"], note: "" });
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup-applications/a1/approve/",
      { plan: "p1", trial_days: 30, trial_ends_on: null, disabled_modules: ["gate_records"], note: "" },
      { silent: true },
    );
    await rejectSignup("a1", "资料不完整");
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup-applications/a1/reject/",
      { reason: "资料不完整" },
      { silent: true },
    );
    await setSignupTrialDays(45);
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup-applications/set_trial_setting/",
      { trial_days: 45 },
      { silent: true },
    );
  });

  it("counts the trial's last day as the server does (today is day 1)", () => {
    expect(trialLastDay("2026-12-04", 30)).toBe("2027-01-02");
    expect(trialLastDay("2026-12-04", 1)).toBe("2026-12-04");
    expect(trialLastDay("2026-02-01", 28)).toBe("2026-02-28");
  });
});

describe("试用管理 on 公司订阅管理", () => {
  it("has 延长试用 and 转正式 on a trial row, 延长或续费 on the others", () => {
    const source = read("src/components/subscriptions/company-subscriptions.tsx");
    expect(source).toContain('row.original.plan && !row.original.trial_ends_on && <DropdownMenuItem onSelect={() => openAction(row.original, "extend")}');
    expect(source).toContain('openAction(row.original, "extendTrial")');
    expect(source).toContain('openAction(row.original, "convert")');
    expect(source).toContain('accessorKey: "trial_state"');
    expect(zh.jb339.trial.action.extendTrial.menu).toBe("延长试用");
    expect(zh.jb339.trial.action.convert.menu).toBe("转正式");
  });

  it("sends 延长试用 and 转正式 to their own actions", async () => {
    await extendTrial("c1", { days: 7, reason: "" });
    expect(calls.post).toHaveBeenCalledWith("/api/subscriptions/c1/extend_trial/", { days: 7, reason: "" });
    await convertTrial("c1", { plan: "p2", months: 12, reason: "已付款" });
    expect(calls.post).toHaveBeenCalledWith("/api/subscriptions/c1/convert_trial/", {
      plan: "p2",
      months: 12,
      reason: "已付款",
    });
  });

  it("shows the trial state on the company page", () => {
    const source = read("src/components/companies/view-company.tsx");
    expect(source).toContain("<TrialStateBadge state={data.trial_state} daysLeft={data.trial_days_left} />");
  });
});

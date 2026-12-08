/**
 * JB384 + JB385 (客户 12-09 事项 1 + 2): 业务类型 on the sign-up page, in MSE's
 * review window and on the company page; MSE 总后台 · 运营统计.
 *
 * 客户: 「客户申请试用账号时，必须选择业务类型：建筑工程管理（Construction Management）…
 * 物业管理（Property Management）…」 / 「msetrace 平台总后台 请完善以下运营统计：注册客户
 * 总数及业务类型。实际活跃客户数量。客户最后使用时间。手机端实际使用人数。试用开始及到期
 * 时间。已付费及未付费客户数量。」 Lucas 12-09: MSE's 审核 stays; its module ticks
 * start from the chosen 业务类型.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ post: vi.fn(async () => ({})), get: vi.fn(async () => ({})) }));
vi.mock("@/services/api-client", () => ({
  api: { post: calls.post, get: calls.get, list: calls.get },
  toastSuccess: () => undefined,
  download: () => undefined,
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u1" }, can: () => true, refresh: async () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined, refresh: () => undefined }),
  usePathname: () => "/dashboard/operating",
  useSearchParams: () => new URLSearchParams(),
}));

import { BusinessLineChoice, Signup } from "@/components/auth/signup";
import { startingDisabled } from "@/components/companies/signup-applications";
import { OperatingStatsBody, STATS_BUSINESS_LINES, businessLineKey } from "@/components/dashboard/operating-stats";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { OperatingStats } from "@/interfaces/platform-ops";
import { ADMIN_DASHBOARD_SECTIONS } from "@/lib/admin-dashboard";
import { PORTAL_NAVIGATION } from "@/lib/navigation";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { getOperatingStats } from "@/services/platform-ops.service";
import { BUSINESS_LINES, startSignup } from "@/services/signup.service";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("事项 2: 「客户申请试用账号时，必须选择业务类型」", () => {
  it("offers the two types with the client's own names, nothing chosen for him", () => {
    expect(BUSINESS_LINES).toEqual(["CONSTRUCTION", "PROPERTY"]);
    expect(zh.jb385.line.CONSTRUCTION).toBe("建筑工程管理（Construction Management）");
    expect(zh.jb385.line.PROPERTY).toBe("物业管理（Property Management）");
    const html = render(<BusinessLineChoice value="" onChange={() => undefined} />);
    expect(html).toContain('aria-label="业务类型"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("建筑工程管理（Construction Management）");
    expect(html).toContain("物业管理（Property Management）");
    // What each opens, in the client's list.
    expect(html).toContain("开放全部建筑工程管理功能。");
    expect(html).toContain("仪表盘、我的任务、垃圾清运、门岗事项、文件管理、现场人员管理");
    expect(html).not.toContain('aria-checked="true"');
  });

  it("marks the chosen one", () => {
    const html = render(<BusinessLineChoice value="PROPERTY" onChange={() => undefined} />);
    expect(html).toMatch(/aria-checked="true"[^>]*data-business-line="PROPERTY"/);
    expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
  });

  it("is on step 1 of the page, required, and sent with the details", async () => {
    const page = render(<Signup />);
    expect(page).toContain("data-business-line-choice");
    const source = read("src/components/auth/signup.tsx");
    // Required, with the server's refusal under it (errors.business_line).
    expect(source).toContain(
      '<FieldWrapper label={root("jb385.field")} required hint={root("jb385.hint")} error={fieldErrors.business_line}>',
    );
    expect(source).toContain("<BusinessLineChoice value={line} onChange={setLine} />");
    expect(page).toContain("选你公司做的业务");
    expect(source).toContain('[line, root("jb385.field")]');
    expect(source).toContain("business_line: line,");
    await startSignup({
      company_name: "A", business_line: "PROPERTY", contact_name: "B", phone: "0123456789",
      email: "a@b.test", agree_terms: true, terms_version: "1", language: "zh",
    });
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup/start/",
      expect.objectContaining({ business_line: "PROPERTY" }),
      { silent: true, auth: false },
    );
  });

  it("is in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms] as Record<string, unknown>[]) {
      const group = messages.jb385 as typeof zh.jb385;
      expect(Object.keys(group).sort()).toEqual(Object.keys(zh.jb385).sort());
      expect(Object.keys(group.stats).sort()).toEqual(Object.keys(zh.jb385.stats).sort());
      expect(Object.keys(group.stats.col).sort()).toEqual(Object.keys(zh.jb385.stats.col).sort());
      expect(Object.keys(group.line).sort()).toEqual(["CONSTRUCTION", "PROPERTY", "none"]);
    }
    expect(zhTW.jb385.line.PROPERTY).toBe("物業管理（Property Management）");
    expect(en.jb385.line.PROPERTY).toBe("Property Management");
    expect(JSON.stringify(zh.jb385)).not.toContain("您");
  });
});

describe("MSE's review window: the 业务类型 and the ticks it starts with", () => {
  it("shows the choice and starts the ticks from it (Lucas 12-09: MSE may still change them)", () => {
    const setting = { business_line_disabled: { "": [], CONSTRUCTION: [], PROPERTY: ["equipment", "progress"] } };
    expect(startingDisabled(setting, "PROPERTY")).toEqual(["equipment", "progress"]);
    expect(startingDisabled(setting, "CONSTRUCTION")).toEqual([]);
    // An application sent before the choice: 未设定, every module ticked.
    expect(startingDisabled(setting, "")).toEqual([]);
    expect(startingDisabled(setting, undefined)).toEqual([]);
    expect(startingDisabled(undefined, "PROPERTY")).toEqual([]);
    const source = read("src/components/companies/signup-applications.tsx");
    expect(source).toContain('label={root("jb385.field")}');
    expect(source).toContain("const disabled = changed ?? startingDisabled(setting.data, application.business_line);");
    expect(source).toContain('root("jb385.ticksFrom"');
    expect(zh.jb385.line.none).toBe("未设定");
  });

  it("the company page shows it for a builder", () => {
    const source = read("src/components/companies/view-company.tsx");
    expect(source).toContain('label={t("jb385.companyField")}');
    expect(source).toContain('data.type === "CONTRACTOR"');
    expect(zh.jb385.companyField).toBe("业务类型（注册时选择）");
  });
});

const STATS: OperatingStats = {
  generated_at: "2026-12-09T10:00:00+08:00",
  active_days: 30,
  totals: {
    customers: 3,
    by_business_line: { CONSTRUCTION: 1, PROPERTY: 1, "": 1 },
    active: 1,
    phone_users: 4,
    on_trial: 1,
    paid: 1,
    unpaid: 2,
  },
  companies: [
    {
      id: "c1", code: "CT-0003", name: "Harta Sdn Bhd", business_line: "PROPERTY", status: "TRIAL",
      trial_state: "TRIAL", signed_up: true, opened_on: "2026-12-08",
      last_used_at: "2026-12-09T09:00:00+08:00", last_desktop_at: "2026-12-09T09:00:00+08:00",
      last_phone_at: "2026-12-09T08:00:00+08:00", active: true, phone_users: 4,
      trial_started_on: "2026-12-08", trial_ends_on: "2026-12-21", paid: false,
    },
    {
      id: "c2", code: "CT-0002", name: "Bina Sdn Bhd", business_line: "CONSTRUCTION", status: "ACTIVE",
      trial_state: "PAID", signed_up: true, opened_on: "2026-10-01", last_used_at: null,
      last_desktop_at: null, last_phone_at: null, active: false, phone_users: 0,
      trial_started_on: "2026-10-01", trial_ends_on: "2026-10-14", paid: true,
    },
  ],
};

describe("MSE 总后台 · 运营统计", () => {
  it("is 仪表板 › 运营统计, for 公司管理's people, read from the server", async () => {
    expect(ADMIN_DASHBOARD_SECTIONS).toContain("operating");
    const dashboard = PORTAL_NAVIGATION.MSE_ADMIN.find((item) => item.feature === "dashboard");
    expect(dashboard?.children?.some((child) => child.href === "/dashboard/operating")).toBe(true);
    expect(zh.jb385.stats.menu).toBe("运营统计");
    const source = read("src/components/dashboard/admin-dashboard.tsx");
    expect(source).toContain('operating: "company_management",');
    expect(source).toContain('{show("operating") && <OperatingStatsPanel full={section === "operating"} />}');
    await getOperatingStats();
    expect(calls.get).toHaveBeenCalledWith("/api/platform-ops/get_operating_stats/");
  });

  it("shows the six figures and writes the rules on the page", () => {
    const html = render(<OperatingStatsBody data={STATS} full={false} />);
    // 注册客户总数及业务类型.
    expect(html).toContain("注册客户总数");
    for (const line of STATS_BUSINESS_LINES) {
      expect(html).toContain(`data-by-line="${line || "none"}"`);
    }
    expect(html).toContain("建筑工程管理（Construction Management）");
    expect(html).toContain("未设定");
    // 实际活跃客户数量 / 手机端实际使用人数 / 已付费及未付费.
    expect(html).toContain("实际活跃客户");
    expect(html).toContain("手机端实际使用人数");
    expect(html).toContain("已付费");
    expect(html).toContain("未付费");
    expect(html).toContain("最近 30 天里有人登录、用过手机或保存过资料");
    // The dashboard shows the figures; each customer is on 运营统计.
    expect(html).not.toContain("data-operating-customers");
  });

  it("lists every customer with 业务类型, 最后使用时间, 手机端, 试用开始 / 到期 and 付费", () => {
    const html = render(<OperatingStatsBody data={STATS} full />);
    expect(html).toContain("data-operating-customers");
    for (const header of ["客户", "业务类型", "最后使用时间", "手机端使用人数", "试用开始", "试用到期", "付费"]) {
      expect(html).toContain(header);
    }
    expect(html).toContain("Harta Sdn Bhd");
    expect(html).toContain("物业管理（Property Management）");
    expect(html).toContain("还没用过");
    expect(html).toContain("活跃");
    expect(html).toContain('href="/companies/c1"');
    expect(businessLineKey("")).toBe("jb385.line.none");
  });
});

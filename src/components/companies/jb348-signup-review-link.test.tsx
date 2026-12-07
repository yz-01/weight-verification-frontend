/**
 * JB348 (客户 12-07 事项 1 「公司审核客户申请了可是这里按不进去」; 事项 13 第 3、4 点
 * 「点击「新的注册申请」通知，系统显示「出了点问题」」「进入「公司管理 → 公司审核」，
 * 显示0个申请」).
 *
 * The bell row and the task card pushed `/companies/signups?open=<id>`; the
 * company dialog route `(.)companies/[id]` caught it (id = "signups"). The
 * page now lives at `/companies/admin/signups`; every stored link is mapped
 * there; the old address redirects; 公司审核 and 注册申请 share one tab
 * header and 公司审核 says how many sign-ups wait.
 * Route guard: src/lib/jb348-intercepted-static-pages.test.ts.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CompanyReviewTabs, PendingSignupsLine } from "@/components/companies/company-review-tabs";
import { currentOfficeHref, movedPageAddress } from "@/lib/moved-office-pages";
import { PORTAL_NAVIGATION } from "@/lib/navigation";
import { officeNoticeHref } from "@/lib/office-notification";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode, pending: number | null, messages: Record<string, unknown> = zh, locale = "zh") {
  const client = new QueryClient();
  if (pending !== null) {
    client.setQueryData(["signup-applications", "pending-count"], {
      results: [],
      count: pending,
      counts: { PENDING: pending, APPROVED: 0, REJECTED: 0 },
      trial_days: 14,
    });
  }
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("a 「新的注册申请」 notice opens the application", () => {
  it("maps the notices already stored on the server to the new page, keeping ?open=", () => {
    // What production stores today (companies/signup_views.py before JB348).
    const stored = {
      data: { event: "SIGNUP_SUBMITTED", application_id: "a1", href: "/companies/signups?open=a1" },
      subject_kind: null,
      subject_id: null,
    };
    expect(officeNoticeHref(stored)).toBe("/companies/admin/signups?open=a1");
    // What the server stores from now on passes through as it is.
    expect(
      officeNoticeHref({ data: { event: "SIGNUP_SUBMITTED", href: "/companies/admin/signups?open=a1" } }),
    ).toBe("/companies/admin/signups?open=a1");
  });

  it("maps only the moved page, with its query and hash", () => {
    expect(currentOfficeHref("/companies/signups")).toBe("/companies/admin/signups");
    expect(currentOfficeHref("/companies/signups/")).toBe("/companies/admin/signups");
    expect(currentOfficeHref("/companies/signups?status=APPROVED&open=x#top")).toBe(
      "/companies/admin/signups?status=APPROVED&open=x#top",
    );
    expect(currentOfficeHref("/companies/signups-old")).toBe("/companies/signups-old");
    expect(currentOfficeHref("/companies/admin/review")).toBe("/companies/admin/review");
    expect(currentOfficeHref("/companies/7f1c")).toBe("/companies/7f1c");
  });

  it("redirects the old address (typed, bookmarked, in an old e-mail) with the same query", () => {
    expect(movedPageAddress("/companies/admin/signups", {})).toBe("/companies/admin/signups");
    expect(movedPageAddress("/companies/admin/signups", { open: "a1", status: "PENDING" })).toBe(
      "/companies/admin/signups?open=a1&status=PENDING",
    );
    expect(movedPageAddress("/companies/admin/signups", { tag: ["x", "y"], none: undefined })).toBe(
      "/companies/admin/signups?tag=x&tag=y",
    );
    for (const file of [
      "src/app/(dashboard)/companies/signups/page.tsx",
      // A soft navigation to the old address (a page loaded before this
      // release) lands on this dialog route, not on the company dialog.
      "src/app/(dashboard)/@modal/(.)companies/signups/page.tsx",
    ]) {
      expect(read(file), file).toContain('redirect(movedPageAddress("/companies/admin/signups", await searchParams));');
    }
    expect(read("src/app/(dashboard)/companies/admin/signups/page.tsx")).toContain("<SignupApplications />");
  });

  it("menu, company page and MSE dashboard all name the new place", () => {
    const company = PORTAL_NAVIGATION.MSE_ADMIN.find((item) => item.feature === "company_management");
    const signups = company?.children?.find((child) => child.labelKey === "nav.submodule.companySignups");
    expect(signups?.href).toBe("/companies/admin/signups");
    expect(read("src/components/companies/view-company.tsx")).toContain(
      "href={`/companies/admin/signups?status=APPROVED&open=${data.signup_application.id}`}",
    );
    // The MSE dashboard's own notices panel links stored hrefs straight.
    expect(read("src/components/dashboard/admin-dashboard.tsx")).toContain(
      'const rawHref = typeof stored === "string" ? currentOfficeHref(stored) : stored;',
    );
    // Nothing else in the app still links the old address.
    const offenders = ["src/lib/navigation.ts", "src/components/companies/view-company.tsx", "src/components/companies/signup-applications.tsx"]
      .filter((file) => /["`]\/companies\/signups/.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

describe("公司审核 ↔ 注册申请", () => {
  it("both pages carry the same two tabs; 公司审核 also says how many sign-ups wait", () => {
    const companies = read("src/components/companies/companies.tsx");
    expect(companies).toContain('{section === "review" && <CompanyReviewTabs active="documents" />}');
    expect(companies).toContain('{section === "review" && <PendingSignupsLine />}');
    expect(read("src/components/companies/signup-applications.tsx")).toContain('<CompanyReviewTabs active="signups" />');
  });

  it("the tabs: 「注册申请（待审核 N）」 | 「文件审核」, the open one marked", () => {
    const onReview = render(<CompanyReviewTabs active="documents" />, 2);
    expect(onReview).toContain("注册申请（待审核 2）");
    expect(onReview).toContain("文件审核");
    expect(onReview).toContain('href="/companies/admin/signups"');
    expect(onReview).toContain('href="/companies/admin/review"');
    expect(onReview).toMatch(/<a[^>]*aria-current="page"[^>]*>文件审核<\/a>/);
    const onSignups = render(<CompanyReviewTabs active="signups" />, 0);
    expect(onSignups).toMatch(/<a[^>]*aria-current="page"[^>]*>注册申请（待审核 0）<\/a>/);
    // Before the number is known: the menu's own word, no 「undefined」.
    expect(render(<CompanyReviewTabs active="documents" />, null)).toContain(">注册申请</a>");
  });

  it("「有 N 个新的注册申请等待审核」 with 【去审核】 when N > 0, nothing when none wait", () => {
    const line = render(<PendingSignupsLine />, 3);
    expect(line).toContain("有 3 个新的注册申请等待审核");
    expect(line).toMatch(/<a[^>]*href="\/companies\/admin\/signups"[^>]*>去审核<\/a>/);
    expect(render(<PendingSignupsLine />, 0)).toBe("");
    expect(render(<PendingSignupsLine />, null)).toBe("");
    expect(render(<PendingSignupsLine />, 1, en, "en")).toContain("1 new sign-up is waiting for review");
    expect(render(<PendingSignupsLine />, 2, en, "en")).toContain("2 new sign-ups are waiting for review");
  });

  it("the words are in all four languages and say 你, never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const group = (messages as unknown as { jb348: Record<string, Record<string, string>> }).jb348;
      expect(group.reviewTabs.signups).toContain("{count}");
      expect(group.reviewTabs.documents).toBeTruthy();
      expect(group.pendingSignups.line).toContain("count");
      expect(group.pendingSignups.go).toBeTruthy();
      expect(JSON.stringify(group)).not.toContain("您");
    }
    expect(zh.jb348.reviewTabs.documents).toBe("文件审核");
    expect(zh.jb348.pendingSignups.go).toBe("去审核");
  });
});

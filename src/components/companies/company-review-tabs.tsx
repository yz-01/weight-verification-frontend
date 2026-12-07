"use client";

import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getSignupApplications } from "@/services/signup.service";

/**
 * JB348 (客户 12-07 事项 13 第 4 点): 「进入「公司管理 → 公司审核」，显示0个申请」
 * and 「请修复…注册申请与公司审核之间的关联流程」.
 *
 * 公司审核 lists companies whose documents and bank account wait for MSE;
 * the self sign-ups wait on 注册申请. The client opened 公司审核, saw
 * 「共 0 个申请」 and could not find the application. Both pages now carry
 * the same two tabs - 「注册申请（待审核 N）」 | 「文件审核」 - and 公司审核
 * says how many sign-ups wait, with 【去审核】, so whichever entry he opens,
 * he sees the applications.
 */
export const SIGNUPS_PAGE = "/companies/admin/signups";
export const COMPANY_REVIEW_PAGE = "/companies/admin/review";

/** How many sign-ups wait for MSE (`null` while unknown or unreadable). */
export function usePendingSignupCount(): number | null {
  const query = useQuery({
    // Under 「signup-applications」, so approving or rejecting one (which
    // refreshes that key) refreshes the number too.
    queryKey: ["signup-applications", "pending-count"],
    queryFn: () => getSignupApplications({ status: "PENDING", page_size: 1 }),
  });
  // A failed read leaves the tab without a number and shows no line - it
  // never words 「待审核 0」 it did not see.
  if (query.isError || !query.data) return null;
  return query.data.counts?.PENDING ?? query.data.count;
}

export function CompanyReviewTabs({ active }: { active: "signups" | "documents" }) {
  const t = useTranslations();
  const count = usePendingSignupCount();
  const tabs = [
    {
      key: "signups",
      href: SIGNUPS_PAGE,
      label:
        count === null
          ? t("nav.submodule.companySignups")
          : t("jb348.reviewTabs.signups", { count }),
    },
    { key: "documents", href: COMPANY_REVIEW_PAGE, label: t("jb348.reviewTabs.documents") },
  ] as const;
  return (
    <nav
      aria-label={t("nav.submodule.companyReview")}
      data-slot="company-review-tabs"
      className="flex shrink-0 gap-1 overflow-x-auto border-b"
    >
      {tabs.map((tab) => {
        const current = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              current
                ? "border-primary font-semibold text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** On 公司审核: 「有 N 个新的注册申请等待审核」 【去审核】, when N > 0. */
export function PendingSignupsLine() {
  const t = useTranslations("jb348.pendingSignups");
  const count = usePendingSignupCount();
  if (!count) return null;
  return (
    <div
      role="status"
      data-slot="pending-signups"
      className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3"
    >
      <p className="flex items-center gap-2 text-sm font-medium">
        <Inbox className="size-4 shrink-0 text-warning" />
        {t("line", { count })}
      </p>
      <Button asChild size="sm">
        <Link href={SIGNUPS_PAGE}>{t("go")}</Link>
      </Button>
    </div>
  );
}

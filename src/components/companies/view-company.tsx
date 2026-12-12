"use client";

import { useQuery } from "@tanstack/react-query";
import { LayoutGrid, Pencil, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { CompanyLockedSettingsPanel } from "@/components/companies/company-locked-settings";
import { CompanyMenuNamesPanel } from "@/components/companies/company-menu-names-panel";
import { CompanyModulesDialog } from "@/components/companies/company-modules-dialog";
import { CompanyModulesPanel } from "@/components/companies/company-modules-panel";
import { CompanyTestAccountPanel } from "@/components/companies/company-test-account-panel";
import { CompanyTestRecyclerPanel } from "@/components/companies/company-test-recycler-panel";
import { CompanyYardWeighingRulesPanel } from "@/components/companies/company-yard-weighing-rules-panel";
import { CompanyOnboarding } from "@/components/companies/company-onboarding";
import { PlatformReasonLine } from "@/components/platform-access/closed";
import { CompanyAccessPanel } from "@/components/platform-access/company-access-panel";
import { ExternalAccessManagement } from "@/components/external-access/external-access-management";
import { ServerOriginals } from "@/components/technical/technical-management";
import { TrialStateBadge } from "@/components/subscriptions/trial-state-badge";
import { FormSection, FormSkeleton, LoadErrorCard } from "@/components/shared/form-shell";
import {
  DetailHeader,
  ReadField,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { LOCALE_LABELS, resolveLocale } from "@/i18n/config";
import type { CompanyStatus } from "@/interfaces/company";
import { getCompany } from "@/services/companies.service";
import { companyStatusKey, statusRepeatsTrial } from "@/lib/company-status";
import { useDateFormat } from "@/lib/dates";
import { companyAccountsOpen, companyViewOpen } from "@/lib/platform-access";

const STATUS_TONE: Record<
  CompanyStatus,
  "positive" | "info" | "warning" | "danger" | "neutral"
> = {
  ACTIVE: "positive",
  TRIAL: "info",
  OVERDUE: "warning",
  SUSPENDED: "danger",
  CLOSED: "neutral",
};

export function ViewCompany({ id }: { id: string }) {
  const t = useTranslations();
  // JB357-2 (客户 12-07 事项10 第 2 点 「业务模块独立配置入口仍未看到」): the
  // company's own page says it at the top, as 订阅管理's 「⋮」 does (JB319).
  const [modulesOpen, setModulesOpen] = useState(false);
  const df = useDateFormat();
  const { can } = useAuth();

  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: ["companies", "detail", id],
    queryFn: () => getCompany(id),
  });

  if (isLoading) return <FormSkeleton sections={4} />;
  if (isLoadingError || !data) {
    return <LoadErrorCard backHref="/companies" backLabel={t("companies.title")} />;
  }

  // The sidebar pages that own these two lists. Sending someone back to a
  // page they cannot find again in the sidebar is how the orphan pair got used
  // in the first place.
  // JB208-12 (Lucas 11-16 audit): a recycler goes back to 回收商资料, which
  // lists every recycler; 回收商审核 dropped it once approved.
  const listHref =
    data.type === "CONTRACTOR"
      ? "/companies/admin/directory"
      : "/companies/admin/recyclers";
  // JB220 (客户 11-18): adding this customer's accounts waits for its
  // 「允许 MSE 管理账号」 (free while it is still onboarding); a link that
  // reads into its projects waits for 「允许 MSE 查看」. Unknown (an older
  // server) greys nothing: the server's refusal then says it.
  const accountsClosed = companyAccountsOpen(data.platform_access) === false;
  const viewClosed = companyViewOpen(data.platform_access) === false;

  return (
    <div className="space-y-4">
      <DetailHeader
        backHref={listHref}
        backLabel={
          data.type === "CONTRACTOR"
            ? t("contractorPartners.title")
            : t("nav.submodule.companyRecyclerData")
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* JB346c (客户 12-03 事项 24 「双向追溯」): the company's
                subscription and its bills open from here, already filtered
                to this company; each of those rows opens back here. */}
            {can("subscription.view") ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/subscriptions/companies?search=${encodeURIComponent(data.code)}`}>
                  {t("nav.submodule.companySubscriptions")}
                </Link>
              </Button>
            ) : null}
            {can("billing.view") ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/billing/search?company=${data.id}`}>
                  {t("nav.submodule.invoiceSearch")}
                </Link>
              </Button>
            ) : null}
            {can("support.view") ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/support-tickets/tickets?company=${data.id}`}>
                  {t("nav.submodule.supportTickets")}
                </Link>
              </Button>
            ) : null}
            {can("user.create") ? (
              accountsClosed ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled
                  disabledReason={t("mseAccess.reason.accounts")}
                  showReason
                >
                  <UserPlus className="h-4 w-4" />
                  {t("companies.addUser")}
                </Button>
              ) : (
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                >
                  <Link href={`/users/create?company=${data.id}`}>
                    <UserPlus className="h-4 w-4" />
                    {t("companies.addUser")}
                  </Link>
                </Button>
              )
            ) : null}
            {can("company.view") ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModulesOpen(true)}
                data-company-modules-entry
              >
                <LayoutGrid className="h-4 w-4" />
                {t("jb319.modulesMenu")}
              </Button>
            ) : null}
            {can("company.update") ? (
              <Button asChild size="sm">
                <Link href={`/companies/${data.id}/edit`}>
                  <Pencil className="h-4 w-4" />
                  {t("common.edit")}
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />
      <CompanyModulesDialog
        company={modulesOpen ? { id: data.id, name: data.name } : null}
        onClose={() => setModulesOpen(false)}
      />

      {can("user.create") && accountsClosed && <PlatformReasonLine text={t("mseAccess.reason.accounts")} />}
      <div className="surface-panel rounded-xl">
        <div className="flex flex-wrap items-center gap-3 px-6 py-5">
          <h2 className="text-base font-semibold text-foreground">{data.name}</h2>
          <TypeBadge label={t(`companies.type.${data.type}`)} />
          {/* JB358: a stopped trial owes nothing - its trial badge says 「试用已结束」. */}
          {!statusRepeatsTrial(data) && (
            <StatusBadge
              label={t(companyStatusKey(data))}
              tone={STATUS_TONE[data.status]}
            />
          )}
          <StatusBadge
            label={t(`companies.reviewStatus.${data.review_status}`)}
            tone={data.review_status === "APPROVED" ? "positive" : data.review_status === "REJECTED" ? "danger" : "warning"}
          />
          {/* JB339: 试用中 (剩 N 天) / 试用已结束 / 正式 / 已停用. */}
          <TrialStateBadge state={data.trial_state} daysLeft={data.trial_days_left} />
          <span className="tabular ml-auto text-sm text-muted-foreground">
            {data.code}
          </span>
        </div>

        <div className="divide-y border-t">
          <FormSection title={t("companies.section.identity")}>
            <ReadField label={t("companies.field.code")} value={data.code} />
            {/* JB385 (客户 12-09 事项 2): the 业务类型 chosen on the sign-up page. */}
            {data.type === "CONTRACTOR" && (
              <ReadField
                label={t("jb385.companyField")}
                value={<span data-company-business-line={data.business_line ?? ""}>{t(`jb385.line.${data.business_line || "none"}`)}</span>}
              />
            )}
            <ReadField
              label={t("companies.field.registrationNo")}
              value={data.registration_no}
            />
            <ReadField label={t("companies.field.ssmNewRegistrationNo")} value={data.ssm_new_registration_no} />
            <ReadField label={t("companies.field.ssmRegisteredName")} value={data.ssm_registered_name} />
            <ReadField label={t("companies.field.ssmIncorporatedOn")} value={data.ssm_incorporated_on ? df.date(data.ssm_incorporated_on) : null} />
            <ReadField label={t("companies.field.ssmExpiresOn")} value={data.ssm_expires_on ? df.date(data.ssm_expires_on) : null} />
            <ReadField label={t("companies.field.businessType")} value={data.business_type} />
            <ReadField label={t("companies.field.industryCode")} value={data.industry_code} />
            <ReadField label={t("companies.field.taxId")} value={data.tax_id} />
            <ReadField label={t("companies.field.sstNo")} value={data.sst_no} />
            <ReadField label={t("companies.field.paidUpCapital")} value={data.paid_up_capital} />
            <ReadField label={t("companies.field.employeeCount")} value={data.employee_count === null ? null : String(data.employee_count)} />
            <ReadField label={t("companies.field.website")} value={data.website ? <a className="text-primary hover:underline" href={data.website} target="_blank" rel="noreferrer">{data.website}</a> : null} />
            <ReadField label={t("companies.field.logo")} value={data.logo ? <a className="text-primary hover:underline" href={data.logo} target="_blank" rel="noreferrer">{t("companies.viewLogo")}</a> : null} />
            <ReadField
              label={t("companies.field.createdAt")}
              value={df.date(data.created_at)}
            />
            {data.status === "SUSPENDED" && (
              <>
                <ReadField
                  label={t("companies.suspendedAt")}
                  value={
                    data.suspended_at
                      ? df.date(data.suspended_at)
                      : null
                  }
                />
                <ReadField
                  label={t("companies.suspendedReason")}
                  value={data.suspended_reason}
                />
              </>
            )}
          </FormSection>

          {data.plan && (
            <FormSection title={t("companies.section.subscription")}>
              <ReadField
                label={t("companies.field.plan")}
                value={data.plan_name}
              />
              {data.type === "CONTRACTOR" && <ReadField label={t("companies.field.projectLimit")} value={data.project_limit === null ? t("contractorPartners.unlimitedProjects") : String(data.project_limit)} />}
              {data.type === "CONTRACTOR" && <ReadField label={t("companies.field.projectLimitOverride")} value={data.project_limit_override === null ? null : String(data.project_limit_override)} />}
              {/* 场地上限 / 地磅上限 in force and what is used (JB213). */}
              {data.type === "RECYCLER" && <ReadField label={t("companies.field.siteLimit")} value={t("companies.limitUsage", { used: data.used_sites ?? 0, limit: data.site_limit ?? t("companies.noLimit") })} />}
              {data.type === "RECYCLER" && <ReadField label={t("companies.field.siteLimitOverride")} value={data.site_limit_override === null ? null : String(data.site_limit_override)} />}
              {data.type === "RECYCLER" && <ReadField label={t("companies.field.scaleLimit")} value={t("companies.limitUsage", { used: data.used_scales ?? 0, limit: data.scale_limit ?? t("companies.noLimit") })} />}
              {data.type === "RECYCLER" && <ReadField label={t("companies.field.scaleLimitOverride")} value={data.scale_limit_override === null ? null : String(data.scale_limit_override)} />}
              <ReadField label={t("companies.field.userLimit")} value={data.user_limit === null ? t("companies.unlimitedUsers") : String(data.user_limit)} />
              <ReadField label={t("companies.field.usedUserSeats")} value={String(data.used_user_seats)} />
              <ReadField label={t("companies.field.remainingUserSeats")} value={data.remaining_user_seats === null ? t("companies.unlimitedUsers") : String(data.remaining_user_seats)} />
              <ReadField
                label={t("companies.field.subscriptionMonths")}
                value={
                  data.subscription_months
                    ? t("companies.subscriptionPeriod", {
                        months: data.subscription_months,
                      })
                    : null
                }
              />
              <ReadField
                label={t("companies.field.subscriptionStartedOn")}
                value={
                  data.subscription_started_on
                    ? df.date(data.subscription_started_on)
                    : null
                }
              />
              {data.trial_ends_on && (
                <ReadField
                  label={t("companies.field.trialEndsOn")}
                  value={`${df.date(data.trial_ends_on)} · ${t("companies.trialNote")}`}
                />
              )}
              {/* JB339: opened from a self sign-up - what the applicant said. */}
              {data.signup_application && (
                <ReadField
                  label={t("jb339.company.signup")}
                  value={
                    <Link className="text-primary hover:underline" href={`/companies/admin/signups?status=APPROVED&open=${data.signup_application.id}`}>
                      {t("jb339.company.signupLine", {
                        date: data.signup_application.submitted_at ? df.date(data.signup_application.submitted_at) : "",
                        projects: data.signup_application.project_count ?? "—",
                        staff: data.signup_application.staff_count ?? "—",
                      })}
                    </Link>
                  }
                />
              )}
              <ReadField
                label={t("companies.field.subscriptionExpiresOn")}
                value={
                  data.subscription_expires_on
                    ? df.date(data.subscription_expires_on)
                    : t("companies.noSubscriptionExpiry")
                }
              />
            </FormSection>
          )}

          {data.project_statistics && (
            <FormSection title={t("companies.section.projects")}>
              <ReadField label={t("companies.projectStats.total")} value={String(data.project_statistics.total)} />
              <ReadField label={t("companies.projectStats.active")} value={String(data.project_statistics.active)} />
              <ReadField label={t("companies.projectStats.completed")} value={String(data.project_statistics.completed)} />
              <ReadField label={t("companies.projectStats.archived")} value={String(data.project_statistics.archived)} />
            </FormSection>
          )}

          {data.recycler_statistics && (
            <FormSection title={t("companies.section.recyclerBusiness")}>
              <ReadField label={t("companies.recyclerStats.serviceContractors")} value={String(data.recycler_statistics.service_contractors)} />
              <ReadField label={t("companies.recyclerStats.platformWeight")} value={t("companies.weightKg", { value: Number(data.recycler_statistics.platform_weight_kg).toFixed(2) })} />
              <ReadField label={t("companies.recyclerStats.privateWeight")} value={t("companies.weightKg", { value: Number(data.recycler_statistics.private_weight_kg).toFixed(2) })} />
              <ReadField label={t("companies.recyclerStats.totalWeight")} value={t("companies.weightKg", { value: Number(data.recycler_statistics.total_weight_kg).toFixed(2) })} />
              <ReadField label={t("companies.recyclerStats.commissionStatus")} value={t(`companies.commissionStatus.${data.recycler_statistics.commission_status}`)} />
            </FormSection>
          )}

          <FormSection title={t("companies.section.contact")}>
            <ReadField
              label={t("companies.field.contactPerson")}
              value={data.contact_person}
            />
            <ReadField
              label={t("companies.field.contactPhone")}
              value={data.contact_phone}
            />
            <ReadField label={t("companies.field.contactDesignation")} value={data.contact_designation} />
            <ReadField
              label={t("companies.field.contactEmail")}
              value={data.contact_email}
              className="md:col-span-2"
            />
            <ReadField label={t("companies.field.billingEmail")} value={data.billing_email} />
            <ReadField label={t("companies.field.financeContactPerson")} value={data.finance_contact_person} />
            <ReadField label={t("companies.field.financeContactPhone")} value={data.finance_contact_phone} />
          </FormSection>

          <FormSection title={t("companies.section.address")}>
            <ReadField
              label={t("companies.field.addressLine1")}
              value={data.address_line_1}
              className="md:col-span-2"
            />
            <ReadField
              label={t("companies.field.addressLine2")}
              value={data.address_line_2}
              className="md:col-span-2"
            />
            <ReadField label={t("companies.field.city")} value={data.city} />
            <ReadField label={t("companies.field.state")} value={data.state} />
            <ReadField
              label={t("companies.field.postcode")}
              value={data.postcode}
            />
            <ReadField label={t("companies.field.country")} value={data.country} />
            <ReadField label={t("companies.field.latitude")} value={data.latitude} />
            <ReadField label={t("companies.field.longitude")} value={data.longitude} />
          </FormSection>

          <FormSection title={t("companies.section.preferences")}>
            <ReadField
              label={t("companies.field.defaultLanguage")}
              value={LOCALE_LABELS[resolveLocale(data.default_language)]}
            />
            <ReadField
              label={t("companies.field.timezone")}
              value={data.timezone.replace("_", " ")}
            />
          </FormSection>
        </div>
        {/* 客户开放情况 (JB220, 客户 11-18): whether this customer lets MSE look
            at its records or change its accounts, the asking, and the record. */}
        <CompanyAccessPanel companyId={data.id} />
        {/* 业务模块 (JB250, 客户 11-24 事项 1): MSE switches modules per company. */}
        <CompanyModulesPanel companyId={data.id} />
        {/* 测试用回收商 (JB365, 客户 12-07 事项 18): MSE's 测试称重 may weigh here. */}
        <CompanyTestRecyclerPanel company={data} />
        {/* 回收场称重规则 (JB409, Lucas 12-12 B): MSE sets each yard's weighing rules. */}
        <CompanyYardWeighingRulesPanel company={data} />
        {/* 测试账号 (JB396, 客户 12-11): head-office approvals made by the system. */}
        <CompanyTestAccountPanel company={data} />
        {/* 菜单名称 (JB251, 客户 11-24 事项 2): MSE lets the company rename its menu. */}
        <CompanyMenuNamesPanel companyId={data.id} />
        {/* 锁起来的设定 (JB99): the contractor's own page no longer has them. */}
        {data.type === "CONTRACTOR" && <CompanyLockedSettingsPanel companyId={data.id} />}
        {/* 外部访问链接 and 技术管理 left the contractor's back office; MSE runs
            them here, for this company (JB99, 客户 11-05 事项 4 第 5、8 点). */}
        {data.type === "CONTRACTOR" && can("external_access.manage") && (
          <section id="company-external-access" className="scroll-mt-20 border-t p-4 sm:p-6">
            <ExternalAccessManagement companyId={data.id} createClosedReason={viewClosed ? t("mseAccess.reason.externalLink") : undefined} />
          </section>
        )}
        {data.type === "CONTRACTOR" && can("platform.monitor") && (
          <section id="company-technical" className="scroll-mt-20 border-t p-4 sm:p-6">
            <ServerOriginals companyId={data.id} />
          </section>
        )}
        <CompanyOnboarding company={data} />
      </div>
    </div>
  );
}

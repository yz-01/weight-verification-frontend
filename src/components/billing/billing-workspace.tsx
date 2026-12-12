"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  CircleDollarSign,
  FileText,
  Settings2,
  WalletCards,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";

import { AutomaticBilling } from "@/components/billing/automatic-billing";
import { CommissionRuleManager } from "@/components/billing/commission-rule-manager";
import { FinancialReports } from "@/components/billing/financial-reports";
import { InvoiceList } from "@/components/billing/invoice-list";
import { PaymentManager } from "@/components/billing/payment-manager";
import { RecyclerBills } from "@/components/billing/recycler-bills";
import { useAuth } from "@/components/providers/auth-provider";
import { ListHeader, QueryFailedNote } from "@/components/shared/page-primitives";
import { getBillingSummary } from "@/services/billing.service";

export type BillingSection =
  | "overview"
  | "automatic-billing"
  | "collections"
  | "payment-proofs"
  | "commission-rules"
  | "search"
  | "reports";

const SUBMODULES: Array<{ section: Exclude<BillingSection, "overview">; number: string }> = [
  { section: "search", number: "5.2.1" },
  { section: "automatic-billing", number: "5.2.3" }, { section: "collections", number: "5.2.4" },
  { section: "payment-proofs", number: "5.2.5" }, { section: "commission-rules", number: "5.2.6" },
  { section: "reports", number: "5.2.9" },
];

export function BillingWorkspace({ section = "overview" }: { section?: BillingSection }) {
  const t = useTranslations("billing");
  const { can, user } = useAuth();
  // A customer company (a recycler on 账单与佣金) reads the bills MSE sends
  // it (JB215B, walk 11-17). The page is shared with MSE Admin, and it
  // showed MSE's own header 「管理 SaaS 收费、平台佣金、账单及收款」, MSE's
  // five-step charging workflow and MSE's receivable tiles (本月 SaaS 应收 …,
  // the company's own figures - the server scopes them - in MSE's words). It
  // gets a plain header of its own; the workflow and the tiles are MSE's.
  const customer = Boolean(user) && user?.portal !== "MSE_ADMIN";
  const canManage = can("billing.manage");
  const canCollect = can("billing.collect");
  const canPay = can("billing.pay");
  const summary = useQuery({ queryKey: ["billing", "summary"], queryFn: getBillingSummary, enabled: !customer });
  const visibleModules = SUBMODULES.filter((module) => {
    if (["automatic-billing", "commission-rules"].includes(module.section)) return canManage;
    if (module.section === "collections") return canCollect;
    if (module.section === "payment-proofs") return canPay || canCollect;
    return true;
  });
  // JB411 (客户 12-12b 事项10): a recycler opens straight on its bills -
  // 佣金 / 订阅费, 待付款 / 已归档 / 全部 - instead of a page of links.
  const recycler = customer && user?.portal === "MSE_SCRAP";
  let content: React.ReactNode;
  if (section === "overview" && recycler) content = <RecyclerBills />;
  else if (section === "overview") content = <div className="min-h-0 flex-1 overflow-y-auto surface-panel rounded-xl"><div className="grid md:grid-cols-2 xl:grid-cols-3">{visibleModules.map((module) => <Link key={module.section} href={`/billing/${module.section}`} className="flex min-h-20 items-center gap-3 border-b border-r px-5 py-4 transition-colors hover:bg-muted/40"><span className="min-w-0 flex-1 font-medium">{t(`section.${module.section}.title`)}</span><ArrowRight className="h-4 w-4 text-muted-foreground" /></Link>)}</div></div>;
  else if (section === "automatic-billing" && canManage) content = <AutomaticBilling />;
  else if (section === "collections" && canCollect) content = <PaymentManager />;
  else if (section === "payment-proofs" && (canPay || canCollect)) content = <PaymentManager proofsOnly />;
  else if (section === "commission-rules" && canManage) content = <CommissionRuleManager />;
  else if (section === "reports") content = <FinancialReports />;
  else content = <InvoiceList embedded />;

  const header = customer && section === "overview"
    ? { title: t("own.title"), subtitle: t("own.subtitle") }
    : { title: section === "overview" ? t("title") : t(`section.${section}.title`), subtitle: section === "overview" ? t("subtitle") : t(`section.${section}.subtitle`) };
  return <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4"><ListHeader {...header} />{!customer && <BillingWorkflow section={section} />}{!customer && (section === "overview" || section === "search") && <><QueryFailedNote query={summary} what={t("what.summary")} /><Summary data={summary.data} loading={summary.isLoading} failed={summary.isError} expanded={section === "search"} /></>}{content}</div>;
}

const WORKFLOW_STEPS = [
  { key: "rules", href: "/billing/commission-rules" },
  { key: "generate", href: "/billing/automatic-billing" },
  { key: "issue", href: "/billing/search?state=DRAFT" },
  { key: "collect", href: "/billing/collections" },
  { key: "report", href: "/billing/reports" },
] as const;

function BillingWorkflow({ section }: { section: BillingSection }) {
  const t = useTranslations("billing");
  const activeStep = section === "commission-rules"
    ? "rules"
    : ["automatic-billing"].includes(section)
      ? "generate"
      : section === "search"
        ? "issue"
      : ["collections", "payment-proofs"].includes(section)
        ? "collect"
        : section === "reports"
          ? "report"
          : undefined;
  const icons = {
    rules: Settings2,
    generate: FileText,
    issue: CheckCircle2,
    collect: WalletCards,
    report: CircleDollarSign,
  };

  return (
    <section className="surface-panel shrink-0 overflow-hidden rounded-xl">
      <div className="flex flex-col gap-1 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="panel-title">{t("workflow.title")}</h3>
          <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
            {t("workflow.description")}
          </p>
        </div>
        <span className="mt-1 text-xs font-medium text-primary sm:mt-0">
          {t("workflow.notDuplicate")}
        </span>
      </div>
      <div className="overflow-x-auto bg-background/60">
        <div className="grid min-w-190 divide-x sm:min-w-0 sm:grid-cols-5">
        {WORKFLOW_STEPS.map((step, index) => {
          const Icon = icons[step.key];
          const active = activeStep === step.key;
          return (
            <Link
              key={step.key}
              href={step.href}
              aria-current={active ? "step" : undefined}
              className={`flex min-h-16 items-center gap-2.5 px-4 py-3 transition-colors hover:bg-primary/[0.06] focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${active ? "bg-primary/[0.08] text-primary" : ""}`}
            >
              <span className={`grid size-7 shrink-0 place-items-center rounded-md ${active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                <Icon className="size-3.5" />
              </span>
              <div className="min-w-0">
                <p className="text-2xs text-muted-foreground">{t("workflow.stepLabel", { number: index + 1 })}</p>
                <p className="text-xs font-semibold leading-5">{t(`workflow.step.${step.key}`)}</p>
              </div>
            </Link>
          );
        })}
        </div>
      </div>
      <div className="grid border-t text-xs sm:grid-cols-2 sm:divide-x">
        <p className="px-4 py-2.5 leading-5"><strong>{t("workflow.saas.title")}</strong> {t("workflow.saas.description")}</p>
        <p className="border-t px-4 py-2.5 leading-5 sm:border-t-0"><strong>{t("workflow.commission.title")}</strong> {t("workflow.commission.description")}</p>
      </div>
    </section>
  );
}

function Summary({ data, loading, failed, expanded = false }: { data: Awaited<ReturnType<typeof getBillingSummary>> | undefined; loading: boolean; failed: boolean; expanded?: boolean }) {
  const t = useTranslations("billing"); const format = useFormatter();
  const money = (value?: string) => value === undefined ? "..." : format.number(Number(value), { style: "currency", currency: "MYR" });
  const metrics = [
    ["saasBilled", money(data?.saas.billed)], ["saasCollected", money(data?.saas.collected)], ["saasOutstanding", money(data?.saas.outstanding)],
    ["commissionBilled", money(data?.commission.billed)], ["commissionCollected", money(data?.commission.collected)], ["commissionOutstanding", money(data?.commission.outstanding)],
    ["pendingReviews", loading ? "..." : data?.pending_payment_review ?? 0], ["overdue", money(String(Number(data?.saas.overdue ?? 0) + Number(data?.commission.overdue ?? 0)))],
  ] as const;
  // A failed summary shows a dash, never a zero that reads as "nothing owed".
  const visible = (expanded ? metrics : metrics.slice(0, 6)).map(([key, value]) => [key, failed ? "—" : value] as const);
  return <div className="surface-panel shrink-0 overflow-hidden rounded-xl"><div className={`-mb-px -mr-px grid ${expanded ? "sm:grid-cols-2 lg:grid-cols-4" : "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"}`}>{visible.map(([key, value]) => <div key={key} className="min-h-20 min-w-0 border-b border-r px-4 py-3"><p className="text-xs font-medium text-muted-foreground">{t(`metric.${key}`)}</p><p className="tabular mt-2 break-words text-lg font-semibold">{value}</p></div>)}</div></div>;
}

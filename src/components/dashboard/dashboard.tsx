"use client";

import { useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import {
  CalendarCheck,
  ClipboardList,
  HardHat,
  ListChecks,
  Package,
  Recycle,
  Scale,
  ShieldAlert,
  Truck,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";

import { useAuth } from "@/components/providers/auth-provider";
import { HeadquartersHome } from "@/components/dashboard/headquarters-dashboard";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Loaded only by the account that sees it (2026-10-09 perf). Each person sees
 * one of the three dashboards, and the platform's and the recycler's carry
 * the chart library; imported statically, every head-office user downloaded
 * both before their own dashboard could draw.
 */
const AdminDashboard = dynamic(
  () => import("@/components/dashboard/admin-dashboard").then((module) => module.AdminDashboard),
  { loading: () => <Skeleton className="h-64 w-full" /> },
);
const RecyclerDashboard = dynamic(
  () =>
    import("@/components/recycler-business/recycler-dashboard").then(
      (module) => module.RecyclerDashboard,
    ),
  { loading: () => <Skeleton className="h-64 w-full" /> },
);
// The consultant's (JB226): the project dashboard, its map and its panels.
const ConsultantHome = dynamic(
  () => import("@/components/dashboard/consultant-home").then((module) => module.ConsultantHome),
  { loading: () => <Skeleton className="h-64 w-full" /> },
);
import { consultantLacks } from "@/lib/consultant-modules";
import type { AdminDashboardSection } from "@/lib/admin-dashboard";
import {
  getDispatches,
  getProjects,
  getReceipts,
} from "@/services/contractor.service";
import {
  getDisposalRequests,
  getFieldTasks,
  getSiteEquipment,
  getSiteProgressRecords,
} from "@/services/contractor-ops.service";
import { getAttendance } from "@/services/site-operations.service";
import { getSafetyIncidents } from "@/services/site-operations.service";

interface DashboardStat {
  key: string;
  href: string;
  icon: LucideIcon;
  value: number | undefined;
  loading: boolean;
  // A failed count is not a count of zero. Without this the card drew
  // `?? 0`, so nine dead requests read as a quiet day (F-222).
  failed: boolean;
  enabled: boolean;
}

/**
 * The bottom "quick links" panel was removed on 2026-09-06, at the
 * customer's request: it duplicated the quick-add row above it and the
 * sidebar beside it.
 *
 * Deleting it lost nothing, and that is checkable rather than hopeful - it
 * was built from `visibleNavigation(...)`, the sidebar's own source, taking
 * the first six entries. Every link it showed was in the sidebar by
 * construction, so unlike D-090 there was no chance of removing somebody's
 * only way in.
 */
export function Dashboard({
  adminSection,
}: {
  adminSection?: AdminDashboardSection;
} = {}) {
  const t = useTranslations();
  const { user, can } = useAuth();

  if (!user) return null;

  // A contractor holding `dashboard.view` gets the two levels (C11): the
  // 公司总部 Dashboard here, the 项目 Dashboard at /dashboard/project. Its
  // banner is the page's header, so the greeting below is not repeated.
  if (user.portal === "MSE_TRACE" && can("dashboard.view")) {
    return <HeadquartersHome />;
  }
  // A consultant's 仪表板 is the project manager's 项目仪表板 on his project,
  // cut to what head office gave him (JB226, 客户 11-19 事项 6) - not the
  // count tiles below, which he called 「只有几个数字卡片，页面过于简单」.
  if (user.portal === "MSE_TRACE" && user.account_type === "CONSULTANT") {
    return <ConsultantHome />;
  }

  const subtitleKey =
    user.portal === "MSE_ADMIN"
      ? "dashboard.platformSubtitle"
      : user.portal === "MSE_TRACE"
        ? "dashboard.contractorSubtitle"
        : "dashboard.recyclerSubtitle";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-foreground">
            {t("dashboard.greeting", { name: user.full_name })}
          </h1>
          <p className="text-sm text-muted-foreground">{t(subtitleKey)}</p>
        </div>
      </header>

      {user.portal === "MSE_ADMIN" ? (
        <AdminDashboard section={adminSection} />
      ) : user.portal === "MSE_TRACE" ? (
        // Without `dashboard.view`, the per-resource counts, which need no
        // permission beyond the modules they already link to.
        <TraceDashboard features={user.features} />
      ) : (
        <RecyclerDashboard features={user.features} />
      )}

    </div>
  );
}

function TraceDashboard({ features }: { features: string[] }) {
  const projectsEnabled = features.includes("projects");
  // JB225 (客户 11-19 事项 5): a consultant's tiles follow his items - deliveries
  // with 材料进场, progress records with 施工进度 (the server narrows the counts).
  const receiptsEnabled = features.includes("material_receipts") && !consultantLacks(features, "materials.in");
  const dispatchesEnabled = features.includes("waste_dispatches");
  const attendanceEnabled = features.includes("attendance");
  const tasksEnabled = features.includes("field_tasks");
  const equipmentEnabled = features.includes("equipment");
  const progressEnabled = features.includes("progress") && !consultantLacks(features, "progress.records");
  const safetyEnabled = features.includes("safety");
  const disposalEnabled = features.includes("site_disposals");

  const projects = useQuery({
    queryKey: ["projects", "dashboard-count"],
    queryFn: () => getProjects({ page_size: 1 }),
    enabled: projectsEnabled,
  });
  const receipts = useQuery({
    queryKey: ["receipts", "dashboard-count"],
    queryFn: () => getReceipts({ page_size: 1 }),
    enabled: receiptsEnabled,
  });
  const dispatches = useQuery({
    queryKey: ["dispatches", "dashboard-count"],
    queryFn: () => getDispatches({ page_size: 1 }),
    enabled: dispatchesEnabled,
  });
  const attendance = useQuery({
    queryKey: ["attendance", "dashboard-count"],
    queryFn: () => getAttendance({ page_size: 1 }),
    enabled: attendanceEnabled,
  });
  const tasks = useQuery({
    queryKey: ["field-tasks", "dashboard-count"],
    queryFn: () => getFieldTasks({ page_size: 1 }),
    enabled: tasksEnabled,
  });
  const equipment = useQuery({
    queryKey: ["site-equipment", "dashboard-count"],
    queryFn: () => getSiteEquipment({ page_size: 1 }),
    enabled: equipmentEnabled,
  });
  const progress = useQuery({
    queryKey: ["site-progress", "dashboard-count"],
    // As 工程进度 → 进度记录 counts them: no rain record (JB429).
    queryFn: () => getSiteProgressRecords({ page_size: 1, rain: "0" }),
    enabled: progressEnabled,
  });
  const safety = useQuery({
    queryKey: ["safety-incidents", "dashboard-count"],
    queryFn: () => getSafetyIncidents({ page_size: 1 }),
    enabled: safetyEnabled,
  });
  const disposals = useQuery({
    queryKey: ["site-disposals", "dashboard-count"],
    queryFn: () => getDisposalRequests({ page_size: 1 }),
    enabled: disposalEnabled,
  });

  return (
    <StatsGrid
      stats={[
        {
          key: "projects",
          href: "/projects",
          icon: Package,
          value: projects.data?.count,
          loading: projects.isLoading,
          failed: projects.isError,
          enabled: projectsEnabled,
        },
        {
          key: "receipts",
          href: "/receipts",
          icon: ClipboardList,
          value: receipts.data?.count,
          loading: receipts.isLoading,
          failed: receipts.isError,
          enabled: receiptsEnabled,
        },
        {
          key: "dispatches",
          // JB405: the orders are seen in 环保材料出场申请 (no 废料订单 page).
          href: "/waste-outgoing",
          icon: Truck,
          value: dispatches.data?.count,
          loading: dispatches.isLoading,
          failed: dispatches.isError,
          enabled: dispatchesEnabled,
        },
        {
          key: "attendance",
          href: "/attendance",
          icon: CalendarCheck,
          value: attendance.data?.count,
          loading: attendance.isLoading,
          failed: attendance.isError,
          enabled: attendanceEnabled,
        },
        {
          key: "fieldTasks",
          href: "/field-tasks",
          icon: ListChecks,
          value: tasks.data?.count,
          loading: tasks.isLoading,
          failed: tasks.isError,
          enabled: tasksEnabled,
        },
        {
          key: "siteEquipment",
          href: "/site-equipment",
          icon: HardHat,
          value: equipment.data?.count,
          loading: equipment.isLoading,
          failed: equipment.isError,
          enabled: equipmentEnabled,
        },
        {
          key: "progress",
          href: "/progress",
          icon: Scale,
          value: progress.data?.count,
          loading: progress.isLoading,
          failed: progress.isError,
          enabled: progressEnabled,
        },
        {
          key: "safety",
          href: "/hazard-rectifications",
          icon: ShieldAlert,
          value: safety.data?.count,
          loading: safety.isLoading,
          failed: safety.isError,
          enabled: safetyEnabled,
        },
        {
          key: "siteDisposals",
          href: "/waste-clearance?kind=disposal",
          icon: Recycle,
          value: disposals.data?.count,
          loading: disposals.isLoading,
          failed: disposals.isError,
          enabled: disposalEnabled,
        },
      ]}
    />
  );
}

function StatsGrid({ stats }: { stats: DashboardStat[] }) {
  const t = useTranslations();
  const format = useFormatter();
  const visible = stats.filter((stat) => stat.enabled);

  if (visible.length === 0) {
    return (
      <div className="border-y py-8 text-sm text-muted-foreground">
        {t("dashboard.noMetrics")}
      </div>
    );
  }

  return (
    <section
      aria-label={t("dashboard.metrics")}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {visible.map((stat) => {
        const Icon = stat.icon;
        return (
          <Link
            key={stat.key}
            href={stat.href}
            className="min-h-32 surface-panel rounded-xl p-5 transition-colors hover:border-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center justify-between gap-4">
              <p className="text-sm font-medium text-muted-foreground">
                {t(`dashboard.tile.${stat.key}`)}
              </p>
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            {stat.loading ? (
              <Skeleton className="mt-5 h-8 w-20" />
            ) : stat.failed ? (
              <>
                <p className="mt-4 text-3xl font-semibold tabular-nums text-muted-foreground">
                  {"—"}
                </p>
                <p className="text-xs text-destructive">
                  {t("dashboard.tileFailed")}
                </p>
              </>
            ) : (
              <p className="mt-4 text-3xl font-semibold tabular-nums text-foreground">
                {format.number(stat.value ?? 0)}
              </p>
            )}
          </Link>
        );
      })}
    </section>
  );
}

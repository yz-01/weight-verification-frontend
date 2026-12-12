import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Box,
  Building2,
  Cable,
  ChartNoAxesCombined,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  CreditCard,
  FileClock,
  FileText,
  FolderArchive,
  Gauge,
  Handshake,
  HeadphonesIcon,
  History,
  Images,
  Inbox,
  MessagesSquare,
  KeyRound,
  LayoutDashboard,
  MapPinned,
  MessageSquare,
  Package,
  QrCode,
  Receipt,
  Scale,
  Settings,
  TrendingUp,
  Truck,
  Users,
  Warehouse,
  Workflow,
  HardHat,
  ListTree,
  Smartphone,
  Trash2,
} from "lucide-react";

import type { Portal } from "@/interfaces/auth";
import { reportSourcesOff } from "@/lib/company-modules";
import { featuresCarryItems } from "@/lib/consultant-modules";
import { LABOUR_OLD_ADDRESSES } from "@/lib/labour-links";

export type PortalFeatureKey =
  | "dashboard"
  | "photo_wall"
  | "cloud_weighing"
  | "transaction_reports"
  | "projects"
  | "project_categories"
  | "field_tasks"
  | "material_requests"
  | "suppliers"
  | "equipment"
  | "recyclers"
  | "material_receipts"
  | "material_outgoing"
  | "site_disposals"
  | "waste_outgoing"
  | "waste_dispatches"
  | "recycling_records"
  | "attendance"
  | "payment_proofs"
  | "progress"
  | "schedule"
  | "safety"
  | "hazard_rectification"
  | "gate_records"
  | "material_quantity_report"
  | "material_cost_report"
  // JB210 (客户 11-16 顾问权限): a consultant's menu only (`consultantFeature`,
  // `consultant_menu`); a contractor's menu never carries them.
  | "consultant_menu"
  | "record_centre"
  | "field_chats"
  | "document_approvals"
  | "report_progress"
  | "report_safety"
  | "report_field_tasks"
  | "report_materials"
  | "report_documents"
  | "report_consultant"
  | "report_contractor"
  // JB225 (客户 11-19 事项 5): one key per item of 材料管理 / 工程进度, and the
  // reports that follow an item (a consultant's menu only).
  | "item_materials_in"
  | "item_materials_returns"
  | "item_materials_issues"
  | "item_materials_supplier_totals"
  | "item_materials_targets"
  | "item_progress_records"
  | "item_progress_daily_reports"
  | "item_progress_rain"
  | "item_progress_schedule"
  | "report_daily_report"
  | "report_schedule"
  | "report_material_rejections"
  | "users"
  | "roles"
  | "user_logs"
  | "activity_logs"
  | "partnerships"
  | "customer_management"
  | "yards"
  | "weighbridges"
  | "vehicles"
  | "drivers"
  | "waste_orders"
  | "driver_tasks"
  | "weighing_records"
  | "inventory_management"
  | "outbound_management"
  | "payment_status"
  | "documents"
  | "approvals"
  | "consultant_applications"
  | "evidence"
  | "notifications"
  | "driver_gps"
  | "site_gps"
  | "geofences"
  | "site_access"
  | "emergency_list"
  | "site_workers"
  | "field_staff"
  | "company_settings"
  | "integrations"
  | "company_management"
  | "user_management"
  | "subscription_management"
  | "billing_commission"
  | "platform_monitoring"
  | "qr_code_management"
  | "report_center"
  | "notification_center"
  | "platform_settings"
  | "audit_log_center"
  | "sales_commission"
  | "customer_service"
  | "technical_support"
  | "partner_management"
  | "asset_management"
  | "cloud_service_management";

export interface FeatureNavItem {
  /** Exact key returned by `GET /api/auth/get_me/`. */
  feature: PortalFeatureKey;
  /** Message key under `nav`. */
  labelKey: string;
  href: string;
  icon: LucideIcon;
  /** Message key under `nav.group`. */
  group: "overview" | "operations" | "tools" | "finance" | "system";
  /**
   * An action permission the whole entry needs, for a top-level entry with
   * no children (D-283). Hides it only - the route rules below refuse.
   */
  requiredPermission?: string;
  /** Match only the canonical page instead of every descendant route. */
  exact?: boolean;
  /**
   * Route families owned by the feature in addition to its canonical page.
   *
   * Some workflows still use established detail routes (for example
   * `/companies/:id` and `/settlements/:id`). Keeping those aliases here makes
   * the guard and the sidebar share one source of truth.
   */
  routePrefixes?: readonly string[];
  /** Requirement-numbered pages shown beneath the main Admin module. */
  children?: readonly FeatureNavChild[];
  /** The feature a consultant's menu opens this entry with (JB210); see `CONSULTANT_MENU`. */
  consultantFeature?: PortalFeatureKey;
  /**
   * The pages a consultant's menu lists under this entry instead of
   * `children` (JB225, 客户 11-19 事项 5): 材料管理's five items and 工程进度's
   * four, in the client's words, each opening the page or tab it lives on.
   * A contractor's menu never reads it.
   */
  consultantChildren?: readonly FeatureNavChild[];
  /**
   * The parent's own address is a real page, not a hub of cards. Without this
   * an entry with children opens its first child (A03: the card page that
   * only listed the children is gone; the address still leads somewhere).
   */
  ownPage?: boolean;
  /**
   * Which of the sidebar's waiting counts this entry shows, when summing
   * its pages' features would be wrong. Several entries share the
   * `project_categories` feature (杂费报销, 归档队列, 分类管理), so the one
   * with work waiting names its own key; 顾问 has pages on the `approvals`
   * feature that are not the document approvals. See `badgeKeysFor`.
   */
  badge?: readonly string[];
  /**
   * The full message key of the entry's name, when it is not `nav.<labelKey>`:
   * an entry `visibleNavigation` makes for pages whose heading's module the
   * company does not have (JB381) is named by its page, or by its own module.
   */
  nameKey?: string;
}

export interface FeatureNavChild {
  key: string;
  /** Full message key, usually under `nav.submodule`. */
  labelKey: string;
  href: string;
  /** Optional feature required to see and open this child route. */
  feature?: PortalFeatureKey;
  /** Optional action permission required to expose this child entry. */
  requiredPermission?: string;
  /**
   * Still a route the user may open, but not listed in the sidebar or the
   * module search. For a page the customer asked to take out of the menu
   * without taking away (「证据归档」, 第 67 条: 只移除页面入口，不要删除任何
   * 底层证据资料).
   */
  menuHidden?: boolean;
  /**
   * A page that gathers several businesses opens for anybody holding any one
   * of them (「垃圾清运」 shows site disposals and waste dispatches, B08).
   */
  anyFeatures?: readonly PortalFeatureKey[];
  /** The feature a consultant's menu opens this page with (JB210); see `CONSULTANT_MENU`. */
  consultantFeature?: PortalFeatureKey;
  /**
   * A further level, opened to the right of this one (B03 「下一层继续从当前
   * 选中项旁展开」). A node with children is a heading, not a page: its `href`
   * is where a click on it lands, which is its first visible child.
   */
  children?: readonly FeatureNavChild[];
}

export interface NavGroup {
  key: FeatureNavItem["group"];
  items: FeatureNavItem[];
}

/**
 * A consultant's 材料管理: the client's five items (JB225, 客户 11-19 事项 5), each
 * opening the page it lives on. 材料退场 is the 材料出场 page's 供应商退货 side
 * (its 退货核对 tab too), 材料领用 its other side; 按供应商统计 is 材料进场's
 * 「按供应商看总数」 view.
 */
const CONSULTANT_MATERIAL_ITEMS: readonly FeatureNavChild[] = [
  child("5.2.c1", "consultantAccess.item.materialsIn", "/receipts", "item_materials_in"),
  child("5.2.c2", "consultantAccess.item.materialsReturns", "/material-outgoing?kind=RETURN", "item_materials_returns"),
  child("5.2.c3", "consultantAccess.item.materialsIssues", "/material-outgoing?kind=ISSUE", "item_materials_issues"),
  child(
    "5.2.c4",
    "consultantAccess.item.materialsSupplierTotals",
    "/receipts?view=totals",
    "item_materials_supplier_totals",
  ),
  child("5.2.c5", "consultantAccess.item.materialsTargets", "/material-targets", "item_materials_targets"),
  // Returns typed on the receipt form before 10-02 are 材料退场's (Decision 3):
  // the 材料出场 page's 「10-02 前的退场记录」 link opens them, off the menu.
  {
    ...child("5.2.c6", "receipts.tabs.legacyReturns", "/receipts?direction=OUT", "item_materials_returns"),
    menuHidden: true,
  },
];

/**
 * A consultant's 工程进度: the client's four items (JB225), each a tab of the
 * 工程进度 page (施工进度 = 工程时间轴 with 施工分类 and 项目进度摘要).
 */
const CONSULTANT_PROGRESS_ITEMS: readonly FeatureNavChild[] = [
  child("7.2.c1", "consultantAccess.item.progressRecords", "/progress?tab=photos", "item_progress_records"),
  child("7.2.c2", "consultantAccess.item.progressDailyReports", "/progress?tab=reports", "item_progress_daily_reports"),
  child("7.2.c3", "consultantAccess.item.progressRain", "/progress?tab=rain", "item_progress_rain"),
  child("7.2.c4", "consultantAccess.item.progressSchedule", "/progress?tab=schedule", "item_progress_schedule"),
  // The old 施工计划 address still opens, off the menu.
  { ...child("7.2.c5", "nav.submodule.schedulePlanning", "/schedule", "item_progress_schedule"), menuHidden: true },
];

/**
 * Requirement-ordered feature registry.
 *
 * The arrays deliberately mirror `accounts.portal_features.FEATURES_BY_PORTAL`
 * in the backend. Permissions and audiences do not belong here: the backend
 * has already applied them before returning `CurrentUser.features`.
 */
export const PORTAL_NAVIGATION = {
  MSE_ADMIN: [
    {
      ...item(
      "dashboard",
      "/dashboard",
      LayoutDashboard,
      "overview",
      undefined,
      false,
      [
        child("1.2.1", "nav.submodule.dashboardMap", "/dashboard/map"),
        child(
          "1.2.2",
          "nav.submodule.dashboardPlatform",
          "/dashboard/platform",
        ),
        child(
          "1.2.3",
          "nav.submodule.dashboardBusiness",
          "/dashboard/business",
        ),
        child(
          "1.2.4",
          "nav.submodule.dashboardSubscriptions",
          "/dashboard/subscriptions",
        ),
        child(
          "1.2.5",
          "nav.submodule.dashboardCommission",
          "/dashboard/commission",
        ),
        child("1.2.6", "nav.submodule.dashboardPending", "/dashboard/pending"),
        child("1.2.7", "nav.submodule.dashboardCwe", "/dashboard/cwe"),
        child(
          "1.2.8",
          "nav.submodule.dashboardNotifications",
          "/dashboard/notifications",
        ),
        child(
          "1.2.9",
          "nav.submodule.dashboardQuickActions",
          "/dashboard/quick-actions",
        ),
        child("1.2.10", "nav.submodule.dashboardTrends", "/dashboard/trends"),
        child(
          "1.2.11",
          "nav.submodule.dashboardSystemStatus",
          "/dashboard/system-status",
        ),
        // 运营统计 (JB385, 客户 12-09 事项 2: 「msetrace 平台总后台 请完善以下运营
        // 统计」): customers, 业务类型, 活跃, 最后使用, 手机端, 试用, 付费.
        child("1.2.12", "jb385.stats.menu", "/dashboard/operating"),
      ],
      ),
      ownPage: true,
    },
    item(
      "company_management",
      "/companies",
      Building2,
      "operations",
      undefined,
      false,
      [
        // JB208-3 (Lucas 11-16 audit): only who may create a company sees it.
        // As the first child it was where 公司管理 opened, and the route rule
        // below sent a Support Agent straight back to the dashboard.
        child(
          "2.2.1",
          "nav.submodule.companyCreate",
          "/companies/create",
          undefined,
          "company.create",
        ),
        child(
          "2.2.2",
          "nav.submodule.companyDirectory",
          "/companies/admin/directory",
        ),
        child(
          "2.2.3",
          "nav.submodule.companyReview",
          "/companies/admin/review",
        ),
        // JB339 (客户 12-03 事项 17; Lucas 12-04 「做B」): the self sign-ups
        // MSE approves before the account works. JB348 (客户 12-07 事项 1):
        // two segments deep - one segment under /companies a click was
        // caught by the company dialog route and showed 「找不到这条记录」.
        child(
          "2.2.8",
          "nav.submodule.companySignups",
          "/companies/admin/signups",
        ),
        child(
          "2.2.6",
          "nav.submodule.companyProjects",
          "/companies/admin/projects",
        ),
        child(
          "2.2.7",
          "nav.submodule.companyRecyclerData",
          "/companies/admin/recyclers",
        ),
      ],
    ),
    item(
      "user_management",
      "/users",
      Users,
      "operations",
      ["/login-records"],
      false,
      [
        child(
          "3.2.1",
          "nav.submodule.userManagement",
          "/users/admin/management",
        ),
      ],
    ),
    item(
      "subscription_management",
      "/subscriptions",
      CreditCard,
      "finance",
      undefined,
      false,
      [
        child(
          "4.2.1",
          "nav.submodule.subscriptionPlans",
          "/subscriptions/plans",
        ),
        child(
          "4.2.2",
          "nav.submodule.companySubscriptions",
          "/subscriptions/companies",
        ),
        child(
          "4.2.6",
          "nav.submodule.expiryReminders",
          "/subscriptions/reminders",
        ),
      ],
    ),
    item(
      "billing_commission",
      "/billing",
      Receipt,
      "finance",
      // JB346c: the overview's 今日结算金额 opens the recyclers' settlements
      // it adds up (read-only for MSE; issuing stays with the recycler).
      ["/settlements"],
      false,
      [
        child("5.2.1", "nav.submodule.invoiceSearch", "/billing/search"),
        child(
          "5.2.3",
          "nav.submodule.automaticBilling",
          "/billing/automatic-billing",
        ),
        child("5.2.4", "nav.submodule.collections", "/billing/collections"),
        child(
          "5.2.5",
          "nav.submodule.paymentProofs",
          "/billing/payment-proofs",
        ),
        child(
          "5.2.6",
          "nav.submodule.commissionRules",
          "/billing/commission-rules",
        ),
        child("5.2.9", "nav.submodule.financialReports", "/billing/reports"),
      ],
    ),
    item(
      "platform_monitoring",
      "/monitoring",
      Gauge,
      "system",
      undefined,
      false,
      [
        child(
          "6.2.1",
          "nav.submodule.livePlatform",
          "/monitoring/live-platform",
        ),
        child("6.2.2", "nav.submodule.cweMonitoring", "/monitoring/cwe"),
        child("6.2.3", "nav.submodule.cctvMonitoring", "/monitoring/cctv"),
        child("6.2.4", "nav.submodule.anprMonitoring", "/monitoring/anpr"),
        child(
          "6.2.5",
          "nav.submodule.apiGatewayMonitoring",
          "/monitoring/api-gateway",
        ),
        child("6.2.6", "nav.submodule.syncMonitoring", "/monitoring/sync"),
        child(
          "6.2.7",
          "nav.submodule.exceptionMonitoring",
          "/monitoring/exceptions",
        ),
        child(
          "6.2.10",
          "nav.submodule.monitoringRecords",
          "/monitoring/records",
        ),
        // The background work behind the recovery and exception counters.
        // Only for platform.maintenance, which its API needs (JB205-5, Lucas
        // 11-16 audit): a Support Agent monitors but does not run jobs, and
        // was offered a page that opened on a refusal.
        child(
          "A6.2.9",
          "nav.submodule.platformJobs",
          "/monitoring/jobs",
          undefined,
          "platform.maintenance",
        ),
      ],
    ),
    item(
      "qr_code_management",
      "/qr-codes",
      QrCode,
      "operations",
      undefined,
      false,
      [
        child("7.2.1", "nav.submodule.qrTypes", "/qr-codes/types"),
        child("7.2.5", "nav.submodule.qrScans", "/qr-codes/scans"),
        child("7.2.6", "nav.submodule.qrAnomalies", "/qr-codes/anomalies"),
      ],
    ),
    item(
      "cloud_weighing",
      "/weighing",
      Scale,
      "operations",
      ["/detection-settings", "/scales"],
      false,
      [
        child("8.2.1", "nav.submodule.cweScales", "/weighing/admin/scales"),
        child(
          "8.2.2",
          "nav.submodule.cweConnections",
          "/weighing/admin/connections",
        ),
        child(
          "8.2.3",
          "nav.submodule.cweLiveWeighing",
          "/weighing/admin/live-weighing",
        ),
        child(
          "8.2.4",
          "nav.submodule.cweAnomalies",
          "/weighing/admin/anomalies",
        ),
        child("8.2.5", "nav.submodule.cweSearch", "/weighing/admin/search"),
        child(
          "8.2.6",
          "nav.submodule.cweStatistics",
          "/weighing/admin/statistics",
        ),
        child(
          "8.2.7",
          "nav.submodule.cweServiceStatus",
          "/weighing/admin/service-status",
        ),
      ],
    ),
    item("report_center", "/reports", FileText, "finance", undefined, false, [
      child("9.2.8", "nav.submodule.reportSearch", "/reports/search"),
      child("9.2.10", "nav.submodule.reportHistory", "/reports/history"),
    ]),
    item(
      "notification_center",
      "/notifications",
      Bell,
      "system",
      undefined,
      false,
      [
        child(
          "10.2.7",
          "nav.submodule.myTasks",
          "/notifications/my-tasks",
        ),
        child(
          "10.2.8",
          "nav.submodule.notificationManagement",
          "/notifications/manage",
        ),
        child(
          "10.2.9",
          "nav.submodule.notificationChannels",
          "/notifications/channels",
        ),
        child(
          "10.2.10",
          "nav.submodule.notificationRecords",
          "/notifications/records",
        ),
      ],
    ),
    item(
      "platform_settings",
      "/system-settings",
      Settings,
      "system",
      ["/versions", "/integrations"],
      false,
      [
        child(
          "11.2.1",
          "nav.submodule.basicSettings",
          "/system-settings/basic",
        ),
        child("11.2.2", "nav.submodule.saasSettings", "/system-settings/saas"),
        child(
          "11.2.3",
          "nav.submodule.commissionSettings",
          "/system-settings/commission",
        ),
        child("11.2.4", "nav.submodule.cweSettings", "/system-settings/cwe"),
        child("11.2.5", "nav.submodule.cctvSettings", "/system-settings/cctv"),
        child("11.2.6", "nav.submodule.anprSettings", "/system-settings/anpr"),
        child("11.2.7", "nav.submodule.qrSettings", "/system-settings/qr"),
        child(
          "11.2.8",
          "nav.submodule.apiGatewaySettings",
          "/system-settings/api-gateway",
        ),
        // 系统集成 under 系统设置, for whoever may read it (JB205-5, Lucas
        // 11-16 audit). It asked for the `integrations` feature, which the
        // MSE Admin portal never has (only the builder and recycler portals
        // do), so it was never shown and the page was reached only through
        // 「管理安全连接」. The builder's and recycler's own entries are
        // separate items and are not touched.
        child(
          "11.2.8A",
          "nav.submodule.integrationSettings",
          "/integrations",
          undefined,
          "integration.view",
        ),
        child(
          "11.2.9",
          "nav.submodule.versionSettings",
          "/system-settings/versions",
        ),
        child(
          "11.2.10",
          "nav.submodule.notificationSettings",
          "/system-settings/notifications",
        ),
        child(
          "11.2.11",
          "nav.submodule.maintenanceSettings",
          "/system-settings/maintenance",
        ),
        child(
          "11.2.12",
          "nav.submodule.fieldSettings",
          "/system-settings/field",
        ),
      ],
    ),
    item(
      "audit_log_center",
      "/audit-logs",
      History,
      "system",
      undefined,
      false,
      [
        child("12.2.7", "nav.submodule.loginAudit", "/audit-logs/login"),
        child("12.2.8", "nav.submodule.auditSearch", "/audit-logs/search"),
        child(
          "12.2.10",
          "nav.submodule.immutableAudit",
          "/audit-logs/immutable",
        ),
      ],
    ),
    item(
      "sales_commission",
      "/sales",
      TrendingUp,
      "finance",
      undefined,
      false,
      [
        child("13.2.1", "nav.submodule.salesPeople", "/sales/people"),
        child("13.2.3", "nav.submodule.salesTerritories", "/sales/territories"),
        child("13.2.4", "nav.submodule.salesHierarchy", "/sales/hierarchy"),
        child(
          "13.2.5",
          "nav.submodule.customerAssignments",
          "/sales/assignments",
        ),
        child("13.2.6", "nav.submodule.commissionRuleTypes", "/sales/rules"),
        child("13.2.7", "nav.submodule.commissionSchemes", "/sales/schemes"),
        child("13.2.8", "nav.submodule.salesTerms", "/sales/terms"),
        child("13.2.9", "nav.submodule.salesPayouts", "/sales/payouts"),
        child("13.2.10", "nav.submodule.teamPerformance", "/sales/performance"),
        child(
          "13.2.11",
          "nav.submodule.salesSettlements",
          "/sales/settlements",
        ),
        child("13.2.12", "nav.submodule.salesReports", "/sales/reports"),
      ],
    ),
    item(
      "customer_service",
      "/customer-service",
      MessageSquare,
      "operations",
      undefined,
      false,
      [
        child(
          "14.2.1",
          "nav.submodule.crmCustomers",
          "/customer-service/customers",
        ),
        child(
          "14.2.2",
          "nav.submodule.crmEnquiries",
          "/customer-service/enquiries",
        ),
        child(
          "14.2.3",
          "nav.submodule.crmTraining",
          "/customer-service/training",
        ),
        child("14.2.4", "nav.submodule.crmVisits", "/customer-service/visits"),
        child(
          "14.2.5",
          "nav.submodule.crmFeedback",
          "/customer-service/feedback",
        ),
        child(
          "14.2.6",
          "nav.submodule.crmService",
          "/customer-service/service",
        ),
        child(
          "14.2.7",
          "nav.submodule.crmReports",
          "/customer-service/reports",
        ),
      ],
    ),
    item(
      "technical_support",
      "/support-tickets",
      HeadphonesIcon,
      "operations",
      undefined,
      false,
      [
        child(
          "15.2.1",
          "nav.submodule.supportTickets",
          "/support-tickets/tickets",
        ),
        child("15.2.3", "nav.submodule.supportBugs", "/support-tickets/bugs"),
        child("15.2.4", "nav.submodule.supportAPI", "/support-tickets/api"),
        child(
          "15.2.5",
          "nav.submodule.supportInstallations",
          "/support-tickets/installations",
        ),
        child(
          "15.2.6",
          "nav.submodule.supportMaintenance",
          "/support-tickets/maintenance",
        ),
        child(
          "15.2.7",
          "nav.submodule.supportReports",
          "/support-tickets/reports",
        ),
      ],
    ),
    item(
      "partner_management",
      "/partners",
      Handshake,
      "operations",
      undefined,
      false,
      [
        child(
          "16.2.1",
          "nav.submodule.partnerManagement",
          "/partners/management",
        ),
        child("16.2.3", "nav.submodule.partnerTypes", "/partners/types"),
        child(
          "16.2.4",
          "nav.submodule.partnerTerritories",
          "/partners/territories",
        ),
        child(
          "16.2.5",
          "nav.submodule.partnerCustomers",
          "/partners/customers",
        ),
        child(
          "16.2.6",
          "nav.submodule.partnerAgreements",
          "/partners/agreements",
        ),
        child("16.2.7", "nav.submodule.partnerSchemes", "/partners/schemes"),
        child(
          "16.2.8",
          "nav.submodule.partnerPerformance",
          "/partners/performance",
        ),
        child("16.2.9", "nav.submodule.partnerReports", "/partners/reports"),
      ],
    ),
    item("asset_management", "/assets", Box, "operations", undefined, false, [
      child("17.2.1", "nav.submodule.assetManagement", "/assets/management"),
      child("17.2.3", "nav.submodule.assetCategories", "/assets/categories"),
      child("17.2.4", "nav.submodule.assetPurchases", "/assets/purchases"),
      child("17.2.5", "nav.submodule.assetInventory", "/assets/inventory"),
      child("17.2.6", "nav.submodule.assetAssignments", "/assets/assignments"),
      child(
        "17.2.7",
        "nav.submodule.assetInstallations",
        "/assets/installations",
      ),
      child("17.2.8", "nav.submodule.assetTransfers", "/assets/transfers"),
      // Transfers can name a department, so the department list has to be
      // reachable from the same place.
      child("17.2.8", "nav.submodule.assetDepartments", "/assets/departments"),
      child("17.2.9", "nav.submodule.assetRepairs", "/assets/repairs"),
      child("17.2.10", "nav.submodule.assetMaintenance", "/assets/maintenance"),
      child("17.2.11", "nav.submodule.assetDisposals", "/assets/disposals"),
      child("17.2.13", "nav.submodule.assetReports", "/assets/reports"),
    ]),
    item(
      "cloud_service_management",
      "/cloud-services",
      Cloud,
      "system",
      undefined,
      false,
      [
        child(
          "A17.2.1",
          "nav.submodule.cloudServices",
          "/cloud-services/services",
        ),
        child(
          "A17.2.2",
          "nav.submodule.cloudCatalog",
          "/cloud-services/catalog",
        ),
        child(
          "A17.2.3",
          "nav.submodule.cloudVendors",
          "/cloud-services/vendors",
        ),
        child("A17.2.4", "nav.submodule.cloudPlans", "/cloud-services/plans"),
        child("A17.2.5", "nav.submodule.cloudUsage", "/cloud-services/usage"),
        child("A17.2.6", "nav.submodule.cloudCosts", "/cloud-services/costs"),
        child(
          "A17.2.7",
          "nav.submodule.cloudPricing",
          "/cloud-services/pricing",
        ),
        child("A17.2.8", "nav.submodule.cloudAlerts", "/cloud-services/alerts"),
        child(
          "A17.2.9",
          "nav.submodule.cloudAnalysis",
          "/cloud-services/analysis",
        ),
        child(
          "A17.2.10",
          "nav.submodule.cloudReports",
          "/cloud-services/reports",
        ),
      ],
    ),
  ],
  MSE_TRACE: [
    item("dashboard", "/dashboard", LayoutDashboard, "overview"),
    // MSE Timeline 工程照片墙 (JB135, 客户 11-07 事项 10): every photo the
    // records already hold, project by project, from the first day to the
    // last. Whoever reads the head-office dashboard (`dashboard.view`) reads
    // this; since QA3 (JB250, 「物业…可以只开放…照片墙…」) it is a module of
    // its own, `photo_wall`, that MSE can switch off per company. Its own
    // count would be the dashboard's, so it shows none.
    entry("photo_wall", "submodule.photoTimeline", "/photo-timeline", Images, "overview", {
      requiredPermission: "dashboard.view",
      // A consultant's 仪表板 tick opens it as before (JB226).
      consultantFeature: "dashboard",
      badge: [],
    }),
    item(
      "projects",
      "/modules/projects",
      Package,
      "operations",
      undefined,
      false,
      [
        child("2.2.1", "nav.submodule.projectRecords", "/projects", "projects"),
      ],
    ),
    // B03: 项目 holds project records only (the test in navigation.test.ts
    // keeps it that way); 现场任务 and MR / Other Request are business
    // entries of their own, here beside each other.
    // `/photo-approvals` is the address of the photo review that was taken
    // out (I17): it forwards to the 待验收 view of 现场任务, so it opens with
    // field tasks and belongs to this entry alone.
    item("field_tasks", "/field-tasks", ClipboardList, "operations", ["/photo-approvals"]),
    // MR / Other Request (C01–C07), right after 现场任务. Requests only: it
    // has no photo tab any more (I17), so field tasks alone do not open it.
    item("material_requests", "/material-requests", ClipboardCheck, "operations"),
    item(
      "suppliers",
      "/modules/suppliers",
      Truck,
      "operations",
      undefined,
      false,
      [
        child(
          "3.2.1",
          "nav.submodule.supplierRecords",
          "/suppliers",
          "suppliers",
        ),
        // Out of the menu since 2026-10-10: a manufacturer is a supplier
        // (「这个厂商也是同样是供应商，只是在MR 业主要求著名订购厂」), so there
        // is no second list to keep. Kept in the tree, hidden, so an old
        // bookmark still passes `isRouteAllowed` and lands on the page that
        // says so and shows what the old list held.
        {
          ...child(
            "3.2.2",
            "nav.submodule.manufacturers",
            "/manufacturers",
            "suppliers",
          ),
          menuHidden: true,
        },
      ],
    ),
    // 材料管理 (A01, B09, E01): one entry for material coming in and going
    // out. The unified page that tells Material In / Material Out / Reject
    // apart is Phase 3; until then the entry opens the two existing pages.
    {
      ...itemWithLabel(
        "material_receipts",
        "materialManagement",
        "/modules/materials",
        ClipboardList,
        "operations",
        // `/archive-queue` is here for the same reason (T-233): the queue lists
        // deliveries among eight other kinds, the backend already answers each
        // caller with only the kinds they may read, and refusing the route to
        // somebody who holds material access but not the category feature would
        // hide their own deliveries from them.
        ["/archive-queue"],
        false,
        [
          child(
            "5.2.1",
            "nav.submodule.materialReceipts",
            "/receipts",
            "material_receipts",
          ),
          child(
            "5.2.2",
            "nav.submodule.materialOutgoing",
            "/material-outgoing",
            "material_outgoing",
          ),
          // 材料目标 (I18-1): 「在材料管理页面没有看到设置入口」 - now it has one,
          // here and in the page's own view list.
          child(
            "5.2.3",
            "nav.submodule.materialTargets",
            "/material-targets",
            "material_receipts",
          ),
          // 材料取样（Material Sampling） (JB334, 客户 12-03 事项 12: 「在材料管理下
          // 设置独立的「材料取样（Material Sampling）」栏目」).
          child(
            "5.2.4",
            "jb334.menu",
            "/material-samples",
            "material_receipts",
          ),
        ],
      ),
      consultantChildren: CONSULTANT_MATERIAL_ITEMS,
    },
    item(
      "equipment",
      "/modules/equipment",
      HardHat,
      "operations",
      undefined,
      false,
      [
        child(
          "6.2.1",
          "nav.submodule.siteEquipment",
          "/site-equipment",
          "equipment",
        ),
        // 设备操作员工时 (2026-10 B15): each machine's hours per day and month.
        child(
          "6.2.2",
          "nav.submodule.equipmentOperatorHours",
          "/equipment-operator-hours",
          "equipment",
        ),
        // 设备租赁月结单 and its 核对与结算 (JB280, 客户 11-26 事项 21): the
        // rental pages' people (JB255, equipment.manage).
        child(
          "6.2.3",
          "nav.submodule.equipmentRentalStatements",
          "/equipment-rental-statements",
          "equipment",
          "equipment.manage",
        ),
        // 操作人员工时结算 (JB356, 客户 12-07 事项 9: 「完善独立的操作人员工时结算」,
        // 「以上全部在设备管理模块内完善」): the operators' own statements, beside
        // the rental ones and apart from them.
        child(
          "6.2.4",
          "jb356.menu",
          "/operator-hours-statements",
          "equipment",
          "equipment.manage",
        ),
      ],
    ),
    {
      ...item(
        "progress",
        "/modules/progress",
        ChartNoAxesCombined,
        "operations",
        undefined,
        false,
        [
          child(
            "7.2.1",
            "nav.submodule.progressRecords",
            "/progress",
            "progress",
          ),
          // 施工计划 is a tab of 工程进度 now (2026-10 B17, Q9): out of the
          // menu, and `/schedule` still opens on its own.
          {
            ...child(
              "7.2.14",
              "nav.submodule.schedulePlanning",
              "/schedule",
              "schedule",
            ),
            menuHidden: true,
          },
        ],
      ),
      consultantChildren: CONSULTANT_PROGRESS_ITEMS,
    },
    // 垃圾清运 (JB248, 客户 11-23b 事项 1): 「「垃圾清运」与「废料处理」名称为归属
    // 同一个业务菜单」, a business menu of its own beside 环保材料管理 -
    // 全部｜垃圾清运｜废料处理 on one page. The old `/site-disposals` address
    // forwards here.
    item(
      "site_disposals",
      "/waste-clearance",
      Trash2,
      "operations",
      ["/site-disposals"],
    ),
    item(
      "recyclers",
      "/modules/recycling",
      Handshake,
      "operations",
      undefined,
      false,
      [
        child(
          "8.2.1",
          "nav.submodule.recyclerPartners",
          "/recyclers",
          "recyclers",
        ),
        // Recording waste leaving site is the head of the chain: it is what
        // becomes a dispatch, so it sits ahead of one in the menu.
        child(
          "8.2.2",
          "nav.submodule.wasteOutgoing",
          "/waste-outgoing",
          "waste_outgoing",
        ),
        // 废料订单 back in 环保材料管理 (JB248, 客户 11-23b 事项 1 第三点:
        // 「现有「废料订单」及相关异常记录归回环保材料管理…与工地清运及废料处理
        // 业务分开管理和统计」). 垃圾清运 is its own menu above; B08 had put
        // the two together in one entry here.
        //
        // JB405 (客户 12-12 事项 8): 「请取消「废料订单」栏目及相关名称…统一归入
        // 现有…流程…保留原有业务资料及数据关联」. Off the menu (and the module
        // search); the order is seen in its 环保材料出场申请 as its 回收订单.
        // The address stays a route so an old link or notice still opens: for
        // a builder `/dispatches` and `/dispatches/<id>` forward to
        // 环保材料出场申请 (`app/(dashboard)/dispatches`). The recycler's own
        // 废料订单 (`/waste-orders`) does not change.
        {
          ...child(
            "8.2.3",
            "nav.submodule.wasteDispatches",
            "/dispatches",
            "waste_dispatches",
          ),
          menuHidden: true,
        },
        child(
          "8.2.5",
          "nav.submodule.paymentProofs",
          "/payment-proofs",
          "payment_proofs",
        ),
        // The weighings of this contractor's own loads. The list is the same
        // page the recycler yard uses; what differs is who the rows belong to,
        // and the backend already decides that - a producer sees the weighing
        // of a load they can see, and nothing else.
        child(
          "8.2.6",
          "nav.recycling_records",
          "/weighing",
          "recycling_records",
        ),
        // 扣杂 the recycler claims on one of these loads, out of the menu: the
        // 「请确认扣杂」 card opens `/deductions?search=<load>`, and the guard
        // used to turn the contractor away to the dashboard, so the claim was
        // never answered and the load could never be settled - JB207-1
        // (Lucas 11-16 audit). `/deductions/create` stays the recycler's
        // (`deduction.create`, PERMISSION_ROUTE_RULES).
        {
          ...child(
            "8.2.6a",
            "nav.deductions",
            "/deductions",
            "recycling_records",
          ),
          menuHidden: true,
        },
      ],
    ),
    // 安全事故 (安全事件 + 事故上报) removed at the customer's request on
    // 2026-09-07: 这里的安全事故是不需要的，只是需要隐患整改而已.
    //
    // Removed only after the two capabilities that lived on it were moved:
    // the create button is no longer gated to `mode === "incidents"`, and the
    // server's rectification filter now admits OPEN. Deleting first would
    // have left the console unable to raise a hazard at all (F-240).
    //
    // `/incident-reports` was a separate component, not another mode of this
    // one, so this removes a distinct feature rather than a duplicate page -
    // which is what the customer asked for, but worth saying plainly.
    {
      // Its own applications only: 审批凭证 and 多引擎审查 sit on the
      // `approvals` feature, but the document approvals are 文件's count.
      badge: ["consultant_applications"],
      ...item(
      "consultant_applications",
      "/modules/consultants",
      ClipboardCheck,
      "operations",
      undefined,
      false,
      [
        child(
          "10.2.1",
          "nav.submodule.consultantDashboard",
          "/consultant-dashboard",
          "consultant_applications",
        ),
        child(
          "10.2.2",
          "nav.submodule.consultantApplications",
          "/consultant-applications",
          "consultant_applications",
        ),
        // 签名与签核密码: the signature and PIN a consultant signs his
        // decisions with (only 顾问申请 reads it). On 顾问申请's key for a
        // company, so it closes with 顾问申请 (JB381, 客户 12-07 事项 34: with
        // 顾问申请 off and 审批流程 on, this page and 待审阅资料包 kept the
        // 顾问申请 heading in the menu). A consultant's menu reads it on
        // `approvals`, as before.
        child(
          "10.2.2B",
          "nav.submodule.approvalCredentials",
          "/approval-credential",
          "consultant_applications",
          "approval.review",
          "approvals",
        ),
        // The packages a consultant has been sent (T-235, D-147). Under
        // `approval.view`, because reviewing a submission is what this has
        // always been called here - and because a consultant's grant can only
        // ever carry the seven codes in the platform's consultant ceiling, so a
        // `package.*` code could never have reached them (F-358). Only a
        // consultant is ever a recipient: 顾问申请's key for a company (JB381),
        // `approvals` for a consultant, as before.
        child(
          "10.2.2C",
          "nav.submodule.packageReviews",
          "/package-reviews",
          "consultant_applications",
          "approval.view",
          "approvals",
        ),
        // 「现场资料收件箱」 is no longer a menu entry (2026-10 C1, Q2): it is
        // the 「待整理现场资料」 tab of 顾问申请. Kept in the tree, hidden, so
        // an old link or notification still passes `isRouteAllowed` and lands
        // on the page, which forwards to the tab. 顾问申请's own (JB381): with
        // 顾问申请 off its address is refused, not opened on 现场任务's key.
        {
          ...child(
            "10.2.4",
            "nav.submodule.consultantFieldInbox",
            "/consultant-field-inbox",
            "consultant_applications",
            "consultant.submit",
            "field_tasks",
          ),
          menuHidden: true,
        },
        // One entry for the three settings pages (T-373, D-254). Workflows,
        // templates and consultant access each had their own line beside the
        // pages people work in, and the module read as unusable; the hub says
        // which of the three has to be done at all (only access, once).
        child(
          "10.2.9",
          "nav.submodule.consultantSettings",
          "/consultant-settings",
          "consultant_applications",
          "consultant.config",
        ),
        // The three pages the hub links to. Out of the menu - the hub is the
        // entry - but in the tree, because `isRouteAllowed` asks whether a
        // path is owned by navigation before it asks about permissions. Folding
        // the three lines into one hub (T-373, D-254) took their menu entries
        // away and their routes with them, so every card on the hub bounced
        // the reader to the dashboard. That is 「新增顾问的页面打不开」 (B16);
        // workflows and templates were broken the same way and unreported.
        {
          ...child(
            "10.2.9a",
            "nav.submodule.consultantAccess",
            "/consultant-access",
            "consultant_applications",
            "consultant.config",
          ),
          menuHidden: true,
        },
        {
          ...child(
            "10.2.9b",
            "nav.submodule.consultantWorkflows",
            "/consultant-workflows",
            "consultant_applications",
            "consultant.config",
          ),
          menuHidden: true,
        },
        {
          ...child(
            "10.2.9c",
            "nav.submodule.consultantTemplates",
            "/consultant-templates",
            "consultant_applications",
            "consultant.config",
          ),
          menuHidden: true,
        },
      ],
    ),
    },
    item(
      "hazard_rectification",
      "/modules/hazards",
      ClipboardCheck,
      "operations",
      undefined,
      false,
      [
        // Declared under `safety`, not `hazard_rectification`, and that is
        // deliberate. 隐患整改 is the safety module now that 安全事故 has been
        // removed, so the `safety` feature has to open something or a tenant
        // granted it has no way in - which is what the reachability guard in
        // navigation.test.ts caught when this group was deleted.
        //
        // Nobody can hold one feature without the other: portal_features.py
        // grants both from exactly (SAFETY_VIEW, PROJECT_VIEW). So the parent
        // keeps `hazard_rectification` and this child carries `safety`, and
        // both keys lead to the one screen that survived.
        child(
          "11.2.1",
          "nav.submodule.hazardRectifications",
          "/hazard-rectifications",
          "safety",
        ),
        // 施工准证 (2026-10-10): 「施工准证申请与隐患整改分开操作」 - its own
        // entry, beside 隐患整改 rather than a column inside it. The same
        // `safety` feature and permissions: the safety team runs both.
        child("11.2.2", "nav.submodule.permits", "/permits", "safety"),
        // 门岗记录 lived here (batch H, HD9) until the client moved it to
        // 工地门禁 (I25, ID61): 「整改 / EHS 拿掉门岗记录」.
      ],
    ),
    item(
      "documents",
      "/modules/documents",
      FolderArchive,
      "operations",
      undefined,
      false,
      [
        child(
          "12.2.1",
          "nav.submodule.documentArchive",
          "/documents",
          "documents",
        ),
        // 审批流程（高级）: the company's own document approvals, never a
        // consultant's (JB210, L4) - a key no consultant is given.
        {
          ...child("12.2.2", "nav.submodule.approvals", "/approvals", "approvals"),
          consultantFeature: "document_approvals",
        },
        // Out of the menu (T-345, 第 67 条), not out of the product: the
        // page and every piece of evidence under it stay, and the route still
        // opens for anyone who had it.
        {
          ...child("12.2.3", "nav.submodule.evidenceArchive", "/evidence", "evidence"),
          menuHidden: true,
        },
      ],
    ),
    item(
      "report_center",
      "/modules/reports",
      FileText,
      "finance",
      undefined,
      false,
      [
        // Two levels down from the sidebar, the first place the menu goes a
        // third level deep (B03): the two material reports are one heading.
        heading("13.2.M", "nav.submodule.materialReports", [
          child(
            "13.2.1",
            "nav.submodule.materialQuantityReport",
            "/reports/material-quantity",
            "material_quantity_report",
          ),
          child(
            "13.2.2",
            "nav.submodule.materialCostReport",
            "/reports/material-cost",
            "material_cost_report",
          ),
        ]),
        // 「现场照片报表」 left the menu (JB47, 客户 10-28: each module's own
        // records already carry their photographs). The address stays so an
        // old link opens the report center (the page redirects).
        {
          ...child(
            "13.2.3",
            "nav.submodule.photoReport",
            "/reports/contractor/photos",
            "report_center",
          ),
          menuHidden: true,
          consultantFeature: "report_contractor",
        },
        // The old page of report cards (A03). Out of the menu; the address
        // stays, and opens the first report.
        {
          ...child(
            "13.2.3A",
            "nav.submodule.transactionReports",
            "/reports",
            "report_center",
          ),
          menuHidden: true,
        },
        child(
          "13.2.4",
          "nav.submodule.progressRecords",
          "/reports/contractor/progress",
          "report_center",
          undefined,
          "report_progress",
        ),
        // 工程进度's own reports (I8, ID24): reached from 工程进度 in
        // 【选择报表】 (`PROGRESS_MENU`, lib/report-menu), not from the first
        // level; listed here so the routes open.
        {
          ...child(
            "13.2.4A",
            "nav.submodule.dailyReport",
            "/reports/contractor/daily_report",
            "report_center",
          ),
          menuHidden: true,
          // JB225: 施工日报告 is its own item for a consultant.
          consultantFeature: "report_daily_report",
        },
        {
          ...child(
            "13.2.4B",
            "nav.submodule.progressSummary",
            "/reports/contractor/progress_summary",
            "report_center",
          ),
          menuHidden: true,
          consultantFeature: "report_progress",
        },
        child(
          "13.2.5",
          "nav.submodule.safetyIncidents",
          "/reports/contractor/safety",
          "report_center",
          undefined,
          "report_safety",
        ),
        child(
          "13.2.6",
          "nav.submodule.consultantApplications",
          "/reports/contractor/consultant",
          "report_center",
          undefined,
          "report_consultant",
        ),
        child(
          "13.2.7",
          "nav.submodule.attendanceRecords",
          "/reports/contractor/attendance",
          "report_center",
          undefined,
          "report_contractor",
        ),
        child(
          "13.2.8",
          // JB257 (客户 11-24b 事项 4): 「设备进退场报表」 → 「设备租赁费用报表」.
          "nav.submodule.equipmentRentalReport",
          "/reports/contractor/equipment",
          "report_center",
          undefined,
          "report_contractor",
        ),
        child(
          "13.2.9",
          "nav.submodule.wasteDispatches",
          "/reports/contractor/recycling",
          "report_center",
          undefined,
          "report_contractor",
        ),
        // The four modules that had no report (I11, ID27), named as their
        // pages are named; material outgoing and Progress Claim open at their
        // categories.
        child(
          "13.2.9A",
          "nav.submodule.fieldTasks",
          "/reports/contractor/field_tasks",
          "report_center",
          undefined,
          "report_field_tasks",
        ),
        child(
          "13.2.9B",
          "nav.submodule.materialOutgoing",
          "/reports/contractor/material_outgoing",
          "report_center",
          undefined,
          "report_materials",
        ),
        child(
          "13.2.9C",
          "nav.submodule.claimEngine",
          "/reports/contractor/claims",
          "report_center",
          undefined,
          "report_contractor",
        ),
        child(
          "13.2.9D",
          "nav.submodule.sundryClaims",
          "/reports/contractor/sundry_claims",
          "report_center",
          undefined,
          "report_contractor",
        ),
        // 材料退货记录（RN）and 材料不合格记录 (J29, 客户 10-20).
        child(
          "13.2.9E",
          "nav.submodule.materialReturnsReport",
          "/reports/contractor/material_returns",
          "report_center",
          undefined,
          "report_materials",
        ),
        child(
          "13.2.9F",
          "nav.submodule.materialRejectionsReport",
          "/reports/contractor/material_rejections",
          "report_center",
          undefined,
          // JB225: 验收不合格 goes with 材料进场 for a consultant.
          "report_material_rejections",
        ),
        // 设备检验 (JB330, 客户 12-03 事项 8 「报表中心：支持按设备、检验结果及
        // 日期筛选、统计和导出」) - with the other equipment reports.
        child(
          "13.2.9G",
          "contractorReports.type.equipment_inspections",
          "/reports/contractor/equipment_inspections",
          "report_center",
          undefined,
          "report_contractor",
        ),
        // 材料取样 / 检测 (JB334, 客户 12-03 事项 12 「支持报表中心查询」).
        child(
          "13.2.9H",
          "contractorReports.type.material_samples",
          "/reports/contractor/material_samples",
          "report_center",
          undefined,
          "report_contractor",
        ),
        // 施工计划 moved under 工程进度 (I8, ID24); the address stays.
        {
          ...child(
            "13.2.10",
            "nav.submodule.schedulePlanning",
            "/reports/contractor/schedule",
            "report_center",
          ),
          menuHidden: true,
          // JB225: 施工计划 is its own item for a consultant.
          consultantFeature: "report_schedule",
        },
        // 文件资料 (JB60, was 项目资料) is the document archive, by 文档大分类
        // → 子分类 (D6). The
        // archive's own read permission still applies.
        child(
          "13.2.11",
          "nav.submodule.documentRecords",
          "/reports/contractor/documents",
          "report_center",
          "document.view",
          "report_documents",
        ),
        // Targets and their achievement, which 文件资料 used to open.
        child(
          "13.2.11A",
          "nav.submodule.targetReport",
          "/reports/contractor/target",
          "report_center",
          undefined,
          "report_contractor",
        ),
        // 项目现场费用总览 (JB259, 客户 11-24b 事项 6): the five site costs
        // side by side. The builder's own costs: no consultant menu.
        child(
          "13.2.11B",
          "nav.submodule.siteCostOverview",
          "/reports/site-cost-overview",
          "report_center",
          "report.view",
        ),
        child(
          "13.2.12",
          "nav.submodule.reportHistory",
          "/reports/contractor/history",
          "report_center",
        ),
      ],
    ),
    item(
      "notifications",
      "/modules/notifications",
      Bell,
      "system",
      undefined,
      false,
      [
        child(
          "14.2.1",
          "nav.submodule.notifications",
          "/notifications",
          "notifications",
        ),
      ],
    ),
    item(
      "geofences",
      "/modules/location",
      MapPinned,
      "operations",
      undefined,
      false,
      [
        child(
          "15.2.1",
          "nav.submodule.attendanceRecords",
          "/attendance",
          "attendance",
        ),
        child(
          "15.2.2",
          "nav.submodule.geofenceSettings",
          "/geofences",
          "geofences",
        ),
        child("15.2.3", "nav.submodule.workforceGps", "/site-gps", "site_gps"),
        child(
          "15.2.4",
          "nav.submodule.emergencyList",
          "/emergency-list",
          "emergency_list",
        ),
        // 人员名单 (I20): workers with no account, located by their own link.
        child(
          "15.2.5",
          "nav.submodule.siteWorkers",
          "/site-workers",
          "site_workers",
        ),
        // 人工费用统计 / 人工月结单 (JB295) are tabs of 人员名单 (客户 11-28
        // 「在现有人员名单页面上方，完善人工费用统计及人工月结单两个栏目」), not menu items.
      ],
    ),
    // What used to sit together under 「现场资料」 (F-484), each at its own
    // level now (D-283): 「栏目管理、总栏目、Multi Engine、进度 Claim、杂费报销
    // 并不是同一个层级……『现场资料』不要作为一个总容器」.
    //
    // 进度 Claim and 杂费报销 (Sundry Claim) are business entries of their own.
    // `requiredPermission` hides the entry; `PERMISSION_ROUTE_RULES` below is
    // what makes the address itself refuse.
    // 进度 Claim is one type of Multi Engine package now (batch H, H10 /
    // HD17: 「Progress Claim 只是 Multi Engine 其中一种分类，并不是独立模块」):
    // its tab is inside Multi Engine, and /claims redirects there.
    entry("project_categories", "submodule.sundryClaims", "/sundry-claims", CreditCard, "operations", {
      requiredPermission: "sundry_claim.view",
      badge: ["sundry_claims"],
    }),
    // Tools that read across every business entry. 总栏目 lists the *records*
    // of all of them and who archived each - not a list of categories, so it
    // is not folded into Category Management; Multi Engine bundles records
    // from several entries into one PDF.
    // 现场记录中心: for a consultant its own tick (JB210, 客户 11-16).
    entry("project_categories", "submodule.archiveQueue", "/archive-queue", Inbox, "tools", {
      consultantFeature: "record_centre",
    }),
    // 沟通记录 (JB127, 客户 11-07 事项 1; renamed by JB158, 客户 11-10 第七批):
    // every phone and back-office conversation of the projects the reader can
    // see, and the office's 找人沟通. No waiting count of its own.
    entry("projects", "submodule.fieldChats", "/field-chats", MessagesSquare, "tools", {
      badge: [],
      // 沟通记录: for a consultant its own tick (JB210, 客户 11-16).
      consultantFeature: "field_chats",
    }),
    entry("project_categories", "submodule.multiEngine", "/evidence-packages", Package, "tools", {
      // Head office reads claims without reading packages: it sees the
      // Progress Claim tab only.
      requiredPermission: "package.view|claim.view",
      routePrefixes: ["/claims"],
    }),
    // A setting: it manages the categories under each business entry
    // (材料分类、隐患整改分类…), not a business entry itself (D-284).
    // `/modules/categories` was the container's landing page; it and the two
    // retired screens redirect here (D-263, D-283).
    entry("project_categories", "submodule.categoryManagement", "/category-management", ListTree, "system", {
      routePrefixes: ["/modules/categories", "/material-columns", "/project-categories"],
    }),
    // 现场人员管理 (JB114, 客户 11-06 第二轮事项 4): the project manager's own
    // field staff phone links, 「与总部的用户管理分开」.
    entry("field_staff", "submodule.fieldStaffManagement", "/field-staff-management", Smartphone, "system", {
      requiredPermission: "field_staff.manage",
    }),
    item("users", "/modules/users", Users, "system", undefined, false, [
      child("16.2.1", "nav.submodule.userManagement", "/users", "users"),
      child("16.2.2", "nav.submodule.roles", "/roles", "roles"),
      child(
        "16.2.3",
        "nav.submodule.loginHistory",
        "/login-records",
        "user_logs",
        // 用户管理 is head office's (JB110, 客户 11-06 追加): reading the
        // evidence trail on a project does not open this menu.
        "user.view",
      ),
      child(
        "16.2.8",
        "nav.submodule.userHandovers",
        "/user-handovers",
        "users",
      ),
      // 部门与工种 (JB99, 客户 11-05 事项 3 第 6 点): out of 公司设置, into the
      // menu where the people are.
      child(
        "16.2.9",
        "nav.submodule.departmentsTrades",
        "/departments-trades",
        "users",
        "department.view|work_trade.view",
      ),
      child(
        "16.2.4",
        "nav.submodule.userActivity",
        "/audit-logs",
        "activity_logs",
        "user.view",
      ),
    ]),
    item(
      "site_access",
      "/modules/site-access",
      KeyRound,
      "operations",
      undefined,
      false,
      [
        // 工地门禁 is the five pages a guard's work is read on, in the
        // client's order (I25, ID61): 「请将以下 5 个现有页面统一放在左侧
        // 『工地门禁』分类下面：日常拍照记录、门岗事项、通行证、访客扫码、访客进
        // 退场记录」. The first two are the two tabs of 门岗记录 (HD9), moved
        // here from 整改 / EHS; pages, addresses and permissions unchanged.
        child(
          "17.2.1",
          "nav.submodule.gatePhotoRecords",
          "/gate-records?tab=photos",
          "gate_records",
        ),
        child(
          "17.2.2",
          "nav.submodule.gateIssues",
          "/gate-records?tab=issues",
          "gate_records",
        ),
        child(
          "17.2.3",
          "nav.submodule.siteAccessPasses",
          "/site-access",
          "site_access",
        ),
        // 访客扫码 (HD7): scan, read the pass, Confirm Entry / Exit.
        child(
          "17.2.4",
          "nav.submodule.gateScanning",
          "/site-access?tab=gate",
          "site_access",
        ),
        // Visitor Records (HD9): every confirmed entry and exit, kept apart
        // from the gate photographs.
        child(
          "17.2.5",
          "nav.submodule.visitorRecords",
          "/visitor-records",
          "site_access",
        ),
      ],
    ),
    item(
      "company_settings",
      "/modules/company-settings",
      Settings,
      "system",
      undefined,
      false,
      [
        child(
          "18.2.1",
          "nav.submodule.companySettings",
          "/company-settings",
          "company_settings",
        ),
        // 系统集成 (18.2.2), 外部访问链接 (A7) and 技术管理 (A8) are not the
        // contractor's any more (JB99, 客户 11-05 事项 4: 「系统集成、外部访问
        // 链接、技术管理，全部从建筑商后台移除」). Out of this menu, so their
        // addresses are not this portal's either and refuse; the backend
        // withdrew the permissions too. The pages stay for the portals that
        // still use them; 技术管理's phone tools moved to the phone (JB98).
      ],
    ),
    // 外部设备接入 (JB69, client 10-29: 「把它写进菜单里」): every device kind
    // and how far the company is with each. Read only for a contractor since
    // JB99 (客户 11-05 事项 4 第 10 点): connecting one is MSE's.
    entry("integrations", "submodule.deviceIntegration", "/device-integration", Cable, "system"),
  ],
  MSE_SCRAP: [
    item("dashboard", "/dashboard", LayoutDashboard, "overview"),
    item("customer_management", "/recycler-modules/customer_management", Users, "operations", undefined, false, [
      child("recycler-customers", "nav.customer_management", "/recycler-customers", "customer_management"),
      child("recycler-partnerships", "nav.partnerships", "/partnerships", "partnerships"),
    ]),
    // 车辆 / 司机 and 地磅 / 付款状态 are not parent prefixes: each is a child
    // with its own feature, and a prefix answered with the parent's feature
    // first - the weighbridge operator (no 回收场) saw 车辆 in the menu and
    // was bounced, so nobody but the admin could 设定皮重; a 标准版 yard (no
    // 称重记录) the same with 付款状态. JB207-3 (Lucas 11-16 audit).
    item("yards", "/recycler-modules/yards", Warehouse, "operations", undefined, false, [
      child("recycler-yards", "nav.yards", "/sites", "yards"),
      child("recycler-vehicles", "nav.vehicles", "/vehicles", "vehicles"),
      child("recycler-drivers", "nav.drivers", "/drivers", "drivers"),
    ]),
    // The same for 司机任务 / 司机定位 here, 建筑商合作 and 出库 below (JB207-3,
    // the sweep for the same shape): their own child decides.
    item("waste_orders", "/recycler-modules/waste_orders", Inbox, "operations", [
      "/incoming",
      "/dispatches",
      "/driver",
    ], false, [
      child("recycler-orders", "nav.waste_orders", "/waste-orders", "waste_orders"),
      child("recycler-tasks", "nav.driver_tasks", "/tasks", "driver_tasks"),
      child("recycler-driver-gps", "nav.driver_gps", "/driver-gps", "driver_gps"),
    ]),
    item("weighing_records", "/recycler-modules/weighing_records", Gauge, "operations", [
      "/gate",
      "/deductions",
    ], false, [
      // JB409 (客户 12-12b 事项 4 / 6; Lucas 12-12 「回收商菜单拿掉【地磅】」):
      // 称重记录 = the 地磅单 list, and 付款状态. No 【地磅】 (MSE sets the
      // weighbridges up) and no 【扣杂】 - 扣杂 is done inside the 地磅单
      // (「无需另外进入扣杂页面」); `/deductions` links still open (above).
      child("recycler-weighing", "nav.weighing_records", "/weighing", "weighing_records"),
      child("recycler-settlements", "nav.payment_status", "/settlements", "payment_status"),
    ]),
    item("inventory_management", "/recycler-modules/inventory_management", Box, "operations", undefined, false, [
      child("recycler-inventory", "nav.inventory_management", "/recycler-inventory", "inventory_management"),
      child("recycler-outbound", "nav.outbound_management", "/recycler-outbound", "outbound_management"),
    ]),
    item("billing_commission", "/billing", Receipt, "finance"),
    item(
      "transaction_reports",
      "/reports",
      FileText,
      "finance",
      undefined,
      true,
    ),
    item("documents", "/documents", FolderArchive, "system"),
    item("approvals", "/approvals", Workflow, "system"),
    item("users", "/users", Users, "system"),
    item("roles", "/roles", KeyRound, "system"),
    // 系统集成 and 外部设备接入 are not the recycler's (JB409, 客户 12-12b 事项4:
    // 「回收商后台的通讯协议、网关及所有地磅技术配置资料，请全部隐藏」): MSE sets
    // them up. Out of this menu, so their addresses are not this portal's and
    // show the "not available" page; the API refuses a recycler account too
    // (recycler_device_setup_hidden).
    item("company_settings", "/company-settings", Settings, "system"),
    item("user_logs", "/login-records", FileClock, "system"),
    item("activity_logs", "/audit-logs", History, "system"),
    item("notifications", "/notifications", Bell, "system"),
  ],
} as const satisfies Record<Portal, readonly FeatureNavItem[]>;

function item(
  feature: PortalFeatureKey,
  href: string,
  icon: LucideIcon,
  group: FeatureNavItem["group"],
  routePrefixes?: readonly string[],
  exact = false,
  children?: readonly FeatureNavChild[],
): FeatureNavItem {
  return {
    feature,
    labelKey: feature,
    href,
    icon,
    group,
    routePrefixes,
    exact,
    children,
  };
}

function itemWithLabel(
  feature: PortalFeatureKey,
  labelKey: string,
  href: string,
  icon: LucideIcon,
  group: FeatureNavItem["group"],
  routePrefixes?: readonly string[],
  exact = false,
  children?: readonly FeatureNavChild[],
): FeatureNavItem {
  return {
    ...item(feature, href, icon, group, routePrefixes, exact, children),
    labelKey,
  };
}

/** A top-level entry with its own label and, optionally, a permission. */
function entry(
  feature: PortalFeatureKey,
  labelKey: string,
  href: string,
  icon: LucideIcon,
  group: FeatureNavItem["group"],
  options: {
    routePrefixes?: readonly string[];
    requiredPermission?: string;
    badge?: readonly string[];
    consultantFeature?: PortalFeatureKey;
  } = {},
): FeatureNavItem {
  return {
    ...itemWithLabel(feature, labelKey, href, icon, group, options.routePrefixes),
    requiredPermission: options.requiredPermission,
    badge: options.badge,
    ...(options.consultantFeature ? { consultantFeature: options.consultantFeature } : {}),
  };
}

/**
 * The waiting-count keys a sidebar entry adds up (Lucas 2026-10-08: 「每个
 * 模块都是这样才对」).
 *
 * The backend counts per *page* and keys the numbers by feature
 * (`contractor_ops.sidebar_badges`); an entry with several pages under it
 * shows their sum, the way 材料管理 shows 材料进场 and 材料出场 together.
 * `item` is the entry as `visibleNavigation` returns it, so a page the
 * reader may not open is already gone and is not added. An entry that
 * names its own `badge` shows that key alone.
 */
export function badgeKeysFor(item: FeatureNavItem): string[] {
  if (item.badge) return [...item.badge];
  const keys = new Set<string>([item.feature]);
  for (const leaf of navLeaves(item.children)) {
    for (const key of pageBadgeKeys(leaf, item.feature)) keys.add(key);
  }
  return [...keys];
}

/**
 * The count keys one page could carry: its own feature - its entry's, when
 * it names none - and every business it gathers (`anyFeatures`, 垃圾清运).
 * The same rule `childFeatureVisible` uses to decide whether it is shown.
 */
function pageBadgeKeys(leaf: FeatureNavChild, entryFeature: PortalFeatureKey): string[] {
  const keys = new Set<string>(leaf.anyFeatures ?? []);
  if (leaf.feature) keys.add(leaf.feature);
  else if (!keys.size) keys.add(entryFeature);
  return [...keys];
}

/**
 * The count keys each page in an entry's menu shows, by the page's `key`
 * (Lucas 2026-10-09: 「hover的时候如果有事项也会看到号码在哪个分类，全部业务
 * 模块都是一样这个逻辑」).
 *
 * Built from the same per-page keys as `badgeKeysFor` and limited to the
 * entry's own keys, so an entry that names its own `badge` (顾问) does not
 * show 文件's approvals on its pages. A key is shown on the first page that
 * carries it, in menu order: 设备's two pages share `equipment`, and that
 * pile is 现场设备's list, not a number to show twice. So an entry's number
 * is always the sum of the numbers its menu shows.
 */
export function menuBadgeKeys(item: FeatureNavItem): Record<string, string[]> {
  const own = new Set(badgeKeysFor(item));
  const shown = new Set<string>();
  const byPage: Record<string, string[]> = {};
  for (const leaf of navLeaves(item.children)) {
    const keys = pageBadgeKeys(leaf, item.feature).filter(
      (key) => own.has(key) && !shown.has(key),
    );
    for (const key of keys) shown.add(key);
    byPage[leaf.key] = keys;
  }
  return byPage;
}

/** A child that opens a further level instead of a page (B03). */
function heading(
  key: string,
  labelKey: string,
  children: readonly FeatureNavChild[],
): FeatureNavChild {
  return { key, labelKey, href: children[0].href, children };
}

function child(
  key: string,
  labelKey: string,
  href: string,
  feature?: PortalFeatureKey,
  requiredPermission?: string,
  consultantFeature?: PortalFeatureKey,
): FeatureNavChild {
  return {
    key,
    labelKey,
    href,
    feature,
    requiredPermission,
    ...(consultantFeature ? { consultantFeature } : {}),
  };
}

/** Whether one child's own feature test passes (its permission is separate). */
function childFeatureVisible(
  childItem: FeatureNavChild,
  parentFeature: PortalFeatureKey,
  enabled: ReadonlySet<string>,
): boolean {
  if (childItem.anyFeatures?.length) {
    return childItem.anyFeatures.some((key) => enabled.has(key));
  }
  return childItem.feature === undefined
    ? enabled.has(parentFeature)
    : enabled.has(childItem.feature);
}

const NOTHING: ReadonlySet<string> = new Set();

/**
 * Two keys of one module (the server's `COMPANY_SWITCH_FOLLOWS`): 安全事故's
 * key rides on 整改 / EHS, so a page on it is 整改 / EHS's own, never a page
 * of another module.
 */
const MODULE_FOLLOWS: Readonly<Record<string, string>> = { safety: "hazard_rectification" };

function moduleOf(key: string): string {
  return MODULE_FOLLOWS[key] ?? key;
}

/**
 * The name of an entry made for several pages of one module whose heading's
 * module is off (JB381): the module's own words, as MSE's 业务模块配置 ticks it.
 * A module with one page there is named by the page.
 */
const MODULE_ENTRY_NAMES: Readonly<Partial<Record<PortalFeatureKey, string>>> = {
  gate_records: "nav.submodule.gateRecords",
};

const CONTRACTOR_REPORTS = "/reports/contractor/";

/**
 * Whether a 报表中心 report reads only modules the company does not have
 * (JB381, 客户 12-07 事项 34: 「关闭模块后，相关菜单、子菜单…全部同步关闭」): it
 * leaves the menu with them. Typed in, its address still opens and says
 * 「<模块> 没有开通，这个报表没有资料」 (JB250). 材料数量报表 / 材料成本报表 are
 * modules of their own and stay while ticked (JB250 走查).
 */
function reportSourcesClosed(childItem: FeatureNavChild, closed: ReadonlySet<string>): boolean {
  if (!closed.size) return false;
  const path = childItem.href.split("?", 1)[0];
  if (!path.startsWith(CONTRACTOR_REPORTS)) return false;
  return reportSourcesOff(path.slice(CONTRACTOR_REPORTS.length), closed) !== null;
}

/**
 * The children a person may see, every level of them.
 *
 * A heading (a child with children) survives only if something under it does,
 * and its `href` becomes its first visible child: a click on a heading has to
 * land on a page this person can open. `closed` is the modules the company
 * does not have (JB250 `modules_off`): a report of only those is not listed.
 */
function visibleChildList(
  children: readonly FeatureNavChild[] | undefined,
  parentFeature: PortalFeatureKey,
  enabled: ReadonlySet<string>,
  permissions: readonly string[],
  isSuperuser: boolean,
  closed: ReadonlySet<string> = NOTHING,
): FeatureNavChild[] {
  return (children ?? []).flatMap((childItem): FeatureNavChild[] => {
    if (childItem.menuHidden) return [];
    if (
      childItem.requiredPermission &&
      !hasPermission(permissions, childItem.requiredPermission, isSuperuser)
    ) {
      return [];
    }
    if (childItem.children?.length) {
      const below = visibleChildList(
        childItem.children,
        parentFeature,
        enabled,
        permissions,
        isSuperuser,
        closed,
      );
      return below.length
        ? [{ ...childItem, href: below[0].href, children: below }]
        : [];
    }
    if (reportSourcesClosed(childItem, closed)) return [];
    return childFeatureVisible(childItem, parentFeature, enabled)
      ? [childItem]
      : [];
  });
}

/**
 * Whether an entry is the heading of a module the company does not have
 * (JB381, 客户 12-07 事项 34). Its key is in `modules_off` and no page under
 * it is that module's own; the pages still shown are other modules'.
 */
function headingClosed(
  navItem: FeatureNavItem,
  pages: readonly FeatureNavChild[],
  closed: ReadonlySet<string>,
): boolean {
  if (!closed.has(navItem.feature)) return false;
  return !pages.some((page) => moduleOf(page.feature ?? navItem.feature) === navItem.feature);
}

/**
 * What stands in the place of a closed module's heading (JB381, 客户 12-07
 * 事项 34: 「目前环保材料管理、顾问申请、电子围栏／人员进场已经取消勾选，客户后台
 * 仍然显示」 - each was kept by one page of a module still ticked: 付款凭证,
 * 审批流程, 工地人员 GPS). The heading never shows; a page of a module that is
 * still on keeps its way in, as an entry of its own module in the same place:
 * named by the page when it is that module's only page here (付款凭证,
 * 人员实时位置), by the module when there are several (门岗记录 for 日常拍照记录
 * and 门岗事项 when 工地门禁 is off).
 */
function entriesInPlaceOf(
  navItem: FeatureNavItem,
  pages: readonly FeatureNavChild[],
  enabled: ReadonlySet<string>,
): FeatureNavItem[] {
  const byModule = new Map<PortalFeatureKey, FeatureNavChild[]>();
  for (const page of pages) {
    const key = page.feature ?? page.anyFeatures?.find((feature) => enabled.has(feature));
    if (!key) continue;
    byModule.set(key, [...(byModule.get(key) ?? []), page]);
  }
  return [...byModule].map(([key, own]) => ({
    feature: key,
    labelKey: key,
    nameKey: own.length === 1 ? own[0].labelKey : (MODULE_ENTRY_NAMES[key] ?? `nav.${key}`),
    href: own[0].href,
    icon: navItem.icon,
    group: navItem.group,
    children: own,
  }));
}

/** Every page under a set of children, headings left out. */
export function navLeaves(
  children: readonly FeatureNavChild[] | undefined,
): FeatureNavChild[] {
  return (children ?? []).flatMap((childItem) =>
    childItem.children?.length ? navLeaves(childItem.children) : [childItem],
  );
}

/**
 * The marker a consultant's feature list carries (JB210, 客户 11-16: 「支持总部按
 * 项目勾选以下11个模块」; `accounts.consultant_access.consultant_features`).
 *
 * A consultant's menu is his project's ticks, so a few pages open on a key of
 * their own for him: 现场记录中心 and 沟通记录 are ticks no code stands for, each
 * 报表中心 page follows the module it reports on, and 审批流程（高级） is never
 * his. Those pages name it as `consultantFeature`; with this marker present
 * it replaces their `feature`. A contractor's list never carries the marker,
 * so the contractor's menu reads exactly as before.
 */
export const CONSULTANT_MENU = "consultant_menu";

const CONSULTANT_REGISTRY = new Map<Portal, readonly FeatureNavItem[]>();
/** The consultant's menu when the backend names no items (before JB225). */
const CONSULTANT_WHOLE_MODULE_REGISTRY = new Map<Portal, readonly FeatureNavItem[]>();

/**
 * Pages a consultant opens with their feature alone (JB226, 客户 11-19 事项 6:
 * 「请沿用现有项目经理仪表板的设计及布局，包括工程照片墙…」): 工程照片墙 rides on
 * 「仪表板」 and needs `dashboard.view` for the office, which is head office's
 * 公司总部 dashboard and never his. For him the 仪表板 tick opens it, locked to
 * his project and to the kinds of photo his ticks open (server side).
 */
const CONSULTANT_OPEN_PATHS: readonly string[] = ["/photo-timeline"];

function asConsultant<T extends FeatureNavItem | FeatureNavChild>(entry: T, items = true): T {
  // JB225: 材料管理 / 工程进度 list the consultant's items instead - when the
  // backend sends them (audit 11-19 F3: an older one opens whole modules).
  const own: readonly FeatureNavChild[] | undefined = items ? (entry as FeatureNavItem).consultantChildren : undefined;
  const children = (own ?? entry.children)?.map((childItem) => asConsultant(childItem, items));
  return {
    ...entry,
    ...(entry.consultantFeature ? { feature: entry.consultantFeature } : {}),
    ...(children ? { children } : {}),
    ...(CONSULTANT_OPEN_PATHS.includes(entry.href) ? { requiredPermission: undefined } : {}),
  };
}

/**
 * Whether the page an address names most closely is open to this consultant:
 * the menu entry or page whose address is the longest one the address starts
 * with, by its (consultant's) feature. No such page: left to the usual rule.
 */
function consultantPageOpen(portal: Portal, enabled: ReadonlySet<string>, pathname: string): boolean {
  // No page named yet: open, and left to the usual rule.
  const best = { length: -1, open: true };
  const consider = (href: string, feature: string | undefined, anyFeatures?: readonly string[]) => {
    const canonical = href.split("?", 1)[0];
    if (!matchesPrefix(pathname, canonical)) return;
    if (best.length > canonical.length) return;
    const open =
      (feature !== undefined && enabled.has(feature)) ||
      (anyFeatures ?? []).some((key) => enabled.has(key));
    // JB225: several items live on one page (材料进场 and 按供应商统计 on
    // `/receipts`, the four 工程进度 tabs on `/progress`): the page opens with
    // any of them, and the page shows only the ticked parts.
    best.open = best.length === canonical.length ? best.open || open : open;
    best.length = canonical.length;
  };
  const walk = (children: readonly FeatureNavChild[] | undefined, parent: string) => {
    for (const childItem of children ?? []) {
      if (childItem.children?.length) {
        walk(childItem.children, childItem.feature ?? parent);
        continue;
      }
      consider(childItem.href, childItem.feature ?? parent, childItem.anyFeatures);
    }
  };
  for (const navItem of registryFor(portal, enabled)) {
    consider(navItem.href, navItem.feature);
    walk(navItem.children, navItem.feature);
  }
  return best.open;
}

/** The menu registry this feature list reads: a consultant's, or as it is. */
function registryFor(portal: Portal, features: ReadonlySet<string>): readonly FeatureNavItem[] {
  const registry = PORTAL_NAVIGATION[portal] as readonly FeatureNavItem[];
  if (!features.has(CONSULTANT_MENU)) return registry;
  const items = featuresCarryItems(features);
  const cache = items ? CONSULTANT_REGISTRY : CONSULTANT_WHOLE_MODULE_REGISTRY;
  let mapped = cache.get(portal);
  if (!mapped) {
    mapped = registry.map((navItem) => asConsultant(navItem, items));
    cache.set(portal, mapped);
  }
  return mapped;
}

/**
 * Groups containing only features returned for this signed-in user.
 *
 * `modulesOff` is the signed-in user's `modules_off`: the modules their
 * company does not have (left out of the package, or switched off by MSE -
 * JB250). Such a module's heading never shows, whatever is still on under it,
 * and its reports leave 报表中心 (JB381, 客户 12-07 事项 34: 「请确保关闭模块后，
 * 相关菜单、子菜单及操作入口全部同步关闭」). A heading a person's role alone
 * leaves without its own key keeps the pages they hold, as before.
 */
export function visibleNavigation(
  portal: Portal | undefined,
  features: readonly string[] | undefined,
  permissions: readonly string[] = [],
  isSuperuser = false,
  modulesOff: readonly string[] = [],
): NavGroup[] {
  if (!portal || !features) return [];

  const visible = new Set(features);
  // A consultant's menu is his project's ticks (JB210); no company switch
  // applies to it (Lucas 11-26, JB250), and his `modules_off` is empty.
  const closed = visible.has(CONSULTANT_MENU) ? NOTHING : new Set(modulesOff);
  const groupOrder: FeatureNavItem["group"][] = [
    "overview",
    "operations",
    "tools",
    "finance",
    "system",
  ];
  const grouped = new Map<FeatureNavItem["group"], FeatureNavItem[]>(
    groupOrder.map((key) => [key, []]),
  );

  for (const navItem of registryFor(portal, visible)) {
    if (
      navItem.requiredPermission &&
      !hasPermission(permissions, navItem.requiredPermission, isSuperuser)
    ) {
      continue;
    }
    const visibleChildren = visibleChildList(
      navItem.children,
      navItem.feature,
      visible,
      permissions,
      isSuperuser,
      closed,
    );
    const pages = navLeaves(visibleChildren);
    if (headingClosed(navItem, pages, closed)) {
      grouped.get(navItem.group)?.push(...entriesInPlaceOf(navItem, pages, visible));
      continue;
    }
    if (!visible.has(navItem.feature) && !visibleChildren.length) continue;
    // A parent whose own address was only a page of cards opens its first
    // child directly (A03); the old address still redirects there.
    const opensChild =
      visibleChildren.length > 0 &&
      (!navItem.ownPage || !visible.has(navItem.feature));
    const visibleItem = {
      ...navItem,
      href: opensChild ? visibleChildren[0].href : navItem.href,
      children: visibleChildren,
    };
    grouped.get(navItem.group)?.push(visibleItem);
  }

  return groupOrder
    .map((key) => ({ key, items: grouped.get(key) ?? [] }))
    .filter((group) => group.items.length > 0);
}

/**
 * Where a hub address (`/modules/materials`, `/companies`…) sends this person:
 * the first child of that entry they can open, or null if there is none.
 */
export function hubDestination(
  portal: Portal,
  feature: PortalFeatureKey,
  features: readonly string[],
  permissions: readonly string[] = [],
  isSuperuser = false,
): string | null {
  const navItem = registryFor(portal, new Set(features)).find(
    (entry) => entry.feature === feature && (entry.children?.length ?? 0) > 0,
  );
  if (!navItem) return null;
  const children = visibleChildList(
    navItem.children,
    navItem.feature,
    new Set(features),
    permissions,
    isSuperuser,
  );
  return children[0]?.href ?? null;
}

/**
 * The tab a page shows when its address names none: `/gate-records` opens
 * on 日常拍照记录, so that menu entry is the one lit (I25: 「菜单高亮跟着分页
 * 走」).
 */
export const DEFAULT_NAV_TABS: Readonly<Record<string, string>> = {
  "/gate-records": "photos",
};

/** The tab this address is on, counting a page's default tab. */
export function navTabOf(route: string, searchParams: Pick<URLSearchParams, "get">): string | null {
  return searchParams.get("tab") ?? DEFAULT_NAV_TABS[route] ?? null;
}

/** Whether a navigation entry matches the current route. */
export function isActivePath(
  href: string,
  pathname: string,
  exact = false,
): boolean {
  const route = href.split("?", 1)[0];
  if (exact || route === "/dashboard") return pathname === route;
  return pathname === route || pathname.startsWith(`${route}/`);
}

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

interface PermissionRouteRule {
  pattern: string;
  permission: string;
}

/**
 * Pages that expose a write workflow need the corresponding action permission,
 * not only the feature's read permission. The API remains authoritative; this
 * prevents a read-only user from opening a form that can never be submitted.
 */
const PERMISSION_ROUTE_RULES: readonly PermissionRouteRule[] = [
  { pattern: "/companies/create", permission: "company.create" },
  // 批量新增人员 (JB61-1): only who may add people to the roster.
  { pattern: "/site-workers/bulk", permission: "site_worker.manage" },
  { pattern: "/companies/:id/edit", permission: "company.update" },
  { pattern: "/projects/create", permission: "project.create" },
  { pattern: "/photo-timeline", permission: "dashboard.view" },
  { pattern: "/projects/:id/edit", permission: "project.update" },
  { pattern: "/suppliers/create", permission: "supplier.create" },
  { pattern: "/suppliers/:id/edit", permission: "supplier.update" },
  { pattern: "/receipts/:id/edit", permission: "receipt.update" },
  { pattern: "/deductions/create", permission: "deduction.create" },
  { pattern: "/sites/create", permission: "yard.manage" },
  { pattern: "/sites/:id/edit", permission: "yard.manage" },
  { pattern: "/scales/create", permission: "scale.manage" },
  { pattern: "/scales/:id/edit", permission: "scale.manage" },
  { pattern: "/vehicles/:id/edit", permission: "fleet.manage" },
  { pattern: "/drivers/:id/edit", permission: "fleet.manage" },
  { pattern: "/tasks/create", permission: "task.assign" },
  { pattern: "/users/create", permission: "user.create" },
  { pattern: "/users/:id/edit", permission: "user.update" },
  { pattern: "/roles/create", permission: "role.create" },
  { pattern: "/roles/:id/edit", permission: "role.update" },
  { pattern: "/gate", permission: "weighing.operate" },
  // Multi Engine (T-235). `requiredPermission` on the sidebar child only
  // *hides* the entry; this is what makes the address itself refuse. Without
  // both, somebody who cannot build packages could still type the path and
  // land on a screen whose every call comes back 403 - a page that looks
  // broken rather than a page that says no.
  { pattern: "/evidence-packages", permission: "package.view|claim.view" },
  { pattern: "/claims", permission: "claim.view" },
  { pattern: "/sundry-claims", permission: "sundry_claim.view" },
  { pattern: "/package-reviews", permission: "approval.view" },
  { pattern: "/consultant-settings", permission: "consultant.config" },
  { pattern: "/consultant-workflows", permission: "consultant.config" },
  { pattern: "/consultant-templates", permission: "consultant.config" },
  { pattern: "/consultant-access", permission: "consultant.config" },
  { pattern: "/approval-credential", permission: "approval.review" },
  { pattern: "/consultant-applications/create", permission: "consultant.submit" },
  { pattern: "/consultant-applications/:id/edit", permission: "consultant.submit" },
  { pattern: "/consultant-field-inbox", permission: "consultant.submit" },
  { pattern: "/external-access", permission: "external_access.manage" },
  { pattern: "/technical", permission: "company_settings.manage" },
  { pattern: "/departments-trades", permission: "department.view|work_trade.view" },
  { pattern: "/field-staff-management", permission: "field_staff.manage" },
  // 后台任务: its API is platform.maintenance (JB205-5). The menu entry was
  // hidden then; typing the address still opened a page whose every call
  // came back 403, for a Support Agent who only monitors (JB215B-7).
  { pattern: "/monitoring/jobs", permission: "platform.maintenance" },
];

function matchesPattern(pathname: string, pattern: string): boolean {
  const pathParts = pathname.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);
  return (
    pathParts.length === patternParts.length &&
    patternParts.every(
      (part, index) => part.startsWith(":") || part === pathParts[index],
    )
  );
}

/** `"a|b"` is either of them (Multi Engine's two doors, HD17). */
function hasPermission(
  permissions: readonly string[],
  permission: string,
  isSuperuser: boolean,
): boolean {
  return isSuperuser || permission.split("|").some((code) => permissions.includes(code));
}

/**
 * Old addresses whose page now redirects to another one: the guard judges
 * them as the page they open, so the redirect runs instead of the guard
 * sending the reader to the dashboard first (QA295).
 */
const REDIRECTED_ROUTES: Readonly<Record<string, string>> = { ...LABOUR_OLD_ADDRESSES };

/**
 * Whether the current portal feature list owns a dashboard route.
 *
 * Unknown routes are denied instead of becoming an accidental bypass when a
 * new page is added. Profile is account-level rather than a sidebar feature.
 */
export function isRouteAllowed(
  portal: Portal,
  features: readonly string[],
  asked: string,
  permissions: readonly string[] = [],
  isSuperuser = false,
): boolean {
  const pathname = REDIRECTED_ROUTES[asked] ?? asked;
  if (matchesPrefix(pathname, "/profile")) return true;

  // Monitoring is an internal support page, intentionally absent from the
  // customer's six-item Admin sidebar.
  if (matchesPrefix(pathname, "/monitoring")) {
    return (
      portal === "MSE_ADMIN" &&
      hasPermission(permissions, "platform.monitor", isSuperuser) &&
      actionRuleAllows(pathname, permissions, isSuperuser)
    );
  }

  const enabled = new Set(features);
  // A consultant's own page keys (JB210, walk 11-17 F-A3): the page the
  // address names most closely decides - 「/reports」 opening every report
  // address must not open a report of a module not ticked for him.
  if (enabled.has(CONSULTANT_MENU) && !consultantPageOpen(portal, enabled, pathname)) {
    return false;
  }
  const owned = registryFor(portal, enabled).some((navItem) => {
    const parentEnabled = enabled.has(navItem.feature);
    const leaves = navLeaves(navItem.children);
    const hasEnabledChild = leaves.some(
      (childItem) =>
        (childItem.feature !== undefined && enabled.has(childItem.feature)) ||
        (childItem.anyFeatures ?? []).some((key) => enabled.has(key)),
    );
    if (!parentEnabled && !hasEnabledChild) return false;
    const canonical = navItem.href.split("?", 1)[0];
    if (
      navItem.exact
        ? pathname === canonical
        : matchesPrefix(pathname, canonical)
    ) {
      return true;
    }
    if (
      (navItem.routePrefixes ?? []).some((prefix) =>
        matchesPrefix(pathname, prefix),
      )
    ) {
      return parentEnabled;
    }
    return leaves.some(
      (childItem) =>
        childFeatureVisible(childItem, navItem.feature, enabled) &&
        matchesPrefix(pathname, childItem.href.split("?", 1)[0]),
    );
  });

  if (!owned) return false;

  // JB226: 工程照片墙 is open to a consultant under 仪表板 (`CONSULTANT_OPEN_PATHS`).
  if (enabled.has(CONSULTANT_MENU) && CONSULTANT_OPEN_PATHS.includes(pathname)) return true;

  return actionRuleAllows(pathname, permissions, isSuperuser);
}

/**
 * Whether a refused address is refused because the company does not have its
 * module (JB250): the page would open with those modules on. The screen then
 * says 「这个功能你的公司没有开通」 rather than that the account cannot.
 */
export function refusedByCompanyModule(
  portal: Portal,
  features: readonly string[],
  modulesOff: readonly string[] | undefined,
  pathname: string,
  permissions: readonly string[] = [],
  isSuperuser = false,
): boolean {
  if (!modulesOff?.length) return false;
  if (isRouteAllowed(portal, features, pathname, permissions, isSuperuser)) return false;
  return isRouteAllowed(portal, [...features, ...modulesOff], pathname, permissions, isSuperuser);
}

/** Whether the page's own action permission, if it names one, is held. */
function actionRuleAllows(
  pathname: string,
  permissions: readonly string[],
  isSuperuser: boolean,
): boolean {
  const actionRule = PERMISSION_ROUTE_RULES.find((rule) =>
    matchesPattern(pathname, rule.pattern),
  );
  return (
    actionRule === undefined ||
    hasPermission(permissions, actionRule.permission, isSuperuser)
  );
}

/** A driver gets the phone workflow; dispatchers and admins get the console. */
export function isDriverOnlyAccount(
  portal: Portal,
  permissions: readonly string[],
  isSuperuser = false,
): boolean {
  if (portal !== "MSE_SCRAP" || isSuperuser) return false;
  const held = new Set(permissions);
  return (
    held.has("task.view") &&
    held.has("task.submit") &&
    !held.has("task.assign") &&
    !held.has("task.view_all")
  );
}

/** First valid console page, preserving the backend's feature order. */
export function firstAllowedDashboardPath(
  portal: Portal,
  features: readonly string[],
): string {
  const enabled = new Set(features);
  return (
    registryFor(portal, enabled).find((navItem) => enabled.has(navItem.feature))
      ?.href ?? "/profile"
  );
}

/**
 * Drivers use the phone-first task surface rather than the desktop console.
 * Permission checks remain appropriate here because both administrators and
 * drivers receive the same `driver_tasks` feature.
 */
export function landingPathFor(
  can: (code: string) => boolean,
  /**
   * The sign-in's ``is_field_staff``. An office account is never sent to the
   * phone: a project manager on the switch page holds the phone's
   * ``field_position.submit`` without ``project.view_all`` and used to land
   * on 现场人员登录 (JB114 check, 11-06). ``undefined`` (an older server)
   * decides from the permissions alone, as before.
   */
  isFieldStaff?: boolean,
): string {
  if (isFieldStaff !== false && can("field_position.submit") && !can("project.view_all")) {
    return "/field-staff";
  }
  if (
    can("task.view") &&
    can("task.submit") &&
    !can("task.assign") &&
    !can("task.view_all")
  ) {
    return "/driver";
  }
  return "/dashboard";
}

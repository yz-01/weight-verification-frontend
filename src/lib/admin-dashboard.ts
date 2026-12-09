export const ADMIN_DASHBOARD_SECTIONS = [
  "map",
  "platform",
  "business",
  "subscriptions",
  "commission",
  "pending",
  "cwe",
  "notifications",
  "quick-actions",
  "trends",
  "system-status",
  // JB385 (客户 12-09 事项 2): 运营统计.
  "operating",
] as const;

export type AdminDashboardSection = (typeof ADMIN_DASHBOARD_SECTIONS)[number];

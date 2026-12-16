import type { ActivityKind, ActivityRow } from "@/interfaces/contractor-dashboard";

/** The module screen for each kind, and how it opens one record, if it can. */
const ACTIVITY_ROUTES: Record<ActivityKind, { list: string; one?: (id: string) => string }> = {
  MATERIAL_OUTGOING: { list: "/material-outgoing", one: (id) => `/material-outgoing?record=${id}` },
  EQUIPMENT_MOVEMENT: { list: "/site-equipment" },
  // The record itself (JB346 `?record=`): a rain record is not in the 进度记录
  // list any more (JB429), so the list alone would not show it.
  SITE_PROGRESS: { list: "/progress", one: (id) => `/progress?record=${id}` },
  DISPOSAL: { list: "/waste-clearance?kind=disposal", one: (id) => `/waste-clearance?kind=disposal&record=${id}` },
  // JB405 (客户 12-12 事项 8): an order opens in its 环保材料出场申请.
  WASTE_DISPATCH: { list: "/waste-outgoing", one: (id) => `/waste-outgoing?dispatch=${id}` },
  // Not /safety: that route is not in the sidebar any more, so the route
  // guard sent the click straight back to the dashboard.
  SAFETY_INCIDENT: {
    list: "/hazard-rectifications",
    one: (id) => `/hazard-rectifications?incident=${id}`,
  },
  CONSULTANT_APPLICATION: {
    list: "/consultant-applications",
    one: (id) => `/consultant-applications/${id}`,
  },
  FIELD_TASK: { list: "/field-tasks", one: (id) => `/field-tasks?task=${id}` },
};

/**
 * Where a row of the dashboard's 今日现场动态 feed leads: the record itself
 * where its screen can open one, otherwise its module.
 */
export function activityHref(row: Pick<ActivityRow, "kind" | "id">): string {
  const route = ACTIVITY_ROUTES[row.kind];
  return row.id && route.one ? route.one(encodeURIComponent(row.id)) : route.list;
}

export const ACTIVITY_KINDS = Object.keys(ACTIVITY_ROUTES) as ActivityKind[];

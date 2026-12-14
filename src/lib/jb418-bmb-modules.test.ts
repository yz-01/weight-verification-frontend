/**
 * JB418 (客户 12-14b 事项 3, 图4 / 图5):
 *
 *   目前在 MSE Admin 已勾选启用的业务模块，建筑商后台反而没有显示。
 *   请全面检查业务模块配置与建筑商电脑后台、手机端的关联逻辑，确保勾选启用的模块正常显示，
 *   未勾选的模块才隐藏。
 *
 * BMB's 15 ticks as the server sends them to its 公司管理员
 * (`companies/tests/test_jb418_bmb_modules.py` pins the server side): every
 * ticked module has its way into the menu, none of the 18 unticked has one.
 * Where each sits is pinned too, because three are pages under another entry
 * (门岗记录 in 工地门禁, 审批流程 in 文档档案) or lower in the menu (现场人员管理).
 */
import { describe, expect, it } from "vitest";

import { navLeaves, visibleNavigation, type FeatureNavItem } from "@/lib/navigation";

/** `accounts.portal_features.FEATURES_BY_PORTAL[MSE_TRACE]`, in order. */
const TRACE_KEYS = [
  "dashboard", "photo_wall", "projects", "project_categories", "field_tasks", "material_requests", "suppliers",
  "equipment", "recyclers", "material_receipts", "material_outgoing", "site_disposals", "waste_outgoing",
  "waste_dispatches", "recycling_records", "attendance", "payment_proofs", "progress", "schedule", "safety",
  "hazard_rectification", "gate_records", "site_gps", "geofences", "site_access", "emergency_list", "site_workers",
  "documents", "approvals", "consultant_applications", "evidence", "notifications", "material_quantity_report",
  "material_cost_report", "report_center", "users", "field_staff", "roles", "integrations", "company_settings",
  "user_logs", "activity_logs",
];
/** `ALWAYS_ON_FEATURES` of a builder (GPS always on since JB392). */
const ALWAYS_ON = ["dashboard", "notifications", "users", "roles", "company_settings", "user_logs", "activity_logs", "site_gps"];
/** `COMPANY_SWITCH_FOLLOWS`: 安全事故 rides on 整改 / EHS. */
const FOLLOWS: Record<string, string> = { safety: "hazard_rectification" };
/** 图4. */
const BMB = [
  "projects", "field_tasks", "material_requests", "suppliers", "site_disposals", "attendance", "payment_proofs",
  "hazard_rectification", "gate_records", "site_access", "documents", "approvals", "consultant_applications",
  "report_center", "field_staff",
];

function bmb() {
  const on = new Set([...BMB, ...ALWAYS_ON, "safety"]);
  const features = TRACE_KEYS.filter((key) => on.has(key));
  const off = TRACE_KEYS.filter((key) => !on.has(key) && !ALWAYS_ON.includes(key));
  return { features, off };
}

/** Each module the menu opens, with the top entry it is reached from. */
function menuModules(permissions: string[] = [], isSuperuser = true): Map<string, FeatureNavItem> {
  const { features, off } = bmb();
  const found = new Map<string, FeatureNavItem>();
  for (const group of visibleNavigation("MSE_TRACE", features, permissions, isSuperuser, off)) {
    for (const item of group.items) {
      const pages = navLeaves(item.children);
      const keys = pages.length ? pages.map((page) => page.feature ?? item.feature) : [item.feature];
      for (const key of keys) if (!found.has(FOLLOWS[key] ?? key)) found.set(FOLLOWS[key] ?? key, item);
    }
  }
  return found;
}

describe("JB418 BMB's 15 ticked modules", () => {
  it("every ticked module is in the office menu, no unticked one is", () => {
    const { off } = bmb();
    expect(BMB).toHaveLength(15);
    expect(off.filter((key) => !(key in FOLLOWS))).toHaveLength(18);
    const modules = menuModules();
    for (const key of BMB) expect(modules.has(key), key).toBe(true);
    for (const key of off) expect(modules.has(key), key).toBe(false);
  });

  it("MR / 其他申请 is a top entry right after 现场任务 (图5 had none)", () => {
    const operations = visibleNavigation("MSE_TRACE", bmb().features, [], true, bmb().off).find(
      (group) => group.key === "operations",
    );
    const keys = operations?.items.map((item) => item.feature) ?? [];
    expect(keys.indexOf("material_requests")).toBe(keys.indexOf("field_tasks") + 1);
  });

  it("the three that sit under another entry or lower down are where the steps say", () => {
    const modules = menuModules();
    expect(modules.get("gate_records")?.feature).toBe("site_access");
    expect(modules.get("approvals")?.feature).toBe("documents");
    expect(modules.get("field_staff")?.group).toBe("system");
    // 人员进场 stands as its own entry (电子围栏 is not ticked).
    expect(modules.get("attendance")?.feature).toBe("attendance");
  });

  it("现场人员管理 also needs the person's own 「现场人员管理」 permission (角色权限), not only the tick", () => {
    expect(menuModules(["field_staff.manage"], false).has("field_staff")).toBe(true);
    expect(menuModules([], false).has("field_staff")).toBe(false);
  });

  it("unticking one takes only that one out", () => {
    const { features, off } = bmb();
    const without = features.filter((key) => key !== "material_requests");
    const groups = visibleNavigation("MSE_TRACE", without, [], true, [...off, "material_requests"]);
    const keys = groups.flatMap((group) => group.items).flatMap((item) => {
      const pages = navLeaves(item.children);
      return pages.length ? pages.map((page) => page.feature ?? item.feature) : [item.feature];
    });
    expect(keys).not.toContain("material_requests");
    expect(keys).toContain("field_tasks");
    expect(keys).toContain("suppliers");
  });
});

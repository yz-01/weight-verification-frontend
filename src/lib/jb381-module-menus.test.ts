/**
 * JB381 (客户 12-07 事项 34, 图35–图37):
 *
 *   请修复公司级业务模块配置与客户后台菜单的关联。目前环保材料管理、顾问申请、电子围栏／人员进场
 *   已经取消勾选，客户后台仍然显示。
 *   请确保关闭模块后，相关菜单、子菜单及操作入口全部同步关闭。
 *   其他已成功隐藏的模块暂时不需要调整。
 *
 * The cause: a heading showed whenever ANY page under it was on, and each of
 * the three had a page of a module still ticked - 付款凭证 under 环保材料管理,
 * 签名与签核密码 / 待审阅资料包 (on 审批流程's key) under 顾问申请, 人员实时位置
 * (工地人员 GPS) under 电子围栏 / 人员进场.
 *
 * Now a module the company does not have (`modules_off`) keeps no heading;
 * a page of a module still on keeps its way in as an entry of its own.
 */
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { reportSourcesOff } from "@/lib/company-modules";
import { companyMenuNameRows, itemNameKey, menuNameKeys } from "@/lib/menu-names";
import {
  PORTAL_NAVIGATION,
  isRouteAllowed,
  navLeaves,
  visibleNavigation,
  type FeatureNavItem,
} from "@/lib/navigation";

type Portal = "MSE_TRACE" | "MSE_SCRAP";

/** The menus every company keeps (`accounts.portal_features.ALWAYS_ON_FEATURES`). */
const ALWAYS_ON = new Set([
  "dashboard", "notifications", "users", "roles", "company_settings", "user_logs", "activity_logs", "billing_commission",
]);
/** `COMPANY_SWITCH_FOLLOWS`: switched with its module, never alone. */
const FOLLOWS: Record<string, string> = { safety: "hazard_rectification" };
const moduleOf = (key: string) => FOLLOWS[key] ?? key;

function registry(portal: Portal): readonly FeatureNavItem[] {
  return PORTAL_NAVIGATION[portal] as readonly FeatureNavItem[];
}

/** Every key the portal's menu names, pages included. */
function portalKeys(portal: Portal): string[] {
  const keys = new Set<string>();
  for (const item of registry(portal)) {
    keys.add(item.feature);
    for (const page of navLeaves(item.children)) if (page.feature) keys.add(page.feature);
  }
  return [...keys];
}

/** The modules MSE switches for a company of this portal (`company_module_choices`). */
function switchable(portal: Portal): string[] {
  return portalKeys(portal).filter((key) => !ALWAYS_ON.has(key) && !(key in FOLLOWS));
}

interface Page {
  href: string;
  module: string;
}

/** Every page the menu shows: an entry's pages, or the entry itself. */
function menuPages(portal: Portal, features: string[], off: string[] = []): Page[] {
  return visibleNavigation(portal, features, [], true, off)
    .flatMap((group) => group.items)
    .flatMap((item) => {
      const pages = navLeaves(item.children);
      if (!pages.length) return [{ href: item.href, module: moduleOf(item.feature) }];
      return pages.map((page) => ({ href: page.href, module: moduleOf(page.feature ?? item.feature) }));
    });
}

function word(key: string): string {
  let node: unknown = zh;
  for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === "string" ? node : key;
}

const reportOf = (href: string) => {
  const path = href.split("?", 1)[0];
  return path.startsWith("/reports/contractor/") ? path.slice("/reports/contractor/".length) : null;
};

describe("图35: ong co.'s switches", () => {
  const ticked = [
    "field_tasks", "projects", "suppliers", "payment_proofs", "site_disposals", "gate_records", "site_access",
    "site_gps", "documents", "approvals", "report_center", "field_staff",
  ];
  const keys = portalKeys("MSE_TRACE");
  const features = keys.filter((key) => ticked.includes(key) || ALWAYS_ON.has(key));
  const off = keys.filter((key) => !features.includes(key));
  const items = visibleNavigation("MSE_TRACE", features, [], true, off).flatMap((group) => group.items);
  const names = items.map((item) => word(itemNameKey(item)));

  it("环保材料管理、顾问申请、电子围栏／人员进场 are gone from the menu", () => {
    expect(names).not.toContain("环保材料管理");
    expect(names).not.toContain("顾问申请");
    expect(names).not.toContain("电子围栏 / 人员进场");
    for (const key of ["recyclers", "consultant_applications", "geofences"]) {
      expect(items.some((item) => item.feature === key), key).toBe(false);
    }
    // Without the company's modules_off (the old menu) 付款凭证 and 工地人员 GPS
    // still keep their headings; 顾问申请's two 顾问 pages now carry its own key.
    const before = visibleNavigation("MSE_TRACE", features, [], true).flatMap((group) => group.items);
    expect(before.map((item) => item.feature)).toEqual(expect.arrayContaining(["recyclers", "geofences"]));
    expect(before.map((item) => item.feature)).not.toContain("consultant_applications");
  });

  it("the ticked pages under them keep an entry of their own, in the same place", () => {
    expect(names).toEqual([
      "仪表板", "项目", "现场任务", "供应商", "垃圾清运", "付款凭证", "文档档案", "人员实时位置", "工地门禁",
      "沟通记录", "报表中心", "通知中心", "现场人员管理", "用户", "公司设置",
    ]);
    const payment = items.find((item) => item.href === "/payment-proofs");
    expect(payment?.feature).toBe("payment_proofs");
    expect(payment?.children?.map((page) => page.href)).toEqual(["/payment-proofs"]);
    const gps = items.find((item) => item.href === "/site-gps");
    expect(gps?.feature).toBe("site_gps");
    // 审批流程（高级） stays under 文档档案, where it always was.
    const documents = items.find((item) => item.feature === "documents");
    expect(documents?.children?.map((page) => page.href)).toEqual(["/documents", "/approvals"]);
  });

  it("their addresses: the closed modules' refused, the ticked pages' open", () => {
    for (const path of [
      "/recyclers", "/waste-outgoing", "/dispatches", "/weighing",
      "/consultant-dashboard", "/consultant-applications", "/approval-credential", "/package-reviews",
      "/consultant-field-inbox", "/consultant-settings", "/consultant-access",
      "/attendance", "/geofences", "/emergency-list", "/site-workers",
    ]) {
      expect(isRouteAllowed("MSE_TRACE", features, path, [], true), path).toBe(false);
    }
    for (const path of ["/payment-proofs", "/site-gps", "/approvals", "/gate-records", "/site-access"]) {
      expect(isRouteAllowed("MSE_TRACE", features, path, [], true), path).toBe(true);
    }
  });

  it("报表中心 no longer lists the reports of closed modules (顾问申请, 人员进场记录…)", () => {
    const reports = items.find((item) => item.feature === "report_center");
    const hrefs = navLeaves(reports?.children).map((page) => page.href);
    for (const path of [
      "/reports/contractor/consultant", "/reports/contractor/attendance", "/reports/contractor/progress",
      "/reports/contractor/safety", "/reports/contractor/equipment", "/reports/contractor/material_outgoing",
    ]) {
      expect(hrefs, path).not.toContain(path);
    }
    // 垃圾清运 is on: 清运与回收 keeps its 垃圾清运 rows; 文件资料 and 现场任务 are on.
    expect(hrefs).toEqual(
      expect.arrayContaining([
        "/reports/contractor/recycling", "/reports/contractor/documents", "/reports/contractor/field_tasks",
      ]),
    );
  });

  it("the 菜单名称 block lists the menu the company has", () => {
    const rows = companyMenuNameRows("MSE_TRACE", features).map((row) => row.key);
    expect(rows).not.toContain("nav.recyclers");
    expect(rows).not.toContain("nav.consultant_applications");
    expect(rows).not.toContain("nav.geofences");
    expect(rows).toEqual(expect.arrayContaining(["nav.submodule.paymentProofs", "nav.submodule.workforceGps"]));
    const known = new Set(menuNameKeys("MSE_TRACE"));
    for (const key of rows) expect(known.has(key), key).toBe(true);
  });
});

describe("guard: every module switched off alone closes all of its menu, and only its", () => {
  for (const portal of ["MSE_TRACE", "MSE_SCRAP"] as const) {
    const keys = portalKeys(portal);
    const everything = menuPages(portal, keys);

    for (const key of switchable(portal)) {
      it(`${portal}: ${key}`, () => {
        const gone = new Set([key, ...Object.keys(FOLLOWS).filter((follower) => FOLLOWS[follower] === key)]);
        const features = keys.filter((feature) => !gone.has(feature));
        const off = [...gone];
        const items = visibleNavigation(portal, features, [], true, off).flatMap((group) => group.items);

        // No heading of the closed module.
        expect(items.filter((item) => moduleOf(item.feature) === key).map((item) => item.href)).toEqual([]);
        // No page of it, and no report of only it.
        const pages = menuPages(portal, features, off);
        expect(pages.filter((page) => page.module === key)).toEqual([]);
        const closedReports = pages.filter((page) => {
          const report = reportOf(page.href);
          return report !== null && reportSourcesOff(report, gone) !== null;
        });
        expect(closedReports).toEqual([]);
        // Every page of every other module is still in the menu and opens.
        const shown = new Set(pages.map((page) => page.href));
        for (const page of everything) {
          if (page.module === key) continue;
          const report = reportOf(page.href);
          if (report !== null && reportSourcesOff(report, gone) !== null) continue;
          expect(shown.has(page.href), `${page.href} (${page.module})`).toBe(true);
          expect(isRouteAllowed(portal, features, page.href.split("?", 1)[0], [], true), page.href).toBe(true);
        }
        // The closed module's own pages are refused - but two addresses another
        // open module owns on purpose: 现场记录中心 lists 材料管理's deliveries
        // (T-233, `/archive-queue` is 材料管理's too), and the two material
        // reports sit under 报表中心's old `/reports` address (they read 材料进场's
        // records, which 材料进场 itself shows anyway).
        const sharedOnPurpose = new Set(["/archive-queue", "/reports/material-quantity", "/reports/material-cost"]);
        for (const page of everything) {
          if (page.module !== key || sharedOnPurpose.has(page.href)) continue;
          expect(isRouteAllowed(portal, features, page.href.split("?", 1)[0], [], true), page.href).toBe(false);
        }
        // One entry per place: nothing listed twice.
        const places = items.map((item) => `${item.feature} ${item.href}`);
        expect(new Set(places).size).toBe(places.length);
        // Every entry has a name in every language.
        for (const item of items) {
          const nameKey = itemNameKey(item);
          for (const messages of [zh, zhTW, en, ms]) {
            let node: unknown = messages;
            for (const part of nameKey.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
            expect(typeof node, `${nameKey}`).toBe("string");
          }
        }
      });
    }
  }
});

describe("what does not change", () => {
  it("a role without a heading's key still sees its pages under it (not a company switch)", () => {
    // 材料出场 alone, without 材料进场's permission: under 材料管理, as before.
    const items = visibleNavigation("MSE_TRACE", ["dashboard", "material_outgoing"], [], true, []).flatMap(
      (group) => group.items,
    );
    const materials = items.find((item) => item.feature === "material_receipts");
    expect(materials?.children?.map((page) => page.href)).toEqual(["/material-outgoing"]);
  });

  it("a package ticking 「安全事故」 keeps 整改 / EHS's heading (one module, two keys)", () => {
    const items = visibleNavigation("MSE_TRACE", ["dashboard", "safety"], [], true, ["hazard_rectification"]).flatMap(
      (group) => group.items,
    );
    const ehs = items.find((item) => item.feature === "hazard_rectification");
    expect(ehs?.children?.map((page) => page.href)).toEqual(["/hazard-rectifications", "/permits"]);
  });

  it("a consultant's menu is his project's ticks: no company switch reads it", () => {
    const features = ["dashboard", "approvals", "consultant_applications", "consultant_menu"];
    const withOff = visibleNavigation("MSE_TRACE", features, ["approval.view", "approval.review"], false, ["recyclers"]);
    const without = visibleNavigation("MSE_TRACE", features, ["approval.view", "approval.review"], false);
    expect(withOff).toEqual(without);
    const pages = without.flatMap((group) => group.items).flatMap((item) => navLeaves(item.children));
    // 签名与签核密码 and 待审阅资料包 still open on `approvals` for him.
    expect(pages.map((page) => page.href)).toEqual(
      expect.arrayContaining(["/approval-credential", "/package-reviews"]),
    );
  });

  it("the four the client says hide correctly still hide (分类管理, 杂费报销, Multi Engine, 现场记录中心)", () => {
    const keys = portalKeys("MSE_TRACE");
    const features = keys.filter((key) => key !== "project_categories");
    const hrefs = visibleNavigation("MSE_TRACE", features, [], true, ["project_categories"])
      .flatMap((group) => group.items)
      .map((item) => item.href);
    for (const path of ["/category-management", "/sundry-claims", "/evidence-packages", "/archive-queue"]) {
      expect(hrefs, path).not.toContain(path);
    }
  });
});

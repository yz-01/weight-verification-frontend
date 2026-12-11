/**
 * JB405 (客户 12-12 事项 8):
 *
 * > 请取消「废料订单」栏目及相关名称。
 * > 之前我们已经将该业务调整为「废料处理」，废料订单与环保材料处理属于同一业务流程，无需重复设置。
 * > 请统一归入现有「废料处理」流程，相关通知、页面跳转、业务记录及报表同步调整，保留原有业务资料及数据关联。
 *
 * Lucas 12-12: the builder's 「环保材料管理 → 废料订单」 goes; the order is seen in
 * its 「环保材料出场申请」 (回收订单详情); notices, links and reports on the builder's
 * side stop saying 废料订单; the recycler's 废料订单 does not change; nothing is
 * deleted.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { activityHref } from "@/lib/activity-href";
import { builderOrderHref } from "@/lib/builder-order-href";
import { cardHref } from "@/lib/headquarters-links";
import menuNameKeys from "@/lib/menu-name-keys.json";
import { menuNameKeys as derivedMenuNameKeys } from "@/lib/menu-names";
import { isRouteAllowed, navLeaves, visibleNavigation } from "@/lib/navigation";
import { officeNotificationHref } from "@/lib/office-notification";
import { permissionGroupLabel, permissionLabel } from "@/lib/permission-labels";
import { dispatchListHref } from "@/lib/waste-clearance-figures";

const read = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

const BUILDER = [
  "dashboard",
  "recyclers",
  "waste_outgoing",
  "waste_dispatches",
  "payment_proofs",
  "recycling_records",
  "report_center",
];

function builderPages() {
  return visibleNavigation("MSE_TRACE", BUILDER, [], true).flatMap((group) =>
    group.items.flatMap((item) => [item, ...navLeaves(item.children)]),
  );
}

describe("第一句: no 「废料订单」 menu for a builder", () => {
  it("环保材料管理 has no 废料订单 page; 环保材料出场申请 is there", () => {
    const hrefs = builderPages().map((page) => page.href.split("?", 1)[0]);
    expect(hrefs).toContain("/waste-outgoing");
    expect(hrefs).not.toContain("/dispatches");
  });

  it("the only menu entry left with the key is 报表中心's 回收订单 report", () => {
    const named = builderPages().filter((page) => page.labelKey === "nav.submodule.wasteDispatches");
    expect(named.map((page) => page.href)).toEqual(["/reports/contractor/recycling"]);
    expect(zh.nav.submodule.wasteDispatches).toBe("回收订单");
  });

  it("the old address is still a route, so an old link or notice opens", () => {
    expect(isRouteAllowed("MSE_TRACE", BUILDER, "/dispatches")).toBe(true);
  });

  it("the recycler's 废料订单 menu is unchanged", () => {
    const recycler = visibleNavigation("MSE_SCRAP", ["dashboard", "waste_orders"], [], true).flatMap((group) =>
      group.items.flatMap((item) => [item, ...navLeaves(item.children)]),
    );
    const orders = recycler.find((page) => page.href === "/waste-orders");
    expect(orders?.labelKey).toMatch(/(^|\.)waste_orders$/);
    expect(zh.nav.waste_orders).toBe("废料订单");
    expect(zhTW.nav.waste_orders).toBe("廢料訂單");
  });

  it("the menu-name list follows the menu (the server holds the same list)", () => {
    expect(menuNameKeys.MSE_TRACE).toEqual(derivedMenuNameKeys("MSE_TRACE"));
    const keys = menuNameKeys.MSE_TRACE;
    expect(keys.indexOf("nav.submodule.wasteDispatches")).toBe(
      keys.indexOf("nav.submodule.equipmentRentalReport") + 1,
    );
  });
});

describe("页面跳转: old links open the order's 环保材料出场申请", () => {
  it("/dispatches and /dispatches/<id> forward a builder; the recycler keeps them", () => {
    const list = read("app/(dashboard)/dispatches/page.tsx");
    expect(list).toContain('user.portal === "MSE_TRACE" ? <BuilderOrderRedirect /> : <Dispatches />');
    for (const page of ["app/(dashboard)/dispatches/[id]/page.tsx", "app/(dashboard)/@modal/(.)dispatches/[id]/page.tsx"]) {
      expect(read(page)).toContain("<OrderAddressRoute");
    }
    const route = read("components/dispatches/builder-order-redirect.tsx");
    expect(route).toContain('if (user.portal === "MSE_TRACE") return <BuilderOrderRedirect id={id}');
    expect(route).toContain("return <ViewDispatch id={id} presentation={presentation} />;");
  });

  it("an order opens as ?dispatch=<id>; the list keeps the project it named", () => {
    expect(builderOrderHref("d 1")).toBe("/waste-outgoing?dispatch=d%201");
    expect(builderOrderHref(null, new URLSearchParams("counted=1&project=p1"))).toBe("/waste-outgoing?project=p1");
    expect(builderOrderHref()).toBe("/waste-outgoing");
    expect(dispatchListHref(new URLSearchParams("kind=dispatch&project=p1"))).toBe("/waste-outgoing?project=p1");
  });

  it("相关通知: a bell or tray click on an order notice opens 环保材料出场申请", () => {
    expect(officeNotificationHref({ href: "/waste-outgoing?dispatch=x1&project=p1" })).toBe(
      "/waste-outgoing?dispatch=x1&project=p1",
    );
  });

  it("the dashboard, head-office card, project page and activity feed link there", () => {
    expect(cardHref("waste_dispatches", { project: "p1", date: "2026-12-12" })).toBe("/waste-outgoing?project=p1");
    expect(activityHref({ kind: "WASTE_DISPATCH", id: "d1" })).toBe("/waste-outgoing?dispatch=d1");
    expect(read("components/dashboard/dashboard.tsx")).toContain('href: "/waste-outgoing",');
    expect(read("components/projects/view-project.tsx")).toContain(
      '["waste_dispatches", statistics.data.totals.waste_dispatches, Truck, "/waste-outgoing"]',
    );
    expect(read("components/dashboard/headquarters-figures.tsx")).toContain('?? "/waste-outgoing"');
  });

  it("the 环保材料出场申请 page opens a linked order, its old orders and the order's own window", () => {
    const page = read("components/contractor-ops/waste-outgoing-workspace.tsx");
    expect(page).toContain("useLinkedRecyclingOrder(setViewingId)");
    expect(page).toContain("<OldRecyclingOrders onOpen={setOrderId} />");
    expect(page).toContain("<RecyclingOrderWindow id={orderId}");
    // 回收订单详情 → 【查看回收订单】: 结算, 付款, 扣杂, PDF, export of the order.
    expect(page).toContain('{jb405("openOrder")}');
    expect(page).toContain("<RecyclingOrderWindow id={record.dispatch}");
    const parts = read("components/contractor-ops/jb405-recycling-orders.tsx");
    expect(parts).toContain('<ViewDispatch id={id} presentation="dialog" onClose={onClose} />');
    expect(parts).toContain('getDispatches({ legacy: "1", page_size: 1 })');
    // An order from an application opens the application; any other the order.
    expect(parts).toContain("if (order?.source_record_id) openRecord(order.source_record_id);");
    expect(parts).toContain("else setOrderId(linkedId);");
  });

  it("the order window goes back to 环保材料出场申请 for a builder, 废料订单 for a recycler", () => {
    const view = read("components/dispatches/view-dispatch.tsx");
    expect(view).toContain('isRecycler ? "/waste-orders" : isBuilder ? "/waste-outgoing" : "/dispatches"');
    expect(view).toContain('t("nav.submodule.wasteOutgoing")');
  });
});

describe("名称: 回收订单 wherever a builder reads it", () => {
  const BUILDER_KEYS = [
    "archiveQueue.kind.WASTE_DISPATCH",
    "dashboard.tile.dispatches",
    "headquarters.figures.wasteDispatches",
    "headquarters.figures.todayRecordsHelp",
    "headquarters.recordKind.WASTE_DISPATCH",
    "nav.submodule.wasteDispatches",
    "nav.waste_dispatches",
    "projects.statistics.metric.waste_dispatches",
    "reports.dispatches.title",
    "reports.what.dispatches",
    "wasteClearance.countDispatches",
    "wasteClearance.tab.dispatch",
    "wasteClearance.kind.dispatch",
    "wasteClearance.totals.dispatches",
    "jb347.auditField.dispatch_no",
  ];
  const OLD = { zh: /废料订单/, "zh-TW": /廢料訂單/, en: /waste order|waste dispatch/i, ms: /pesanan sisa|penghantaran sisa/i };
  const value = (messages: object, key: string) =>
    key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], messages) as string;

  for (const [locale, messages] of [["zh", zh], ["zh-TW", zhTW], ["en", en], ["ms", ms]] as const) {
    it(`no 废料订单 in the builder's words (${locale})`, () => {
      for (const key of BUILDER_KEYS) {
        const text = value(messages, key);
        expect(typeof text, key).toBe("string");
        expect(text, key).not.toMatch(OLD[locale]);
      }
      expect(JSON.stringify(messages.jb405)).not.toMatch(OLD[locale]);
    });
  }

  it("回收订单, as 环保材料出场申请 already calls it", () => {
    expect(zh.wasteOutgoing.tracking.title).toBe("回收订单详情");
    expect(zh.archiveQueue.kind.WASTE_DISPATCH).toBe("回收订单");
    expect(zh.wasteClearance.totals.dispatches).toBe("回收订单：{records} 笔 · {trips} 车次 · 过磅 {weight} kg");
    expect(en.archiveQueue.kind.WASTE_DISPATCH).toBe("Recycling order");
  });

  it("the recycler's own words stay (its menu, its tile, its PDF heading)", () => {
    expect(zh.dashboard.tile.wasteOrders).toBe("待处理废料订单");
    expect(zh.partnerships.request.description).toContain("废料订单");
    // A recycler's printed order is headed WASTE_ORDER (record_pdfs.record_label_kind).
    expect(zh.archiveQueue.kind.WASTE_ORDER).toBe("废料订单");
    expect(en.archiveQueue.kind.WASTE_ORDER).toBe("Waste order");
  });

  it("the role editor and 高级审批 say 回收订单 to a builder, 废料订单 to a recycler", () => {
    const t = createTranslator({ locale: "zh", messages: zh }) as unknown as Parameters<typeof permissionLabel>[1];
    expect(permissionGroupLabel("dispatch", undefined, t, "MSE_TRACE")).toBe("回收订单");
    expect(permissionGroupLabel("dispatch", undefined, t, "MSE_SCRAP")).toBe("废料订单");
    expect(permissionGroupLabel("dispatch", undefined, t)).toBe("废料订单");
    expect(permissionLabel({ code: "dispatch.view", label: "" }, t, "MSE_TRACE")).toBe("查看回收订单");
    expect(permissionLabel({ code: "dispatch.view", label: "" }, t, "MSE_SCRAP")).toBe("查看废料订单");
    // Other groups read as before on either side.
    expect(permissionGroupLabel("safety", undefined, t, "MSE_TRACE")).toBe(zh.permissions.group.safety);
    const approvals = read("components/document-workflow/approvals.tsx");
    expect(approvals).toContain("const own = `jb405.approvalResource.${type}`;");
    expect(approvals).toContain('if (portal === "MSE_TRACE" && t.has(own)) return t(own);');
    expect(zh.jb405.approvalResource.dispatch).toBe("回收订单");
    expect(zh.approvals.resource.dispatch).toBe("废料订单");
  });

  it("every new word is in all four files, and says 你 not 您", () => {
    const shape = (node: unknown): unknown =>
      node && typeof node === "object"
        ? Object.fromEntries(Object.entries(node).map(([key, child]) => [key, shape(child)]))
        : typeof node;
    for (const messages of [zhTW, en, ms]) expect(shape(messages.jb405)).toEqual(shape(zh.jb405));
    for (const messages of [zh, zhTW]) expect(JSON.stringify(messages.jb405)).not.toContain("您");
  });
});

describe("保留原有业务资料及数据关联", () => {
  it("the order's own window is kept, and the 废料订单 list is the recycler's only", () => {
    expect(read("components/dispatches/view-dispatch.tsx")).toContain("export function ViewDispatch");
    expect(read("components/dispatches/dispatches.tsx")).toContain("export function Dispatches");
  });
});

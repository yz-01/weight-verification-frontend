/**
 * JB406 (客户 12-12 事项11):
 *
 *   目前 msetrace Admin 的【业务模块配置】中，以下模块无法独立配置：MR／其他申请、材料进场、
 *   材料出场、设备管理、工程进度。请完善以上模块的独立配置功能，确保每家公司可以分别开启或关闭
 *   这些模块，电脑后台、手机端及相关报表同步适配。
 *
 * The server refuses or empties every door of a module the company does not
 * have (`company_module_switched_off`); the screen leaves out what belongs to
 * it: 类别管理's 「申请类型」, the 关联 MR picker and panel on every form and
 * record page (phone and office), the project dashboard's figures and
 * 施工计划 block, 检验到期's rows, and the two sign-in-free links say
 * 「这个功能没有开通」.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { driverLinkEnding } from "@/components/equipment-hours/driver-clock-link";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import {
  figureModuleOff,
  inspectionTargetsOff,
  OVERVIEW_FIGURE_MODULES,
} from "@/lib/company-modules";

const source = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("JB406 dashboard figures follow the company's modules", () => {
  it("names the server's figures by module (OVERVIEW_TODAY_MODULES)", () => {
    expect(OVERVIEW_FIGURE_MODULES).toMatchObject({
      progress_records: "progress",
      equipment_entries: "equipment",
      equipment_exits: "equipment",
      equipment_expiring: "equipment",
      material_returns: "material_receipts",
      material_pending_acceptance: "material_receipts",
      material_receipts: "material_receipts",
    });
  });

  it("hides a figure only when its own module is off", () => {
    const off = new Set(["equipment"]);
    expect(figureModuleOff("equipment_entries", off)).toBe(true);
    expect(figureModuleOff("progress_records", off)).toBe(false);
    expect(figureModuleOff("geofence_failures", off)).toBe(false);
    expect(figureModuleOff("equipment_entries", new Set())).toBe(false);
  });

  it("wraps each module figure, the 今日材料到场 card and 施工计划 on the project dashboard", () => {
    const page = source("components/dashboard/contractor-dashboard.tsx");
    for (const figure of [
      "progress_records",
      "material_returns",
      "equipment_entries",
      "equipment_exits",
      "material_pending_acceptance",
      "equipment_expiring",
    ]) {
      expect(page).toContain(`{shows("${figure}") && (`);
    }
    expect(page).toContain('{!modulesOff.has("schedule") && (');
    expect(source("components/dashboard/dashboard-cards.tsx")).toContain(
      "value: receiptsOff ? undefined : today?.material_receipts",
    );
  });

  it("leaves 检验到期's machines with 设备管理 off and materials with 材料进场 off", () => {
    expect([...inspectionTargetsOff(new Set(["equipment"]))]).toEqual(["EQUIPMENT"]);
    expect([...inspectionTargetsOff(new Set(["material_receipts"]))]).toEqual(["MATERIAL"]);
    expect(inspectionTargetsOff(new Set(["progress"])).size).toBe(0);
    const panel = source("components/dashboard/inspection-expiry.tsx");
    expect(panel).toContain("filter((row) => !targetsOff.has(row.target))");
  });
});

describe("JB406 MR／其他申请 off: no picker, no panel, no 申请类型", () => {
  it("the picker and the record panel render nothing with the module off", () => {
    const links = source("components/material-requests/request-links.tsx");
    expect(links).toContain("return useRequestsOff() ? null : <LinkPicker {...props} />;");
    expect(links).toContain("return useRequestsOff() ? null : <RecordLinksPanel {...props} />;");
    expect(links).toContain('export const REQUESTS_MODULE = "material_requests";');
  });

  it.each([
    ["components/field-staff/field-records-panel.tsx", "material_requests: !requestsOff && linkedRequests.length"],
    ["components/contractor-ops/operations-workspaces.tsx", "material_requests: !requestsOff && linkedRequests.length"],
    ["components/contractor-ops/material-issue.tsx", "material_requests: !requestsOff && linkedRequests.length"],
    ["components/receipts/archived-correction-dialog.tsx", "requests: requestsOff ? undefined : value"],
  ])("%s hides its 关联 MR field and sends no ticks", (path, sends) => {
    const form = source(path);
    expect(form).toContain("useRequestsOff()");
    expect(form).toContain("{!requestsOff && (");
    expect(form).toContain(sends);
  });

  it("类别管理 offers 「申请类型」 only with the module on", () => {
    expect(source("components/contractor-ops/category-management.tsx")).toContain(
      '!companyModulesOff(user).has("material_requests") && (can("material_request.config") || can("category.manage"))',
    );
  });
});

describe("JB406 sign-in-free links of a switched-off module", () => {
  it("the 设备司机打卡 link ends with 「这个功能没有开通」", () => {
    expect(driverLinkEnding("company_module_switched_off")).toBe("moduleOff");
    expect(driverLinkEnding("driver_link_closed")).toBe("closed");
  });

  it("the supplier's 送货单 link says so too", () => {
    expect(source("components/delivery-notes/public-delivery-note.tsx")).toContain(
      'query.error.code === "company_module_switched_off"',
    );
  });

  it("says it in four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const words = (messages as unknown as { jb406: { linkOff: { title: string; body: string } } }).jb406.linkOff;
      expect(words.title).toBeTruthy();
      expect(words.body).toBeTruthy();
    }
    expect((zh as unknown as { jb406: { linkOff: { title: string } } }).jb406.linkOff.title).toBe("这个功能没有开通");
  });
});

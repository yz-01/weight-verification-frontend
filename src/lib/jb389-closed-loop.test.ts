/**
 * JB389 (客户 12-09 事项6): 「请全面检查并修复手机端与后台之间，以及各模块之间的功能关联、
 * 数据同步、审批流程、状态更新和通知，确保整个系统的业务流程一致，并形成完整闭环。」
 *
 * The server walks every phone kind round its loop (`contractor_ops.tests.
 * test_jb389_closed_loop`). These pin the screen's half of what it found:
 * 杂费报销 is a page of 类别管理, so its phone tile, its office page and its
 * report all go with that one switch.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { REPORT_SOURCE_MODULES, reportSourcesOff } from "@/lib/company-modules";

const source = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("杂费报销 follows 类别管理 (JB389)", () => {
  it("the 杂费报销 report says its module is not open when 类别管理 is off", () => {
    expect(REPORT_SOURCE_MODULES.sundry_claims).toEqual(["project_categories"]);
    expect(reportSourcesOff("sundry_claims", new Set(["project_categories"]))).toEqual(["project_categories"]);
    expect(reportSourcesOff("sundry_claims", new Set(["field_tasks"]))).toBeNull();
  });

  it("the office page is 类别管理's and the phone tile reads the permission the server withholds with it", () => {
    expect(source("lib/navigation.ts")).toMatch(
      /entry\("project_categories", "submodule\.sundryClaims", "\/sundry-claims"[\s\S]{0,80}requiredPermission: "sundry_claim\.view"/,
    );
    expect(source("components/field-staff/field-records-panel.tsx")).toContain(
      '{ key: "sundry", permission: "sundry_claim.submit"',
    );
  });
});

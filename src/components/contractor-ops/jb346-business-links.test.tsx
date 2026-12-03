/**
 * JB346 (客户 12-03 事项 24): 「目前先完成所有模块的业务关联验收，确保数据准确、双向追溯
 * 及业务闭环。」 - the screen side of the site / safety / documents links (P8b).
 *
 * The runner has no DOM: the links are read from the source, the opener's
 * rule is called as it is.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { officeNotificationHref } from "@/lib/office-notification";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const src = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("JB346 two-way links on screen", () => {
  it("a movement opens its machine's record (设备进退场 → 设备档案)", () => {
    const lists = src("components/contractor-ops/office-module-lists.tsx");
    const dialog = lists.slice(lists.indexOf("function MovementRecordDialog("), lists.indexOf("export function EquipmentMovementInPlace"));
    expect(dialog).toContain("onOpenMachine?: (machineId: string) => void");
    expect(dialog).toContain('tRoot("jb346.openMachine")');
    expect(dialog).toContain("onOpenMachine(shownMovement.equipment)");
    // 设备进退场's own list passes it: the machine window replaces the movement's.
    expect(lists).toMatch(/onOpenMachine=\{async \(machineId\) => \{\s*const machine = await getSiteEquipmentItem\(machineId\);\s*closeMovement\(\);\s*setViewingMachine\(machine\);/);
  });

  it("a progress record names the plan activities that used it, each a link to it", () => {
    const lists = src("components/contractor-ops/office-module-lists.tsx");
    const dialog = lists.slice(lists.indexOf("export function ProgressRecordDialog("));
    expect(dialog).toContain('tRoot("jb346.scheduleTasks")');
    expect(dialog).toContain(
      "href={`/schedule?project=${shown.project}&plan=${task.plan_id}&revision=${task.revision_id}&task=${task.id}`}",
    );
  });

  it("施工计划 opens the activity a link names (plan, revision, its 关联记录 window)", () => {
    const workspace = src("components/schedule-planning/schedule-planning-workspace.tsx");
    expect(workspace).toContain('useUrlSelection("plan")');
    expect(workspace).toContain('useUrlSelection("revision")');
    expect(workspace).toContain('useUrlSelection("task")');
    expect(workspace).toContain("plans.data?.results.find((row) => row.id === urlPlan)");
    expect(workspace).toContain("(linkedTask ?? urlTaskRow) && (");
    expect(workspace).toContain("setUrlTask(null);");
  });

  it("文件档案: a linked whole record opens in its own window, not only as a PDF", () => {
    const documents = src("components/document-workflow/documents.tsx");
    const body = documents.slice(documents.indexOf("export function DocumentDetailBody("));
    expect(body).toContain("const linkOpener = useRecordOpener();");
    expect(body).toContain("{linkOpener.sheet}");
    expect(body).toContain("linkOpener.open(link.kind, link.record_id, {");
    // A consultant's 文件档案 only reads and downloads (JB210 Q6 = A).
    expect(body).toContain('const opensRecords = user?.account_type !== "CONSULTANT";');
  });

  it("a message about a machine or its movement opens it, not the notice window", () => {
    expect(officeNotificationHref({ record_kind: "EQUIPMENT_MOVEMENT", record_id: "m1" })).toBe(
      "/site-equipment?movement=m1",
    );
    expect(officeNotificationHref({}, { kind: "SITE_EQUIPMENT", id: "e1" })).toBe(
      "/site-equipment?view=register&machine=e1",
    );
    // Kinds with a page keep it; an href still wins.
    expect(officeNotificationHref({ record_kind: "HAZARD", record_id: "h1" })).toBe(
      "/hazard-rectifications?incident=h1",
    );
    expect(
      officeNotificationHref({ href: "/site-equipment?movement=m2&project=p", record_kind: "EQUIPMENT_MOVEMENT", record_id: "m2" }),
    ).toBe("/site-equipment?movement=m2&project=p");
  });
});

describe("JB346 one reading of a status everywhere", () => {
  it("the consultant dashboard paints a status as the application list does", () => {
    const dashboard = src("components/consultant-workflow/consultant-dashboard.tsx");
    expect(dashboard).toContain('import { tones } from "@/components/consultant-workflow/applications-list";');
    expect(dashboard).not.toContain('["APPROVED", "APPROVED_WITH_REMEDIAL", "REMEDIAL_ACCEPTED", "ARCHIVED"]');
    const list = src("components/consultant-workflow/applications-list.tsx");
    expect(list).toContain("export const tones: Record<");
    expect(list).toMatch(/APPROVED_WITH_REMEDIAL: "warning"/);
  });

  it("环保材料出场's settlement state is in words, never its code", () => {
    const page = src("components/contractor-ops/waste-outgoing-workspace.tsx");
    expect(page).not.toContain("<dd className=\"font-medium\">{data.settlement.state}</dd>");
    expect(page).toContain("tRoot(`settlements.state.${data.settlement.state}`)");
    for (const messages of [zh, zhTW, en, ms]) {
      for (const state of ["DRAFT", "ISSUED", "LOCKED"]) {
        expect((messages.settlements.state as Record<string, string>)[state]).toBeTruthy();
      }
    }
  });
});

describe("JB346 words", () => {
  it("every new word is in the four languages, and the server's new refusal is translated", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb346.openMachine).toBeTruthy();
      expect(messages.jb346.scheduleTasks).toBeTruthy();
      expect((messages.errors.api as Record<string, string>).remedial_not_open).toBeTruthy();
    }
    expect(zh.jb346.openMachine).toBe("打开设备档案");
    expect(zh.errors.api.remedial_not_open).not.toContain("您");
  });
});

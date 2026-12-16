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

  it("a progress record names the plan activities and 日报告 that used it, each opened over it", () => {
    const lists = src("components/contractor-ops/office-module-lists.tsx");
    const dialog = lists.slice(lists.indexOf("export function ProgressRecordDialog("), lists.indexOf("async function getProgressRecord"));
    expect(dialog).toContain('tRoot("jb346.scheduleTasks")');
    expect(dialog).toContain("onClick={() => setOpenedTask(task)}");
    expect(dialog).toContain("<LinkedRecordsDialog");
    expect(dialog).toContain("onClick={() => setOpenedReport(report.id)}");
    expect(dialog).toContain("<DailyReportBook key={openedReport} report={openedReport}");
    // Lucas 10-30 「不要跳转页面」: the shared window never leaves the page.
    expect(dialog).not.toMatch(/<Link/);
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
    // One settlement per lorry (客户 12-17 事项 9): each row of the list is read the same way.
    expect(page).not.toMatch(/<dd className="font-medium">\{(data\.)?settlement\.state\}<\/dd>/);
    expect(page).toContain("tRoot(`settlements.state.${settlement.state}`)");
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

describe("JB346 follow-up (coordinator for Lucas 12-04)", () => {
  it("施工准证: 【撤回申请】 on a returned permit, 已撤回 and 已过期 everywhere its status shows", () => {
    const parts = src("components/permits/permit-parts.tsx");
    expect(parts).toContain("function WithdrawPanel({ permit }: { permit: Permit })");
    expect(parts).toContain("{permit.can_withdraw && <WithdrawPanel permit={permit} />}");
    // The reason is required on the button and marked on its field.
    expect(parts).toContain('<FieldWrapper label={tRoot("jb346.withdrawReason")} required>');
    expect(parts).toContain("<PermitStatusBadge status={shownPermitStatus(permit)} />");
    expect(src("components/permits/permits-office.tsx")).toContain("<PermitStatusBadge status={shownPermitStatus(row.original)} />");
    expect(src("components/permits/field-permits.tsx")).toContain("<PermitStatusBadge status={shownPermitStatus(permit)} />");
    expect(src("services/permit.service.ts")).toContain("`${BASE}/${id}/withdraw_permit/`");
    expect(src("interfaces/permit.ts")).toContain('"RECTIFICATION_SUBMITTED", "RETURNED", "VERIFIED", "WITHDRAWN"');
    for (const messages of [zh, zhTW, en, ms]) {
      const status = messages.permits.status as Record<string, string>;
      expect(status.WITHDRAWN).toBeTruthy();
      expect(status.EXPIRED).toBeTruthy();
      const api = messages.errors.api as Record<string, string>;
      expect(api.permit_withdraw_not_allowed).toContain("{incident_no}");
      expect(api.permit_withdraw_reason_required).toBeTruthy();
      expect(api.equipment_hours_month_confirmed).toContain("{month}");
      const operations = messages.audit.operation as Record<string, string>;
      expect(operations.permit_withdrawn).toBeTruthy();
      expect(operations.equipment_rental_terms_ended_on_exit).toBeTruthy();
    }
    expect(zh.permits.status.EXPIRED).toBe("已过期");
    expect((zh.permits.status as Record<string, string>).WITHDRAWN).toBe("已撤回");
  });

  it("a hazard's final state is one word on the phone, the office list and the report", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const done = messages.taskFlow.stage.DONE;
      expect(messages.safetyRectification.status.VERIFIED).toBe(done);
      expect(messages.safetyRectification.status.RESOLVED).toBe(done);
    }
    expect(zh.safetyRectification.status.VERIFIED).toBe("已完成");
  });

  it("设备工时 ↔ 设备档案, 人工结算单 line → its 出勤, 日报告 ↔ 进度记录, /progress?record=", () => {
    const hours = src("components/equipment-hours/equipment-operator-hours.tsx");
    expect(hours).toContain("href={`/site-equipment?view=register&machine=${day.equipment}&project=${day.project}`}");
    const lists = src("components/contractor-ops/office-module-lists.tsx");
    expect(lists).toContain("href={`/equipment-operator-hours?project=${machine.project}&equipment=${machine.id}`}");
    const statements = src("components/labour/labour-statements.tsx");
    expect(statements).toContain("attendanceOf={{ project: data.project, month: data.month }}");
    expect(statements).toContain("&view=day&person=${encodeURIComponent(line.person_key)}");
    expect(src("components/labour/labour-costs.tsx")).toContain('useState(address?.get("person") || ALL)');
    const reports = src("components/progress/daily-reports.tsx");
    expect(reports).toContain('<InPlaceRecord kind="PROGRESS" id={entry.id} onClose={() => setRecordOpen(false)} />');
    const page = src("components/progress/progress-page.tsx");
    expect(page).toContain('const [recordId, setRecordId] = useUrlSelection("record");');
    expect(page).toContain('<InPlaceRecord kind="PROGRESS" id={recordId} onClose={() => setRecordId(null)} />');
  });

  it("every record window shows the consultant applications and the 文件档案 documents that hold it", () => {
    const shell = src("components/shared/record-detail-shell.tsx");
    expect(shell).toContain("<RecordConsultantApprovals kind={closure.kind} recordId={closure.recordId} />");
    expect(shell).toContain("<RecordFiledDocuments kind={closure.kind} recordId={closure.recordId} />");
    expect(src("services/consultant-workflow.service.ts")).toContain('"/api/consultant-applications/record_approvals/"');
    expect(src("services/document-workflow.service.ts")).toContain('"/api/documents/filed_in/"');
    const approvals = src("components/shared/record-consultant-approvals.tsx");
    // JB383: also nothing (and no read) when the company has no 顾问申请.
    expect(approvals).toContain("if (consultantOff || !rows.length) return null;");
    for (const messages of [zh, zhTW, en, ms]) {
      for (const key of ["withdraw", "withdrawHelp", "withdrawReason", "withdrawnNotice", "withdrawnToast", "openHours", "openAttendance", "openRecord", "dailyReports", "filedIn"]) {
        expect((messages.jb346 as Record<string, string>)[key]).toBeTruthy();
      }
    }
  });
});

describe("JB346: 项目现场费用总览 人工费用 【查看明细】 adds up to the card (from P8a)", () => {
  it("opens the counted days of the card's dates, with a line saying so and a way to every statement", async () => {
    const { siteCostReportHref } = await import("@/services/site-cost-overview.service");
    const href = siteCostReportHref("labour", { project: "p1", date_from: "2026-10-05", date_to: "2026-10-20" });
    const params = new URL(href, "http://x").searchParams;
    expect(params.get("tab")).toBe("statements");
    expect(params.get("counted")).toBe("1");
    expect(params.get("date_from")).toBe("2026-10-05");
    expect(params.get("date_to")).toBe("2026-10-20");
    expect(params.get("state")).toBeNull();
    const page = src("components/site-workers/site-workers.tsx");
    expect(page).toContain('searchParams.get("counted") === "1"');
    expect(page).toContain('onShowAll={() => go("statements")}');
    const block = src("components/labour/counted-labour-days.tsx");
    expect(block).toContain("getCountedLabourDays({ project, date_from: dateFrom, date_to: dateTo })");
    expect(src("services/labour.service.ts")).toContain("`${BASE}counted_days/`");
    for (const messages of [zh, zhTW, en, ms]) {
      const words = messages.jb346 as Record<string, string>;
      expect(words.countedExplain).toContain("{total}");
      expect(words.countedShowAll).toBeTruthy();
    }
  });
});

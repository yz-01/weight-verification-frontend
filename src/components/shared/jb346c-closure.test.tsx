/**
 * JB346c follow-up (客户 12-03 事项 24 「数据准确、双向追溯及业务闭环」;
 * coordinator decisions 1-5): the screens for the new ways out of dead ends,
 * and the back links. The server enforces each rule; these pin what the
 * screens offer and say.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";
import { strandedApplication } from "@/components/consultant-workflow/stranded-consultant";
import { auditRecordHref } from "@/lib/audit-labels";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8");

const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;

describe("JB346c closure screens", () => {
  it("every new word is in all four languages, and the UI says 你 not 您", () => {
    for (const [lang, messages] of Object.entries(CATALOGUES)) {
      const group = (messages as unknown as { jb346c: Record<string, unknown> }).jb346c;
      expect(group, lang).toBeTruthy();
      expect(JSON.stringify(group)).not.toContain("您");
      const api = (messages as unknown as { errors: { api: Record<string, string> } }).errors.api;
      for (const code of [
        "task_close_needs_official_ticket",
        "settlement_waive_not_allowed",
        "deduction_not_in_recheck",
        "file_share_link_not_stoppable",
        "consultant_application_not_stranded",
      ]) {
        expect(api[code], `${lang} ${code}`).toBeTruthy();
      }
      const operations = (messages as unknown as { audit: { operation: Record<string, string> } }).audit.operation;
      for (const operation of [
        "trip_closed_after_weighing",
        "order_closed_without_settlement",
        "deduction_revised",
        "deduction_withdrawn",
        "share_link_stopped",
        "consultant_reassigned",
        "application_withdrawn",
      ]) {
        expect(operations[operation], `${lang} ${operation}`).toBeTruthy();
      }
    }
  });

  it("decision 1: 发送记录 offers 「停用链接」 and shows a stopped link", () => {
    const source = read("components/shared/record-send-log.tsx");
    expect(source).toContain("share.may_stop_link ? (");
    expect(source).toContain("stopShareLink(share.id)");
    expect(source).toContain("share.link_stopped_at ? (");
  });

  it("decision 2: 改派 / 撤回 only while the consultant it waits on lost access", () => {
    expect(strandedApplication({ status: "SUBMITTED", consultant_has_access: false })).toBe(true);
    expect(strandedApplication({ status: "APPROVED_WITH_REMEDIAL", consultant_has_access: false })).toBe(true);
    expect(strandedApplication({ status: "SUBMITTED", consultant_has_access: true })).toBe(false);
    expect(strandedApplication({ status: "APPROVED", consultant_has_access: false })).toBe(false);
    expect(read("components/consultant-workflow/application-detail.tsx")).toContain(
      "<StrandedConsultantPanel application={application} />",
    );
  });

  it("decision 3: a trip stopped midway closes once weighed, and says why when not", () => {
    const source = read("components/tasks/view-task.tsx");
    expect(source).toContain('const MIDWAY_STATES: readonly string[] = ["EN_ROUTE", "ARRIVED", "LOADED", "RETURNING"];');
    expect(source).toContain("disabled={!data.weighing}");
    expect(source).toContain('disabledReason={t("jb346c.tripClose.needsTicket")}');
  });

  it("decision 4: 「无须结算，结束订单」 on the load, and the order reads 无须结算", () => {
    const detail = read("components/dispatches/view-dispatch.tsx");
    expect(detail).toContain('(data.state === "COLLECTED" || data.state === "WEIGHED")');
    expect(detail).toContain("closeWithoutSettlement(id, reason.trim())");
    expect(detail).toContain('t("jb346c.noSettlement.state")');
    expect(read("components/incoming/incoming.tsx")).toContain(
      'row.original.settlement_waived_at ? t("jb346c.noSettlement.state")',
    );
  });

  it("decision 5: the recycler 修改 (after 复检) or 撤回 its claim", () => {
    const source = read("components/deductions/deduction-recheck.tsx");
    expect(source).toContain('deduction.state === "RECHECK" && (');
    expect(read("components/deductions/deductions.tsx")).toContain(
      "<RecheckActions deduction={row.original} />",
    );
  });

  it("an audit row opens its record where this portal has the page", () => {
    expect(auditRecordHref("WasteDispatch", "abc", "MSE_SCRAP")).toBe("/dispatches/abc");
    expect(auditRecordHref("MaterialReceipt", "r1", "MSE_TRACE")).toBe("/receipts/r1");
    expect(auditRecordHref("Company", "c1", "MSE_ADMIN")).toBe("/companies/c1");
    expect(auditRecordHref("MaterialReceipt", "r1", "MSE_ADMIN")).toBeNull();
    expect(auditRecordHref("Unknown", "x", "MSE_TRACE")).toBeNull();
    expect(auditRecordHref("WasteDispatch", "", "MSE_TRACE")).toBeNull();
  });

  it("delivery records open their notice and person; a company opens its tickets", () => {
    const records = read("components/notifications/admin-notification-workspace.tsx");
    expect(records).toContain("href={`/notifications/manage?notification=${row.notification}`}");
    expect(records).toContain("href={`/users/${row.recipient}`}");
    expect(read("components/companies/view-company.tsx")).toContain(
      "href={`/support-tickets/tickets?company=${data.id}`}",
    );
    expect(read("components/support/technical-support-workspace.tsx")).toContain(
      "getTickets({ ...paging, company })",
    );
  });

  it("overview: 今日结算金额 opens the settlements it adds up; 待派车 filters by its rule", () => {
    expect(read("components/dashboard/admin-dashboard.tsx")).toContain(
      "href: `/settlements?date_from=${today}&date_to=${today}`",
    );
    expect(read("components/settlements/settlements.tsx")).toContain(
      'useListQuery(["state", "date_from", "date_to"])',
    );
    const incoming = read("components/incoming/incoming.tsx");
    expect(incoming).toContain('"needs_driver",');
    expect(incoming).toContain('label: t("jb346c.needsDriver")');
  });
});

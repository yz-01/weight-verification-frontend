import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { materialRequestReviewView } from "@/components/material-requests/review-gate";
import { approveBlockedText, outgoingStatusText, PENDING_HQ } from "@/lib/head-office-approval";
import { movementStatusText } from "@/lib/equipment-exit";
import { recordStatusLabel, recordStatusWords } from "@/lib/record-status";
import { sundryStatus } from "@/interfaces/sundry-claim";

/**
 * JB367-JB373 (客户 12-07 事项20 第 1 点, 22-27): 【批准】+【提交总部审批】 and 「待总部审批」.
 *
 * - the project manager the server names (`may_submit_to_head_office`) gets
 *   his block - also another project manager acting for one who is gone;
 * - 「待总部审批」 reads the same on the list, the detail and the phone in all
 *   four languages;
 * - 【批准】 beside 【提交总部审批】 in each module's own page.
 */
const messages = (locale: string) =>
  JSON.parse(readFileSync(path.join(process.cwd(), "src", "messages", `${locale}.json`), "utf8"));
const read = (tree: Record<string, unknown>, key: string) =>
  key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], tree);
const source = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

const APPLICANT = "phone-ah-ong";
const STEVEN = "pm-steven";
const MIKE = "pm-mike";

const atManager = {
  status: "SUBMITTED" as const,
  submitted_by: APPLICANT,
  awaiting_manager: true,
  assigned_reviewer: STEVEN,
  assigned_reviewer_active: true,
};

describe("the project manager's block follows the server (事项20 第 1 点)", () => {
  it("is the named manager's", () => {
    expect(materialRequestReviewView({ ...atManager, may_submit_to_head_office: true }, STEVEN, false)).toBe("manager");
  });

  it("is another manager's when the named one is gone", () => {
    const gone = { ...atManager, assigned_reviewer_active: false, may_submit_to_head_office: true };
    expect(materialRequestReviewView(gone, MIKE, true)).toBe("manager");
  });

  it("never another manager's while the named one is there (Mike waits, 图28)", () => {
    expect(materialRequestReviewView({ ...atManager, may_submit_to_head_office: false }, MIKE, true)).toBe("waiting");
  });

  it("greys 【批准】 with the reason when the manager lacks the approve permission", () => {
    const zh = messages("zh");
    const t = (key: string) => String(read(zh, key));
    expect(approveBlockedText({ may_approve: false, approve_blocked_reason: "approve_needs_permission" }, t)).toBe(
      read(zh, "errors.api.approve_needs_permission"),
    );
    expect(approveBlockedText({ may_approve: true, approve_blocked_reason: null }, t)).toBeUndefined();
  });
});

describe("「待总部审批」 in every language and every module (事项23)", () => {
  it.each(["zh", "zh-TW", "en", "ms"])("%s has the words, the button and the refusals", (locale) => {
    const tree = messages(locale);
    for (const key of [
      "jb369.status",
      "jb369.submit",
      "jb369.waiting",
      "jb369.phoneWaiting",
      "jb369.mr.managerHelp",
      "errors.api.record_not_waiting_for_project",
      "errors.api.submit_to_head_office_not_allowed",
      "errors.api.approve_needs_permission",
      "errors.api.no_head_office_approver",
      "errors.api.already_decided",
      "audit.operation.material_outgoing_submitted_to_head_office",
      "audit.operation.equipment_exit_submitted_to_head_office",
      "audit.operation.sundry_claim_submitted_to_head_office",
    ]) {
      expect(typeof read(tree, key), `${locale}: ${key}`).toBe("string");
    }
    expect(String(read(tree, "jb369.status"))).not.toMatch(/您/);
  });

  it("reads 待总部审批 on the phone and in the office lists", () => {
    const zh = messages("zh");
    const t = Object.assign((key: string) => String(read(zh, key)), {
      has: (key: string) => typeof read(zh, key) === "string",
    });
    for (const kind of ["MATERIAL_REQUEST", "MATERIAL_OUTGOING", "EQUIPMENT_MOVEMENT", "SUNDRY_CLAIM"]) {
      expect(recordStatusLabel(t, { kind, status: PENDING_HQ, status_label: "Waiting for head office" })).toBe("待总部审批");
      expect(recordStatusWords(t)[`${kind}:PENDING_HQ`]).toBe("待总部审批");
    }
    const tOps = (key: string) => String(read(zh, `contractorOps.${key}`));
    const tHq = (key: string) => String(read(zh, `jb369.${key}`));
    expect(outgoingStatusText(PENDING_HQ, tOps, tHq)).toBe("待总部审批");
    expect(outgoingStatusText("PENDING", tOps, tHq)).toBe(read(zh, "contractorOps.outgoingStatus.PENDING"));
    expect(movementStatusText("EXIT", PENDING_HQ, tOps, tHq)).toBe("待总部审批");
    expect(sundryStatus({ state: "SUBMITTED", is_paid: false, submitted_to_head_office_at: "2026-12-07T10:00:00Z" })).toBe(
      PENDING_HQ,
    );
    expect(sundryStatus({ state: "SUBMITTED", is_paid: false })).toBe("SUBMITTED");
  });
});

describe("【提交总部审批】 sits beside 【批准】 / 【确认】 (事项24、25、26)", () => {
  it("in 材料出场, 设备退场, 杂费报销 and MR", () => {
    const outgoing = source("src/components/contractor-ops/operations-workspaces.tsx");
    expect(outgoing).toMatch(/onReview\("APPROVED"\)[\s\S]{0,900}<SubmitToHeadOfficeButton/);
    const equipment = source("src/components/contractor-ops/equipment-applications.tsx");
    expect(equipment).toMatch(/decide\.mutate\("APPROVED"\)[\s\S]{0,700}<SubmitToHeadOfficeButton/);
    const sundry = source("src/components/sundry-claims/sundry-claims-office.tsx");
    expect(sundry).toMatch(/t\("action\.confirm"\)[\s\S]{0,700}<SubmitToHeadOfficeButton/);
    const mr = source("src/components/material-requests/material-requests-office.tsx");
    expect(mr).toMatch(/data-slot="mr-manager-approve"[\s\S]{0,800}data-slot="mr-submit-to-head-office"/);
  });

  it("shows the decided request at once (walk W2-08)", () => {
    const mr = source("src/components/material-requests/material-requests-office.tsx");
    expect(mr).toMatch(/setQueryData\(\["material-requests", "detail", id\], row\)/);
  });
});

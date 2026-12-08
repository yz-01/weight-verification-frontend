/**
 * JB363 (客户 12-07 事项 16 / 19 / 22 / 23 / 26): 垃圾清运 / 废料处理 and 环保材料出场
 * - phone-only applications, 【批准】 + 【提交总部审批】, 「待总部审批」, the applicant
 * as the follow-up person, the outside hauler's two photos, plate and weight,
 * and 清运结算's one next step.
 *
 * Rendered to static markup (no DOM); the wiring read from the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/waste-clearance",
  useSearchParams: () => new URLSearchParams("kind=garbage"),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Steven", email: "pm@x.test", is_field_staff: false },
    can: () => true,
  }),
}));

const workspaces = await import("@/components/contractor-ops/site-disposal-workspaces");
const { disposalSteps, disposalStatusText, disposalEvidenceText, followUpName, haulerSlots, haulerWeightOk, HAULER_SLOT_KIND } = workspaces;
const { wasteDecisionButtons, wasteStatusText } = await import("@/components/contractor-ops/waste-outgoing-workspace");
const { SubmitToHeadOfficeDialog } = await import("@/components/contractor-ops/submit-to-head-office");
const { settlementHasProof } = await import("@/components/contractor-ops/disposal-settlements");
const { recordStatusLabel, recordStatusWords } = await import("@/lib/record-status");

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const LANGS = { zh, "zh-TW": zhTW, en, ms } as const;

function translator(messages: Record<string, unknown>, namespace?: string) {
  const t = createTranslator({ locale: "zh", messages, namespace: namespace as never });
  return Object.assign((key: string, values?: Record<string, unknown>) => t(key as never, values as never), {
    has: (key: string) => t.has(key as never),
  });
}

function render(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

type StepRow = Parameters<typeof disposalSteps>[0];
const job = (status: string, extra: Partial<StepRow> = {}): StepRow =>
  ({ status, assignment_type: "", collector_supplier: null, supplier_name: "", trips: [], ...extra }) as StepRow;
const office = { manage: true, confirm: true, phone: false };
const phone = { ...office, phone: true };

describe("JB363 words", () => {
  const keys = (node: unknown, prefix = ""): string[] =>
    node && typeof node === "object"
      ? Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => keys(value, prefix ? `${prefix}.${key}` : key))
      : [prefix];

  it("the jb363 group has the same keys in all four languages, no 您, and the contract's words", () => {
    const shape = keys(zh.jb363).sort();
    for (const [lang, messages] of Object.entries(LANGS)) {
      expect(keys(messages.jb363).sort(), lang).toEqual(shape);
      expect(JSON.stringify(messages.jb363), lang).not.toContain("您");
    }
    expect(zh.jb363.status.PENDING_HQ).toBe("待总部审批");
    expect(zhTW.jb363.status.PENDING_HQ).toBe("待總部審批");
    expect(en.jb363.status.PENDING_HQ).toBe("Waiting for head office");
    expect(ms.jb363.status.PENDING_HQ).toBe("Menunggu ibu pejabat");
    expect(zh.jb363.action.approve).toBe("批准");
    expect(zh.jb363.action.submitToHq).toBe("提交总部审批");
    expect(zh.jb363.link.button).toBe("生成外部清运商链接");
    expect(zh.jb363.hauler.plate).toBe("车牌号码");
    expect(zh.jb363.hauler.weight).toBe("实际重量（kg）");
    expect(zh.jb363.hauler.sitePhoto).toBe("最终处理场地照片");
    expect(zh.jb363.hauler.receiptPhoto).toBe("地磅单或处理收据照片");
    expect(zh.jb363.hauler.submit).toBe("提交处理结果");
    expect(zh.jb363.settlement.confirm).toBe("确认已结算");
  });

  it("every new refusal and audit row is worded in all four languages", () => {
    const codes = [
      "record_not_waiting_for_project",
      "submit_to_head_office_not_allowed",
      "approve_needs_permission",
      "no_head_office_approver",
      "disposal_created_on_phone_only",
      "disposal_internal_choice_removed",
      "disposal_link_photos_required",
    ];
    for (const [lang, messages] of Object.entries(LANGS)) {
      const api = messages.errors.api as Record<string, string>;
      for (const code of codes) expect(api[code], `${lang} ${code}`).toBeTruthy();
      const ops = messages.audit.operation as Record<string, string>;
      expect(ops.disposal_submitted_to_head_office, lang).toBeTruthy();
      expect(ops.waste_outgoing_submitted_to_head_office, lang).toBeTruthy();
    }
  });
});

describe("事项19 一: no 新增申请 in the office; 【批准】 + 【提交总部审批】", () => {
  it("the office list has no 新增申请 and no create window; 清运费用设定 stays", () => {
    const source = read("src/components/contractor-ops/site-disposal-workspaces.tsx");
    const officeList = source.slice(source.indexOf("export function SiteDisposalOffice("), source.indexOf("export function disposalFeeExportColumns("));
    expect(officeList).not.toContain("setCreating");
    expect(officeList).not.toContain("<CreateDisposalDialog");
    expect(officeList).not.toContain('t("action.new")');
    expect(officeList).toContain("<DisposalFeeButton />");
  });

  it("批准 follows the server; 提交总部审批 only for the project's decider; nothing on the phone", () => {
    const waiting = job("REQUESTED", { may_approve: true, may_submit_to_head_office: true, approve_blocked_reason: null });
    expect(disposalSteps(waiting, office)).toMatchObject({ review: "open", submitToHq: true });
    expect(disposalSteps(waiting, phone)).toMatchObject({ review: null, submitToHq: false });
    const locked = job("REQUESTED", { may_approve: false, may_submit_to_head_office: false, approve_blocked_reason: "没有权限" });
    expect(disposalSteps(locked, office)).toMatchObject({ review: "locked", reviewReason: "没有权限", submitToHq: false });
    // 「待总部审批」: head office approves; the project manager reads why not.
    const withHq = job("PENDING_HQ", { may_approve: false, approve_blocked_reason: "已提交总部审批，由总部批准或退回。" });
    expect(disposalSteps(withHq, office)).toMatchObject({ review: "locked", submitToHq: false });
    expect(disposalSteps(job("PENDING_HQ", { may_approve: true }), office)).toMatchObject({ review: "open" });
    // An older server: JB282's rule.
    expect(disposalSteps(job("REQUESTED"), office).review).toBe("open");
    expect(disposalSteps(job("REQUESTED"), { ...office, manage: false }).review).toBe("locked");
  });

  it("the buttons say 批准 and 提交总部审批 and open the right windows", () => {
    const source = read("src/components/contractor-ops/site-disposal-workspaces.tsx");
    expect(source).toContain('data-disposal-approve onClick={() => onStep("reviewing")}><ClipboardCheck />{w363("action.approve")}');
    expect(source).toContain('data-disposal-submit-hq onClick={() => onStep("submitting")}><Send />{w363("action.submitToHq")}');
    expect(source).toContain("submit={(note) => submitDisposalToHeadOffice(row.id, note)}");
  });

  it("the 提交总部审批 window says what happens next, with an optional note", () => {
    const html = render(
      <SubmitToHeadOfficeDialog reference="DISP-PRJ-0004-001" module="disposal" submit={async () => undefined} onClose={() => undefined} onSaved={() => undefined} />,
    );
    const words = text(html);
    expect(words).toContain(zh.jb363.submit.title);
    expect(words).toContain(zh.jb363.submit.bodyDisposal.replace("{reference}", "DISP-PRJ-0004-001"));
    expect(words).toContain(zh.jb363.submit.note);
    expect(words).toContain(zh.jb363.submit.confirm);
    const waste = text(
      render(<SubmitToHeadOfficeDialog reference="WO-1" module="waste" submit={async () => undefined} onClose={() => undefined} onSaved={() => undefined} />),
    );
    expect(waste).toContain(zh.jb363.submit.bodyWaste.replace("{reference}", "WO-1"));
  });

  it("「待总部审批」 reads the same on the list, the filter, the phone and the archive", () => {
    const site = translator(zh, "siteDisposal");
    const w = translator(zh, "jb363");
    expect(disposalStatusText(site, w, "PENDING_HQ")).toBe("待总部审批");
    expect(disposalStatusText(site, w, "REQUESTED")).toBe(zh.siteDisposal.status.REQUESTED);
    const internal = translator(zh, "siteDisposal.internal");
    expect(disposalStatusText(internal, w, "PENDING_HQ")).toBe("待总部审批");
    const waste = translator(zh, "wasteOutgoing");
    expect(wasteStatusText(waste, w, "PENDING_HQ")).toBe("待总部审批");
    const root = translator(zh);
    for (const kind of ["DISPOSAL_REQUEST", "WASTE_OUTGOING"]) {
      expect(recordStatusLabel(root, { kind, status: "PENDING_HQ", status_label: "Waiting for head office" })).toBe("待总部审批");
      expect(recordStatusWords(root)[`${kind}:PENDING_HQ`]).toBe("待总部审批");
    }
    const source = read("src/components/contractor-ops/site-disposal-workspaces.tsx");
    expect(source).toMatch(/const DISPOSAL_STATES: DisposalRequestStatus\[\] = \[\s+"REQUESTED",\s+"PENDING_HQ",/);
    // Every status on the page goes through the helper (only its own line reads the group).
    expect(source.match(/t\(`status\.\$\{/g)?.length).toBe(1);
  });

  it("环保材料出场: the server's flags decide both buttons; an older server keeps D-064", () => {
    expect(
      wasteDecisionButtons(
        { status: "PENDING_APPROVAL", delegated_to: null, may_approve: true, may_submit_to_head_office: true, approve_blocked_reason: null },
        { approve: true, delegate: false, userId: "u-1" },
      ),
    ).toEqual({ approve: "open", reason: null, submitToHq: true });
    expect(
      wasteDecisionButtons(
        { status: "PENDING_HQ", delegated_to: null, may_approve: false, may_submit_to_head_office: false, approve_blocked_reason: "等总部" },
        { approve: true, delegate: false, userId: "u-1" },
      ),
    ).toEqual({ approve: "locked", reason: "等总部", submitToHq: false });
    expect(wasteDecisionButtons({ status: "PENDING_APPROVAL", delegated_to: "u-1" }, { approve: true, delegate: false, userId: "u-1" }).approve).toBe("open");
    expect(wasteDecisionButtons({ status: "PENDING_APPROVAL", delegated_to: null }, { approve: true, delegate: false, userId: "u-1" }).approve).toBeNull();
    expect(wasteDecisionButtons({ status: "APPROVED", delegated_to: null, may_approve: true }, { approve: true, delegate: true }).approve).toBeNull();
    const source = read("src/components/contractor-ops/waste-outgoing-workspace.tsx");
    expect(source).toContain('data-waste-submit-hq onClick={() => setSendingOn(row)}');
    expect(source).toContain("submit={(note) => submitWasteOutgoingToHeadOffice(sendingOn.id, note)}");
  });
});

describe("事项19 二: the applicant follows the job up; the hauler's link stays", () => {
  it("the 选择执行人 window is 生成外部清运商链接 only - no 内部工作人员", () => {
    const source = read("src/components/contractor-ops/site-disposal-workspaces.tsx");
    const dialog = source.slice(source.indexOf("function AssignExecutorDialog("), source.indexOf("/** What the assign dialog fills the contact fields from. */"));
    expect(dialog).not.toContain("INTERNAL");
    expect(dialog).not.toContain("assignment.internal");
    expect(dialog).not.toContain("assignDisposalInternal");
    expect(dialog).toContain('w363("link.title")');
    expect(source).not.toContain("assignDisposalInternal(");
    expect(source).toContain('data-disposal-hauler-link onClick={() => onStep("assigning")}><Link2 />{w363("link.button")}');
  });

  it("the hauler's link is offered while the job can take one, never on the phone", () => {
    expect(disposalSteps(job("ASSIGNED", { assignment_type: "INTERNAL" }), office).haulerLink).toBe(true);
    expect(disposalSteps(job("IN_PROGRESS", { assignment_type: "INTERNAL" }), office).haulerLink).toBe(true);
    expect(disposalSteps(job("IN_PROGRESS", { assignment_type: "EXTERNAL" }), office).haulerLink).toBe(false);
    expect(disposalSteps(job("IN_PROGRESS", { assignment_type: "INTERNAL", trips_closed_at: "2026-12-07T00:00:00Z" }), office).haulerLink).toBe(false);
    expect(disposalSteps(job("ASSIGNED", { assignment_type: "INTERNAL" }), phone).haulerLink).toBe(false);
    expect(disposalSteps(job("REQUESTED"), office).haulerLink).toBe(false);
  });

  it("现场跟进人员 is the applicant once approved", () => {
    const base = { assignment_type: "" as const, assigned_staff_name: null, requested_by_name: "ah ong", reviewed_at: null, status: "REQUESTED" as const };
    expect(followUpName(base)).toBeNull();
    expect(followUpName({ ...base, assignment_type: "INTERNAL", assigned_staff_name: "ah ong", reviewed_at: "x", status: "ASSIGNED" })).toBe("ah ong");
    expect(followUpName({ ...base, assignment_type: "EXTERNAL", reviewed_at: "x", status: "IN_PROGRESS" })).toBe("ah ong");
    expect(followUpName({ ...base, reviewed_at: "x", status: "REJECTED" })).toBeNull();
  });
});

describe("事项19 三: the outside hauler's link", () => {
  it("two labelled cameras, kept as the disposal site and the receipt", () => {
    expect(HAULER_SLOT_KIND).toEqual({ site_photo: "DISPOSAL_PROOF", receipt_photo: "DISPOSAL_RECEIPT" });
    const slots = haulerSlots([{ kind: "DISPOSAL_PROOF" }, { kind: "DISPOSAL_RECEIPT" }, { kind: "UNLOADING" }, { kind: "DISPOSAL_DO" }, { kind: "LOADING" }] as never);
    expect(slots.site_photo.map((item: { kind: string }) => item.kind)).toEqual(["DISPOSAL_PROOF", "UNLOADING"]);
    expect(slots.receipt_photo.map((item: { kind: string }) => item.kind)).toEqual(["DISPOSAL_RECEIPT", "DISPOSAL_DO"]);
    const site = translator(zh, "siteDisposal");
    const w = translator(zh, "jb363");
    expect(disposalEvidenceText(site, w, "DISPOSAL_RECEIPT")).toBe("地磅单或处理收据");
    expect(disposalEvidenceText(site, w, "DISPOSAL_PROOF")).toBe(zh.siteDisposal.evidenceKind.DISPOSAL_PROOF);
  });

  it("车牌号码 and 实际重量（kg） are required; the button says 提交处理结果 and waits for all four", () => {
    expect(haulerWeightOk("")).toBe(false);
    expect(haulerWeightOk("0")).toBe(false);
    expect(haulerWeightOk("-3")).toBe(false);
    expect(haulerWeightOk("3780")).toBe(true);
    const source = read("src/components/contractor-ops/site-disposal-workspaces.tsx");
    const page = source.slice(source.indexOf("export function ExternalDisposalWorkspace("), source.indexOf("/** The 车辆出场 / Gate Pass photographs"));
    expect(page).toContain('<FieldWrapper label={w363("hauler.plate")} required>');
    expect(page).toContain('<FieldWrapper label={w363("hauler.weight")} required>');
    expect(page).toContain('[normalisePlate(plate), w363("hauler.plate")]');
    expect(page).toContain('[haulerWeightOk(weight), w363("hauler.weight")]');
    expect(page).toContain('{w363("hauler.submit")}');
    expect(page).toContain("submitExternalDisposalTask(token, { plate_no: normalisePlate(plate), actual_weight_kg: weight.trim(), note, submitter_phone: phone.trim() })");
    expect(page).toContain("addExternalDisposalEvidence(token, { kind, slot, image, submitter_phone: phone.trim(), ...location, client_event_id: crypto.randomUUID() })");
  });
});

describe("事项16: 清运结算's one next step", () => {
  it("the proof is in when the server says so, else when a number and a file are there", () => {
    const row = { has_payment: false, payment_no: "", voucher_count: 0 } as never;
    expect(settlementHasProof(row)).toBe(false);
    expect(settlementHasProof({ has_payment_proof: true } as never)).toBe(true);
    expect(settlementHasProof({ has_payment: true, payment_no: "PV-1", voucher_count: 1 } as never)).toBe(true);
    const source = read("src/components/contractor-ops/disposal-settlements.tsx");
    expect(source).not.toContain("PrepareSettleButton");
    expect(source).toContain("return settlementHasProof(row) ? <ConfirmSettledButton row={row} /> : <PaymentButton row={row} />;");
  });
});

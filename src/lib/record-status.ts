/**
 * A record's status in the words its own module uses (T-391).
 *
 * The queue and the phone's 「我提交过的」 used to print the server's
 * `status_label`, which is the model's English label - so a Chinese reader saw
 * 「Verified and closed」, 「Released (before D-211)」 and 「Exit」, and an
 * attendance day showed a bare 「3」. Each module already names its statuses
 * on its own screens; this points at those names instead of writing a third
 * set, so the queue says exactly what the module says (one name per module).
 */

/** Where each kind's statuses are named in the catalogue. */
export const RECORD_STATUS_NAMESPACE: Record<string, string> = {
  MATERIAL_RECEIPT: "receipts.acceptance.status",
  MATERIAL_OUTGOING: "contractorOps.outgoingStatus",
  EQUIPMENT_MOVEMENT: "contractorOps.direction",
  HAZARD: "safetyRectification.status",
  WASTE_OUTGOING: "wasteOutgoing.status",
  DISPOSAL_REQUEST: "siteDisposal.status",
  PROGRESS: "contractorOps.progressStatus",
  CONSULTANT_APPLICATION: "consultantWorkflow.status",
  SUNDRY_CLAIM: "sundryClaim.status",
  // MR / Other Request on the phone's history (C07).
  MATERIAL_REQUEST: "materialRequest.status",
  // The five a Category Management column holds beyond the queue (T-396),
  // each in the words its own office screen already uses.
  DELIVERY_NOTE: "deliveryNotePublic.status",
  SITE_RECORD: "contractorOps.taskStatus",
  SITE_EQUIPMENT: "contractorOps.equipmentStatus",
  DOCUMENT: "documents.status",
  CLAIM: "claims.state",
};

/** The statuses the server sends per kind, for the catalogue check. */
export const RECORD_STATUSES: Record<string, readonly string[]> = {
  MATERIAL_RECEIPT: ["PENDING", "ACCEPTED", "REJECTED"],
  MATERIAL_OUTGOING: ["PENDING", "APPROVED", "REJECTED", "PROCESSED", "COMPLETED", "RELEASED"],
  EQUIPMENT_MOVEMENT: ["ENTRY", "EXIT"],
  HAZARD: ["OPEN", "INVESTIGATING", "ASSIGNED", "RECTIFICATION_SUBMITTED", "RETURNED", "VERIFIED", "RESOLVED", "WITHDRAWN"],
  WASTE_OUTGOING: ["DRAFT", "PENDING_APPROVAL", "RETURNED", "APPROVED", "ORDERED", "IN_PROGRESS", "COMPLETED", "CANCELLED"],
  DISPOSAL_REQUEST: ["REQUESTED", "APPROVED", "ASSIGNED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "RETURNED", "COMPLETED", "REJECTED", "CANCELLED"],
  PROGRESS: ["SUBMITTED", "CONFIRMED", "RETURNED"],
  CONSULTANT_APPLICATION: ["DRAFT", "SUBMITTED", "APPROVED", "APPROVED_WITH_REMEDIAL", "REJECTED", "REVISE_RESUBMIT", "ARCHIVED", "REMEDIAL_ACCEPTED"],
  SUNDRY_CLAIM: ["SUBMITTED", "CONFIRMED", "REJECTED", "PAID"],
  MATERIAL_REQUEST: ["SUBMITTED", "APPROVED", "RETURNED"],
  DELIVERY_NOTE: ["ISSUED", "ARRIVED", "COMPLETED", "CLOSED", "CANCELLED", "VOIDED"],
  SITE_RECORD: ["OPEN", "IN_PROGRESS", "SUBMITTED", "ACCEPTED", "RETURNED", "CANCELLED"],
  SITE_EQUIPMENT: ["OFF_SITE", "ON_SITE", "MAINTENANCE", "RETIRED"],
  DOCUMENT: ["ACTIVE", "ARCHIVED"],
  // A period claim only; SUBMITTED and REJECTED are the sundry claim's.
  CLAIM: ["DRAFT", "CONFIRMED"],
};

/** The kinds whose records can wait for head office (「待总部审批」, JB367-JB374). */
export const HEAD_OFFICE_KINDS = ["MATERIAL_REQUEST", "MATERIAL_OUTGOING", "EQUIPMENT_MOVEMENT", "SUNDRY_CLAIM"] as const;
/**
 * JB363 (客户 12-07 事项 19 / 22 / 23): 「待总部审批」 of 垃圾清运 / 废料处理 and
 * 环保材料出场申请 - one word, package D's own (`jb363.status.PENDING_HQ`),
 * beside each module's other statuses.
 */
export const PENDING_HQ_KINDS: readonly string[] = ["DISPOSAL_REQUEST", "WASTE_OUTGOING"];
const PENDING_HQ_KEY = "jb363.status.PENDING_HQ";

type Translate = {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
};

/**
 * The status as the module names it; an attendance day as a head count.
 *
 * Falls back to the server's own label only for a status the catalogue does
 * not have - which the catalogue test makes a failing build rather than a
 * screen.
 */
export function recordStatusLabel(
  t: Translate,
  row: {
    kind: string;
    status: string;
    status_label: string;
    record_type?: string | null;
    outgoing_kind?: string | null;
  },
  /** A screen that names some kinds its own way, e.g. the phone's words. */
  namespaces: Record<string, string> = {},
): string {
  if (row.kind === "ATTENDANCE_DAY") {
    const people = Number(row.status_label);
    return Number.isFinite(people) ? t("archiveQueue.people", { count: people }) : row.status_label;
  }
  // 「待总部审批」 (JB367-JB374, 客户 12-07 事项23): the same words in every
  // module that hands a record to head office - MR, 材料出场, 设备退场, 杂费报销.
  if (row.status === "PENDING_HQ" && PENDING_HQ_KINDS.includes(row.kind) && t.has(PENDING_HQ_KEY)) {
    return t(PENDING_HQ_KEY);
  }
  if (row.status === "PENDING_HQ" && t.has("jb369.status")) return t("jb369.status");
  // A 施工准证 is a HAZARD row: it reads in the permit's own words
  // (待审批 / 已退回 / 已批准), not a hazard's 待验收 (2026-10-10). A 材料领用
  // reads in its own words (「已批准 / 等待领用」): since JB237 a return's
  // APPROVED is 「准备出门条」, and an issue has no 出门条.
  const namespace =
    row.kind === "HAZARD" && row.record_type === "PERMIT"
      ? "permits.status"
      : row.kind === "MATERIAL_OUTGOING" && row.outgoing_kind === "ISSUE"
        ? "contractorOps.issue.status"
        : (namespaces[row.kind] ?? RECORD_STATUS_NAMESPACE[row.kind]);
  const key = namespace ? `${namespace}.${row.status}` : "";
  return key && t.has(key) ? t(key) : row.status_label;
}

/**
 * 现场记录中心's export: every status as `<kind>:<status>` → the words this
 * screen shows for it (JB215; the file used to print the server's English
 * label). The server sends that key (`kind_status`, a 施工准证 as
 * `HAZARD:PERMIT:<status>`), because one code reads differently per kind;
 * the words are `recordStatusLabel`'s, so the file says what the list says.
 */
export function recordStatusWords(t: Translate): Record<string, string> {
  const words: Record<string, string> = {};
  for (const [kind, statuses] of Object.entries(RECORD_STATUSES)) {
    for (const status of statuses) {
      words[`${kind}:${status}`] = recordStatusLabel(t, { kind, status, status_label: status });
    }
  }
  // 「待总部审批」 (JB367-JB374) in the modules that hand a record to head office.
  for (const kind of [...HEAD_OFFICE_KINDS, ...PENDING_HQ_KINDS]) {
    words[`${kind}:PENDING_HQ`] = recordStatusLabel(t, { kind, status: "PENDING_HQ", status_label: "PENDING_HQ" });
  }
  // A permit's own words where it has them, else the hazard's.
  for (const status of RECORD_STATUSES.HAZARD) {
    words[`HAZARD:PERMIT:${status}`] = recordStatusLabel(t, {
      kind: "HAZARD",
      record_type: "PERMIT",
      status,
      status_label: words[`HAZARD:${status}`],
    });
  }
  return words;
}

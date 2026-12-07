import type { LockedReconciliation, RecordReconciliation } from "@/interfaces/reconciliation";
import type { RecordedBy } from "@/interfaces/recorder";

/**
 * Sundry Claim / 杂费报销 (D-232, D-252). A claim of kind SUNDRY on the one
 * claim table; the fields below are the ones a sundry claim fills.
 */
export type SundryClaimState = "SUBMITTED" | "CONFIRMED" | "REJECTED" | "CANCELLED";

export interface SundryClaimAttachment {
  id: string;
  image: string;
  /** The stamped copy, or null when none could be made (what a list's viewer opens). */
  watermarked?: string | null;
  caption: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
}

export interface SundryClaimPaymentProof {
  id: string;
  file: string;
  /** The stored file's name, e.g. `bank-slip.pdf`. */
  name?: string;
  /** `application/pdf` for the bank's PDF (D11), `image/...` for a photo. */
  preview_type?: string | null;
  amount: string | null;
  note: string;
  uploaded_by_name: string | null;
  uploaded_at: string;
}

export interface SundryClaim extends RecordedBy {
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  claim_no: string;
  project: string;
  project_name: string;
  project_code: string;
  amount: string;
  description: string;
  /** 提交给 (I12, ID8): blank on a claim made before the choice existed. */
  submit_to?: "PROJECT" | "HQ" | "";
  /** Whether the reader may 确认 / 拒绝 it: the side it was sent to and the reader's own right (I12, JB297). */
  can_review?: boolean;
  /**
   * Who decides a waiting claim (JB297): its 项目经理, head office, or head
   * office because the project has no 项目经理 who may approve it
   * (`HQ_FALLBACK`). Blank on an older claim or once decided.
   */
  review_route?: "PROJECT" | "HQ" | "HQ_FALLBACK" | "";
  /** 「确认」+「提交总部审批」 (JB372, 客户 12-07 事项25): what the reader may press. */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  approve_blocked_reason?: string | null;
  /** Who sent it on to head office, when, with what note. */
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  submitted_to_head_office_note?: string;
  state: SundryClaimState;
  /** RECEIVED means 已付款 for a sundry claim (the applicant received it). */
  payment_state: "NOT_RECEIVED" | "PARTIAL" | "RECEIVED";
  is_paid: boolean;
  /** `sundryStatus` as the server words it (walk 12-04): the list's exported 状态. */
  shown_status?: SundryClaimStatus;
  captured_at: string | null;
  latitude: string | null;
  longitude: string | null;
  submitted_by: string | null;
  submitted_by_name: string | null;
  review_note: string;
  reviewed_by_name: string | null;
  reviewed_by_user_id: string | null;
  reviewed_at: string | null;
  paid_by_name: string | null;
  paid_by_user_id: string | null;
  paid_at: string | null;
  payment_note: string;
  attachments: SundryClaimAttachment[];
  payment_proofs: SundryClaimPaymentProof[];
  created_at: string;
  /**
   * The SUNDRY column it is filed under. The phone never chooses one; it
   * arrives 未归类 (null) and the office files it (D-275).
   */
  category: string | null;
  category_name: string | null;
  /**
   * 每 48 小时提醒 (JB184): while the claim is not finished, both sides are
   * reminded every `reminder_hours`; how many reminders went and the last.
   */
  reminder_hours?: number;
  reminder_count?: number;
  reminded_at?: string | null;
  /**
   * JB315 (客户 11-30 事项 5 「状态同步」): the Multi Engine 核对与结算 that pays
   * this claim - its Sundry Claim package, 核对 / 结算 numbers, amounts,
   * 凭证编号 and voucher files; `{locked: true}` without 「金额查看」; null
   * (or absent) while no package was checked for it. Detail only.
   */
  reconciliation?: SundryClaimReconciliation | null;
}

/** Where a 杂费报销 is paid in Multi Engine (JB315). */
export type SundryClaimReconciliation = (RecordReconciliation | LockedReconciliation) & {
  package_id: string;
  package_no: string;
};

/**
 * What one claim looks like to a person: its decision, or paid once paid -
 * 「待总部审批」 (`PENDING_HQ`) once its project manager sent it on (JB372).
 */
export type SundryClaimStatus = SundryClaimState | "PAID" | "PENDING_HQ";

export function sundryStatus(
  claim: Pick<SundryClaim, "state" | "is_paid"> & Partial<Pick<SundryClaim, "submitted_to_head_office_at">>,
): SundryClaimStatus {
  if (claim.is_paid) return "PAID";
  if (claim.state === "SUBMITTED" && claim.submitted_to_head_office_at) return "PENDING_HQ";
  return claim.state;
}

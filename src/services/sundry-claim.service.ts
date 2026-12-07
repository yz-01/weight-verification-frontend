import { appendPhotoTimes } from "@/lib/photo-meta";
import type { ListQuery, Paginated } from "@/interfaces/api";
import type { SundryClaim } from "@/interfaces/sundry-claim";
import { api, download, toastSuccess } from "@/services/api-client";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";

/** 杂费报销 (T-379). Endpoints in `contractor_ops/sundry_claims.py`. */
export const getSundryClaims = (query: ListQuery = {}): Promise<Paginated<SundryClaim>> =>
  api.list<SundryClaim>("/api/sundry-claims/get_claims/", query);

export const getSundryClaim = (id: string) =>
  api.get<SundryClaim>(`/api/sundry-claims/${id}/get_claim/`);

export async function createSundryClaim(payload: {
  project: string;
  amount: string;
  description: string;
  /** Who approves it (I12, ID8): the project manager's office or head office. */
  submit_to?: "PROJECT" | "HQ";
  /** The day it was paid (the back office form); the phone sends the shutter time. */
  captured_at?: string;
  latitude?: string;
  longitude?: string;
  client_event_id?: string;
  attachments: File[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "attachments") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.attachments.forEach((file) => data.append("attachments", file));
  // When each was taken, so a queued claim is not dated at sync.
  appendPhotoTimes(data, payload.attachments);
  const row = await api.post<SundryClaim>("/api/sundry-claims/create_claim/", data);
  toastSuccess("sundryClaim.toast.submitted");
  return row;
}

/** Per side, whether anyone other than the asker can decide (I12-6). */
export const getSundrySubmitOptions = (project: string) =>
  api.get<{ PROJECT: boolean; HQ: boolean }>("/api/sundry-claims/submit_options/", { project });

/** 撤回: the submitter takes back their own undecided claim (I12-6). */
export async function withdrawSundryClaim(id: string, note = "") {
  const row = await api.post<SundryClaim>(`/api/sundry-claims/${id}/withdraw_claim/`, { note });
  toastSuccess("sundryClaim.toast.withdrawn");
  return row;
}

export async function reviewSundryClaim(id: string, decision: "CONFIRMED" | "REJECTED", note = "") {
  const row = await api.post<SundryClaim>(`/api/sundry-claims/${id}/review_claim/`, { decision, note });
  toastSuccess(decision === "CONFIRMED" ? "sundryClaim.toast.confirmed" : "sundryClaim.toast.rejected");
  return row;
}

/**
 * 【提交总部审批】 (JB372, 客户 12-07 事项25): the project manager sends a claim
 * sent to him on to head office - the same claim, 「待总部审批」; only head
 * office 确认 / 拒绝 it from then on.
 */
export async function submitSundryClaimToHeadOffice(id: string, note = "") {
  const row = await api.post<SundryClaim>(`/api/sundry-claims/${id}/submit_to_head_office/`, { note });
  toastSuccess("jb369.toast.submitted");
  return row;
}

/**
 * Locked the moment it lands (D-231); a wrong one is answered by adding another.
 *
 * Either a `file` (chosen, dropped or pasted) or `message`, the id of a photo
 * already sent in this claim's conversation, which the server copies (D-282).
 * A file wins if both are given, as it does on the server.
 */
export async function addSundryPaymentProof(
  id: string,
  payload: { file?: File; message?: string; amount?: string; note?: string },
) {
  const data = new FormData();
  if (payload.file) data.append("file", payload.file);
  else if (payload.message) data.append("message", payload.message);
  if (payload.amount) data.append("amount", payload.amount);
  if (payload.note) data.append("note", payload.note);
  const row = await api.post<SundryClaim>(`/api/sundry-claims/${id}/add_payment_proof/`, data);
  toastSuccess("sundryClaim.toast.proofAdded");
  return row;
}

export async function confirmSundryClaimPaid(id: string, note = "") {
  const row = await api.post<SundryClaim>(`/api/sundry-claims/${id}/confirm_paid/`, { note });
  toastSuccess("sundryClaim.toast.paid");
  return row;
}

export function exportSundryClaims(request: ExportRequest): Promise<void> {
  return download("/api/sundry-claims/export_claims/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `sundry-claims.${request.format}`,
  });
}

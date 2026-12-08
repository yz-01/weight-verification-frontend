"use client";

/**
 * 「顾问审批记录」 on any site record (JB346, 客户 12-03 事项 24 「双向追溯」).
 *
 * 材料进场 has shown the consultant applications that linked its photos since
 * JB270; the other site records the applications can link (整改 / 施工准证,
 * 工程进度, 设备进退场, 材料出场, 环保材料出场, 垃圾清运) now show theirs too,
 * read from the same links on the server (``record_approvals``). Shown only
 * when there is one: a record nobody linked says nothing.
 */

import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { ConsultantApprovalsList } from "@/components/receipts/consultant-approvals-panel";
import { companyModulesOff } from "@/lib/company-modules";
import { getRecordConsultantApprovals } from "@/services/consultant-workflow.service";

/** The record kinds whose evidence a consultant application links (not 材料进场: its own panel). */
export const CONSULTANT_LINKED_KINDS: ReadonlySet<string> = new Set([
  "HAZARD",
  "PROGRESS",
  "EQUIPMENT_MOVEMENT",
  "MATERIAL_OUTGOING",
  "WASTE_OUTGOING",
  "DISPOSAL_REQUEST",
]);

export function RecordConsultantApprovals({ kind, recordId }: { kind: string; recordId: string }) {
  const { user } = useAuth();
  // JB383 (客户 12-07 事项 36): a company without 顾问申请 never asks - the
  // refusal popped up 「你们公司没有开通这个模块」 on a 垃圾清运 record (图39).
  const consultantOff = companyModulesOff(user).has("consultant_applications");
  // query-failure: a reader without 顾问申请 sees no block, as before.
  const query = useQuery({
    queryKey: ["record-consultant-approvals", kind, recordId],
    queryFn: () => getRecordConsultantApprovals(kind, recordId),
    enabled: CONSULTANT_LINKED_KINDS.has(kind) && !consultantOff,
    retry: false,
  });
  const rows = query.data ?? [];
  if (consultantOff || !rows.length) return null;
  return <ConsultantApprovalsList rows={rows} />;
}

import type { MaterialReceiptDetail } from "@/interfaces/contractor";
import type {
  LinkableRequest,
  RecordRequestLinks,
  RequestFitMaterial,
  RequestLinkedRecords,
  RequestLinkRecordKind,
  SpecMatchTarget,
} from "@/interfaces/material-request-link";
import { api, toastSuccess } from "@/services/api-client";

/** JB279: 进场 / 退场 / 领用 ↔ MR / 其他申请. Endpoints in `contractor_ops/material_request_links.py`. */

/**
 * The project's requests a record of `kind` may be linked to (not returned),
 * newest first. A 材料进场 is not offered a 已完成 request (JB313); a 材料退场 /
 * 领用 is (audit A1).
 */
export const getLinkableRequests = (
  project: string,
  kind: RequestLinkRecordKind = "MATERIAL_RECEIPT",
  /**
   * JB337: the 材料进场 the list is for - its id (`record`, the office) or its
   * materials (`materials`, the phone's form) - so each MR says how it fits
   * (「推荐」 first).
   */
  fitFor: { record?: string; materials?: RequestFitMaterial[] } = {},
) =>
  api.get<{ results: LinkableRequest[] }>("/api/material-request-links/get_options/", {
    ...{ project, kind },
    ...(fitFor.record ? { record: fitFor.record } : {}),
    ...(fitFor.materials && fitFor.materials.length ? { materials: JSON.stringify(fitFor.materials) } : {}),
  });

/**
 * JB341 「授权更正」 of an archived 材料进场 (客户 12-03 事项 16): its materials
 * (the whole list, as 「+ 增加材料」), its MR links, the reason; the PIN is
 * asked by the client as for every signed action.
 */
export async function correctArchivedReceipt(
  id: string,
  payload: { lines?: unknown[]; requests?: string[]; reason: string; client_event_id?: string },
): Promise<MaterialReceiptDetail> {
  const receipt = await api.post<MaterialReceiptDetail>(`/api/receipts/${id}/correct_archived/`, payload);
  toastSuccess("jb337.correct.saved");
  return receipt;
}

/** A record's linked requests. */
export const getRecordRequestLinks = (kind: RequestLinkRecordKind, record: string) =>
  api.get<RecordRequestLinks>("/api/material-request-links/get_links/", { kind, record });

/** The office makes a record's links exactly `requests` (before it is archived). */
export async function setRecordRequestLinks(
  kind: RequestLinkRecordKind,
  record: string,
  requests: string[],
): Promise<RecordRequestLinks> {
  const row = await api.post<RecordRequestLinks>("/api/material-request-links/set_links/", {
    kind,
    record,
    requests,
  });
  toastSuccess("jb279.link.saved");
  return row;
}

/**
 * JB302 「归档前的规格核对」: count one material of the record under the MR
 * line the office chose (`requestLine` empty takes the choice off).
 */
export async function setRecordSpecMatch(
  kind: RequestLinkRecordKind,
  record: string,
  target: SpecMatchTarget,
  id: string,
  requestLine: string,
): Promise<RecordRequestLinks> {
  const row = await api.post<RecordRequestLinks>("/api/material-request-links/set_match/", {
    kind,
    record,
    target,
    id,
    request_line: requestLine,
  });
  toastSuccess("jb302.saved");
  return row;
}

/** One request's linked 进场 / 退场 / 领用 and its quantities. */
export const getRequestLinkedRecords = (request: string) =>
  api.get<RequestLinkedRecords>("/api/material-request-links/get_request_records/", { request });

/** The query keys, so a change on one page refreshes the others. */
export const recordRequestLinksKey = (kind: RequestLinkRecordKind, record: string) =>
  ["material-request-links", "record", kind, record] as const;
export const requestLinkedRecordsKey = (request: string) =>
  ["material-request-links", "request", request] as const;

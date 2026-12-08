/** The Cloud Weighing Engine's read and configuration paths.

Raw readings and the engine verdict remain immutable. Operator actions below
only control when a valid gross/tare pair becomes an official business ticket.
*/

import type { ListQuery, Paginated } from "@/interfaces/api";
import type {
  ChainVerification,
  GatewayDevice,
  GatewayDtuBlock,
  GatewayInstallerManifest,
  RecyclingSite,
  RecyclingSitePayload,
  RuleParameter,
  Scale,
  ScalePayload,
  SessionTrace,
  WeighingRuleSet,
  WeighAnomalyRow,
  WeighSessionDetail,
  WeighSessionAttachment,
  WeighSessionRow,
  WeighSessionSummary,
} from "@/interfaces/weighing";
import { api, download, toastSuccess } from "@/services/api-client";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";

/**
 * Any one of these reads the yard list (`get_sites`'s permission_map). A page
 * that only offers the yard as a filter asks for the list when the reader
 * holds one, so a role without them (Finance, custom roles) is not shown
 * 「无法载入回收场列表」 and 「你没有权限做这件事。」 on every visit (JB207W).
 */
export const YARD_LIST_PERMISSIONS = [
  "yard.view",
  "task.assign",
  "weighing.operate",
  "deduction.create",
];

export function getSites(query: ListQuery): Promise<Paginated<RecyclingSite>> {
  return api.list<RecyclingSite>("/api/sites/get_sites/", query);
}

export function getSite(id: string): Promise<RecyclingSite> {
  return api.get<RecyclingSite>(`/api/sites/${id}/get_site/`);
}

export async function createSite(
  payload: RecyclingSitePayload,
): Promise<RecyclingSite> {
  const site = await api.post<RecyclingSite>("/api/sites/create_site/", payload);
  toastSuccess("sites.toast.created");
  return site;
}

export async function updateSite(
  id: string,
  payload: Partial<RecyclingSitePayload>,
): Promise<RecyclingSite> {
  const site = await api.patch<RecyclingSite>(
    `/api/sites/${id}/update_site/`,
    payload,
  );
  toastSuccess("sites.toast.updated");
  return site;
}

export async function deleteSite(id: string): Promise<void> {
  await api.delete(`/api/sites/${id}/delete_site/`);
  toastSuccess("sites.toast.removed");
}

/** 测试称重 (JB365): a test recycler's weighbridge and the order at its 地磅门口. */
export interface TestWeighingScale {
  id: string;
  code: string;
  name: string;
  site_name: string;
  is_active: boolean;
  busy: boolean;
  waiting: {
    dispatch: string;
    dispatch_no: string;
    direction: "GROSS" | "TARE";
    vehicle_plate: string;
    expires_at: string;
  } | null;
}

export interface TestWeighingRecycler {
  id: string;
  code: string;
  name: string;
  scales: TestWeighingScale[];
}

export async function getTestWeighingOptions(): Promise<TestWeighingRecycler[]> {
  const data = await api.get<{ results: TestWeighingRecycler[] }>("/api/scales/get_test_weighing_options/");
  return data.results;
}

/** 【开始测试称重】: the engine weighs the waiting order; answers with the 地磅单. */
export async function runTestWeighing(scale: string, weightKg: string): Promise<WeighSessionRow> {
  const row = await api.post<WeighSessionRow>("/api/scales/run_test_weighing/", { scale, weight_kg: weightKg });
  toastSuccess("jb365.testWeighing.doneToast", { session: row.session_no });
  return row;
}

export function getScales(query: ListQuery): Promise<Paginated<Scale>> {
  return api.list<Scale>("/api/scales/get_scales/", query);
}

export function getScale(id: string): Promise<Scale> {
  return api.get<Scale>(`/api/scales/${id}/get_scale/`);
}

export async function createScale(payload: ScalePayload): Promise<Scale> {
  const scale = await api.post<Scale>("/api/scales/create_scale/", payload);
  toastSuccess("scales.toast.created");
  return scale;
}

export async function updateScale(
  id: string,
  payload: Partial<ScalePayload>,
): Promise<Scale> {
  const scale = await api.patch<Scale>(
    `/api/scales/${id}/update_scale/`,
    payload,
  );
  toastSuccess("scales.toast.updated");
  return scale;
}

export async function deleteScale(id: string): Promise<void> {
  await api.delete(`/api/scales/${id}/delete_scale/`);
  toastSuccess("scales.toast.removed");
}

export function getGateways(
  scaleId: string,
): Promise<{ results: GatewayDevice[]; count: number }> {
  return api.get<{ results: GatewayDevice[]; count: number }>(
    `/api/scales/${scaleId}/get_gateways/`,
  );
}

/**
 * Register a gateway.
 *
 * The secret comes back exactly once, here. The platform stores it encrypted
 * and never serialises it again, so the caller has to show it to the installer
 * immediately — there is no second chance and no recovery, only rotation.
 */
export async function createGateway(
  scaleId: string,
  payload: { device_id: string; firmware_version?: string; notes?: string },
): Promise<{
  gateway: GatewayDevice;
  secret: string;
  integration_device: { id: string; device_type: string; device_id: string };
  installer_manifest: GatewayInstallerManifest;
}> {
  const result = await api.post<{
    gateway: GatewayDevice;
    secret: string;
    integration_device: { id: string; device_type: string; device_id: string };
    installer_manifest: GatewayInstallerManifest;
  }>(
    `/api/scales/${scaleId}/create_gateway/`,
    payload,
  );
  toastSuccess("gateways.toast.created");
  return result;
}

export async function rotateGatewaySecret(
  scaleId: string,
  gatewayId: string,
  reason: string,
  // The DTU registration token rotates with the secret, so the device has to
  // be reconfigured, not just re-keyed. Returning the block means the caller
  // can show the new commands at the same moment it shows the new secret.
): Promise<{ secret: string; dtu: GatewayDtuBlock }> {
  const result = await api.post<{ secret: string; dtu: GatewayDtuBlock }>(
    `/api/scales/${scaleId}/rotate_gateway_secret/`,
    { gateway: gatewayId, reason },
  );
  toastSuccess("gateways.toast.rotated");
  return result;
}

export async function revokeGateway(
  scaleId: string,
  gatewayId: string,
  reason: string,
): Promise<GatewayDevice> {
  const result = await api.post<GatewayDevice>(
    `/api/scales/${scaleId}/revoke_gateway/`,
    { gateway: gatewayId, reason },
  );
  toastSuccess("gateways.toast.revoked");
  return result;
}

export function getWeighSessions(
  query: ListQuery,
): Promise<Paginated<WeighSessionRow>> {
  return api.list<WeighSessionRow>(
    "/api/weigh-sessions/get_sessions/",
    query,
  );
}

export function getWeighAnomalies(
  query: ListQuery,
): Promise<Paginated<WeighAnomalyRow>> {
  return api.list<WeighAnomalyRow>(
    "/api/weigh-sessions/get_anomalies/",
    query,
  );
}

export function getWeighSession(id: string): Promise<WeighSessionDetail> {
  return api.get<WeighSessionDetail>(
    `/api/weigh-sessions/${id}/get_session/`,
  );
}

export async function confirmWeighTicket(
  id: string,
  note = "",
): Promise<WeighSessionDetail> {
  const ticket = await api.post<WeighSessionDetail>(
    `/api/weigh-sessions/${id}/confirm_ticket/`,
    { note },
  );
  toastSuccess("weighing.toast.confirmed");
  return ticket;
}

export async function voidWeighTicket(
  id: string,
  reason: string,
): Promise<WeighSessionDetail> {
  const ticket = await api.post<WeighSessionDetail>(
    `/api/weigh-sessions/${id}/void_ticket/`,
    { reason },
  );
  toastSuccess("weighing.toast.voided");
  return ticket;
}

export async function requestTicketReweigh(
  id: string,
  reason: string,
): Promise<WeighSessionDetail> {
  const result = await api.post<{
    ticket: WeighSessionDetail;
    gate_binding: unknown;
  }>(`/api/weigh-sessions/${id}/request_reweigh/`, { reason });
  toastSuccess("weighing.toast.reweighQueued");
  return result.ticket;
}

export async function uploadWeighAttachment(
  id: string,
  kind: WeighSessionAttachment["kind"],
  file: File,
): Promise<WeighSessionAttachment> {
  const body = new FormData();
  body.append("kind", kind);
  body.append("file", file);
  const attachment = await api.post<WeighSessionAttachment>(
    `/api/weigh-sessions/${id}/upload_attachment/`,
    body,
  );
  toastSuccess("weighing.toast.attachmentUploaded");
  return attachment;
}

/** Every reading, for replaying the weighing as a curve. */
export function getSessionTrace(id: string): Promise<SessionTrace> {
  return api.get<SessionTrace>(`/api/weigh-sessions/${id}/get_readings/`);
}

/**
 * Re-derive every hash and report any break.
 *
 * This is what turns "the readings cannot be modified" from a claim into
 * something a customer can check for themselves.
 */
export function verifySessionChain(id: string): Promise<ChainVerification> {
  return api.get<ChainVerification>(
    `/api/weigh-sessions/${id}/verify_session_chain/`,
  );
}

export function getWeighSummary(): Promise<WeighSessionSummary> {
  return api.get<WeighSessionSummary>("/api/weigh-sessions/get_summary/");
}

export function getRuleSets(
  query: ListQuery,
): Promise<Paginated<WeighingRuleSet>> {
  return api.list<WeighingRuleSet>(
    "/api/weighing-rules/get_rule_sets/",
    query,
  );
}

export function getEffectiveRules(
  scaleId: string,
): Promise<{ scale: string; ruleset: WeighingRuleSet; params: Record<string, number> }> {
  return api.get<{
    scale: string;
    ruleset: WeighingRuleSet;
    params: Record<string, number>;
  }>("/api/weighing-rules/get_effective_rules/", { scale: scaleId });
}

/** The tunable parameters, from the engine's own list rather than a copy. */
export async function getRuleParameters(): Promise<RuleParameter[]> {
  const data = await api.get<{ parameters: RuleParameter[] }>(
    "/api/weighing-rules/get_parameter_catalogue/",
  );
  return data.parameters;
}

/**
 * Publish the next version of a rule set.
 *
 * Never edits the current one. Sessions already judged keep the thresholds
 * that judged them, so widening a threshold cannot clear existing history.
 */
export async function publishRuleSet(payload: {
  scope: "PLATFORM" | "COMPANY" | "SCALE";
  scale?: string;
  params: Record<string, number>;
  reason?: string;
}): Promise<WeighingRuleSet> {
  const ruleset = await api.post<WeighingRuleSet>(
    "/api/weighing-rules/publish_rule_set/",
    payload,
  );
  toastSuccess("weighingRules.toast.published");
  return ruleset;
}


/**
 * The weighbridge ticket, as a PDF.
 *
 * Every word on the document travels in the request. The backend holds no
 * message catalogue — one copy of the translations, in one place — so it is
 * handed the labels already in the reader's language and lays out the page.
 *
 * Readable by both companies. A producer disputing a load needs the same sheet
 * the yard is holding, not a summary of it.
 */
export function printWeighTicket(
  sessionId: string,
  sessionNo: string,
  labels: Record<string, string>,
  /** JB220: MSE names the customer whose ticket it previews (`X-MSE-Company`). */
  options: { platformCompany?: string } = {},
): Promise<void> {
  return download(`/api/weigh-sessions/${sessionId}/print_ticket/`, {
    method: "POST",
    body: { labels },
    fallbackFilename: `${sessionNo}.pdf`,
    platformCompany: options.platformCompany,
  });
}

/** 回收称重记录 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportWeighSessions(request: ExportRequest): Promise<void> {
  return download("/api/weigh-sessions/export_sessions/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `weighing.${request.format}`,
  });
}

/** The recycler console's API surface.

Deductions and settlements live here rather than in the contractor service even
though a contractor uses them too. They belong to the flow that produces them —
a load arrives, is weighed, is argued over, is paid for — and splitting that by
which company is looking would put half a conversation in each file.
*/

import type { ListQuery, Paginated } from "@/interfaces/api";
import type { DriverLinkCloseRule } from "@/lib/driver-link";
import type { WasteDispatch } from "@/interfaces/contractor";
import type {
  Deduction,
  DeductionDecision,
  DeductionPayload,
  Driver,
  DriverDashboard,
  DriverSummary,
  DriverNotificationSettings,
  DriverPayload,
  DriverTask,
  DriverTaskDetail,
  DriverTaskPayload,
  FleetTaskHistory,
  GateArrival,
  GateBinding,
  OutboundWaiting,
  RecyclerSettings,
  Settlement,
  SettlementQuote,
  TransactionReport,
  TaskState,
  TaskSummary,
  Vehicle,
  VehiclePayload,
} from "@/interfaces/recycler";
import { api, download, toastSuccess } from "@/services/api-client";
import type { ExportRequest } from "@/services/contractor.service";

/** Loads on their way here. A contractor calling this correctly sees nothing. */
export function getIncoming(
  query: ListQuery,
): Promise<Paginated<WasteDispatch>> {
  return api.list<WasteDispatch>("/api/dispatches/get_incoming/", query);
}

export async function collectDispatch(
  id: string,
  recyclerReference: string,
): Promise<WasteDispatch> {
  const dispatch = await api.post<WasteDispatch>(
    `/api/dispatches/${id}/collect_dispatch/`,
    { recycler_reference: recyclerReference },
  );
  toastSuccess("incoming.toast.collected");
  return dispatch;
}

export function getVehicles(query: ListQuery): Promise<Paginated<Vehicle>> {
  return api.list<Vehicle>("/api/vehicles/get_vehicles/", query);
}

export function getVehicle(id: string): Promise<Vehicle> {
  return api.get<Vehicle>(`/api/vehicles/${id}/get_vehicle/`);
}

export function getRecyclerSettings(): Promise<RecyclerSettings> {
  return api.get<RecyclerSettings>("/api/recycler-settings/get-settings/");
}

export async function updateRecyclerSettings(
  payload: Partial<
    Pick<
      RecyclerSettings,
      | "system_notifications"
      | "email_notifications"
      | "push_notifications"
      | "deduction_confirmation_kg"
      | "ai_cctv_enabled"
      | "anpr_enabled"
    >
  >,
): Promise<RecyclerSettings> {
  const settings = await api.patch<RecyclerSettings>(
    "/api/recycler-settings/update-settings/",
    payload,
  );
  toastSuccess("recyclerCompanySettings.toast.saved");
  return settings;
}

function fleetPayload(
  payload: Partial<DriverPayload | VehiclePayload>,
): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue;
    if (value instanceof File) data.append(key, value);
    else data.append(key, value === null ? "" : String(value));
  }
  return data;
}

export async function updateVehicle(
  id: string,
  payload: Partial<VehiclePayload>,
): Promise<Vehicle> {
  const vehicle = await api.patch<Vehicle>(
    `/api/vehicles/${id}/update_vehicle/`,
    fleetPayload(payload),
  );
  toastSuccess("vehicles.toast.updated");
  return vehicle;
}

export async function deleteVehicle(id: string): Promise<void> {
  await api.delete(`/api/vehicles/${id}/delete_vehicle/`);
  toastSuccess("vehicles.toast.removed");
}

export function getVehicleHistory(
  id: string,
  query: ListQuery = {},
): Promise<Paginated<FleetTaskHistory>> {
  return api.list<FleetTaskHistory>(
    `/api/vehicles/${id}/get_history/`,
    query,
  );
}

export function getDrivers(query: ListQuery): Promise<Paginated<Driver>> {
  return api.list<Driver>("/api/drivers/get_drivers/", query);
}

export function getDriverSummary(): Promise<DriverSummary> {
  return api.get<DriverSummary>("/api/drivers/get_summary/");
}

export async function acceptDispatch(
  id: string,
  input: {
    recyclerReference: string;
    proposedCollectionAt: string;
    proposedCollectionNote?: string;
  },
): Promise<WasteDispatch> {
  const dispatch = await api.post<WasteDispatch>(
    `/api/dispatches/${id}/accept_dispatch/`,
    {
      recycler_reference: input.recyclerReference,
      proposed_collection_at: input.proposedCollectionAt,
      proposed_collection_note: input.proposedCollectionNote ?? "",
    },
  );
  toastSuccess("incoming.toast.accepted");
  return dispatch;
}

export function getDriver(id: string): Promise<Driver> {
  return api.get<Driver>(`/api/drivers/${id}/get_driver/`);
}

export function getMyDriverProfile(): Promise<Driver> {
  return api.get<Driver>("/api/drivers/get_my_profile/");
}

export function updateMyDriverSettings(
  payload: DriverNotificationSettings,
): Promise<Driver> {
  return api.patch<Driver>("/api/drivers/update_my_settings/", payload);
}

export async function updateDriver(
  id: string,
  payload: Partial<DriverPayload>,
): Promise<Driver> {
  const driver = await api.patch<Driver>(
    `/api/drivers/${id}/update_driver/`,
    fleetPayload(payload),
  );
  toastSuccess("drivers.toast.updated");
  return driver;
}

export async function deleteDriver(id: string): Promise<void> {
  await api.delete(`/api/drivers/${id}/delete_driver/`);
  toastSuccess("drivers.toast.removed");
}

export function getDriverHistory(
  id: string,
  query: ListQuery = {},
): Promise<Paginated<FleetTaskHistory>> {
  return api.list<FleetTaskHistory>(
    `/api/drivers/${id}/get_history/`,
    query,
  );
}

export function getTasks(query: ListQuery): Promise<Paginated<DriverTask>> {
  return api.list<DriverTask>("/api/tasks/get_tasks/", query);
}

export function getTaskSummary(): Promise<TaskSummary> {
  return api.get<TaskSummary>("/api/tasks/get_summary/");
}

export function getDriverDashboard(): Promise<DriverDashboard> {
  return api.get<DriverDashboard>("/api/tasks/get_driver_dashboard/");
}

export function getTask(id: string): Promise<DriverTaskDetail> {
  return api.get<DriverTaskDetail>(`/api/tasks/${id}/get_task/`);
}

export async function createTask(
  payload: DriverTaskPayload,
): Promise<DriverTaskDetail> {
  const task = await api.post<DriverTaskDetail>(
    "/api/tasks/create_task/",
    payload,
  );
  toastSuccess("tasks.toast.created");
  return task;
}

export async function updateTask(
  id: string,
  payload: Partial<DriverTaskPayload>,
): Promise<DriverTaskDetail> {
  const task = await api.patch<DriverTaskDetail>(
    `/api/tasks/${id}/update_task/`,
    payload,
  );
  toastSuccess("tasks.toast.updated");
  return task;
}

/**
 * 「发送链接」 / 「重新发送链接」 for a running trip. The new link replaces the
 * old one, which stops working at once; `link_url` is the only copy.
 */
export function sendTaskLink(
  id: string,
  payload: { close_rule?: DriverLinkCloseRule; idle_days?: number } = {},
): Promise<DriverTaskDetail> {
  return api.post<DriverTaskDetail>(`/api/tasks/${id}/send_link/`, payload);
}

export async function cancelTask(
  id: string,
  reason: string,
): Promise<DriverTaskDetail> {
  const task = await api.post<DriverTaskDetail>(
    `/api/tasks/${id}/cancel_task/`,
    { reason },
  );
  toastSuccess("tasks.toast.cancelled");
  return task;
}

/**
 * Close a trip that reached the yard and was never weighed.
 *
 * Recorded as "could not complete" rather than cancelled: the driver did go
 * and the load did come back, and the record has to keep saying so. Until this
 * existed the trip had no exit at all and the driver stayed occupied for good.
 */
export async function closeTask(
  id: string,
  reason: string,
): Promise<DriverTaskDetail> {
  const task = await api.post<DriverTaskDetail>(
    `/api/tasks/${id}/close_task/`,
    { reason },
  );
  toastSuccess("tasks.toast.closed");
  return task;
}

/**
 * Move a trip one step.
 *
 * There is no way to set a state directly, here or on the server. Every change
 * goes through the transition table, so a load cannot be marked collected
 * without someone having driven anywhere.
 */
export async function advanceTask(
  id: string,
  payload: {
    state: TaskState;
    latitude?: string;
    longitude?: string;
    notes?: string;
    reason?: string;
  },
): Promise<DriverTaskDetail> {
  const task = await api.post<DriverTaskDetail>(
    `/api/tasks/${id}/advance_task/`,
    payload,
  );
  toastSuccess("tasks.toast.advanced");
  return task;
}

/**
 * Attach a photograph to a trip.
 *
 * Multipart, so the browser sets its own boundary — the client leaves the
 * Content-Type alone for FormData for exactly that reason.
 */
export async function addTaskPhoto(
  id: string,
  file: File,
  kind = "LOADING",
): Promise<unknown> {
  const body = new FormData();
  body.append("image", file);
  body.append("kind", kind);
  const photo = await api.post(`/api/tasks/${id}/add_photo/`, body);
  toastSuccess("driver.toast.photoSent");
  return photo;
}

/**
 * JB431 地磅门口 【上磅】 (客户 12-17 事项 8): only the plate. The server finds
 * the order, the lorry and whether it is the first or the second weighing -
 * the same matcher a plate camera goes through.
 */
export async function queueByPlate(payload: {
  scale: string;
  vehicle_plate: string;
}): Promise<GateBinding> {
  const binding = await api.post<GateBinding>(
    "/api/weigh-sessions/queue_by_plate/",
    payload,
  );
  toastSuccess("jb431.gate.toast", { plate: binding.expected_plate || payload.vehicle_plate });
  return binding;
}

/** JB410 地磅门口 【进货】: today's orders to weigh. */
export function getGateArrivals(scaleId: string): Promise<GateArrival[]> {
  // JB420: an empty scale id (none installed yet) is left out of the query;
  // the list does not depend on a weighbridge.
  return api.get<GateArrival[]>("/api/weigh-sessions/gate_arrivals/", {
    scale: scaleId || undefined,
  });
}

/** JB410 【空车上磅】: a buyer's empty lorry about to drive on. */
export async function queueOutbound(payload: {
  scale: string;
  buyer: string;
  vehicle_plate: string;
  materials: string[];
}): Promise<GateBinding> {
  const binding = await api.post<GateBinding>(
    "/api/weigh-sessions/queue_outbound/",
    payload,
  );
  toastSuccess("gate.toast.scanned");
  return binding;
}

/** JB410: the yard's active buyers, names only, for 【出货】 at the gate. */
export function getGateBuyers(): Promise<
  { id: string; company_name: string; buyer_no: string }[]
> {
  return api.get("/api/weigh-sessions/gate_buyers/");
}

/** JB410: buyer lorries weighed empty, waiting to be loaded. */
export function getOutboundWaiting(): Promise<OutboundWaiting[]> {
  return api.get<OutboundWaiting[]>("/api/weigh-sessions/gate_outbound_waiting/");
}

/** JB410 【装货后上磅】: the same lorry, loaded, drives on again. */
export async function queueOutboundLoaded(
  scaleId: string,
  tareSessionId: string,
): Promise<GateBinding> {
  const binding = await api.post<GateBinding>(
    "/api/weigh-sessions/queue_outbound_loaded/",
    { scale: scaleId, tare_session: tareSessionId },
  );
  toastSuccess("gate.toast.scanned");
  return binding;
}

export function getGateBinding(scaleId: string): Promise<GateBinding | null> {
  return api.get<GateBinding | null>("/api/weigh-sessions/get_gate_binding/", {
    scale: scaleId,
  });
}

export async function clearGateBinding(scaleId: string): Promise<void> {
  await api.post("/api/weigh-sessions/clear_gate_binding/", { scale: scaleId });
  toastSuccess("gate.toast.cleared");
}

/**
 * Record that a person let the vehicle through when the barrier did not answer.
 *
 * Not a command: nothing is being asked to open. Somebody walked over and
 * lifted it, and the reason they give is the only account of why a lorry moved
 * without a controller ever reporting that it opened.
 */
export async function manualRelease(
  scaleId: string,
  reason: string,
): Promise<GateBinding> {
  const binding = await api.post<GateBinding>(
    "/api/weigh-sessions/manual_release/",
    { scale: scaleId, reason },
  );
  toastSuccess("gate.toast.manualReleased");
  return binding;
}

export function getDeductions(query: ListQuery): Promise<Paginated<Deduction>> {
  return api.list<Deduction>("/api/deductions/get_deductions/", query);
}

export function getDeduction(id: string): Promise<Deduction> {
  return api.get<Deduction>(`/api/deductions/${id}/get_deduction/`);
}

export async function createDeduction(
  payload: DeductionPayload,
): Promise<Deduction> {
  const deduction = await api.post<Deduction>(
    "/api/deductions/create_deduction/",
    payload,
  );
  toastSuccess("deductions.toast.created");
  return deduction;
}

/**
 * Attach more evidence to a deduction already raised.
 *
 * Only the recycler that raised it may add to it, and the backend enforces
 * that. This exists because the argument about a deduction usually happens
 * after it is raised: the producer disputes it, and the yard has another
 * photo of the contamination that nobody had uploaded. Without this the only
 * way to add that photo was to void the deduction and raise it again.
 */
export async function addDeductionPhoto(
  id: string,
  image: File,
  caption: string,
): Promise<void> {
  const body = new FormData();
  body.append("image", image);
  if (caption.trim()) body.append("caption", caption.trim());
  await api.post(`/api/deductions/${id}/add_photo/`, body);
  toastSuccess("deductions.toast.photoAdded");
}

/** The producer's answer. Only they can send it; the backend checks. */
export async function respondToDeduction(
  id: string,
  decision: DeductionDecision,
  note: string,
): Promise<Deduction> {
  const deduction = await api.post<Deduction>(
    `/api/deductions/${id}/respond_to_deduction/`,
    { decision, note },
  );
  toastSuccess("deductions.toast.answered");
  return deduction;
}

/** JB346c 「修改扣杂」 after the producer asked for a 复检. */
export function reviseDeduction(id: string, weight_kg: string, reason: string): Promise<Deduction> {
  return api.post<Deduction>(`/api/deductions/${id}/revise_deduction/`, { weight_kg, reason });
}

/** JB346c 「撤回扣杂」, with the reason. */
export function withdrawDeduction(id: string, reason: string): Promise<Deduction> {
  return api.post<Deduction>(`/api/deductions/${id}/withdraw_deduction/`, { reason });
}

/** JB346c 「无须结算，结束订单」, with the reason. */
export function closeWithoutSettlement(dispatch: string, reason: string): Promise<unknown> {
  return api.post<unknown>("/api/settlements/close_without_settlement/", { dispatch, reason });
}

export function getSettlements(
  query: ListQuery,
): Promise<Paginated<Settlement>> {
  return api.list<Settlement>("/api/settlements/get_settlements/", query);
}

export function getSettlement(id: string): Promise<Settlement> {
  return api.get<Settlement>(`/api/settlements/${id}/get_settlement/`);
}

export function getTransactionReport(
  query: ListQuery,
): Promise<TransactionReport> {
  return api.get<TransactionReport>(
    "/api/settlements/get_transaction_report/",
    query,
  );
}

export function exportTransactions(request: ExportRequest): Promise<void> {
  const { page, page_size, ...query } = request.query;
  void page;
  void page_size;
  return download("/api/settlements/export_transactions/", {
    method: "POST",
    query,
    body: {
      format: request.format,
      title: request.title,
      subtitle: request.subtitle ?? "",
      empty_label: request.emptyLabel ?? "",
      columns: request.columns,
    },
    fallbackFilename: `transactions.${request.format}`,
  });
}

/** The working, before either side commits to it. Readable by both. */
export function getSettlementQuote(
  dispatchId: string,
  unitPrice?: string,
  /** JB432: which lorry, on an order with several (each is settled alone). */
  task?: string,
): Promise<SettlementQuote> {
  return api.get<SettlementQuote>("/api/settlements/get_quote/", {
    dispatch: dispatchId,
    ...(task ? { task } : {}),
    ...(unitPrice ? { unit_price: unitPrice } : {}),
  });
}

export async function issueSettlement(payload: {
  dispatch: string;
  /** JB432: the lorry it settles; required on an order with several. */
  task?: string;
  unit_price: string;
  notes?: string;
}): Promise<Settlement> {
  const settlement = await api.post<Settlement>(
    "/api/settlements/issue_settlement/",
    payload,
  );
  toastSuccess("settlements.toast.issued");
  return settlement;
}

export async function lockSettlement(
  id: string,
  reason: string,
): Promise<Settlement> {
  const settlement = await api.post<Settlement>(
    `/api/settlements/${id}/lock_settlement/`,
    { reason },
  );
  toastSuccess("settlements.toast.locked");
  return settlement;
}

export async function recordPayment(
  id: string,
  payload: {
    amount: string;
    paid_on: string;
    method: string;
    reference?: string;
    notes?: string;
  },
  /** 凭证文件 (JB207-6): sent as a form only when there is one. */
  proofFile?: File | null,
): Promise<unknown> {
  let body: typeof payload | FormData = payload;
  if (proofFile) {
    const form = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      if (value !== undefined) form.append(key, value);
    }
    form.append("document", proofFile);
    body = form;
  }
  const payment = await api.post(
    `/api/settlements/${id}/record_payment/`,
    body,
  );
  toastSuccess("settlements.toast.paymentRecorded");
  return payment;
}

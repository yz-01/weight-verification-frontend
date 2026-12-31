/**
 * 地磅单 (JB409, 客户 12-12b 事项 6 / 7): one weighing ticket on one page.
 *
 * `GET /api/weigh-sessions/<id>/get_ticket/` answers the whole page - the
 * ticket (the GROSS pass; a TARE pass opens its gross), both passes with
 * their time and plate-camera photos, the load's deductions, its settlement
 * and payments, and which buttons the reader may press (with the reason a
 * locked one is locked). No rule settings, gateways or device ids.
 */

import type { Deduction, Settlement } from "@/interfaces/recycler";
import type { AnomalyCode, WeighSessionRow } from "@/interfaces/weighing";

/** 称重记录 list row: the session row plus the 地磅单 list's columns. */
export interface WeighTicketRow extends WeighSessionRow {
  contractor_name?: string | null;
  private_customer_name?: string | null;
  waste_type?: string | null;
  settled_weight_kg?: string | null;
  /** JB410: INBOUND (default) or OUTBOUND (出货过磅). */
  purpose?: "INBOUND" | "OUTBOUND" | string;
  /** JB410: the 出货 record an outbound weighing belongs to. */
  outbound_summary?: WeighTicketOutbound | null;
  /** JB432: the lorry's trip, when the server names it. */
  task?: string | null;
}

export interface WeighTicketOutbound {
  outbound_id?: string;
  outbound_no?: string;
  buyer_name?: string;
  /** Walk 12-12b: the material types ticked at the 地磅门口 (出货材料). */
  materials?: string[];
}

export interface WeighTicketPhoto {
  id: string;
  url: string;
  captured_at: string;
  /** `camera`: the plate camera sent it; `upload`: added by hand before JB409. */
  source: "camera" | "upload";
}

/** JB413 (客户 12-14 图11): which slot a pass's picture goes in. */
export type WeighPhotoView = "FRONT" | "REAR" | "INDICATOR" | "OTHER";

export interface WeighTicketCameraPhoto extends WeighTicketPhoto {
  view: WeighPhotoView;
}

/** JB413: 车牌识别（ANPR）of a pass - only when a plate camera's read opened it. */
export interface WeighTicketAnpr {
  plate: string;
  read_at: string;
  /** 0-100, as text; null when the camera did not say. */
  confidence: string | null;
}

/** JB413: 仪表编号 / 地磅编号 / 称重模式 / 稳定范围 / 通讯状态 of one pass. */
export interface WeighTicketPassFacts {
  instrument_no: string | null;
  scale_code: string;
  weighing_mode: string | null;
  /** ± kg the engine allowed; null when unknown (then not shown). */
  stable_range_kg: string | null;
  communication_ok: boolean;
  stable: boolean;
}

export interface WeighTicketPass {
  session_id: string | null;
  session_no: string | null;
  weight_kg: string | null;
  weighed_at: string | null;
  photos: WeighTicketPhoto[];
  /** Tare only: the vehicle's stored 固定皮重 was used (no tare pass). */
  stored?: boolean;
  stored_on?: string | null;
  /** JB413: every picture of the pass with its slot (车头 / 车尾 / 仪表 / 其他). */
  camera_photos?: WeighTicketCameraPhoto[];
  anpr?: WeighTicketAnpr | null;
  facts?: WeighTicketPassFacts | null;
  /** Not normal, waiting for the 公司管理员; `findings` say why. */
  held?: boolean;
  findings?: AnomalyCode[];
  /** 人工通过, shown to the builder too. */
  released?: { at: string; by: string; reason: string; same_person: boolean } | null;
}

/** JB413 (客户 12-14 图11 「操作日志」): one line - when, what, who. */
export type OperationLogKind =
  | "REWEIGH_OF"
  | "GROSS_WEIGHED"
  | "TARE_WEIGHED"
  | "NET_DONE"
  | "CONFIRMED"
  | "VOIDED"
  | "REWEIGH_REQUESTED"
  | "RELEASED"
  | "DEDUCTION_ADDED"
  | "DEDUCTION_AUTO_ACCEPTED"
  | "DEDUCTION_AGREED"
  | "DEDUCTION_REJECTED"
  | "DEDUCTION_RECHECK"
  | "DEDUCTION_WITHDRAWN"
  | "SETTLEMENT_ISSUED"
  | "PAYMENT_RECORDED"
  | "ARCHIVED";

export interface OperationLogEntry {
  at: string;
  kind: OperationLogKind;
  who: string;
  weight_kg?: string;
  amount?: string | null;
  currency?: string;
  reason?: string;
  reweigh_of_no?: string;
  /** JB431: the system confirmed it after the second weighing; nobody did. */
  auto?: boolean;
}

/** JB413 地磅门口 (客户 12-14 图10): the weighbridge right now. */
export interface GateLive {
  scale: { id: string; code: string; name: string };
  reading: { weight_kg: string; unit: string; at: string | null; stable: boolean | null } | null;
  online: boolean;
  last_heard_at: string | null;
  has_gateway: boolean;
  cameras: { key: string; view: WeighPhotoView; photo: { url: string; captured_at: string } | null }[];
}

export interface WeighTicketOrder {
  id: string;
  dispatch_no: string;
  contractor_name: string;
  project_name: string;
  project_code: string;
  state: string;
}

export type WeighTicketActionKey =
  | "confirm"
  | "void"
  | "reweigh"
  | "reweigh_empty"
  | "review"
  | "add_deduction"
  | "respond_deduction"
  | "settle"
  | "record_payment"
  | "archive"
  | "print";

/** Why a button is locked - words under `jb409.reason.<code>`. */
export type WeighTicketReason =
  | "no_permission"
  | "ticket_not_pending"
  | "ticket_not_confirmed"
  | "no_order"
  | "order_cancelled"
  | "settlement_archived"
  | "settlement_issued"
  | "settlement_not_issued"
  | "deductions_open"
  // JB432: a load weighed with no lorry named waits for the named ones.
  | "trips_unfinished"
  // JB431: the ticket itself is voided - nothing is settled on it.
  | "ticket_voided"
  // JB431: why 作废 / 重新过磅 is refused - money or goods depend on the ticket.
  | "ticket_not_voidable"
  | "outbound_recorded"
  | "intake_recorded"
  | "einvoice_uploaded"
  | "stock_used"
  | "not_held"
  | "admin_only"
  | "no_empty_pass"
  | "empty_too_late";

export interface WeighTicketAction {
  allowed: boolean;
  reason: WeighTicketReason | null;
}

export interface WeighTicketWaiting {
  id: string;
  opened_id: string;
  session_no: string;
  ticket_status: WeighSessionRow["ticket_status"];
  viewer: "RECYCLER" | "CONTRACTOR";
  /** The builder before the recycler confirmed: only this, and the wait. */
  waiting_for_recycler: true;
  recycler_company_name: string;
  order: WeighTicketOrder | null;
}

export interface WeighTicket extends WeighTicketRow {
  opened_id: string;
  viewer: "RECYCLER" | "CONTRACTOR";
  waiting_for_recycler: false;
  recycler_company_name: string;
  order: WeighTicketOrder | null;
  stable_at: string | null;
  first_reading_hash: string;
  last_reading_hash: string;
  gross_pass: WeighTicketPass;
  tare_pass: WeighTicketPass | null;
  deductions: Deduction[];
  deduction_weight_kg: string | null;
  open_deductions: number;
  settlement: Settlement | null;
  settlement_waived: { at: string; reason: string } | null;
  actions: Record<
    Exclude<WeighTicketActionKey, "void" | "reweigh" | "reweigh_empty" | "review">,
    WeighTicketAction
  > &
    Partial<Record<"void" | "reweigh" | "reweigh_empty" | "review", WeighTicketAction>>;
  /** JB413: 操作日志, oldest first. */
  operation_log?: OperationLogEntry[];
  /** JB426 (客户 12-15 事项 5): 第N车 this ticket weighed. */
  trip_no?: number | null;
  /** JB426 / JB432: set when the order has more than one lorry; every figure here is this ticket's own lorry. */
  order_lorries?: {
    trip_count: number;
    unfinished_trips: number[];
  } | null;
}

export type WeighTicketResponse = WeighTicket | WeighTicketWaiting;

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
import type { WeighSessionRow } from "@/interfaces/weighing";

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

export interface WeighTicketPass {
  session_id: string | null;
  session_no: string | null;
  weight_kg: string | null;
  weighed_at: string | null;
  photos: WeighTicketPhoto[];
  /** Tare only: the vehicle's stored 固定皮重 was used (no tare pass). */
  stored?: boolean;
  stored_on?: string | null;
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
  | "deductions_open";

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
  actions: Record<WeighTicketActionKey, WeighTicketAction>;
}

export type WeighTicketResponse = WeighTicket | WeighTicketWaiting;

/**
 * JB414 (客户 12-14 图10 / 图11): the builder's e-Invoice on a 地磅单, and an
 * order's 派车进度 + 实时位置.
 *
 * - `GET /api/ticket-einvoices/get_for_ticket/?session=<id>` and
 *   `POST /api/ticket-einvoices/upload_einvoice/` (settlement/einvoice.py).
 * - `GET /api/order-progress/<dispatch>/get_progress/` (waste/order_progress.py).
 */

export interface TicketEInvoice {
  id: string;
  invoice_no: string;
  /** The file's address. */
  document: string;
  file_name: string;
  notes: string;
  /** The upload this one replaced (「重新上传」), or null. */
  replaces: string | null;
  created_at: string;
  uploaded_by_name: string;
  uploaded_by_company: string;
}

/** Why the upload button is greyed - words under `jb414.docs.reason.<code>`. */
export type EInvoiceBlockedReason = "not_builder" | "ticket_not_confirmed" | "no_permission" | "no_order";

export interface TicketEInvoiceCard {
  session_id: string;
  viewer: "RECYCLER" | "CONTRACTOR";
  /** The e-Invoice in force: the newest upload. */
  current: TicketEInvoice | null;
  /** Earlier uploads it replaced, newest first. Never deleted. */
  history: TicketEInvoice[];
  can_upload: boolean;
  upload_blocked_reason: EInvoiceBlockedReason | null;
}

export type OrderStepKey = "DISPATCHED" | "DEPARTED" | "ARRIVED" | "WEIGH_IN" | "WEIGH_OUT" | "COMPLETED";

export interface OrderStep {
  key: OrderStepKey;
  /** done: filled; current: lit; todo: grey. */
  status: "done" | "current" | "todo";
  /** null on a step the order got past without a record of its own. */
  at: string | null;
  /** Who: the dispatcher, the driver, the lorry's plate (weighing), the settler. */
  by: string;
  /** 出磅 by the lorry's stored empty weight (固定皮重). */
  stored_tare?: boolean;
  /** JB426: on an order with several lorries, which 第N车 the step is of. */
  trip_no?: number;
}

/** JB426: one lorry of a multi-lorry order with its latest GPS point. */
export interface OrderLorryPosition {
  task_id: string;
  trip_no: number | null;
  driver_name: string;
  vehicle_plate: string;
  task_state: string;
  in_transit: boolean;
  latest: OrderLocationPoint | null;
}

export interface OrderLocationPoint {
  latitude: string;
  longitude: string;
  occurred_at: string;
}

export interface OrderLocation {
  task_id: string | null;
  task_state: string | null;
  driver_name: string;
  vehicle_plate: string;
  /** The trip is running: the page keeps asking every 15 s. */
  in_transit: boolean;
  latest: (OrderLocationPoint & { accuracy_m: string | null; uploaded_at: string }) | null;
  /** Today's samples of the trip, oldest first. */
  route: OrderLocationPoint[];
  /** JB426: 第N车 of the lorry the map follows (several lorries only). */
  trip_no?: number | null;
  /** JB426: every lorry of an order with several, each with its latest point. */
  lorries?: OrderLorryPosition[];
}

export interface OrderProgress {
  dispatch_id: string;
  dispatch_no: string;
  cancelled: boolean;
  steps: OrderStep[];
  location: OrderLocation;
}

import type { RecordedBy } from "@/interfaces/recorder";

/** Waste leaving site, and the recycling loop it opens (requirement 8). */

/** Units requirement 8.2.8 lists. `PIECE` is the code for the customer's "Unit". */
export type WasteUnit = "TONNE" | "KG" | "M3" | "BAG" | "PIECE" | "OTHER";

export const WASTE_UNITS: WasteUnit[] = [
  "TONNE",
  "KG",
  "M3",
  "BAG",
  "PIECE",
  "OTHER",
];

/**
 * Where a waste-out record is in its life.
 *
 * A field submission is approved before the office can send a recycle order.
 */
export type WasteOutgoingStatus =
  | "DRAFT"
  | "PENDING_APPROVAL"
  /** 「待总部审批」 (JB363): the project manager sent it on with 【提交总部审批】. */
  | "PENDING_HQ"
  | "RETURNED"
  | "APPROVED"
  | "ORDERED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export interface WasteCategory {
  id: string;
  code: string;
  /** What is stored. */
  name: string;
  /** 中文名称 / 英文名称 (JB323): what the editor edits; blank on a row with its one name. */
  name_zh?: string;
  name_en?: string;
  /**
   * What every screen shows (2026-10-09): a system preset in the reader's
   * language - 「Scrap Metal」 reads 废金属（旧） to a Chinese reader - and a
   * company's own category, or a renamed preset, exactly as typed.
   */
  label: string;
  /** Which `waste.WasteType` a dispatch raised from this category declares. */
  dispatch_type: string;
  description: string;
  sort_order: number;
  /** A platform preset. Deletable while no record uses it (I35). */
  is_system: boolean;
  is_active: boolean;
  /**
   * One of the seven pre-X6 presets: kept on the records that cite it, never
   * offered for a new one, and it cannot be switched back on (2026-10-09).
   */
  is_retired: boolean;
  /** Waste records filed under this category, company-wide (D-125). */
  record_count: number;
  /** A project's own 分类组 (I11); null - the company-wide list. */
  group?: string | null;
  group_name?: string | null;
  /** Two levels (I11, ID3). */
  parent?: string | null;
  parent_name?: string | null;
  /** The fixed 「其他」 (ID43): whoever chooses it types what it is. */
  is_other?: boolean;
  created_at: string;
  updated_at: string;
}

export interface WasteOutgoingPhoto {
  id: string;
  image: string;
  /** The 8.2.6 derivative. Blank when the renderer was unavailable. */
  watermarked: string;
  caption: string;
  captured_at: string | null;
  latitude: string | null;
  longitude: string | null;
  device_id: string;
  client_event_id: string;
  created_at: string;
}

export interface WasteOutgoingRecord extends RecordedBy {
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  reference_no: string;
  project: string;
  project_name: string;
  category: string;
  /** In the reader's language for a system preset (2026-10-09). */
  category_name: string;
  category_code: string;
  /**
   * Raised in the back office on the site's behalf (confirmation item 37):
   * no phone GPS, and photos optional.
   */
  raised_by_office: boolean;
  quantity: string | null;
  unit: string;
  note: string;
  status: WasteOutgoingStatus;
  captured_at: string | null;
  latitude: string | null;
  longitude: string | null;
  device_id: string;
  client_event_id: string;
  submitted_at: string | null;
  submitted_by: string | null;
  submitted_by_name: string | null;
  site_contact_name: string;
  site_contact_phone: string;
  /**
   * Where the lorry is sent. `pickup_address_source` is the half that matters
   * afterwards: a wrong typed address and a wrong project address read the
   * same, and they are two different conversations.
   */
  pickup_address: string;
  pickup_address_source: "MANUAL" | "PROJECT" | "";
  reviewed_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  review_note: string;
  /**
   * The handover trail. `delegated_to` is null while the application is still
   * head office's to decide, which is the normal state: head office reads
   * every one and passes on the ones it chooses to, one at a time.
   */
  delegated_to: string | null;
  delegated_to_name: string | null;
  delegated_by: string | null;
  delegated_by_name: string | null;
  delegated_at: string | null;
  delegation_note: string;
  recycler: string | null;
  recycler_name: string | null;
  dispatch: string | null;
  dispatch_no: string | null;
  dispatch_state: string | null;
  /** Who the recycler assigned (D-222). */
  driver_name?: string | null;
  proposed_collection_at: string | null;
  proposed_collection_note: string;
  confirmed_collection_at: string | null;
  confirmed_collection_note: string;
  collection_plan_confirmed_at: string | null;
  ordered_at: string | null;
  ordered_by: string | null;
  ordered_by_name: string | null;
  completed_at: string | null;
  cancel_reason: string;
  recorded_by_name: string | null;
  photos: WasteOutgoingPhoto[];
  created_at: string;
  updated_at: string;
  /**
   * JB363 (spec round 42 contract, 客户 12-07 事项 22 / 23 / 26): 【批准】 (or why
   * it is locked) and 【提交总部审批】 for this reader, and who sent it on.
   * Absent from an older backend.
   */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  approve_blocked_reason?: string | null;
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  submitted_to_head_office_note?: string;
}

/** The twelve stages of 8.2.12, in the order the customer lists them. */
export type MilestoneKey =
  | "ORDER_SENT"
  | "RECYCLER_ACCEPTED"
  | "DRIVER_ASSIGNED"
  | "DRIVER_EN_ROUTE"
  | "DRIVER_ARRIVED"
  | "LOADED"
  | "LEFT_SITE"
  | "ARRIVED_AT_PLANT"
  | "WEIGHED"
  | "COMPLETED"
  | "SETTLED";

export interface TrackingMilestone {
  key: MilestoneKey;
  at: string | null;
  done: boolean;
}

/**
 * 8.2.13 read-back.
 *
 * There is no first/second weight pair stored on one row: each weighbridge pass
 * is its own session. At a stored-tare yard the second pass does not exist at
 * all and the server derives it, which is why `second_weight_kg` can be null on
 * a load that is fully weighed.
 */
export interface WasteWeighing {
  session_id: string;
  session_no: string;
  first_weight_kg: string | null;
  second_weight_kg: string | null;
  net_weight_kg: string | null;
  state: string;
  verdict: string;
  requires_review: boolean;
  anomalies: string[];
  weighed_at: string | null;
  /** JB365: weighed by MSE's 测试称重. */
  is_test?: boolean;
  /** The 地磅单 status: printed and shown to the builder only once CONFIRMED (JB409). */
  ticket_status?: string;
  /** JB426 (客户 12-15 事项 5): lorries sent on the order (not cancelled / failed). */
  trip_count?: number;
}

/** JB426: one lorry's own weigh ticket on the order. */
export interface WasteTripTicket {
  session_id: string;
  session_no: string;
  net_weight_kg: string | null;
  ticket_status: string;
  weighed_at: string | null;
}

export interface WasteTaskPhoto {
  id: string;
  kind: string;
  image: string;
  /** The stamped copy: project, time and GPS rendered into the pixels. */
  watermarked: string | null;
  caption: string;
  latitude: string | null;
  longitude: string | null;
  taken_at: string | null;
}

export interface WasteDriverPosition {
  id: string;
  event_type: string;
  latitude: string;
  longitude: string;
  accuracy_m: string | null;
  occurred_at: string;
  uploaded_at: string;
  geofence_result: "INSIDE" | "OUTSIDE" | "NOT_EVALUATED";
}

export interface WasteCollectionTask {
  id: string;
  task_no: string;
  /** JB426: 第N车 on the order. */
  trip_no?: number | null;
  /** JB426: this lorry's own weigh ticket (not voided), if weighed. */
  weighing?: WasteTripTicket | null;
  state: string;
  driver_name: string;
  vehicle_plate: string;
  scheduled_for: string | null;
  latest_position: WasteDriverPosition | null;
  route: WasteDriverPosition[];
  photos: WasteTaskPhoto[];
}

export interface WasteSettlementSummary {
  id?: string;
  settlement_no?: string;
  /** JB365: settled from a 测试称重 - 「测试（不计入佣金账单）」. */
  is_test?: boolean;
  state?: string;
  net_weight_kg: string | null;
  deduction_weight_kg: string | null;
  settled_weight_kg: string | null;
  unit_price: string | null;
  total_amount: string | null;
  currency: string;
  issued_at: string | null;
  amount_paid: string;
  outstanding: string | null;
  /** JB404: 多付 - paid above the total. */
  overpaid_amount?: string | null;
  /** JB432: the lorry it settles, on an order with several (第N车). */
  task?: string | null;
  trip_no?: number | null;
  vehicle_plate?: string | null;
  deductions: Array<{
    id: string;
    kind: string;
    weight_kg: string;
    reason: string;
    state: string;
    inspected_by_name: string;
    inspected_at: string;
    responded_at: string | null;
    response_note: string;
  }>;
  payments: Array<{
    id: string;
    amount: string;
    paid_on: string;
    method: string;
    reference: string;
    notes: string;
  }>;
}

export interface WasteTracking {
  record: WasteOutgoingRecord;
  ordered: boolean;
  dispatch_no?: string;
  dispatch_state?: string;
  recycler?: string;
  driver_name?: string;
  vehicle_plate?: string;
  milestones: TrackingMilestone[];
  weighing: WasteWeighing | null;
  tasks?: WasteCollectionTask[];
  settlement?: WasteSettlementSummary | null;
  /** JB432: one per lorry on an order with several. */
  settlements?: WasteSettlementSummary[];
  /**
   * Present only before an order exists. Carries the reason there is nothing to
   * track, rather than showing an empty timeline that would read as "nothing has
   * happened yet" when in fact no order was ever raised.
   */
  unavailable?: Record<string, string>;
}

export interface WasteOutgoingOptions {
  categories: WasteCategory[];
  units: string[];
  dispatch_types: string[];
}

export interface WasteQuantityTotals {
  records: number;
  /** Summed per unit: tonnes and bags are not addable, so they are not added. */
  quantity_by_unit: Record<string, string>;
}

export interface WasteOutgoingTotals {
  today: WasteQuantityTotals;
  month: WasteQuantityTotals;
  year: WasteQuantityTotals;
  all_time: WasteQuantityTotals;
  by_project: Array<{ project: string; records: number }>;
  by_category: Array<{ category: string; code: string; records: number }>;
  by_status: Record<string, number>;
}

export interface RecyclerOption {
  id: string;
  name: string;
  code: string;
}

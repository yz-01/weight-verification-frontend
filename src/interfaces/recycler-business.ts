export type RecyclerCustomerType = "PLATFORM" | "PRIVATE";
export type RecyclerBusinessSource = "PLATFORM" | "PRIVATE";
export type PrivateIntakeState =
  | "WAITING_WEIGHING"
  | "COMPLETED"
  | "CANCELLED";
export type InventoryMovementKind = "INBOUND" | "OUTBOUND" | "ADJUSTMENT";
export type OutboundState = "DRAFT" | "CONFIRMED" | "CANCELLED";
export type OutboundAttachmentKind =
  | "DELIVERY_ORDER"
  | "E_INVOICE"
  | "PHOTO"
  | "OTHER";

export type RecyclerMaterialType =
  | "MIXED"
  | "CONCRETE"
  | "METAL"
  | "TIMBER"
  | "PLASTIC"
  | "PAPER"
  | "SOIL"
  | "HAZARDOUS"
  | "OTHER";

export const RECYCLER_MATERIAL_TYPES: readonly RecyclerMaterialType[] = [
  "MIXED",
  "CONCRETE",
  "METAL",
  "TIMBER",
  "PLASTIC",
  "PAPER",
  "SOIL",
  "HAZARDOUS",
  "OTHER",
];

export interface RecyclerCustomer {
  id: string;
  customer_no: string;
  customer_type: RecyclerCustomerType;
  platform_company: string | null;
  platform_company_code: string | null;
  company_name: string;
  registration_no: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string;
  address: string;
  notes: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_no: string;
  bank_notes: string;
  is_active: boolean;
  qr_serial: string | null;
  qr_status: string | null;
  completed_intakes: number;
  total_weight_kg: string;
  last_transaction_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RecyclerCustomerPayload {
  company_name: string;
  registration_no?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_email?: string;
  address?: string;
  notes?: string;
  bank_name?: string;
  bank_account_name?: string;
  bank_account_no?: string;
  bank_notes?: string;
}

export interface CustomerQr {
  id: string;
  serial: string;
  status: string;
  issued_on: string;
  last_scanned_at: string | null;
  scan_count: number;
  qr_payload: string;
}

export interface PrivateIntake {
  id: string;
  intake_no: string;
  customer: string;
  customer_no: string;
  customer_name: string;
  site: string;
  site_name: string;
  qr_serial: string;
  material_type: RecyclerMaterialType;
  vehicle_plate: string;
  notes: string;
  business_source: "PRIVATE";
  commission_eligible: false;
  state: PrivateIntakeState;
  gross_session: string | null;
  session_no: string | null;
  net_weight_kg: string | null;
  /** JB410: 进货总金额 (RM) the recycler typed. */
  amount_rm?: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  created_at: string;
}

export interface StartPrivateIntakePayload {
  token: string;
  site: string;
  material_type: RecyclerMaterialType;
  vehicle_plate?: string;
  notes?: string;
}

export interface InventoryAccount {
  id: string;
  material_type: RecyclerMaterialType;
  material_label: string;
  business_source: RecyclerBusinessSource;
  current_weight_kg: string;
  last_movement_at: string | null;
}

/** As `recycler_business.services.inventory_totals` sends them (W1-14: the
 * page read PLATFORM / PRIVATE / TOTAL, which never came, so 0.000 kg). */
export interface InventoryTotals {
  /** JB410 (客户 12-12b 事项 9): 平台来源累计进货 - never reduced by outbound. */
  platform_weight_kg: string;
  /** 私人客户累计进货 - never reduced by outbound. */
  private_weight_kg: string;
  inbound_weight_kg?: string;
  outbound_weight_kg?: string;
  adjustment_weight_kg?: string;
  /** 公司总库存 now (one company total). */
  total_weight_kg: string;
  inbound_amount_rm?: string;
  outbound_amount_rm?: string;
  date_from?: string | null;
  date_to?: string | null;
}

export interface InventorySnapshot {
  totals: InventoryTotals;
}

export interface InventoryMovement {
  id: string;
  movement_no: string;
  /** Information only; empty on outbound / adjustment rows. */
  material_type: RecyclerMaterialType | "";
  /** 来源 of an INBOUND row; empty on outbound / adjustment rows. */
  business_source: RecyclerBusinessSource | "";
  kind: InventoryMovementKind;
  quantity_kg: string;
  balance_after_kg: string;
  /** 公司总库存 after this row. */
  company_balance_after_kg: string | null;
  weigh_session: string | null;
  session_no: string | null;
  private_intake: string | null;
  intake_no: string | null;
  outbound: string | null;
  shipment_no: string | null;
  party_name: string | null;
  amount_rm: string | null;
  amount_from_settlement: boolean;
  can_set_amount: boolean;
  settlement_amount_rm: string | null;
  reason: string;
  occurred_at: string;
  recorded_by_name: string | null;
  operator_name: string | null;
  /** JB419: 调整前的公司总库存 of an adjustment; null on other rows. */
  balance_before_kg?: string | null;
  /** JB419: who signed the adjustment with the sign-off PIN ("" otherwise). */
  signed_by_name?: string;
  /** JB431: the voided 地磅单 whose stock this row takes back; null otherwise. */
  reverses_session_no?: string | null;
}

export interface InventoryAdjustmentPayload {
  quantity_kg: string;
  reason: string;
}

export type WeightReportPeriod = "day" | "month";

export interface WeightReportRow {
  period: string;
  platform_inbound_kg: string;
  private_inbound_kg: string;
  inbound_kg: string;
  outbound_kg: string;
  adjustment_kg: string;
  closing_stock_kg: string;
}

export interface WeightReport {
  period: WeightReportPeriod;
  date_from: string;
  date_to: string;
  opening_stock_kg: string;
  rows: WeightReportRow[];
  totals: Omit<WeightReportRow, "period">;
  current_stock_kg: string;
}

export interface Buyer {
  id: string;
  buyer_no: string;
  company_name: string;
  registration_no: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string;
  address: string;
  notes: string;
  is_active: boolean;
  shipment_count: number;
  total_weight_kg: string;
  created_at: string;
  updated_at: string;
}

export interface BuyerPayload {
  company_name: string;
  registration_no?: string;
  contact_person?: string;
  contact_phone?: string;
  contact_email?: string;
  address?: string;
  notes?: string;
}

export interface OutboundAttachment {
  id: string;
  kind: OutboundAttachmentKind;
  file: string;
  description: string;
  created_at: string;
}

export interface OutboundShipment {
  id: string;
  shipment_no: string;
  buyer: string;
  buyer_no: string;
  buyer_name: string;
  /** JB410: the confirmed 出货 weighbridge ticket (null on old typed rows). */
  weigh_session: string | null;
  session_no: string | null;
  /** 旧记录（手填重量）: before 12-12b the weight was typed. */
  is_legacy_weight: boolean;
  material_type: RecyclerMaterialType | "";
  material_types: RecyclerMaterialType[];
  business_source: RecyclerBusinessSource | "";
  weight_kg: string;
  amount_rm: string | null;
  outbound_date: string;
  vehicle_plate: string;
  driver_name: string;
  e_invoice_no: string;
  notes: string;
  state: OutboundState;
  confirmed_at: string | null;
  confirmed_by_name: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  balance_after_kg: string | null;
  attachments: OutboundAttachment[];
  created_at: string;
  updated_at: string;
}

export interface OutboundShipmentPayload {
  buyer: string;
  /** JB410: the weight comes from this ticket; nobody types it. */
  weigh_session: string;
  material_types: RecyclerMaterialType[];
  amount_rm: string | null;
  outbound_date: string;
  vehicle_plate?: string;
  driver_name?: string;
  e_invoice_no?: string;
  notes?: string;
}

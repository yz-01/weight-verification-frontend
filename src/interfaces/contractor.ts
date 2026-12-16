import type { UserStatus } from "@/interfaces/auth";
import type { InspectionInfo } from "@/interfaces/document-workflow";
import type { OriginalBackupSummary, OriginalStatus } from "@/interfaces/evidence";

/** The contractor console's records: sites, suppliers, deliveries and loads out. */

export type ProjectStatus =
  | "PLANNING"
  | "ACTIVE"
  | "SUSPENDED"
  | "COMPLETED"
  | "ARCHIVED";

export interface Project {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  description?: string;
  client_name: string;
  main_contractor?: string;
  consultant?: string;
  address_line_1: string;
  address_line_2: string;
  city: string;
  state: string;
  postcode: string;
  latitude?: string | null;
  longitude?: string | null;
  geofence_radius_m: number | null;
  has_coordinates?: boolean;
  has_geofence?: boolean;
  start_date: string | null;
  end_date: string | null;
  site_manager: string;
  site_phone?: string;
  /** The primary 项目经理's account (JB109), when one was chosen. */
  manager?: string | null;
  /** The drawn site boundary (JB110), `[lat, lng]` each; empty when none. */
  boundary?: [number, number][];
  /**
   * 「归档后锁定记录」 on for this project (JB214-3d, Lucas 11-16 Q1 = A): after
   * 确认归档 its records take only blanks filled in. Set by MSE.
   */
  archive_locked?: boolean;
  assigned_user_count?: number;
  created_at: string;
}

export interface ProjectPayload {
  /** 新建项目 only: its 「可用供应商」 from head office's list (JB125). */
  suppliers?: string[];
  /** Left out on a new project: the system numbers it PRJ-0001 on (JB100). */
  code?: string;
  name: string;
  /** Left out on a new project: 「进行中」 (JB100). */
  status?: ProjectStatus;
  description?: string;
  client_name?: string;
  main_contractor?: string;
  consultant?: string;
  address_line_1?: string;
  address_line_2?: string;
  city?: string;
  state?: string;
  postcode?: string;
  latitude?: string | null;
  longitude?: string | null;
  geofence_radius_m?: number | null;
  start_date?: string | null;
  end_date?: string | null;
  site_manager?: string;
  site_phone?: string;
  /**
   * 「总部建立项目后，直接指定项目经理」 (JB109): the account put on the team
   * and made the primary 项目经理. Left out, nothing changes.
   */
  manager?: string;
  /** The site boundary drawn point by point (JB110): the project's fence. */
  boundary?: [number, number][];
}

/** Who 「项目经理」 offers (JB109). */
export interface ProjectManagerChoice {
  id: string;
  full_name: string;
  email: string;
  role_name: string;
  status: string;
}

export interface ProjectQuota {
  limit: number | null;
  used: number;
  remaining: number | null;
  /** 「电子围栏半径（米）」 on 新增项目 starts here (JB100). */
  default_geofence_radius_m: number;
}

export type ProjectStatisticsPeriod = "day" | "month" | "year" | "all";

export interface ProjectStatistics {
  project: string;
  period: ProjectStatisticsPeriod;
  date: string;
  start: string | null;
  end: string | null;
  total_records: number;
  /**
   * JB225 (客户 11-19 事项 5): `null` for a count a consultant is not granted -
   * the server leaves it out and the page shows no tile for it.
   */
  totals: {
    material_receipts: number | null;
    equipment_movements: number | null;
    progress_records: number | null;
    safety_incidents: number | null;
    attendance_events: number | null;
    waste_dispatches: number | null;
    consultant_applications: number | null;
    field_tasks: number | null;
    photos: number | null;
    documents: number | null;
  };
}

export interface ProjectAssignment {
  id: string;
  user: string;
  user_name: string;
  user_email: string;
  /** A phone account's number, shown instead of its placeholder email. */
  user_phone?: string;
  /**
   * The account's status, when the server sends it (JB164): an invited
   * account (not yet activated) cannot read a notice, so 发送项目通知 leaves
   * it out.
   */
  user_status?: UserStatus;
  role_code: string;
  role_name: string;
  is_field_staff: boolean;
  project: string;
  created_at: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contact_person: string;
  contact_phone: string;
  contact_email: string;
  address_line_1?: string;
  city: string;
  state?: string;
  registration_no?: string;
  /** 「行业」 - required on save; blank only on suppliers from before it (A3). */
  industry?: string;
  /** 「主要产品」 - required on save; blank only on suppliers from before it (A3). */
  main_products?: string;
  is_active: boolean;
  qr_token?: string;
  qr_is_active?: boolean;
  qr_issued_at?: string;
  qr_code_count?: number;
  /** 「有退场资料」 (2026-10 C10): finished returns to this supplier. */
  completed_return_count?: number;
  /** 公司类型 (I10, ID7): supplier and/or subcontractor. */
  company_types?: SupplierCompanyType[];
  created_at: string;
}

/** What a company on the supplier list is to the contractor (I10, ID7). */
/**
 * 公司类型 (I10, ID7). JB379 (客户 12-07 事项32): 劳务分包商 - the only
 * companies 「人员所属雇主」 lists.
 */
export type SupplierCompanyType = "SUPPLIER" | "SUBCONTRACTOR" | "LABOUR_SUBCONTRACTOR";

export interface SupplierPayload {
  code: string;
  name: string;
  contact_person?: string;
  contact_phone?: string;
  contact_email?: string;
  address_line_1?: string;
  city?: string;
  state?: string;
  registration_no?: string;
  industry: string;
  main_products: string;
  is_active?: boolean;
  /** 公司类型 (I10, ID7): one or both. */
  company_types?: SupplierCompanyType[];
}

export interface SupplierQRCode {
  id: string;
  token: string;
  project: string;
  project_code: string;
  project_name: string;
  supplier: string;
  supplier_code: string;
  supplier_name: string;
  is_active: boolean;
  revoked_at: string | null;
  created_at: string;
}

export type DeliveryNoteStatus =
  | "ISSUED"
  | "ARRIVED"
  | "COMPLETED"
  | "CLOSED"
  | "CANCELLED"
  | "VOIDED";

export type DeliveryNoteDecision = "RECEIVED" | "REJECTED";
export type DeliveryNoteEvidenceKind = "VEHICLE" | "UNLOADING" | "DELIVERY_NOTE" | "OTHER";

export interface DeliveryNoteEvidence {
  id: string;
  kind: DeliveryNoteEvidenceKind;
  image: string;
  watermarked?: string | null;
  caption: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
  created_at: string;
}

export interface DeliveryNote {
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  id: string;
  note_no: string;
  project: string;
  project_code: string;
  project_name: string;
  supplier: string;
  supplier_code: string;
  supplier_name: string;
  qr_code: string | null;
  qr_serial: string | null;
  qr_token: string | null;
  qr_url: string | null;
  status: DeliveryNoteStatus;
  decision: DeliveryNoteDecision | "";
  vehicle_plate: string;
  driver_name: string;
  material_name: string;
  expected_quantity: string;
  actual_quantity: string | null;
  unit: MaterialUnit;
  expected_delivery_at: string;
  notes: string;
  issued_at: string;
  arrived_at: string | null;
  completed_at: string | null;
  closed_at: string | null;
  cancelled_at: string | null;
  voided_at: string | null;
  receiver_name: string;
  receiver_signature: string | null;
  rejection_reason: string;
  completion_note: string;
  latitude: string | null;
  longitude: string | null;
  location_accuracy_m: string | null;
  receipt_id: string | null;
  receipt_no: string | null;
  /** The material column the receipt files under once this note is signed. */
  category: string | null;
  category_code: string | null;
  category_name: string | null;
  /**
   * What the site changed the quantity from, and who changed it.
   *
   * Present only when the site actually amended the figure. An untouched
   * delivery leaves these empty on purpose, so the flag keeps its meaning on
   * the deliveries where somebody did override the docket.
   */
  quantity_amended_from: string | null;
  quantity_amended_by_name: string;
  quantity_amended_at: string | null;
  quantity_was_amended: boolean;
  evidence: DeliveryNoteEvidence[];
  created_at: string;
  updated_at: string;
}

export interface DeliveryNotePublic {
  note_no: string;
  legacy_no?: string;
  company_name: string;
  project_name: string;
  supplier_name: string;
  status: DeliveryNoteStatus;
  decision: DeliveryNoteDecision | "";
  vehicle_plate: string;
  driver_name: string;
  material_name: string;
  expected_quantity: string;
  actual_quantity: string | null;
  unit: MaterialUnit;
  expected_delivery_at: string;
  notes: string;
  arrived_at: string | null;
  completed_at: string | null;
  receiver_name: string;
  rejection_reason: string;
  completion_note: string;
  category_name: string | null;
  quantity_amended_from: string | null;
  quantity_was_amended: boolean;
  evidence: DeliveryNoteEvidence[];
}

/** The codes every company starts with (m² since I19); the screens translate these. */
export type BuiltInMaterialUnit = "TONNE" | "KG" | "M3" | "PIECE" | "LOAD" | "BAG" | "M2";

/**
 * A code from the company's unit list (2026-10 A4, 「单位管理」): one of the six
 * built-in codes, or one the office added - which carries its own label.
 */
export type MaterialUnit = string;

/**
 * The built-in codes, for translating - never the list a form offers. What a
 * form offers comes from the company's unit list (`useMaterialUnits`).
 */
export const BUILT_IN_MATERIAL_UNITS: readonly BuiltInMaterialUnit[] = [
  "TONNE",
  "KG",
  "M3",
  "PIECE",
  "LOAD",
  "BAG",
  "M2",
];

export function isBuiltInMaterialUnit(code: string): code is BuiltInMaterialUnit {
  return (BUILT_IN_MATERIAL_UNITS as readonly string[]).includes(code);
}

/** One unit on the company's list (2026-10 A4). */
export interface MaterialUnitOption {
  id: string;
  code: string;
  label: string;
  sort_order: number;
  is_active: boolean;
  /** One of the six every company starts with: named by translation. */
  built_in: boolean;
}

/** One factory on the company's manufacturer list (2026-10 D1). */
/**
 * A choice for 指定厂商（MR）: a company on the supplier list (2026-10-10,
 * 「这个厂商也是同样是供应商」) - its name, not its contacts.
 */
export interface Manufacturer {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

/** An entry of the retired manufacturer list and the supplier it became. */
export interface FormerManufacturer {
  id: string;
  name: string;
  country: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  supplier: string | null;
  supplier_name: string | null;
  supplier_code: string | null;
}

export type PhotoKind = "DELIVERY_NOTE" | "VEHICLE" | "UNLOADING" | "OTHER";

export interface ReceiptPhoto {
  id: string;
  kind: PhotoKind;
  image: string;
  watermarked?: string | null;
  caption: string;
  latitude: string | null;
  longitude: string | null;
  taken_at: string | null;
  uploaded_at?: string;
  device_id?: string;
  /**
   * Who put this photograph on the record (T-243).
   *
   * Per photograph and not per receipt: the gate shots come from a phone on
   * site, the delivery order is often scanned in the office afterwards by
   * somebody else, and a dispute asks which.
   */
  created_by_name?: string | null;
  created_at: string;
}

/** One material of a delivery (J35, 「+ 增加材料」). */
export interface MaterialReceiptLine {
  /** Null only when the server stood the delivery in for its own line 1. */
  id: string | null;
  position: number;
  category: string | null;
  category_code: string | null;
  category_name: string | null;
  spec_category: string | null;
  spec_category_name: string | null;
  material_name: string;
  material_specification: string;
  quantity: string;
  unit: string;
  unit_label: string | null;
  unit_price: string | null;
  /** Where the price came from (JB167): the 材料分类 price list, a person, or nowhere. */
  unit_price_source?: UnitPriceSource;
  /** This material's money on the DO, when the DO prices each line. */
  amount: string | null;
  total_value: string | null;
}

/** Where a record's unit price came from (JB167). */
export type UnitPriceSource = "PRICE_LIST" | "MANUAL" | "";

export interface MaterialReceipt {
  /** 「待补规格」 (J39): sent without its specification; the office fills it. */
  needs_spec?: boolean;
  /** JB337: archived on its own with no MR - the list's 「无 MR」. */
  standalone_archived?: boolean;
  /** JB337: 「无 MR 独立归档 · who · when · reason」. */
  standalone?: { at: string; by_name: string; reason: string } | null;
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  /** 待验收 for this reader - the sidebar counts it (2026-10-09). */
  needs_action?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  id: string;
  receipt_no: string;
  project: string;
  project_code: string;
  project_name: string;
  /**
   * Null for a delivery the phone left 「未填供应商」 (2026-10-15 I23): the
   * office fills it in (「补供应商」) before it can be accepted.
   */
  supplier: string | null;
  /** "" while the supplier is not filled in. */
  supplier_name: string;
  /** The factory that made it (2026-10 D1); null when nobody said. */
  manufacturer?: string | null;
  manufacturer_name?: string | null;
  /** Made by a factory the column does not designate: 「非指定厂商」, a warning. */
  manufacturer_off_list?: boolean;
  /** A unit the company added says its own name; null for a built-in code. */
  unit_label?: string | null;
  movement_type: "ENTRY" | "RETURN";
  return_reason: string;
  /** Which material column this delivery is filed in; null when unfiled. */
  category: string | null;
  category_code: string | null;
  category_name: string | null;
  /** The specification from the project's material data (I19). */
  spec_category?: string | null;
  spec_category_name?: string | null;
  material_name: string;
  material_specification: string;
  quantity: string;
  /** 「N 种材料」 (J35): how many materials the delivery holds; 1 for most. */
  line_count?: number;
  /** Every material of the delivery, line 1 first (J35); line 1 is the fields above. */
  lines?: MaterialReceiptLine[];
  cumulative_quantity?: string;
  unit: MaterialUnit;
  total_weight_kg: string | null;
  unit_price: string | null;
  /** 「按材料分类的单价自动带出」 (JB167): PRICE_LIST, typed (MANUAL), or none. */
  unit_price_source?: UnitPriceSource;
  total_value: string | null;
  /**
   * The money on the supplier's delivery order, as the paper says it (2026-10
   * A6). Since JB167 the budget counts quantity x unit price instead. Null
   * when nobody could read or type it.
   */
  document_amount?: string | null;
  document_amount_source?: "OCR" | "MANUAL" | "";
  vehicle_plate: string;
  /** The supplier's DO number, on the list row too (2026-10 B5, C13). */
  delivery_note_no: string;
  received_by_name: string;
  /** Stamped by the platform, never by the device that filed the receipt. */
  captured_at: string;
  /**
   * The delivery's own day (B10, E05). A correction keeps the original's
   * day here; its own `captured_at` is when the correction was made.
   */
  business_at?: string;
  has_location: boolean;
  /**
   * Whether *the person asking* has read this delivery.
   *
   * Answered per request, never stored on the row: head office and the
   * project manager wait on the same arrival and clear it separately, so a
   * shared flag would let whoever opened it first close it for both.
   */
  is_seen: boolean;
  photo_count?: number;
  /** J34-2: the first photographs' stamped thumbnails, cover first. */
  photo_thumbs?: string[] | null;
  /**
   * Accepted is closed (客户开工前第 2 问：「验收了之后就算，不需要等付款对账
   * 完成」), so this one field answers both T-293's 「不合格」 and T-295's
   * 「已结案」 filters.
   */
  acceptance_status?: MaterialAcceptance;
  /** Shown in the list itself (T-293): 「拒绝原因直接显示在列表上，不用点进去」. */
  rejection_reason?: string;
  /** SITE: turned away at the gate (D08), final; OFFICE: 材料不符规格退回. */
  rejection_source?: "" | "SITE" | "OFFICE";
}

/** One correction in a delivery's Audit Trail (B10, E05). */
export interface ReceiptCorrectionStep {
  id: string;
  receipt_no: string;
  supersedes_receipt_no: string;
  corrected_by_name: string;
  corrected_at: string;
  reason: string;
  /** Field name to `[before, after]`. */
  changes: Record<string, [string, string]>;
}

/**
 * Whether the delivery has been looked at and signed off.
 *
 * Deliberately separate from money: a rejected delivery is flagged loudly and
 * counted on the home page, but nothing here touches `document_amount` or the
 * payment state. An action that changes what is owed is one a person presses
 * on purpose, not a side effect of a quality call somebody might revise (U-028).
 */
/**
 * One row of "what I submitted", normalised across five different records.
 *
 * `status_label` travels beside `status` on purpose: the catalogue translates
 * the code, but a code with no entry would reach the screen raw - which is the
 * defect the customer reported as `PENDING_APPROVAL` in front of them (F-225).
 */
export interface MySubmissionRow {
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  /**
   * Where the record's photo originals stand (H5 三.5, WP1): 应用照片已上传 /
   * 原图待同步 / 原图已备份 / 同步失败, as the server sees it. Optional for
   * screens that build rows elsewhere.
   */
  original_backup?: OriginalBackupSummary;
  id: string;
  kind:
    | "MATERIAL_RECEIPT"
    | "SITE_RECORD"
    | "WASTE_OUTGOING"
    | "HAZARD"
    | "PROGRESS"
    | "DRIVER_TRIP"
    // Added for D-228 / T-356: what else a worker submits and must be able to
    // find again, with its status.
    | "MATERIAL_OUTGOING"
    | "EQUIPMENT_MOVEMENT"
    | "DISPOSAL_REQUEST"
    // 杂费报销 stays here until paid (D-232).
    | "SUNDRY_CLAIM"
    // MR / Other Request (C07): the site follows its own requests here.
    | "MATERIAL_REQUEST"
    // JB116 (Lucas 11-06: 「应该是会显示所有不管什么的提交记录」): the gate
    // guard's photos and visitor arrivals, 开工 / 收工 photos, a manual
    // clock-in and a 施工准证.
    | "GATE_INCIDENT"
    | "VISITOR_ARRIVAL"
    | "EQUIPMENT_HOURS"
    | "ATTENDANCE"
    | "PERMIT";
  /** A site record's task type: `CONSULTANT` is a 顾问申请 sent from the phone (JB116). */
  task_type?: string;
  /**
   * What a site record's task was made for: a disposal execution is worded
   * 「执行清运 DR-…」 from these, not its stored English title (JB207W).
   */
  linked_record_type?: string;
  linked_record_reference?: string;
  /** A gate record that is a 门岗事项 rather than a plain photo (JB116). */
  gate_issue?: boolean;
  /** A clearance job's kind (JB248): 废料处理 is named so on the phone too. */
  clearance_kind?: "GARBAGE" | "SCRAP";
  /** A hazard or permit row's record type (`PERMIT` on a 施工准证). */
  record_type?: string;
  reference: string;
  detail: string;
  project_id: string | null;
  project_name: string;
  submitted_at: string;
  status: string;
  status_label: string;
  /**
   * The first photograph's full-size link. Not sent on the phone's own
   * history (client 2026-10-09 二.3: the list shows only `cover_photo_url`).
   */
  photo?: string | null;
  /**
   * An equipment movement's own status beside its direction (`status`):
   * an exit is applied for, approved and recorded in steps (2026-10 I13), and
   * 「已批准 / 等待退场」 is where the actual exit is done.
   */
  movement_status?: string;
  /**
   * An approved MR / 其他申请's 执行状态 (JB231): PENDING, IN_PROGRESS or
   * COMPLETED; "" while pending or returned. The badge says both.
   */
  execution_status?: string;
  /** JB253: a material request (MR) follows the deliveries signed for - no manual confirm. */
  execution_automatic?: boolean;
  /**
   * The machine an equipment movement is about: what the phone checks the
   * scanned QR against at the actual exit, with or without signal (ID60).
   */
  machine?: {
    id: string;
    code: string;
    name: string;
    site_no: string;
    registration_no: string;
    serial_no: string;
    /** Its own supplier, which the actual exit carries (J38-4). */
    supplier?: string | null;
    supplier_name?: string;
  } | null;
}

/**
 * One labelled row of a submission's detail.
 *
 * `key` is a machine key the phone translates through
 * `mySubmissions.field.<key>`; the server never sends words. `unit` is a code
 * for the same reason, translated through `mySubmissions.unit.<code>` - one
 * catalogue for both modules, because a receipt's units have labels on the
 * Django model and a waste record's do not, and sending one English label
 * beside one raw code is how `PENDING_APPROVAL` reached a customer's screen
 * (F-225). `core.tests.test_submission_labels` checks both vocabularies
 * against all four catalogues.
 */
export interface MySubmissionField {
  key: string;
  value: string;
  unit?: string;
}

export interface MySubmissionPhoto {
  /** This photo's original (H5 三, WP1); its expected hash and size when one is kept. */
  original_status?: OriginalStatus;
  original_sha256?: string;
  original_size_bytes?: number;
  /**
   * The photograph's own primary key.
   *
   * Added for Multi Engine, which lets a person tick some of a record's
   * photographs and not others (D-149); ticking by position would point
   * somewhere else the moment one is added to the source (D-152). Optional
   * because the two older screens neither send nor read it.
   */
  id?: string;
  /** The stamped copy, full size: fetched only when the photo is opened. */
  url: string;
  /**
   * Its ~400 px WebP thumbnail, for a record's photo strip (client
   * 2026-10-09 二.4, 五.3); null for a photo the server has no ledger row
   * for - the strip then falls back to `url`.
   */
  thumbnail_url?: string | null;
  caption: string;
  /**
   * When and where it was taken, for the viewer's 「时间 · GPS」: the photo's
   * own, else the record's one fix. Empty for a file with neither (an office
   * upload); `captured_at` is "" rather than null there.
   */
  captured_at?: string | null;
  latitude?: string | null;
  longitude?: string | null;
}

/** A history row, opened. */
export interface MySubmissionDetail extends MySubmissionRow {
  fields: MySubmissionField[];
  /** Empty rather than absent when a record carries none. */
  photos: MySubmissionPhoto[];
  /** Sundry claims only: the payment vouchers finance uploaded (第 54、57 条). */
  payment_proofs?: Array<{ id: string; url: string; name?: string; amount: string | null; uploaded_at: string }>;
  /** Sundry claims only (JB184): the 48-hour reminder rule, how many went, the last. */
  reminder_hours?: number;
  reminder_count?: number;
  reminded_at?: string | null;
  /** MR / Other Request only (I16, ID49): every file sent with it, pictures and documents. */
  files?: Array<{ id: string; name: string; url: string; content_type: string; size_bytes: number; is_image: boolean }>;
  /**
   * Material and equipment exits only (JB33): what the office put on the
   * record with 【上传文件】 - a Gate Pass, a photographed note. Also in
   * `photos`; the phone shows them in 「后台发来的文件」 instead.
   */
  office_files?: MySubmissionPhoto[];
}

export interface MySubmissionsPage {
  results: MySubmissionRow[];
  /**
   * Every row inside the window - on the first page only; null on the pages
   * after it (the screen keeps the first page's).
   */
  count: number | null;
  /** True when rows older than this page are left, so the screen can say so. */
  truncated: boolean;
  /**
   * Where the next page starts: passed back as `before` (client 2026-10-09
   * 五.2). Null on the last page.
   */
  next_before?: string | null;
  /**
   * How many days of history the phone is allowed to show, or 0 for no limit
   * (D-197). Sent so the footer states the company's real figure instead of a
   * hard-coded "6 months" that a company which changed the setting would be
   * reading as a falsehood.
   */
  history_window_days: number;
}

export type MaterialAcceptance = "PENDING" | "ACCEPTED" | "REJECTED";

/** One row of a delivery's 「顾问审批记录」 (JB270). */
export interface ReceiptConsultantApproval {
  id: string;
  application_no: string;
  /** The latest version the reader may see. */
  revision: number;
  status: string;
  /** When the consultant decided; null while it waits. */
  decided_at: string | null;
  submitted_at: string | null;
  application_type: string;
  has_final_report: boolean;
  attachment_count: number;
  /** Whether this reader may open the application (its report, its certificates). */
  can_open: boolean;
}

export interface MaterialReceiptDetail extends MaterialReceipt {
  /** 检验 (J12-8): the latest inspection of its material and specification. */
  inspection?: InspectionInfo | null;
  qr_code: string | null;
  /** 「提交总部审批」 (I12, ID28): head office accepts this delivery. */
  review_by_head_office?: boolean;
  /** Whether this reader may accept or reject it. */
  can_review?: boolean;
  acceptance_status?: MaterialAcceptance;
  accepted_by_name?: string | null;
  accepted_at?: string | null;
  rejection_reason?: string;
  /**
   * The receipt this one corrects, when it is a correction.
   *
   * Carried through to the screen because a corrected figure with nothing
   * saying what it replaced, and why, is the part of the trail a dispute
   * actually asks for.
   */
  supersedes?: string | null;
  correction_reason?: string;
  /**
   * The correction that replaced this receipt, when one exists.
   *
   * A superseded receipt stays readable by id but leaves the list and the
   * totals, so an old link would otherwise open a receipt that looks entirely
   * current while its figures have been corrected away.
   */
  superseded_by?: {
    id: string;
    receipt_no: string;
    /** The copy that counts now, at the end of the chain (JB1-2). */
    latest?: { id: string; receipt_no: string };
  } | null;
  /** From the first record to the one that counts; null when never corrected. */
  correction_trail?: {
    original: { id: string; receipt_no: string; business_at: string };
    corrections: ReceiptCorrectionStep[];
  } | null;
  delivery_note_no: string;
  notes: string;
  signature: string | null;
  supplier_signature: string | null;
  latitude: string | null;
  longitude: string | null;
  location_accuracy_m: string | null;
  ocr_status: "NOT_REQUESTED" | "PENDING" | "SUCCEEDED" | "NOT_CONFIGURED" | "FAILED" | "MANUAL";
  ocr_result: DeliveryNoteOCRResult | Record<string, unknown>;
  photos: ReceiptPhoto[];
  created_by: string | null;
  created_by_name: string | null;
  created_by_phone: string;
  created_by_avatar: string | null;
  created_at: string;
  updated_at: string;
}

export interface MaterialReceiptPayload {
  project: string;
  /** "" for 「未填供应商」 (I23): left out of the upload, filed with none. */
  supplier: string;
  /** The factory that made it (2026-10 D1); optional. */
  manufacturer?: string | null;
  qr_code?: string | null;
  movement_type?: "ENTRY" | "RETURN";
  return_reason?: string;
  /** A load turned away at the gate (10-02 D08). */
  acceptance_status?: "REJECTED";
  rejection_reason?: string;
  material_name: string;
  material_specification?: string;
  /** The specification from the project's material data (I19); null for none. */
  spec_category?: string | null;
  quantity: string;
  unit: MaterialUnit;
  total_weight_kg?: string | null;
  /** Required material column for a new delivery. */
  category: string;
  unit_price?: string | null;
  /** Typed on the phone or prefilled from OCR; optional (2026-10 A6). */
  document_amount?: string | null;
  vehicle_plate?: string;
  delivery_note_no?: string;
  notes?: string;
  received_by_name: string;
  original_captured_at?: string;
  client_event_id?: string;
  field_task?: string;
  latitude?: string | null;
  longitude?: string | null;
  location_accuracy_m?: string | null;
  ocr_proof?: string;
  /**
   * JB279 (客户 11-26 事项 20): the MR / 其他申请 this delivery belongs to,
   * comma-separated ids; the server keeps them to this project's.
   */
  material_requests?: string;
}

export type DeliveryNoteOCRField =
  | "delivery_note_no"
  | "vehicle_plate"
  | "supplier_name"
  | "material_name"
  | "quantity";

export interface DeliveryNoteOCRLineItem {
  /** The note's own Marks/No. code for the row (e.g. RB-10), when printed. */
  code?: string;
  material_name: string;
  quantity: string;
  unit: string;
  /**
   * The material column the reader matched this line to, if any.
   *
   * The id is here so an unclassified line can be turned into a column and a
   * classified one selected without a second lookup. Only material columns
   * are ever offered - a site-record column is not somewhere a delivery can
   * be filed.
   */
  category_id: string | null;
  category_code: string;
  category_name: string;
  classified: boolean;
}

export interface DeliveryNoteOCRResult {
  status: "SUCCEEDED";
  provider: string;
  content: string;
  /** Also the money read off the paper; "" when no total was printed. */
  suggestions: Partial<Record<DeliveryNoteOCRField | "document_amount" | "document_amount_line", string>>;
  confidence: Partial<Record<DeliveryNoteOCRField, number>>;
  low_confidence_fields: DeliveryNoteOCRField[];
  confidence_threshold: number;
  line_items: DeliveryNoteOCRLineItem[];
  proof: string;
}

/**
 * One 「不合格」 / 「退货」 card (J36): how many records, and the quantity per
 * material + specification + unit (JB232 - never per unit alone).
 */
export interface ReceiptSummaryCard {
  count: number;
  by_material: Array<{
    material_name: string;
    material_specification: string;
    unit: MaterialUnit;
    quantity: string;
    count: number;
  }>;
}

export interface ReceiptSummary {
  /** The view the figures are for (J36): normal, rejected or returns. */
  mode?: "normal" | "rejected" | "returns";
  /** Both cards, whatever view is open, so a rejected load is never unseen. */
  cards?: { rejected: ReceiptSummaryCard; returns: ReceiptSummaryCard };
  total_receipts: number;
  total_cost: string | null;
  priced_receipts: number;
  unpriced_receipts: number;
  /** JB346 Q1: the 待验收 deliveries of the selection - shown apart, never counted. */
  pending?: { count: number; total_cost: string | null };
  /**
   * 「按材料统计数量」: per material, specification and unit (E5) - the only
   * quantity figures (JB232: the per-unit ones added different materials).
   * 数量 is the filter period; 累计数量 runs from the first delivery to the
   * period's last day. Both count deliveries not rejected and never take a
   * return off (E5, Q24, Q4).
   */
  quantity_by_material: Array<{
    material_name: string;
    material_specification: string;
    unit: MaterialUnit;
    quantity: string;
    cumulative_quantity: string;
    receipts: number;
  }>;
  /**
   * 「按材料统计成本」 (JB171, 客户 11-11 晚上): purchases only - no issue
   * figures. `quantity` is 累计进场数量: the deliveries 采购成本 adds up.
   */
  by_material: Array<{
    material_name: string;
    /** Per specification too (J2-2): G15 and G25 are two lines. */
    material_specification?: string;
    unit: MaterialUnit;
    quantity: string;
    cumulative_quantity?: string;
    receipts: number;
    total_cost: string | null;
    unpriced_receipts: number;
    /**
     * 采购单价: the one price of the priced deliveries, or 采购成本 ÷ their
     * quantity when the price changed (`unit_price_mixed`, 「平均」); null with
     * no priced delivery (「没有单价」) or with 金额查看 off.
     */
    unit_price?: string | null;
    unit_price_mixed?: boolean;
  }>;
  /** The line with `supplier: null` is the deliveries 「未填供应商」 (I23). */
  by_supplier: Array<{
    supplier: string | null;
    supplier_name: string;
    receipts: number;
    total_cost: string | null;
    unpriced_receipts: number;
  }>;
}

export type WasteType =
  | "MIXED"
  | "CONCRETE"
  | "METAL"
  | "TIMBER"
  | "PLASTIC"
  | "PAPER"
  | "SOIL"
  | "HAZARDOUS"
  | "OTHER";

export const WASTE_TYPES: WasteType[] = [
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

export type DispatchState =
  | "DRAFT"
  | "PENDING_ACCEPTANCE"
  | "ACCEPTED"
  | "RELEASED"
  | "COLLECTED"
  | "WEIGHED"
  | "SETTLED"
  | "CANCELLED";

export const DISPATCH_STATES: DispatchState[] = [
  "DRAFT",
  "PENDING_ACCEPTANCE",
  "ACCEPTED",
  "RELEASED",
  "COLLECTED",
  "WEIGHED",
  "SETTLED",
  "CANCELLED",
];

/** What a dispatch photograph is evidence of. */
export type DispatchPhotoKind = "LOADING" | "VEHICLE" | "PLATE" | "OTHER";

export interface DispatchPhoto {
  id: string;
  kind: "LOADING" | "VEHICLE" | "PLATE" | "OTHER";
  image: string;
  watermarked?: string | null;
  caption: string;
  latitude: string | null;
  longitude: string | null;
  taken_at: string | null;
  created_at: string;
}

export interface WasteDispatchEvent {
  id: string;
  event_type: string;
  event_label: string;
  actor: string | null;
  actor_name: string | null;
  actor_company: string | null;
  actor_company_name: string | null;
  from_state: string;
  to_state: string;
  occurred_at: string;
  payload: Record<string, unknown>;
  correlation_id: string;
  created_at: string;
}

export interface WasteDispatch {
  id: string;
  /** JB346c 「无须结算，结束订单」: SETTLED with no settlement - when and why. */
  settlement_waived_at?: string | null;
  settlement_waived_reason?: string;
  dispatch_no: string;
  contractor_name: string;
  project: string;
  project_code: string;
  project_name: string;
  recycler: string;
  recycler_name: string;
  waste_type: WasteType;
  estimated_weight_kg: string | null;
  /**
   * Where the lorry collects from. Served since T-138 and never read on this
   * side until T-227, which is how the recycler ended up with an order book
   * that did not say where to drive.
   *
   * Never blank for a project that has an address: the server falls back to
   * the project's postal line. `pickup_address_source` is the half that
   * decides whether a person chose this address or it was inherited - an
   * empty string on orders raised before the column existed.
   */
  pickup_address: string;
  pickup_address_source: "MANUAL" | "PROJECT" | "";
  vehicle_plate: string;
  driver_name: string;
  state: DispatchState;
  accepted_at: string | null;
  /** JB407: the site's own time when it sent the order (null = none given); never moved. */
  requested_collection_at?: string | null;
  proposed_collection_at: string | null;
  proposed_collection_note: string;
  confirmed_collection_at: string | null;
  confirmed_collection_note: string;
  collection_plan_confirmed_at: string | null;
  collection_plan_confirmed_by: string | null;
  driver_assigned_at: string | null;
  /** W1-03 (JB365): a trip is out for this order now (cleared when it is cancelled). */
  driver_sent?: boolean;
  released_at: string | null;
  /** Only a draft is editable; after release the record is evidence. */
  is_editable: boolean;
  has_location: boolean;
  photo_count?: number;
  /**
   * The 环保材料出场申请 the order was raised from (2026-10-09: the
   * contractor's 废料订单 is a tracker that lines up with the applications).
   * All null on an old order made directly, before the application flow.
   */
  source_record_id: string | null;
  source_reference_no: string | null;
  source_status: import("@/interfaces/waste-outgoing").WasteOutgoingStatus | null;
  /** The application's category, named as the application list names it. */
  source_category_name: string | null;
  /** Made directly before the application flow: shown as 「旧订单」. */
  is_legacy: boolean;
  /** When the order was raised; lets 垃圾清运 sort it among site disposals (B08). */
  created_at?: string;
}

export interface WasteDispatchDetail extends WasteDispatch {
  source_record: import("@/interfaces/waste-outgoing").WasteOutgoingRecord | null;
  description: string;
  driver_phone: string;
  driver_ic: string;
  released_by_name: string;
  latitude: string | null;
  longitude: string | null;
  location_accuracy_m: string | null;
  photos: DispatchPhoto[];
  events: WasteDispatchEvent[];
  weighing: import("@/interfaces/waste-outgoing").WasteWeighing | null;
  tasks: import("@/interfaces/waste-outgoing").WasteCollectionTask[];
  settlement: import("@/interfaces/waste-outgoing").WasteSettlementSummary | null;
  /** JB432: one per lorry on an order with several. */
  settlements?: import("@/interfaces/waste-outgoing").WasteSettlementSummary[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DispatchSummary {
  total_dispatches: number;
  today_orders: number;
  month_orders: number;
  completed_orders: number;
  recycling_orders: number;
  cancelled_orders: number;
  by_type: Array<{
    waste_type: WasteType;
    dispatches: number;
    estimated_weight_kg: string | null;
  }>;
  by_state: Partial<Record<DispatchState, number>>;
  /** D06: 原废料订单's own records, trips that left site, weighed net kg. */
  clearance_totals?: {
    records: number;
    trips: number;
    weighed_kg: string;
    weighed_records: number;
  };
}

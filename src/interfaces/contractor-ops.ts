import type { FileShare } from "@/interfaces/file-action";
import type { InspectionInfo } from "@/interfaces/document-workflow";
import type { LockedReconciliation, RecordReconciliation } from "@/interfaces/reconciliation";
import type { RecordedBy } from "@/interfaces/recorder";

/**
 * Which of the two filing schemes a column belongs to.
 *
 * The site-record columns and the material columns are different things and
 * hold different photographs (user, 2026-09-05). One tree served both, so the
 * material screen listed every column in the project including the ones that
 * only ever hold site photographs.
 *
 * `BOTH` is not a third scheme - it is the marker on a column nobody has
 * classified yet, either because it already holds both kinds of evidence or
 * because it holds none. Such a column keeps appearing on both screens, which
 * is where it already was, rather than vanishing from both.
 */
/**
 * The module a column is filed under, plus the two original filing schemes.
 *
 * `PROGRESS`, `EHS`, `RECYCLE` and `CONSTRUCTION_WASTE` are the modules the
 * customer named for Category Management (2026-09-11, D-125): materials must
 * not share a level with documents, while one screen still manages them all.
 *
 * Four of the seven modules the customer listed are absent on purpose, because
 * their vocabularies already exist on the server with different scopes and
 * real records pointing at them through protected keys: documents
 * (`DocumentCategory`, per company), equipment (`AssetCategoryDefinition`, per
 * platform), recyclable waste (`WasteCategory`, per company, seven seeded rows)
 * and the weighted construction stages (`ConstructionPhase`, per project).
 * Defining any of them again here would be two sources of truth for one thing
 * (F-333, F-338, D-126).
 */
export type ProjectCategoryKind =
  | "FIELD"
  | "MATERIAL"
  | "BOTH"
  | "EQUIPMENT"
  | "PROGRESS"
  | "EHS"
  | "CONSTRUCTION_WASTE"
  // Their own columns since 2026-09-25 (D-274, D-275): consultant
  // submissions no longer file under the site-record columns, and sundry
  // claims and the period claims are filed by the office after the fact.
  | "CONSULTANT"
  | "SUNDRY"
  | "CLAIM"
  // 申请类型 (I16, ID36): a project's MR / Other Request types.
  | "REQUEST_TYPE";
/** 提交方式 (I12, ID28): 「提交总部审批」 is head office's to accept. */
export type CategorySubmissionMode = "DIRECT" | "REVIEW" | "CONSULTANT" | "HQ";

/** The business module a 分类组 belongs to (I11, ID1). */
export type CategoryGroupModule =
  | "MATERIAL"
  | "EQUIPMENT"
  | "EHS"
  | "RECYCLE"
  | "CLAIM"
  | "REQUEST_TYPE";

/** One 分类组 on the left of Category Management (I11), per project. */
export interface CategoryGroup {
  id: string;
  project: string;
  /** Blank on a system group: shown as its module's name. */
  name: string;
  module: CategoryGroupModule;
  sort_order: number;
  is_active: boolean;
  /** One per module per project: renamed and moved, never switched off or removed. */
  is_system: boolean;
  category_count: number;
}

/** What a material column's budget counts (2026-10 A6, X17). */
export type BudgetMode = "AMOUNT" | "QUANTITY";

export interface CategorySupplierOption {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export interface CategoryManufacturerOption {
  id: string;
  name: string;
  is_active: boolean;
}

/**
 * One specification of a material (I19, ID45): the material's second level,
 * with the unit it is measured in. 「其他」 (`is_other`) has no unit - whoever
 * chooses it types the specification and picks the unit.
 */
export interface MaterialSpec {
  id: string;
  code: string;
  name: string;
  default_unit: string;
  /** A unit the company added; null for a built-in code (translated). */
  default_unit_label: string | null;
  is_active: boolean;
  is_other: boolean;
  /** 「其他」: renamed, never switched off or removed. */
  is_fixed: boolean;
  sort_order: number;
  /** 单价 (JB167): office only; absent on the phone and with 金额查看 off. */
  price?: MaterialPriceSummary | null;
  /**
   * The price on one delivery's day (JB275): only in the material data read
   * for a delivery's form (`get_material_catalogue?receipt=`), and not with
   * 金额查看 off. `null`: none in force that day.
   */
  list_price?: ListPriceOnDay | null;
  /** With none in force: the first price that starts after that day. */
  list_price_later?: ListPriceOnDay | null;
}

/** One price of 材料分类 as a delivery's form reads it (JB275). */
export interface ListPriceOnDay {
  unit_price: string;
  unit: string;
  /** A unit the company added; empty for a built-in code (translated). */
  unit_label: string;
  effective_from: string;
}

/** One price as 材料分类 shows it (JB167): per `unit`, from `effective_from`. */
export interface MaterialPriceNow {
  id: string;
  /** Blanked (null) for an account with 金额查看 off. */
  unit_price: string | null;
  unit: string;
  effective_from: string;
}

/** The price in force today and the ones set for later days (「X 起生效」). */
export interface MaterialPriceSummary {
  current: MaterialPriceNow | null;
  upcoming: MaterialPriceNow[];
}

export interface ProjectCategory {
  id: string;
  project: string;
  parent: string | null;
  parent_name: string | null;
  parent_sort_order?: number | null;
  code: string;
  /** In the reader's language (JB293): the same as `display_name`. */
  name: string;
  /** A material's 中文名称 / 英文名称 (JB293); blank on every other row. */
  name_zh?: string;
  name_en?: string;
  display_name?: string;
  kind: ProjectCategoryKind;
  /** Its 分类组 (I11); null on a row of a retired kind. */
  group?: string | null;
  group_name?: string | null;
  group_module?: CategoryGroupModule | null;
  group_sort_order?: number;
  group_is_system?: boolean;
  group_is_active?: boolean;
  /** A request type's form (I16): the material form or the simple one. */
  form_style?: "MATERIAL" | "GENERAL" | "";
  /** Seeded by the system (I16, I19): renamed, never switched off or removed. */
  is_fixed?: boolean;
  /** 「其他」: typed on the record (I19). */
  is_other?: boolean;
  /** A material's specifications, each with its unit, 「其他」 last (I19). */
  specs?: MaterialSpec[];
  submission_mode: CategorySubmissionMode;
  description: string;
  sort_order: number;
  /** Whether spending filed here counts against a budget; the owner's switch. */
  tracks_spend: boolean;
  /** Money, not weight: what the whole material may cost (not its unit price). */
  budget_amount: string | null;
  budget_alert_percentages: number[];
  /** Money - quantity x unit price (default, JB167), or the quantity in `default_unit` (A6). */
  budget_mode?: BudgetMode;
  /** The quantity budget, in `default_unit`; only read in quantity mode. */
  budget_quantity?: string | null;
  /** Absolute warning lines - RM, or the quantity - beside the percentages. */
  budget_alert_amounts?: number[];
  /** Received in the column's unit; null when the column has no unit. */
  quantity_used?: string | null;
  quantity_uncounted_deliveries?: number | null;
  /** The column's one unit (A4, Q1): the phone shows it and does not ask. */
  default_unit?: string;
  /** A unit the company added; null for a built-in code (translated). */
  default_unit_label?: string | null;
  /**
   * 允许偏差 of a material (JB349, 客户 12-07 事项 2): 「3.0」-「5.0」, 「5.0」 unless
   * the office sets another - an MR line within it counts as received in full.
   */
  tolerance_percent?: string;
  /** Who may deliver this material (Q1). Ids to write; names below to show. */
  suppliers?: string[];
  supplier_options?: CategorySupplierOption[];
  /** 指定厂商 (D1, Q13): the factories the contract allows. */
  manufacturers?: string[];
  manufacturer_options?: CategoryManufacturerOption[];
  /**
   * Records filed under this category, from the relation that matches its
   * module - the count the category management screen shows (D-125).
   */
  record_count: number;
  /** Quantity x unit price of what came in - the cost report's figure (JB167). */
  spend_amount: string;
  /**
   * Deliveries with no unit price, so not in `spend_amount` (JB167) - the
   * cost report's 未定价收货 for this category.
   *
   * Surfaced rather than swallowed: a total that quietly skipped them reads
   * as under budget precisely when the prices were missing.
   */
  spend_uncounted_deliveries: number;
  /** 单价 (JB167); null off a material, on the phone, or with 金额查看 off. */
  price?: MaterialPriceSummary | null;
  /** Whether this reader may 设定单价 here (category.manage + 金额查看). */
  can_set_price?: boolean;
  budget_used_percent: number | null;
  /** Shown because it was asked for; never used to decide an alert. */
  tonnes_received: string;
  tonnes_excluded_deliveries: number;
  /**
   * What the category received, per unit (D-281): never added across units,
   * because cubic metres of concrete and tonnes of steel have no common
   * measure. A return is its own figure, not netted off.
   */
  quantities?: ColumnQuantity[];
  /**
   * How many of this column's deliveries *the person asking* still owes a
   * look, and how many they have filed away. Per reader, never shared: head
   * office reading one must not empty the project manager's pile.
   */
  pending_deliveries: number | null;
  archived_deliveries: number | null;
  is_visible_in_pwa: boolean;
  is_active: boolean;
  access_mode: "ALL" | "RESTRICTED";
  allowed_roles: string[];
  allowed_role_names: string[];
  allowed_users: string[];
  allowed_user_names: string[];
  upload_roles: string[];
  upload_role_names: string[];
  upload_users: string[];
  upload_user_names: string[];
  edit_roles: string[];
  edit_role_names: string[];
  edit_users: string[];
  edit_user_names: string[];
  can_upload: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * What a column form writes.
 *
 * No upload or edit lists (D-265, D-266): everyone who can see a column can
 * upload to it, and editing follows `category.manage` alone. `parent` only
 * for equipment (2026-10 B2, X1): a sub class names its major class; every
 * other kind is one flat list and the server ignores a parent sent for it.
 */
export interface ProjectCategoryPayload {
  project: string;
  /** The category a sub-category sits under (I11: every module); null at the top. */
  parent?: string | null;
  /** Its 分类组 (I11); left out, the module's own group. */
  group?: string | null;
  code: string;
  name: string;
  /** A material's two names (JB293): at least one; the server keeps `name`. */
  name_zh?: string;
  name_en?: string;
  /**
   * Required when the whole record is written, not defaulted.
   *
   * The API asks for it on create for the same reason: a column created
   * without an answer would list on both screens, and the person creating it
   * is the one who knows which it is.
   */
  kind: ProjectCategoryKind;
  submission_mode?: CategorySubmissionMode;
  description?: string;
  sort_order?: number;
  /** Whether spending filed here counts against a budget; the owner's switch. */
  tracks_spend?: boolean;
  /** Money, not weight. Null for a column that counts nothing. */
  budget_amount?: string | null;
  /** The percentages of that budget worth interrupting the owner for. */
  budget_alert_percentages?: number[];
  budget_mode?: BudgetMode;
  budget_quantity?: string | null;
  budget_alert_amounts?: number[];
  default_unit?: string;
  /** 允许偏差 (JB349): 3-5, one decimal; a material only. */
  tolerance_percent?: string;
  suppliers?: string[];
  manufacturers?: string[];
  is_visible_in_pwa?: boolean;
  is_active?: boolean;
  access_mode?: "ALL" | "RESTRICTED";
  allowed_roles?: string[];
  allowed_users?: string[];
}

export interface ProjectResponsibility {
  id: string;
  project: string;
  user: string;
  user_name: string;
  user_phone: string;
  responsibility: string;
  is_primary: boolean;
  can_confirm_progress: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type FieldTaskType =
  | "PHOTO"
  | "MATERIAL"
  | "EQUIPMENT"
  | "PROGRESS"
  | "SAFETY"
  | "WASTE"
  | "CONSULTANT"
  | "OTHER";
export type FieldTaskStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "ACCEPTED"
  | "RETURNED"
  | "CANCELLED";

export interface FieldTaskPhoto {
  id: string;
  image: string;
  watermarked?: string | null;
  caption: string;
  captured_at: string;
  uploaded_at: string;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  device_id: string;
  client_event_id: string;
}

export interface FieldTaskReference {
  id: string;
  kind: "PHOTO" | "FILE";
  file: string;
  label: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface FieldTaskLinkedPhoto {
  id: string;
  url: string;
  thumbnail_url: string | null;
  caption: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
}

export interface FieldTask extends RecordedBy {
  /** Record No. (I6): `FT-<project>-001`, running on per project. */
  record_no?: string;
  /** Sent in and waiting for this reader's 验收 - the sidebar counts it (2026-10-09). */
  needs_action?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  id: string;
  project: string;
  project_name: string;
  title: string;
  task_type: FieldTaskType;
  instructions: string;
  work_location: string;
  submission_category: string;
  assigned_to: string;
  assigned_to_name: string;
  /** JB245: the assignee was taken off the project (or their account no longer works). */
  assignee_left_project?: boolean;
  created_by_name: string;
  category: string | null;
  category_name: string | null;
  priority: "LOW" | "NORMAL" | "HIGH" | "URGENT";
  due_at: string | null;
  /** 最后确认时间 (JB63): confirmed done, or set if not done yet; the list's order. */
  last_confirmed_at?: string;
  status: FieldTaskStatus;
  evidence_required: number;
  started_at: string | null;
  start_latitude: string | null;
  start_longitude: string | null;
  start_accuracy_m: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  /** Who confirmed or returned it - name, User ID and time (B18). */
  reviewed_by?: string | null;
  reviewed_by_name?: string | null;
  review_note: string;
  client_event_id: string;
  linked_record_type: string;
  linked_record_id: string | null;
  linked_record_reference: string;
  linked_at: string | null;
  /** The kind `recordTarget` opens the linked record by (JB39); "" when none. */
  linked_record_kind?: string;
  /**
   * The photographs of the record the task was completed with (JB39): a
   * 工程进度 / 材料 / 设备 task done on the phone files them there, not on
   * the task (客户 10-27: 「后台没有收到照片」).
   */
  linked_photos?: FieldTaskLinkedPhoto[];
  photos: FieldTaskPhoto[];
  references: FieldTaskReference[];
  photo_count: number;
  /**
   * The consultant application a manager made from this site request (B15):
   * one request, one application, sent on from the same item.
   */
  consultant_application?: {
    id: string;
    application_no: string;
    status: string;
    forwarded_at: string | null;
  } | null;
  /** HQ: published from the 公司总部 Dashboard (C17); SITE: everything else. */
  origin: "SITE" | "HQ";
  /** What the assignee wrote when submitting the result (C17). */
  result_note: string;
  /** The publisher's account; a head-office task's confirmer (B18). */
  created_by: string | null;
  /** Past due and not confirmed or cancelled, by the server's clock. */
  is_overdue?: boolean;
  /** 待处理 / 待验收 / 已完成 (I1), as the server reads the status. */
  stage?: "PENDING" | "AWAITING" | "DONE";
  /**
   * Whether this reader confirms it now - the setter or a task manager, never
   * the assignee (I1). It also means their conversation box has the
   * 「需要继续整改」 switch (ID11).
   */
  can_confirm?: boolean;
  /** 「确认完成」 on the desk while it is still with its assignee (JB129). */
  can_close?: boolean;
  /** JB265: set by a consultant (「顾问发起」). */
  created_by_consultant?: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * One row of 我的任务 / My Tasks (I1, ID14): a field task assigned to me or an
 * EHS item I fix, still 待处理. Each opens its own record, and is handed in
 * through that record's own endpoint.
 */
export interface MyTaskRow {
  kind: "FIELD_TASK" | "HAZARD";
  id: string;
  /** The hazard's number; a field task has none. */
  no: string;
  title: string;
  project: string;
  project_name: string;
  due_at: string | null;
  status: string;
  stage: "PENDING";
  /** Sent back with 「需要继续整改」 (ID11); `note` then says what is wrong. */
  needs_more_work: boolean;
  note: string;
  task_type: FieldTaskType | null;
  /**
   * What a field task was made for (JB204-6, Lucas 11-16 audit): a disposal
   * execution's 「DISPOSAL_EXECUTION」 and its request number, so the phone
   * can word its title. Absent on a hazard row.
   */
  linked_record_type?: string;
  linked_record_reference?: string;
  assigned_by_name: string;
  last_message: {
    author_name: string;
    body: string;
    kind: "text" | "photo" | "voice" | "file";
    sent_at: string | null;
  } | null;
  created_at: string | null;
}

/** A person a list's 负责人 filter offers. */
export interface PersonOption {
  id: string;
  full_name: string;
}

export interface FieldTaskPayload {
  /** Set only when head office publishes (C17); fixed afterwards. */
  origin?: "SITE" | "HQ";
  project: string;
  title: string;
  task_type: FieldTaskType;
  instructions?: string;
  work_location?: string;
  submission_category?: string;
  assigned_to: string;
  category?: string | null;
  priority?: FieldTask["priority"];
  due_at?: string | null;
  evidence_required?: number;
  client_event_id?: string;
  references?: File[];
}

export type EquipmentStatus = "OFF_SITE" | "ON_SITE" | "MAINTENANCE" | "RETIRED";

/** 司机管理模式 (JB355, 客户 12-07 事项 8): 固定绑定 or 扫码操作. */
export type DriverMode = "FIXED" | "SCAN";

/** One of a machine's bound (fixed) drivers, as the device read gives it (JB355). */
export interface MachineBoundDriver {
  /** The driver's id (his 操作人员资料). */
  id: string;
  kind: "link" | "account";
  link: string | null;
  user: string | null;
  name: string;
  mode: DriverMode;
  is_standby: boolean;
  bound_at: string;
  binding: string;
  cidb_no: string;
  company_name: string;
}

/** Who is clocked in on a machine now (JB355), from its running 开工. */
export interface MachineOperatingNow {
  driver_id: string | null;
  kind: "link" | "account";
  name: string;
  since: string;
  is_standby: boolean;
  mode: DriverMode | null;
  /** One of its bound drivers, or someone taking over (scan / standby). */
  regular: boolean;
}

export interface SiteEquipment {
  /** 检验 (J11-1): the latest inspection, or none. */
  inspection?: InspectionInfo | null;
  /**
   * 司机 (JB355, 客户 12-07 事项 8: 「绑定成功后，设备清单及设备详情立即显示司机
   * 姓名，无须等待开工打卡」): its bound drivers, who runs it now, and whether
   * drivers can be bound and clock it (a working machine).
   */
  bound_drivers?: MachineBoundDriver[];
  operating_now?: MachineOperatingNow | null;
  driver_names?: string[];
  operating_driver_name?: string | null;
  clockable?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  project: string;
  project_name: string;
  code: string;
  name: string;
  serial_no: string;
  registration_no: string;
  supplier: string | null;
  supplier_name: string | null;
  /** The project column this machine files under, when one was chosen. */
  category: string | null;
  category_name: string | null;
  /** The major class that sub class sits under (2026-10 B2, X1). */
  category_parent?: string | null;
  category_parent_name?: string | null;
  description: string;
  status: EquipmentStatus;
  /**
   * When the paperwork runs out. Both nullable, because a contractor may not
   * hold a certificate for every item on site - and a null must not read as
   * expired.
   */
  certificate_expires_on: string | null;
  insurance_expires_on: string | null;
  /** PMA and permit (准证), added on the same machine (B14). */
  pma_expires_on?: string | null;
  permit_expires_on?: string | null;
  /** 路税到期 (2026-10 A8, X4). */
  road_tax_expires_on?: string | null;
  is_active: boolean;
  /**
   * Reported from the phone as 「新设备」 (C8): the office completes the
   * profile - plate, sub class, an expiry date - before accepting its entry.
   */
  needs_profile?: boolean;
  movement_count: number;
  quantity_on_site: string;
  /**
   * The way this machine's movement waiting for the office's acceptance goes,
   * else null (2026-10 C8, Q27): shown as 「进场待验收」 / 「退场待验收」.
   */
  awaiting_acceptance?: "ENTRY" | "EXIT" | null;
  /**
   * The exit under way for this machine, else null (2026-10 I13): applied
   * for (`PENDING`, 等待批准), approved (`APPROVED`, 已批准 / 等待退场) or
   * recorded on site (`SUBMITTED`, 已退场 / 待后台确认).
   */
  open_exit?: { id: string; status: "PENDING" | "APPROVED" | "SUBMITTED" } | null;
  /**
   * 设备编号 (IB18, I24): the office's 现场编号, printed big on the machine's
   * QR sticker; empty when none was given.
   */
  site_no?: string;
  /**
   * Every photograph of the machine (T-298): its own, uploaded onto the
   * register (`REGISTER`), and those taken at each entry and exit.
   */
  photos?: Array<{
    id: string;
    url: string;
    source: "REGISTER" | "ENTRY" | "EXIT";
    kind: string;
    caption: string;
    captured_at: string | null;
    /** Where it was taken: an entry or exit photo's own fix, else the entry's; none for a register upload. */
    latitude?: string | null;
    longitude?: string | null;
  }>;
  created_at: string;
  updated_at: string;
}

/** One 「设备名称」 on the company's list (JB96). */
export interface EquipmentName {
  id: string;
  name: string;
  is_active: boolean;
}

/** The kinds on 「公司通用分类」's own list (JB103). */
export type CompanyCategoryKind = "MATERIAL" | "REQUEST_TYPE" | "EHS" | "CLAIM";

/**
 * One 「公司通用分类」 (JB103, 客户 11-05 事项 8): kept with no project, copied
 * into every new project, and into existing ones by 「加到现有项目」.
 */
export interface CompanyCategory {
  id: string;
  kind: CompanyCategoryKind;
  /** Made by the server, never typed (客户 11-05 事项 7). */
  code: string;
  /** In the reader's language (JB293). */
  name: string;
  /** A material's 中文名称 / 英文名称 (JB293). */
  name_zh?: string;
  name_en?: string;
  display_name?: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  /** 材料申请, 其他申请, 施工准证申请: renamed, never switched off or removed. */
  is_fixed: boolean;
  default_unit: string;
  form_style: "" | "MATERIAL" | "GENERAL";
  parent: string | null;
  /** A material's specifications. */
  specs?: CompanyCategory[];
  /** 供应商 of a material or specification (JB181): the company's own list. */
  suppliers?: { id: string; name: string }[];
  /**
   * 单价 of a material or specification (JB181): the price now and the ones
   * set for later days. Null for a reader without 金额查看.
   */
  price?: MaterialPriceSummary | null;
}

/** A company material saved whole from its one page (JB181, 追加 5 第 3 点). */
export interface CompanyMaterialPayload {
  /** The material changed; none for a new one. */
  id?: string;
  name: string;
  /** 中文名称 / 英文名称 (JB293): at least one. */
  name_zh: string;
  name_en: string;
  description: string;
  default_unit: string;
  is_active: boolean;
  suppliers: string[];
  /** "" for no change: a price once set is changed, never cleared. */
  unit_price: string;
  specs: {
    id?: string;
    name: string;
    default_unit: string;
    is_active: boolean;
    suppliers: string[];
    unit_price: string;
  }[];
  removed_specs: string[];
  /** The day every price of this save starts; sent only with a price. */
  effective_from?: string;
}

/** What 「加到现有项目」 added, project by project. */
export interface CompanyCategoriesAdded {
  projects: {
    project: string;
    project_name: string;
    added: string[];
    /** JB181: the materials / specifications given the company's price. */
    prices?: string[];
    filled?: number;
    filled_issue_lines?: number;
  }[];
  /** Projects given anything - a category, a price, or both. */
  project_count: number;
  added_count: number;
  /** JB181: prices given to materials and specifications that had none. */
  price_count?: number;
  /** Deliveries and 材料领用 lines with no price that the new prices filled in. */
  filled?: number;
  filled_issue_lines?: number;
}

export interface EquipmentPayload {
  project: string;
  /** Given by the system since JB96 - never sent; kept for old callers' types. */
  code?: string;
  name: string;
  serial_no?: string;
  registration_no?: string;
  supplier?: string | null;
  /**
   * The project column this machine files under (T-242).
   *
   * Optional, and null is a real answer: sites already carry machines nobody
   * has classified, and forcing a choice gets one invented (D-160).
   */
  category?: string | null;
  description?: string;
  /** ISO date, or null when the contractor does not hold the document. */
  certificate_expires_on?: string | null;
  insurance_expires_on?: string | null;
  pma_expires_on?: string | null;
  permit_expires_on?: string | null;
  road_tax_expires_on?: string | null;
  is_active?: boolean;
}

/**
 * Entry since 2026-10 (X2): recorded on site in one step (`SUBMITTED`), then
 * accepted (`COMPLETED`) or not (`REJECTED`) by the office.
 *
 * Exit since 2026-10 I13 (ID30), the way material leaves site: applied for
 * (`PENDING`) → approved on a Return Note (`APPROVED`, 已批准 / 等待退场) or
 * returned (`RETURNED`) → recorded on site (`SUBMITTED`, 已退场 / 待后台确认)
 * → confirmed (`COMPLETED`) or not (`REJECTED`).
 */
export type EquipmentMovementStatus =
  | "PENDING"
  // 「待总部审批」 (JB373, 客户 12-07 事项22、26): an exit application the project sent to head office.
  | "PENDING_HQ"
  | "APPROVED"
  | "RETURNED"
  | "COMPLETED"
  | "SUBMITTED"
  | "REJECTED";

export interface EquipmentMovement extends RecordedBy {
  /** Record No. (I6): `FT-<project>-001`, running on per project. */
  record_no?: string;
  /** 「提交总部审批」 (I12, ID28): head office accepts this machine's movements. */
  review_by_head_office?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  project: string;
  project_name: string;
  equipment: string;
  equipment_code: string;
  equipment_name: string;
  /** The machine's 现场编号 (I24). */
  equipment_site_no?: string;
  /** The machine's plate (2026-10 X4: 车牌号码). */
  equipment_registration_no?: string;
  /** A 「新设备」 whose profile the office has still to complete (C8). */
  equipment_needs_profile?: boolean;
  equipment_profile_missing?: Array<"registration_no" | "category" | "expiry" | "name">;
  direction: "ENTRY" | "EXIT";
  /** Movements recorded before 10-02 are all COMPLETED. */
  status?: EquipmentMovementStatus;
  /** 「批准」+「提交总部审批」 on an exit application (JB373): what the reader may press. */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  approve_blocked_reason?: string | null;
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  submitted_to_head_office_note?: string;
  request_note?: string;
  requested_by_name?: string | null;
  approved_by_name?: string | null;
  approved_at?: string | null;
  review_note?: string;
  completed_by_name?: string | null;
  completed_at?: string | null;
  /** The office's final 确认 of an exit approved first (2026-10 I13). */
  accepted_by_name?: string | null;
  accepted_at?: string | null;
  /** Why that exit was not confirmed. */
  acceptance_note?: string;
  /** At the actual exit the machine's number was typed, not its QR scanned. */
  equipment_typed?: boolean;
  receiver_signature?: string | null;
  supplier_signature?: string | null;
  occurred_at: string;
  original_occurred_at: string;
  uploaded_at: string;
  quantity: string;
  unit: "UNIT" | "PIECE" | "SET" | "LOAD" | "TONNE" | "KG" | "M3" | "OTHER";
  supplier_name: string | null;
  /** 「供应商（从设备带出）」 (J38-4): an exit's supplier is the machine's own. */
  supplier_from_equipment?: boolean;
  delivery_note_no: string;
  vehicle_plate: string;
  operator_name: string;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  notes: string;
  ocr_status: string;
  ocr_result: Record<string, unknown>;
  ocr_confirmed_by: string | null;
  ocr_confirmed_at: string | null;
  client_event_id: string;
  photos: Array<{
    id: string;
    image: string;
    watermarked?: string | null;
    kind: string;
    /** With the exit's application, at the handover, or the office's (I13). */
    stage?: "APPLICATION" | "HANDOVER" | "OFFICE";
    captured_at: string;
  }>;
  supplier?: string | null;
  /**
   * The Return Note an exit is approved on (2026-10 I13, the same note as
   * material's): empty until the office fills it.
   */
  has_return_note?: boolean;
  return_note_no?: string;
  return_note_at?: string | null;
  return_note_by_name?: string | null;
  return_note_material?: string;
  return_note_delivery_note_no?: string;
  return_note_supplier?: string | null;
  return_note_supplier_name?: string | null;
  return_note_quantity?: string | null;
  return_note_unit?: string;
  return_note_reason?: string;
  approver_name?: string;
  approver_user?: string | null;
  approver_user_name?: string | null;
  approver_signature?: string | null;
}

/** 设备清单: on site and total per supplier (2026-10 I36). */
export interface EquipmentSupplierCounts {
  /** Whether the rows are also split by project (a `project.view_all` reader on 全部项目). */
  by_project: boolean;
  on_site: number;
  total: number;
  results: Array<{
    /** Null: the machines with no supplier recorded. */
    supplier: string | null;
    supplier_name: string | null;
    project: string | null;
    project_name: string | null;
    on_site: number;
    total: number;
  }>;
}

export interface EquipmentSummary {
  today: string;
  month: string;
  year: string;
  project_total: string;
  quantity_on_site: string;
  equipment_count: number;
  by_equipment: Array<{
    equipment: string;
    code: string;
    name: string;
    quantity_on_site: string;
  }>;
}

export interface ConstructionPhase {
  id: string;
  project: string;
  /** For the 施工分类 tab listing every project's phases (B17). */
  project_name?: string;
  code: string;
  name: string;
  description: string;
  sort_order: number;
  planned_weight: string;
  is_active: boolean;
  /**
   * JB429 (客户 12-17 事项 2): the 「Rainy Weather」 施工分类 - it carries no
   * weight and is not offered where construction progress is looked up.
   * Missing from an older backend.
   */
  is_rain?: boolean;
  /** Progress records measured against this phase (D-125, D-127). */
  record_count: number;
  created_at: string;
  updated_at: string;
}

export interface SiteProgressRecord extends RecordedBy {
  /** Record No. (I6): `FT-<project>-001`, running on per project. */
  record_no?: string;
  /**
   * JB346: the 施工计划 activities whose 「确认实际进度」 used this record -
   * the way back to the plan (客户 11-26 / 11-27c).
   */
  /** JB346: the 日报告 that hold this record - the way back to them. */
  daily_reports?: { id: string; record_no: string; name: string; report_date: string | null }[];
  schedule_tasks?: {
    id: string;
    wbs_code: string;
    name: string;
    revision_id: string;
    plan_id: string;
    plan_name: string;
  }[];
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  project: string;
  project_name: string;
  /** Null while the record is 待归类 (J40): the phone sends no 施工分类. */
  phase: string | null;
  phase_name: string | null;
  /** True until the office sets a 施工分类; not counted in the weighted progress. */
  is_unclassified?: boolean;
  /** 实际完成比例; null when the site left it out (H5/H11, HD2). */
  percent_complete: string | null;
  /**
   * The progress column this record files under, or null while unfiled.
   *
   * Separate from the phase: the phase carries the weight the completion
   * percentage is computed against, the column is the customer'''s filing
   * dimension (D-127). Only old records carry one: the PROGRESS kind was
   * retired (2026-10 B1, X7) and the office's `file_record` action went with
   * it (p23), so a stored column is still shown but no longer set.
   */
  category: string | null;
  category_name: string | null;
  category_code: string | null;
  description: string;
  status: "SUBMITTED" | "CONFIRMED" | "RETURNED";
  captured_at: string;
  uploaded_at: string;
  latitude: string | null;
  longitude: string | null;
  submitted_by_name: string | null;
  confirmed_by_name: string | null;
  confirmed_at: string | null;
  review_note: string;
  photos: Array<{
    id: string;
    image: string;
    watermarked?: string | null;
    caption: string;
    captured_at: string;
    /** Each photo's own fix (a rain record's two photos each have one). */
    latitude?: string | null;
    longitude?: string | null;
  }>;
  /** The office's 【备注】, oldest first (T-359). */
  remarks?: Array<{ id: string; body: string; author_name: string | null; created_at: string }>;
  /**
   * Whether somebody pressed 【确认】 on it (a `RecordClosure`, X10). `status`
   * already reads CONFIRMED when it is; this says it is also locked.
   */
  archived?: boolean;
  /** Every office correction of 实际完成比例, oldest first (2026-10-09). */
  corrections?: ProgressCorrection[];
  /**
   * Rainy Weather 雨天记录 (JB192): a record sent from the phone's 「Rainy
   * Weather」 - photo 1 when the rain started, photo 2 when it stopped. The
   * minutes are worked out from the two photos' moments, cut to the minute.
   */
  is_rain?: boolean;
  rain_started_at?: string | null;
  rain_ended_at?: string | null;
  rain_minutes?: number | null;
  /** 【作废】 (JB192): kept, marked, left out of every count; never undone. */
  is_voided?: boolean;
  voided_at?: string | null;
  voided_by_name?: string | null;
  void_reason?: string;
  /**
   * 「意见 / 备注」 (JB199): the office's own sentence about a rain record,
   * `""` when none; who last changed it (`""` when nobody) and when.
   */
  rain_remark?: string;
  rain_remark_by_name?: string;
  rain_remark_at?: string | null;
}

/** One office correction of a progress record's 实际完成比例 (2026-10-09). */
export interface ProgressCorrection {
  id: string;
  /** Null when the site had left the percentage out (H5/H11). */
  old_percent: string | null;
  new_percent: string;
  reason: string;
  author_name: string | null;
  created_at: string;
}

/** 供应商退货 or 材料领用 (JB168). Every record from before is a return. */
export type MaterialOutgoingKind = "RETURN" | "ISSUE";

/** Where an issue line's unit price came from (JB171): the price list, or typed by the office. */
export type IssuePriceSource = "PRICE_LIST" | "MANUAL";

/** One material of a 材料领用 (JB168): requested, then actually issued. */
export interface MaterialIssueLine {
  id: string;
  position: number;
  category: string | null;
  category_name: string | null;
  spec_category: string | null;
  spec_category_name: string | null;
  material_name: string;
  material_specification: string;
  unit: string;
  /** 申请领用数量. */
  quantity: string;
  /** 实际领用数量, filled at the handover; 0 when not issued. */
  issued_quantity: string | null;
  /** The office only; null on the phone and without 金额查看. */
  unit_price: string | null;
  issue_amount: string | null;
  /** false: 「没有单价」 (never 0); null when the reader sees no money. */
  priced: boolean | null;
  /**
   * 领用金额 = 数量 × 单价 (JB171): the quantity actually taken once handed
   * over (`ISSUED`), the quantity applied for before (`REQUESTED`).
   */
  amount?: string | null;
  amount_basis?: "ISSUED" | "REQUESTED" | null;
  unit_price_source?: IssuePriceSource | "" | null;
}

/** One row of the office's 材料领用 list (JB168): one material line. */
export interface MaterialIssueListRow {
  id: string;
  record: string;
  /** 领用编号 (Material Issue Note number). */
  reference_no: string;
  project: string;
  project_name: string;
  status: MaterialOutgoing["status"];
  at: string;
  captured_at: string;
  processed_at: string | null;
  material_name: string;
  material_specification: string;
  quantity: string;
  issued_quantity: string | null;
  unit: string;
  equipment_company: string;
  equipment_no: string;
  recipient_name: string;
  issuer_name: string;
  issuer_signature: string | null;
  recipient_signature: string | null;
  photo_count: number;
  cover_photo_url: string | null;
  /**
   * 单价 and 金额 (JB171): null without 金额查看; `priced` false is
   * 「没有单价」. The amount is by the quantity applied for until handed over.
   */
  unit_price?: string | null;
  amount?: string | null;
  priced?: boolean | null;
  handed_over?: boolean;
}

/** One unit's total of the issues counted (never added across units). */
/**
 * One line of 领用数量: per material + specification + unit (JB232, 客户
 * 11-20 事项 4) - 200 L of diesel and 50 L of hydraulic oil are two lines,
 * never 250 L. `records`: the issues behind it.
 */
export interface MaterialIssueUnitTotal {
  material_name: string;
  material_specification: string;
  unit: string;
  quantity: string;
  records?: number;
}

/**
 * The 材料领用 list's 自动汇总 (JB171): the whole filtered selection, not one
 * page. Only what was handed over is counted; `amount_total` is null without
 * 金额查看.
 */
export interface MaterialIssueTotals {
  lines: number;
  records: number;
  counted_lines: number;
  waiting_lines: number;
  quantities: MaterialIssueUnitTotal[];
  amount_total: string | null;
  unpriced_lines: number;
}

/** One line of the 材料领用结账单 (JB171): no photographs, both signatures. */
export interface MaterialIssueStatementRow {
  id: string;
  record: string;
  reference_no: string;
  at: string;
  material_name: string;
  material_specification: string;
  equipment_company: string;
  equipment_no: string;
  recipient_name: string;
  issuer_name: string;
  issued_quantity: string | null;
  unit: string;
  unit_price: string | null;
  amount: string | null;
  priced: boolean | null;
  issuer_signature: string | null;
  recipient_signature: string | null;
}

/**
 * 「材料领用结账单 / Material Issue Statement」 (JB171 D): the same lines the
 * 汇总 counts, all of them, newest first. `company` is the letterhead every
 * formal document carries (JB162).
 */
export interface MaterialIssueStatement {
  company: Record<string, unknown> | null;
  project: Record<string, unknown> | string | null;
  filters: Record<string, unknown> | null;
  rows: MaterialIssueStatementRow[];
  totals: {
    lines: number;
    records: number;
    quantities: MaterialIssueUnitTotal[];
    amount_total: string | null;
    unpriced_lines: number;
  };
  limit: number;
  generated_at: string;
}

/** The choices of the 材料领用 list's filters. */
export interface MaterialIssueOptions {
  materials: string[];
  companies: string[];
  equipment_nos: string[];
  recipients: string[];
}

/**
 * JB281 (客户 11-26 事项 22): one of the seven steps of a 材料退场, as the
 * record's detail (`get_record`) gives them - in order, each done (who, when),
 * current, locked, rejected (step 2 said no) or not_recorded (a return
 * finished before the rule went on without it).
 */
export interface ReturnFlowStep {
  key:
    | "applied"
    | "approved"
    | "site_exit"
    | "exit_pass"
    | "gate"
    | "exit_confirmed"
    | "archived";
  state: "done" | "current" | "locked" | "rejected" | "not_recorded";
  by: string;
  at: string | null;
  started_by?: string;
  started_at?: string | null;
  sent_at?: string | null;
  incident_no?: string;
  photos?: number;
  rejected?: boolean;
  /** Step 5: how many photos of each shot (车辆 / 车牌 / 退场货物). */
  shots?: Record<"VEHICLE" | "PLATE" | "GOODS", number>;
  /** Step 5: the gate's photographs, each labelled. */
  gate_photos?: {
    id: string;
    shot: "VEHICLE" | "PLATE" | "GOODS" | "";
    image: string | null;
    watermarked_image?: string;
    captured_at: string | null;
  }[];
}

export interface MaterialOutgoing extends RecordedBy {
  /** 供应商退货 or 材料领用 (JB168); absent on a cached row from before. */
  kind?: MaterialOutgoingKind;
  /**
   * 核对与结算 (JB278, 客户 11-26 事项 19 第 3 点): 核对状态, 核对编号, 核对人及
   * 日期, 结算状态, 结算编号 - null while 待核对.
   */
  reconciliation?: RecordReconciliation | null;
  /** JB281: the seven steps of a 材料退场 - on its detail only. */
  return_steps?: ReturnFlowStep[];
  /** 材料领用: the machine scanned and what the register said then. */
  equipment?: string | null;
  equipment_no?: string;
  equipment_company?: string;
  /** 领用人, typed on the phone. */
  recipient_name?: string;
  /** 发料负责人: the site person who handed it over. */
  issuer_name?: string;
  processed_latitude?: string | null;
  processed_longitude?: string | null;
  /** 没有定位 at the issue handover (JB142). */
  handover_without_gps?: boolean;
  /** 材料领用's materials; empty on a return. */
  lines?: MaterialIssueLine[];
  /** 「待补规格」 (J39): sent without its specification; the office fills it. */
  needs_spec?: boolean;
  /**
   * 「待补供应商」 (JB169): a return naming no supplier - not an issue, nor a
   * rejected application. 后台确认 and 确认归档 wait for 「补供应商」.
   */
  needs_supplier?: boolean;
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
  /** The material column it files under (T-372). */
  category?: string | null;
  category_name?: string | null;
  /** Since 10-02 a return to the supplier (A02, B11): the supplier first. */
  supplier?: string | null;
  supplier_name?: string | null;
  /** The delivery it sends back, and the figures copied from it. */
  source_receipt?: string | null;
  source_receipt_no?: string | null;
  source_receipt_quantity?: string | null;
  source_receipt_at?: string | null;
  /** The factory that made it (2026-10 D1), copied from the delivery unless changed. */
  manufacturer?: string | null;
  manufacturer_name?: string | null;
  manufacturer_off_list?: boolean;
  unit_label?: string | null;
  material_name: string;
  material_specification?: string;
  /** The specification from the project's material data (I19). */
  spec_category?: string | null;
  spec_category_name?: string | null;
  /** What the application asked to send back. */
  quantity: string;
  /** What actually left at the handover (B12); this comes off the net. */
  returned_quantity?: string | null;
  unit: string;
  destination: string;
  executor_name: string;
  vehicle_plate: string;
  delivery_note_no: string;
  reason: string;
  /**
   * 2026-10 C9: 申请 → Return Note → 批准 (APPROVED, 已批准 / 等待退场) →
   * 现场实际退场 (PROCESSED, 待后台确认) → 后台确认 (COMPLETED).
   * RELEASED is the pre-D-211 ending; rows in it still render.
   */
  status: "PENDING" | "PENDING_HQ" | "APPROVED" | "REJECTED" | "PROCESSED" | "COMPLETED" | "RELEASED";
  /** 「批准」+「提交总部审批」 (JB371, 客户 12-07 事项24): what the reader may press. */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  approve_blocked_reason?: string | null;
  /** Who sent it to head office, when, with what note (「X 于 时间 提交总部审批」). */
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  submitted_to_head_office_note?: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
  submitted_by_name: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  review_note: string;
  processed_at?: string | null;
  processed_by_name?: string | null;
  processing_note?: string;
  /** Both sides at the handover (B12): the site person and the supplier / driver. */
  site_signature?: string | null;
  supplier_signature?: string | null;
  completed_at?: string | null;
  completed_by_name?: string | null;
  photos: Array<{
    id: string;
    /** Which step it was taken at: with the application, after processing, or by the office. */
    stage?: "APPLICATION" | "PROCESSING" | "OFFICE";
    image: string;
    watermarked?: string | null;
    caption: string;
    captured_at: string;
  }>;
  /**
   * The Return Note the office fills before approving (2026-10 C9). Empty
   * until filled; `has_return_note` says whether approval can go ahead.
   */
  has_return_note?: boolean;
  return_note_no?: string;
  return_note_at?: string | null;
  return_note_by_name?: string | null;
  return_note_material?: string;
  return_note_delivery_note_no?: string;
  return_note_supplier?: string | null;
  return_note_supplier_name?: string | null;
  return_note_quantity?: string | null;
  return_note_unit?: string;
  return_note_reason?: string;
  approver_name?: string;
  approver_user?: string | null;
  approver_user_name?: string | null;
  approver_signature?: string | null;
}

export type DisposalRequestStatus =
  | "REQUESTED"
  /** 「待总部审批」 (JB363): the project sent it on with 【提交总部审批】. */
  | "PENDING_HQ"
  | "APPROVED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "AWAITING_CONFIRMATION"
  | "RETURNED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type DisposalEvidenceKind =
  | "REQUEST"
  | "VEHICLE_EXIT"
  | "GATE_PASS"
  | "LOADING"
  | "UNLOADING"
  | "DISPOSAL_DO"
  | "OTHER"
  | "DISPOSAL_PROOF"
  /** 地磅单或处理收据 (JB363): the outside hauler's second required photo. */
  | "DISPOSAL_RECEIPT"
  | "CONFIRMATION"
  /** A photograph of a reported problem (JB149): at least two per report. */
  | "ANOMALY";

/** What the site photographs as the load leaves (C08). */
export type DisposalSiteEvidenceKind = "VEHICLE_EXIT" | "GATE_PASS";

/**
 * Where a photograph belongs in the job (B23): the request, the load leaving
 * site, the final disposal proof, or an office check from before E04.
 */
export type DisposalEvidenceStage = "REQUEST" | "SITE_EXIT" | "FINAL_PROOF" | "OFFICE_CHECK" | "ANOMALY";

/** 车辆异常 names its lorry; 其他异常 need not (JB149, 客户 11-10 事项 6). */
export type DisposalAnomalyKind = "VEHICLE" | "OTHER";

/**
 * A problem reported on a running disposal job (JB149), with its photographs.
 *
 * 「异常记录保留公司名称及相关清运资料。如果是车辆异常，注明第几车」: the lorry
 * (`trip_seq`), its plate and the clearance company are as they were when it
 * was reported, so a later rename or correction does not rewrite it.
 */
export interface DisposalAnomaly {
  id: string;
  kind: DisposalAnomalyKind;
  trip: string | null;
  trip_seq: number | null;
  /** The clearance company - or, when `internal_clearance`, the staff member. */
  supplier_name: string;
  internal_clearance: boolean;
  vehicle_plate: string;
  reason: string;
  reported_by_name: string;
  reported_at: string;
  latitude: string | null;
  longitude: string | null;
  evidence: DisposalEvidence[];
  /** The report's photographs as list thumbnails (JB159), for the 「异常记录」 strip. */
  photo_thumbs?: string[];
}

/** 原工地清运's own figures (D06). */
export interface DisposalTotals {
  records: number;
  completed: number;
  trips: number;
  weight_kg: string;
  with_weight: number;
}

export interface DisposalEvidence {
  id: string;
  kind: DisposalEvidenceKind;
  stage?: DisposalEvidenceStage;
  image: string;
  watermarked?: string | null;
  note: string;
  captured_at: string;
  uploaded_at: string;
  latitude: string | null;
  longitude: string | null;
  accuracy_m: string | null;
  device_id: string;
  client_event_id: string;
  submitted_by_name: string | null;
  /**
   * JB382 (客户 12-07 事项 35): who sent it from the outside hauler's link -
   * their 手机号码 - and the hauler company the link belongs to; "" otherwise.
   */
  submitter_phone?: string;
  submitter_company?: string;
  /** Which lorry load this photograph belongs to (X11); empty for the rest. */
  trip?: string | null;
  /** The reported problem it shows (JB149); empty for the rest. */
  anomaly?: string | null;
}

/**
 * One lorry load of a disposal job (X11, C5): planned at approval, sent by
 * the driver / field staff, checked by the office. Cancelled when the office
 * ended the job before it went.
 */
export type DisposalTripStatus = "PLANNED" | "SUBMITTED" | "ACCEPTED" | "CANCELLED";

export interface DisposalTrip {
  id: string;
  seq: number;
  status: DisposalTripStatus;
  weight_kg: string | null;
  do_no: string;
  /** Which lorry took this load (I27); "" when nobody typed it. */
  vehicle_plate: string;
  note: string;
  submitted_at: string | null;
  submitted_by_name: string;
  /** JB382: the 手机号码 of who sent this lorry from the hauler's link ("" otherwise). */
  submitter_phone?: string;
  accepted_by_name: string | null;
  accepted_at: string | null;
  /** Q29.7: the office's corrections of this load, newest first. */
  corrections: DisposalTripCorrection[];
  evidence: DisposalEvidence[];
  /**
   * JB290 (客户 11-27d): the plate and the two signatures the site filled
   * before the gate; null until filled. Absent from a server before JB290.
   */
  sheet?: DisposalLorrySheet | null;
  /** JB290: the 门岗放行 that let this lorry out; null until released. */
  release?: DisposalTripRelease | null;
}

/** One lorry's 车牌 + 清运司机签名 + 工地现场负责人签名 (JB290). */
export interface DisposalLorrySheet {
  id: string;
  vehicle_plate: string;
  driver_name: string;
  /** The drawn signature's URL. */
  driver_signature: string | null;
  site_signer_name: string;
  site_signature: string | null;
  /** The site account that filled it on its phone. */
  filled_by_name: string;
  signed_at: string | null;
}

/** The 门岗事项 that let one lorry out (JB290). */
export interface DisposalTripRelease {
  incident_id: string;
  incident_no: string;
  by: string;
  at: string | null;
  photo_count: number;
}

/** One office correction of a load's weight, DO number or plate (Q29.7, I27). */
export interface DisposalTripCorrection {
  id: string;
  field: "weight_kg" | "do_no" | "vehicle_plate";
  from: string;
  to: string;
  reason: string;
  by_name: string;
  at: string;
}

export interface DisposalTimelineEntry {
  id: string;
  event: string;
  note: string;
  actor_name: string;
  happened_at: string;
}

/**
 * 垃圾清运's two businesses (JB248, 客户 11-23b 事项 1): one flow, one record,
 * counted apart. Every job from before is 垃圾清运.
 */
export type DisposalClearanceKind = "GARBAGE" | "SCRAP";

export const DISPOSAL_CLEARANCE_KINDS: readonly DisposalClearanceKind[] = ["GARBAGE", "SCRAP"];

export interface DisposalRequest extends RecordedBy {
  /** 垃圾清运 or 废料处理 (JB248); absent from an old cached row - 垃圾清运. */
  clearance_kind?: DisposalClearanceKind;
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  /** A request to accept or a lorry back to check, for this reader (2026-10-09). */
  needs_action?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** J34-2: the first photographs' thumbnails, cover first. */
  photo_thumbs?: string[] | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  reference_no: string;
  project: string;
  project_name: string;
  /** The construction-waste column, filed by the office afterwards (T-232). */
  category: string | null;
  category_name: string | null;
  category_code: string | null;
  waste_description: string;
  location_description: string;
  estimated_volume_m3: string | null;
  estimated_weight_kg: string | null;
  preferred_at: string | null;
  request_note: string;
  client_event_id: string;
  status: DisposalRequestStatus;
  requested_by_name: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string;
  assignment_type: "INTERNAL" | "EXTERNAL" | "";
  assigned_staff: string | null;
  assigned_staff_name: string | null;
  execution_task: string | null;
  /** The clearance company on the supplier list (I27); null for field staff's own or none yet. */
  collector_supplier: string | null;
  /** 供应商: the supplier's name, else the name typed before I27; "" for field staff's own. */
  supplier_name: string;
  /** The 供应商 column as a file prints it: 「内部清运 · 负责人」 for field staff's own. */
  supplier_label: string;
  /** 清运车牌: each lorry that took a load, once, in the order they went. */
  vehicle_plates: string[];
  vehicle_plates_text: string;
  collector_company_name: string;
  collector_contact_name: string;
  collector_phone: string;
  collector_email: string;
  external_token_hint: string;
  external_expires_at: string | null;
  external_revoked_at: string | null;
  external_last_used_at: string | null;
  external_link_is_valid: boolean;
  /**
   * Approved more than 36 hours ago with no disposal photograph back (D-217).
   *
   * Derived by the server, not stored: a flag needs something to run and set
   * it, and a job that did not run would leave every overdue record reading
   * "normal".
   */
  disposal_evidence_is_overdue: boolean;
  /** Problems reported from the phone, oldest first (JB149). */
  anomalies: DisposalAnomaly[];
  /** 「异常」: a problem reported, or late (`disposal_evidence_is_overdue`). */
  is_abnormal: boolean;
  /** 「异常说明」: every report and the lateness, in the reader's language. */
  anomaly_text: string;
  /** What the site asked for; approval makes this many trips (X11). */
  planned_trips: number;
  /** Each lorry and its check; empty on a job from before C5. */
  trips: DisposalTrip[];
  /** 「已验收 x / N 车」: N leaves out lorries cancelled by ending early. */
  trips_accepted: number;
  trips_total: number;
  /** When the office ended the job early; no more lorries after this. */
  trips_closed_at: string | null;
  execution_started_at: string | null;
  submitted_at: string | null;
  actual_weight_kg: string | null;
  trip_count: number;
  disposal_do_no: string;
  execution_note: string;
  ocr_status: "NOT_REQUESTED" | "PENDING" | "SUCCEEDED" | "NOT_CONFIGURED" | "FAILED" | "MANUAL";
  ocr_result: Record<string, unknown>;
  confirmed_by_name: string | null;
  confirmed_at: string | null;
  confirmation_note: string;
  evidence: DisposalEvidence[];
  timeline: DisposalTimelineEntry[];
  created_at: string;
  updated_at: string;
  /**
   * JB287 (客户 11-27): 清运日期 - the day the last lorry was accepted. 垃圾清运
   * only; null on 废料处理, on a job not finished, or from an older backend.
   */
  cleared_on?: string | null;
  /** 每车费用 in force for (supplier, 清运日期); null when hidden or none. */
  fee_per_trip?: string | null;
  /** 费用金额 = 每车费用 × 实际验收车次; null when hidden or none. */
  fee_amount?: string | null;
  /** Where the job stands in 清运结算; null on 废料处理. */
  fee_state?: DisposalFeeState | null;
  /** The 清运结算 it is in, from 确认核对 on. */
  settlement?: DisposalSettlementRef | null;
  /**
   * JB402 (客户 12-12 事项5): the cancelled 准备结算 item this job came back
   * from (【取消准备结算】), until it is checked again; null otherwise.
   */
  returned_from?: DisposalReturnedFrom | null;
  /** 金额查看 off for the reader: the amounts above are null. */
  amounts_hidden?: boolean;
  /**
   * JB363 (spec round 42 contract, 客户 12-07 事项 19 / 23 / 26): what this
   * reader may press - 【批准】 (or why it is locked) and 【提交总部审批】 -
   * and who sent the job to head office. Absent from an older backend.
   */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  approve_blocked_reason?: string | null;
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  submitted_to_head_office_note?: string;
  /**
   * JB439 (客户 12-19 事项 1): the next lorry's exit data - one page to submit,
   * read only once the 出门条 is approved. Absent from an older backend.
   */
  lorry_exit?: DisposalLorryExit;
}

/**
 * JB439: 【车辆出场：拍照、车牌和签名】 for the next lorry (`disposal_lorries.exit_step`).
 * `open` - the site submits photos, plate, note and both signatures at once;
 * `locked` - the 出门条 is approved and this lorry's data is in: read only;
 * `closed` - the job does not run.
 */
export interface DisposalLorryExit {
  state: "open" | "locked" | "closed";
  seq: number | null;
  trip: string | null;
  /** The sheet is in but the 出门条 is not approved yet: a new submission replaces it. */
  refill: boolean;
  /** This submission must carry at least one photo (the lorry has none yet). */
  photos_needed: boolean;
  approved?: boolean;
}

/** JB287: a 垃圾清运 job's 结算状态. */
export type DisposalFeeState =
  | "settled"
  | "ready"
  | "unchecked"
  | "running"
  | "no_fee"
  | "internal"
  | "not_archived"
  /** JB440: 废料处理 finished with no weight to price. */
  | "no_weight";

/** JB402: 「已从结算单 CS-… 退回（取消准备结算）」 - who, when, why. */
export interface DisposalReturnedFrom {
  id: string;
  number: string;
  cancelled_at: string | null;
  cancelled_by_name: string;
  cancel_reason: string;
}

export interface DisposalSettlementRef {
  id: string;
  number: string;
  status: "READY" | "SETTLED";
  /** JB299: the settlement's 付款编号 ("" until recorded). */
  payment_no?: string;
}

export interface ExternalDisposalTask {
  id: string;
  reference_no: string;
  company_name: string;
  project_name: string;
  waste_description: string;
  location_description: string;
  estimated_volume_m3: string | null;
  estimated_weight_kg: string | null;
  preferred_at: string | null;
  request_note: string;
  status: DisposalRequestStatus;
  collector_company_name: string;
  /** JB391: this task's clearance company - the name on every photo's stamp. */
  supplier_name?: string;
  collector_contact_name: string;
  external_expires_at: string;
  execution_started_at: string | null;
  submitted_at: string | null;
  actual_weight_kg: string | null;
  trip_count: number;
  disposal_do_no: string;
  execution_note: string;
  ocr_status: DisposalRequest["ocr_status"];
  evidence: DisposalEvidence[];
  /** The lorries, as the driver needs them (X11): no office names. */
  trips: Array<{ id: string; seq: number; status: DisposalTripStatus; submitted_at: string | null }>;
  trips_total: number;
  trips_accepted: number;
  /** The lorry the next submission fills; null when every one is sent. */
  current_trip: { id: string; seq: number } | null;
  /** JB439: the 出门条 is approved and this lorry's exit data is in - no more exit photos. */
  exit_locked?: boolean;
}

/**
 * The nine kinds of record the office's unarchived queue collects (D-107).
 *
 * Deliberately the same strings the backend's `core.models.RecordKind` uses:
 * the queue is a merge of nine tables and the kind is how a row says which
 * screen it came from, so a private spelling here would be a second
 * vocabulary for the same thing.
 */
export type ArchiveRecordKind =
  | "MATERIAL_RECEIPT"
  | "MATERIAL_OUTGOING"
  | "EQUIPMENT_MOVEMENT"
  | "HAZARD"
  | "WASTE_OUTGOING"
  | "DISPOSAL_REQUEST"
  | "PROGRESS"
  | "CONSULTANT_APPLICATION"
  | "ATTENDANCE_DAY"
  | "SUNDRY_CLAIM"
  /** MR / 其他申请 (J30-2): packable in Multi Engine, not a 现场记录中心 row. */
  | "MATERIAL_REQUEST"
  /**
   * JB193 (客户 11-14: 「日报告也必须支持」「文件档案…都必须能够选择打包」):
   * packable in Multi Engine, not 现场记录中心 rows either.
   */
  | "DAILY_REPORT"
  | "DOCUMENT";

/**
 * One record of a list that mixes kinds (现场记录中心, JB193): what
 * `pack_status/?items=` and `link_records` `{records: […]}` take.
 */
export interface PackRecordRef {
  kind: ArchiveRecordKind;
  id: string;
}

/**
 * Every kind a Category Management column can hold (T-396, D-276).
 *
 * Eight of the archive queue's kinds, plus five it does not collect: a
 * delivery note, a site record (or consultant submission), a registered
 * machine, a document and a period claim. The same strings the backend's
 * `contractor_ops/category_records.py` sends.
 */
export type CategoryRecordKind =
  | "MATERIAL_RECEIPT"
  | "DELIVERY_NOTE"
  | "MATERIAL_OUTGOING"
  | "SITE_RECORD"
  | "HAZARD"
  | "SITE_EQUIPMENT"
  | "EQUIPMENT_MOVEMENT"
  | "PROGRESS"
  | "DISPOSAL_REQUEST"
  | "WASTE_OUTGOING"
  | "DOCUMENT"
  | "SUNDRY_CLAIM"
  | "CLAIM";

/** Any kind a record detail sheet may be opened for. */
export type RecordSheetKind = ArchiveRecordKind | CategoryRecordKind;

/**
 * One row of the unarchived queue, whichever table it came from.
 *
 * Generic over the kind only because a column's list (T-396) sends the very
 * same shape for a wider set of kinds; the queue itself is the default.
 */
export interface ArchiveQueueRow<K extends string = ArchiveRecordKind> {
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  kind: K;
  reference: string;
  detail: string;
  project_id: string | null;
  project_name: string;
  /** Under the short number in a list (2026-10 D4); "" for a company-wide record. */
  project_code?: string;
  submitted_at: string;
  status: string;
  /** Beside `status` on purpose - see `MySubmissionRow` for why (F-225). */
  status_label: string;
  photo: string | null;
  /** A category's records only (2026-10 B3): the DO, "" when the kind has none. */
  delivery_note_no?: string;
  /** A category's records only (2026-10 B3): the supplier, "" when none. */
  supplier_name?: string;
  /**
   * Material receipts and returns (2026-10 D1): whose make, "" when nobody
   * said, and whether the category designates others (「非指定厂商」).
   */
  manufacturer_name?: string;
  manufacturer_off_list?: boolean;
  /** J34-2: the first photographs' thumbnails, cover first. */
  photo_thumbs?: string[] | null;
  /**
   * A category's records only (J34-6, 图 6): what the table shows where the
   * record has it - the plate, quantity, specification, note, receiver and
   * whether it carries GPS. A kind without them sends "" or null.
   */
  vehicle_plate?: string;
  specification?: string;
  quantity?: string | null;
  unit?: string;
  /** A delivery's number of materials (J35); the quantity is this column's line. */
  line_count?: number;
  note?: string;
  received_by?: string;
  has_gps?: boolean;
  /** A material receipt's direction (B10), so a return is not named 材料进场. */
  movement_type?: "ENTRY" | "RETURN";
  /** A safety row's type: a 施工准证 opens as a permit, not a hazard card. */
  record_type?: "HAZARD" | "PERMIT";
  /**
   * A material outgoing's own kind (JB193, Multi Engine's candidates): MO
   * (`RETURN`) or MIN (`ISSUE`); absent or null for every other kind.
   */
  outgoing_kind?: ArchiveOutgoingKind | null;
  /** When this reader opened it in 现场记录中心 (未看 / 已看), or null (T-391, C4). */
  seen_at: string | null;
  /** Whether anything archives this kind at all; an attendance day does not. */
  archivable: boolean;
  /** Who archived it for everybody and when, or null while it is not archived. */
  archived: { by: string; at: string | null } | null;
  /**
   * JB309 (客户 11-28l 第 2 点): Multi Engine's candidates for a subcontractor
   * Progress Claim - another claim already holds this record under the same
   * 施工分类 (「已用于 PKG-… · Claim No. … · 已结算」). Absent otherwise.
   */
  claimed_by?: ClaimedBy;
}

/** JB309: where a 施工明细 is already claimed - which claim and how far it got. */
export type ClaimLedgerStage =
  | "DRAFT"
  | "CONFIRMED"
  | "IN_REVIEW"
  | "RETURNED"
  | "APPROVED"
  | "COMPLETED"
  | "CHECKED"
  | "SETTLED";

export interface ClaimedBy {
  package_no: string;
  /** 分包商工程款申请编号（Claim No.）; "" on a claim made before JB309. */
  claim_ref_no: string;
  stage: ClaimLedgerStage;
}

/** JB309: what Multi Engine's candidates of a subcontractor Progress Claim were narrowed by. */
export interface PackageClaimScope {
  /** False when 「只看本申请…」 was turned off (`scope=all`). */
  narrowed: boolean;
  phase: string | null;
  phase_name: string;
  work_from: string | null;
  work_to: string | null;
}

/**
 * A queue row, opened.
 *
 * Reuses `MySubmissionField` / `MySubmissionPhoto`: the phone's history sheet
 * and this screen render the same records through the same `mySubmissions.*`
 * catalogue, and a second set of field keys would be a second set of
 * translations to keep in step (F-342, D-133).
 */
export interface ArchiveQueueDetail<K extends string = ArchiveRecordKind>
  extends ArchiveQueueRow<K>, RecordedBy {
  fields: import("@/interfaces/contractor").MySubmissionField[];
  photos: import("@/interfaces/contractor").MySubmissionPhoto[];
  is_seen: boolean;
}

/** The records filed in one column, newest first (T-396). */
export interface ColumnQuantity {
  /**
   * The material this line counts (JB232: per material name too - "Paint"
   * and "Thinner" in one column are two lines, never one figure).
   */
  material_name?: string;
  /** The specification this line counts (J7-4); blank for records with none. */
  material_specification?: string;
  unit: string;
  received: string;
  returned: string;
  deliveries: number;
  /** JB346 Q1: 待验收 - shown apart, never in ``received``. */
  pending?: string;
  pending_count?: number;
}

/** One material inside a material category, with its own total (D-281). */
export interface MaterialGroup extends ColumnQuantity {
  material_name: string;
  material_specification: string;
}

export interface CategoryRecordPage {
  results: ArchiveQueueRow<CategoryRecordKind>[];
  count: number;
  /** A material category only: each material with its count and total. */
  groups?: MaterialGroup[];
  /**
   * Whether any record kind in this module has a supplier (2026-10 B16): a
   * module whose records never come from one is offered the dates only.
   */
  supplier_filter?: boolean;
  /** Whether any record kind here has a manufacturer (2026-10 D1): material only. */
  manufacturer_filter?: boolean;
  /** Each tab's count under the same filters (J34-6), or null for a module without stages. */
  tabs?: Record<"all" | CategoryRecordStage, number> | null;
}

/** The page's tabs (J34-6): each record type's own states mapped onto three. */
export type CategoryRecordStage = "pending" | "done" | "returned";

/**
 * The figures above a column's records (J34-6, 图 6), counted from what is
 * filed in it. A material column measures deliveries in one unit (strings);
 * any other counts records (numbers).
 */
export interface CategorySummary {
  measure: "quantity" | "count";
  unit: string | null;
  unit_label: string | null;
  /** Loads in another unit, not converted into this one. */
  other_units: boolean;
  today: string | number;
  yesterday: string | number;
  month: string | number;
  /** The same days of last month, for 「较上月同期」. */
  last_month: string | number;
  total: string | number;
  target: {
    target_quantity: string;
    net: string;
    remaining: string;
    percent: number | null;
    status: string;
    /** The target's own unit (JB232), for a column whose tiles count deliveries. */
    unit?: string;
    unit_label?: string | null;
    /** JB232: the column holds several materials or specifications - this compares their total. */
    column_total?: boolean;
  } | null;
  /** How many suppliers delivered into it, or null where records have none. */
  suppliers: number | null;
  /**
   * JB232 (客户 11-20 事项 4): a material column holding more than one
   * material + specification in its unit has no one quantity - `measure` is
   * then `count` (deliveries) and each material line's own total is here.
   */
  materials?: Array<{
    material_name: string;
    material_specification: string;
    unit: string;
    unit_label: string | null;
    quantity: string;
    deliveries: number;
  }>;
}

export interface ArchiveQueuePage {
  results: ArchiveQueueRow[];
  count: number;
  /**
   * Per kind, because "eleven waiting" says less than "nine deliveries and two
   * hazards". Only the kinds this account may read appear, so the screen shows
   * no tab for a module the reader cannot open.
   */
  counts: Partial<Record<ArchiveRecordKind, number>>;
  kinds: ArchiveRecordKind[];
  /**
   * 材料出场 split into MO — 供应商退货 (`RETURN`) and MIN — 材料领用
   * (`ISSUE`), under the same filters as the list (JB177). Absent for a reader
   * who may not read 材料出场.
   */
  outgoing_counts?: Record<ArchiveOutgoingKind, number>;
}

/** The two sub-categories under 材料出场 in 现场记录中心 (JB177). */
export type ArchiveOutgoingKind = "RETURN" | "ISSUE";

/* -------------------------------------------------------------------------
 * Multi Engine: evidence packages (T-235)
 *
 * 客户：「用来 export pdf 的，就是可以把文件整合在一起然后打包成 PDF」.
 * ---------------------------------------------------------------------- */

export type PackageState = "DRAFT" | "CONFIRMED";
export type PackageReviewState = "NOT_SENT" | "SENT" | "REVIEWED";
/**
 * The list's 「审阅」 column (JB252, 客户 11-24 事项 3 三) - exactly the
 * client's table, worked out by the server from the approval recipients.
 */
export type PackageProgress =
  | "NOT_SENT"
  | "SENT"
  | "VIEWED"
  | "IN_REVIEW"
  | "RETURNED"
  | "APPROVED"
  | "COMPLETED";
export const PACKAGE_PROGRESS: readonly PackageProgress[] = [
  "NOT_SENT",
  "SENT",
  "VIEWED",
  "IN_REVIEW",
  "RETURNED",
  "APPROVED",
  "COMPLETED",
];
/** 「提交审批」 or 「资料传阅」 (JB252). */
export type RecipientPurpose = "APPROVAL" | "CIRCULATION";
export type PackageSignatureSide = "SENDER" | "REVIEWER";
export type PackageSignatureAction = "SUBMITTED" | "CONFIRMED" | "APPROVED" | "RETURNED";

/** One electronic signature on one round (JB252): written once, kept for good. */
export interface PackageSignature {
  id: string;
  round_no: number;
  side: PackageSignatureSide;
  action: PackageSignatureAction;
  recipient: string | null;
  recipient_name: string;
  recipient_kind: RecipientKind | "";
  signer_name: string;
  signed_at: string;
  opinion: string;
  decisions: {
    item: string;
    record_kind: string;
    reference: string;
    decision: PackageItemReviewState;
    reason: string;
  }[];
  claim_amount: string | null;
  approved_amount: string | null;
  amount_reason: string;
  round_sha256: string;
  signature_url: string | null;
}

/** JB254: 申请金额 / 本期批准金额 / 差额 - on the two money types only. */
export interface PackageMoney {
  claim_amount: string | null;
  approved_amount: string | null;
  difference: string | null;
  approved_amount_reason: string;
  approved_at: string | null;
  /** 「锁定已批准金额」. */
  locked: boolean;
}
export type PackageItemReviewState = "PENDING" | "ACCEPTED" | "RETURNED";
/** What a package is for (batch H, HD17). Progress Claim is opened by period. */
export type PackageType =
  | "PROGRESS_CLAIM"
  | "SUNDRY_CLAIM"
  | "APPROVAL"
  | "SUPPLIER"
  | "SAFETY_INCIDENT"
  | "OTHER";
export const PACKAGE_TYPES: readonly PackageType[] = [
  "PROGRESS_CLAIM",
  "SUNDRY_CLAIM",
  "APPROVAL",
  "SUPPLIER",
  "SAFETY_INCIDENT",
  "OTHER",
];
/** The types that carry an amount, a period, a collection and payment proofs. */
export const CLAIM_PACKAGE_TYPES: readonly PackageType[] = ["PROGRESS_CLAIM", "SUNDRY_CLAIM"];

/** Who a package went to (H17 四 2). Only a consultant signs in. */
/** HEADQUARTERS (J30-1): the company's own head office, in the system - no link. */
/** QS (JB309-5): the QS 或授权审核负责人 of a subcontractor's Progress Claim - an office account. */
export type RecipientKind = "HEADQUARTERS" | "QS" | "CONSULTANT" | "OWNER" | "SUPPLIER" | "OTHER";

/** Whether a recipient reads through a link (not a consultant, not head office, not the QS). */
export function isLinkRecipient(kind: RecipientKind): boolean {
  return kind !== "CONSULTANT" && kind !== "HEADQUARTERS" && kind !== "QS";
}
export type RecipientStatus = "SENT" | "VIEWED" | "SIGNED" | "REVOKED";
export type PackageEventKind =
  | "CONFIRMED"
  | "SENT"
  | "OPENED"
  | "DOWNLOADED"
  | "MESSAGE"
  | "ITEM_CONFIRMED"
  | "ITEM_RETURNED"
  | "RESUBMITTED"
  | "SIGNED"
  | "REVOKED"
  | "EXTENDED"
  | "LINK_REGENERATED"
  | "REPORT"
  | "SUBMIT_SIGNED"
  | "REVIEW_SIGNED"
  | "APPROVED"
  | "COMPLETED"
  | "CLAIM_AMOUNT";

export interface PackageRecipient {
  id: string;
  kind: RecipientKind;
  consultant: string | null;
  /** JB309-5: the QS's own account. */
  reviewer?: string | null;
  display_name: string;
  name: string;
  organization: string;
  contact: string;
  status: RecipientStatus;
  is_expired: boolean;
  is_live: boolean;
  /** The link's last characters - the whole link is never stored. */
  token_hint: string;
  expires_at: string | null;
  revoked_at: string | null;
  open_count: number;
  first_opened_at: string | null;
  last_opened_at: string | null;
  seen_round: number;
  signed_name: string;
  signed_at: string | null;
  accepted_count: number;
  returned_count: number;
  pending_count: number;
  created_at: string;
  created_by_name: string;
  /** Only in the answer that made (or remade) the link. */
  token?: string;
  /** JB252: 提交审批 (reviewed and signed) or 资料传阅 (read only). */
  purpose?: RecipientPurpose;
  /** JB252: where this reviewer is in the current round; null for 资料传阅. */
  progress?: PackageProgress | null;
}

/** JB309-5 (客户 11-28l 「三方独立签字审批」): why a QS / head-office review cannot go now. */
export type ThreePartyWaiting = "qs_first" | "same_signer" | "qs_review_off" | "not_your_review";

/** JB309-5: the package's QS, and whether this reader is him and may sign now. */
export interface PackageQsReview {
  recipient: string;
  name: string;
  mine: boolean;
  can_review: boolean;
  waiting?: ThreePartyWaiting | null;
}

/** JB309-5: one of the three signatures of a round. */
export interface ThreePartyStep {
  signer_name: string;
  signed_at: string;
  action: PackageSignatureAction;
  opinion: string;
  recipient_name: string;
  signature_url: string | null;
}

export interface ThreePartyRound {
  round_no: number;
  manager: ThreePartyStep | null;
  qs: ThreePartyStep | null;
  headquarters: ThreePartyStep | null;
}

export type ThreePartyNext =
  | "MANAGER"
  | "SEND_QS"
  | "QS"
  | "SEND_HEADQUARTERS"
  | "HEADQUARTERS"
  | "RESUBMIT"
  | "COMPLETE"
  | "DONE";

/** JB309-5: 项目经理 → QS 或授权审核负责人 → 总部授权负责人, every round, newest first. */
export interface ThreePartyView {
  round_no: number;
  next: ThreePartyNext;
  complete: boolean;
  qs_name: string;
  rounds: ThreePartyRound[];
}

/** One recipient's answer on one record. */
export interface PackageAnswer {
  recipient: string;
  recipient_name: string;
  recipient_kind: RecipientKind;
  decision: PackageItemReviewState;
  reason: string;
  actor_name: string;
  at: string | null;
  signed: boolean;
}

export interface PackageMessage {
  id: string;
  recipient: string;
  item: string | null;
  side: "OFFICE" | "RECIPIENT";
  author_name: string;
  body: string;
  attachment_name: string;
  /** An API path (office / consultant / link); fetched as a file. */
  attachment_url: string;
  created_at: string;
  /** JB189: the account that wrote it - on the office's copy only. */
  author?: string | null;
  /**
   * JB191: on head office's thread, the accounts the writer ticked under
   * 「发给谁」 - the ones the message rang - and their names as they were when
   * it was sent. On the office's copy only; empty everywhere else.
   */
  addressees?: string[];
  addressee_names?: string;
}

/** One account a message on head office's thread may be for (JB191). */
export interface PackageThreadPerson {
  id: string;
  full_name: string;
  role_code: string;
  role_name: string;
  /** The other end of the thread: head office to a project, the project's office to head office. */
  kind: "head_office" | "office";
}

/**
 * 「发给谁」 (JB191, 客户 11-13: 「双方都可以选择接收人，不应固定某一个账号」):
 * whether this thread asks at all (only 总部（系统内）), whom this reader may
 * choose and who is ticked to begin with.
 */
export interface PackageThreadPeople {
  choose: boolean;
  from_headquarters: boolean;
  people: PackageThreadPerson[];
  suggested: string[];
}

export interface PackageEvent {
  id: string;
  kind: PackageEventKind;
  round_no: number;
  recipient: string | null;
  recipient_name: string;
  /** Walk 2 G3: head office has no name; it is named by its kind ("" with no recipient). */
  recipient_kind?: RecipientKind | "";
  item: string | null;
  actor_name: string;
  note: string;
  created_at: string;
  ip_address?: string | null;
}

export interface PackageRound {
  number: number;
  pdf_sha256: string;
  pdf_bytes: number;
  merge_report: PackageMergeNote[];
  confirmed_at: string;
  confirmed_by_name: string;
  reason: string;
}

export interface PaymentProof {
  id: string;
  file: string | null;
  name: string;
  preview_type: string | null;
  amount: string | null;
  note: string;
  uploaded_by_name: string | null;
  uploaded_at: string;
}

/** Amount, period, collection and vouchers - claim types only (HD17). */
export interface PackageClaimFacet {
  type: PackageType;
  claim?: {
    id: string;
    claim_no: string;
    kind: ClaimKind;
    period: string;
    state: ClaimState;
    amount: string | null;
    payment_state: ClaimPaymentState;
    payment_note: string;
    payment_updated_at: string | null;
    payment_updated_by_name: string;
    payment_proofs: PaymentProof[];
  } | null;
  sundry_total?: string;
  /** JB304: how many of `sundry` were rejected / withdrawn - listed, never added up. */
  ended_count?: number;
  sundry?: {
    id: string;
    claim_no: string;
    amount: string | null;
    state: string;
    payment_state: ClaimPaymentState;
    payment_proof_count: number;
    /** JB304: false for a rejected / withdrawn 杂费报销 (not in 杂费合计). */
    counted?: boolean;
  }[];
}

/** One selectable document on a record - today, a delivery order page. */
export interface PackageDocument {
  id: string;
  url: string;
  caption: string;
}

/** Everything of one record that can be ticked (D-149). */
export interface PackageRecordParts {
  kind: ArchiveRecordKind;
  id: string;
  reference: string;
  project_id: string | null;
  project_name: string;
  submitted_at: string;
  fields: import("@/interfaces/contractor").MySubmissionField[];
  photos: import("@/interfaces/contractor").MySubmissionPhoto[];
  documents: PackageDocument[];
  /**
   * The record's general attachments (B28), one tickable part each. `fixed`
   * (JB193): the record's own body - a daily report's PDF, a document's
   * files - which always goes into the PDF and cannot be unticked.
   */
  files?: Array<{ id: string; name: string; uploaded_by_name: string; uploaded_at: string; fixed?: boolean }>;
  /** A material outgoing's own kind (JB193): `ISSUE` is named 「材料领用」. */
  outgoing_kind?: ArchiveOutgoingKind | null;
  /** A 整改 / EHS record's own type (JB327): `PERMIT` is named 「施工准证」. */
  hazard_kind?: "HAZARD" | "PERMIT" | null;
}

/**
 * The groups a packer ticks besides the fields (D12). Never the conversation
 * (E7, Q25): no PDF prints the chat.
 */
export type PackagePart = "photos" | "documents" | "files";

/**
 * Which parts of a record this member carries. A missing group means all of
 * it; an empty list means none (D-162).
 */
export interface PackageSelection {
  fields?: string[];
  photos?: string[];
  documents?: string[];
  files?: string[];
}

export interface PackagePartCounts {
  photos: number;
  documents: number;
  files: number;
}

export interface PackageItem extends PackageRecordParts {
  /** The member's own id, not the record's - `record_id` is the record. */
  id: string;
  record_kind: ArchiveRecordKind;
  record_id: string;
  position: number;
  /** The round this version of the record entered the package in (H17). */
  round_no?: number;
  replaced_in_round?: number | null;
  selection: PackageSelection;
  review_state: PackageItemReviewState;
  returned_reason: string;
  returned_at: string | null;
  /**
   * True once the package is confirmed: what is shown came from the member's
   * own snapshot rather than from the live record (D-153).
   */
  is_snapshot: boolean;
  /** The record this member points at can no longer be read from here. */
  source_missing?: boolean;
  /**
   * What the record's own complete PDF carries (walk 12-04: the package
   * prints it whole since JB331); `null` from an older snapshot.
   */
  counts?: PackagePartCounts | null;
  /** Office only: each recipient's answer on this record (H17 六 3). */
  answers?: PackageAnswer[];
}

/**
 * A Progress Claim package's 期数 / Claim 类型 / 分类 / 分包商 (JB52): its own
 * (made in 「新建资料包」), or an old CLM- claim's with its number. No amount.
 */
export interface PackageClaimInfo {
  claim_id: string | null;
  /** `CLM-…` for an old claim; empty for one made in 「新建资料包」. */
  claim_no: string;
  /** The month's first day, `YYYY-MM-01`. */
  period: string | null;
  kind: "" | "MATERIAL_ON_SITE" | "PROGRESS";
  category: string | null;
  category_name: string | null;
  subcontractor: string | null;
  subcontractor_name: string | null;
  /** JB309-1: 施工分类 (a construction phase), 实际施工日期范围, Claim No.; blank on older packages. */
  phase?: string | null;
  phase_name?: string | null;
  work_from?: string | null;
  work_to?: string | null;
  ref_no?: string;
  /** JB317: 收款对象（Payee）; empty for none. */
  payee?: string;
}

/**
 * JB309-3 「历史申请」: another application of the same project and 分包商
 * with the same 期数 or overlapping 实际施工日期范围. Amounts are null without
 * 「金额查看」.
 */
export interface PackageClaimHistoryRow {
  id: string;
  package_no: string;
  name: string;
  ref_no: string;
  period: string | null;
  work_from: string | null;
  work_to: string | null;
  phase_name: string;
  state: PackageState;
  review_progress: string;
  completed_at: string | null;
  claim_amount: string | null;
  approved_amount: string | null;
  checked_amount: string | null;
  settled_amount: string | null;
  settle_state: "NOT_NEEDED" | "WAITING" | "PENDING" | "CHECKED" | "SETTLED" | null;
  check_no: string;
  settlement_no: string;
  same_period: boolean;
  dates_overlap: boolean;
}

export interface PackageClaimHistory {
  rows: PackageClaimHistoryRow[];
  amounts_locked: boolean;
}

/** How far a package went out (JB51): in the system, and by hand. */
export interface PackageSendStatus {
  internal: boolean;
  external: "NONE" | "STARTED" | "SENT";
}

/**
 * One line of the package's PDF order (JB63): a record (by its member id)
 * or a file uploaded into the package.
 */
export type PackageLayoutRow =
  | { kind: "item"; id: string }
  | {
      kind: "file";
      id: string;
      name: string;
      /** A Progress Claim's letter, rather than a plain upload. */
      letter: boolean;
      uploaded_by_name: string;
      uploaded_at: string;
      /** JB252: uploaded for the next round, after the latest one was locked. */
      next_round?: boolean;
    };

/**
 * JB307-1 (客户 11-28j 事项 1): one file the project manager uploaded into the
 * package, as a receiver - a consultant, an outside link - lists it; it opens
 * as a PDF.
 */
export interface PackageSentFile {
  id: string;
  name: string;
  /** A Progress Claim's letter, rather than a plain upload. */
  letter: boolean;
  uploaded_by_name: string;
  uploaded_at: string;
  byte_size: number;
  preview_type: string | null;
}

export interface EvidencePackageRow {
  id: string;
  claim_period?: string | null;
  claim_kind?: string;
  claim_category?: string | null;
  claim_other_name?: string;
  claim_subcontractor?: string | null;
  /** JB309-1 */
  claim_phase?: string | null;
  claim_work_from?: string | null;
  claim_work_to?: string | null;
  claim_ref_no?: string;
  /** JB317 收款对象 (Progress Claim); JB340 付款对象（Payee） (Sundry Claim). */
  claim_payee?: string;
  claim_info?: PackageClaimInfo | null;
  send_status?: PackageSendStatus;
  /** 资料包编号, `PKG-<project>-<YYMMDD>-<NNN>` (2026-10-10). */
  package_no?: string;
  name: string;
  remarks: string;
  package_type?: PackageType;
  state: PackageState;
  project: string;
  project_name: string;
  created_at: string;
  created_by_name: string;
  /** H3 / HD20: who confirmed it. */
  confirmed_by_name?: string;
  /** The latest locked round; 0 for a draft. */
  current_round?: number;
  recipient_count?: number;
  confirmed_at: string | null;
  pdf_sha256: string;
  pdf_bytes: number;
  merge_report: PackageMergeNote[];
  /**
   * JB331-7 (Lucas 12-04): the PDF is made in the background after 确认 /
   * 重新签名提交 / 重新发送 - `BUILDING` (「PDF 生成中…好了会通知你」),
   * `READY`, or `FAILED` (【重新生成】). Empty for a package made before.
   */
  pdf_state?: PackagePdfState;
  /** The round being made (or that failed). */
  pdf_round?: number;
  review_state: PackageReviewState;
  sent_at: string | null;
  sent_to: string | null;
  sent_to_name: string;
  exported_at: string | null;
  item_count: number;
  returned_count: number;
  /** A draft can be deleted; a confirmed package cannot (D-142). */
  can_delete: boolean;
  /**
   * Whether the return path still exists (D-148). Sent by the server so the
   * screen can say why instead of offering a button that answers with an
   * error.
   */
  can_return: boolean;
  /**
   * A consultant's 待审阅资料包 (JB226 audit F1): one his 仪表板's
   * 「待审阅资料包 N」 counts - a record left to answer, or his signature due.
   */
  needs_action?: boolean;
  /** JB252: 「审阅」 in the client's words. */
  review_progress?: PackageProgress;
  /** JB252: 「确认完毕并归档」 - 已完成（已归档）. */
  completed_at?: string | null;
  /** JB254: 申请金额 / 本期批准金额 (RM), on the two money types. */
  claim_amount?: string | null;
  approved_amount?: string | null;
  /** JB298: a Progress Claim's 结算状态, 核对 / 结算 numbers and 核对金额 (JB315: a Sundry Claim's too). */
  claim_settlement?: ClaimSettlementInfo | null;
  /**
   * JB315 (客户 11-30 事项 5 第 3 点): a Sundry Claim package holding a 杂费报销
   * another package keeps - the list's red 「异常」 and the window's line.
   */
  sundry_anomaly?: SundryAnomaly | null;
}

export interface SundryAnomaly {
  kind: "DUPLICATE";
  /** The 杂费报销 (CLM-…), 「、」-joined. */
  records: string;
  /** The package(s) that keep them. */
  packages: string;
  /** Audit B11: archived - kept as the record, nothing more to do with it. */
  archived?: boolean;
}

/**
 * 结算状态 of a Progress Claim (JB298): 待核对 / 已核对 / 已结算 / 待归档 / 不需要结算;
 * JB315: a Sundry Claim package also 已结算（在杂费报销付款）.
 */
export type ClaimSettleState =
  | "PENDING"
  | "CHECKED"
  | "SETTLED"
  | "WAITING"
  | "NOT_NEEDED"
  | "PAID_IN_SUNDRY"
  /** A Sundry Claim package another package's duplicate CLM blocks (never 待核对). */
  | "ANOMALY"
  /** JB340: a Sundry Claim package archived with no amount at all - 【填写批准金额】. */
  | "AMOUNT_MISSING";

/** JB315: a 杂费报销 paid in 杂费报销 itself, in its Sundry Claim package. */
export interface SundryPaidRow {
  id: string;
  claim_no: string;
  amount: string | null;
  paid_at: string | null;
  paid_by_name: string;
  proof_count: number;
}

export interface ClaimSettlementInfo {
  state: ClaimSettleState;
  check_id: string | null;
  check_no: string;
  settlement_id: string | null;
  settlement_no: string;
  /** 核对金额 (RM); null before 核对 or without 金额查看. */
  checked_amount: string | null;
  checked_reason: string;
  /** JB315 (Sundry Claim): who is paid - the 报销人; JB317 (Progress Claim): the 分包商 or 收款对象. */
  payee_name?: string;
  /** JB317: why a claim is 不需要结算 - no 分包商 nor 收款对象, or no 批准金额. */
  not_needed_reason?: "NO_PARTY" | "NO_AMOUNT" | "NO_CLAIM" | "";
  /** JB317: whether the reader may fill in its 收款对象 now (【填写收款对象】). */
  can_fill_payee?: boolean;
  /** Audit B16: the 收款对象 as typed, beside a 分包商 too. */
  payee?: string;
  /** Audit B8: the window may change the 收款对象 (no 分包商) / fill the 批准金额 (none yet). */
  payee_editable?: boolean;
  amount_missing?: boolean;
  /** JB340 (Sundry Claim): the 报销人 the 付款对象 defaults to. */
  payee_default?: string;
  /** JB340 (Sundry Claim): the amount settled by - the 批准金额, else its 杂费报销's own amounts. */
  settle_amount?: string | null;
  amount_source?: "PACKAGE" | "CLAIMS" | "";
  /** JB315: what is still to pay (待核对 / 待归档), RM. */
  due_amount?: string | null;
  /** JB315: its 杂费报销 already paid in 杂费报销 itself. */
  paid_in_sundry?: SundryPaidRow[];
}

export interface EvidencePackageDetail extends EvidencePackageRow {
  items: PackageItem[];
  /**
   * JB307-7: a Progress Claim's 核对与结算 with amounts, 凭证编号 and vouchers;
   * `{locked: true}` without 「金额查看」; null before 核对.
   */
  reconciliation?: RecordReconciliation | LockedReconciliation | null;
  /** JB309-3: 「历史申请」 of a subcontractor's Progress Claim (office window); null otherwise. */
  claim_history?: PackageClaimHistory | null;
  /** JB63: records and uploaded files in the order of the PDF. */
  layout?: PackageLayoutRow[];
  /** JB307-1: the uploaded files a consultant was sent (his 「待审阅的资料包」 only). */
  files?: PackageSentFile[];
  /** Records the last add call would not take, and why. */
  refused?: { id: string; reason: string }[];
  /** Which round `items` are (the latest unless one was asked for). */
  viewing_round?: number;
  /* The office's view of a confirmed package (H17 八 1). */
  recipients?: PackageRecipient[];
  rounds?: PackageRound[];
  returned_item_ids?: string[];
  can_resubmit?: boolean;
  claim?: PackageClaimFacet | null;
  /** 发送记录's sends to people outside (JB51, JB64: the one share log); the in-system sends are `recipients`. */
  shares?: FileShare[];
  /* The consultant's view: their own recipient row (H17 五 2). */
  recipient?: PackageRecipient;
  can_sign?: boolean;
  /** JB189 【重新发送】: the package this one was resent from (「重新发送自 PKG-…」). */
  resent_from?: PackageResendLink | null;
  /** JB189: the resends of this package, newest first (「已重新发送：PKG-…（日期）」). */
  resends?: PackageResendLink[];
  /** JB189: the answer of 【重新发送】 only - the new recipient row (a link's `token` in full, this once). */
  sent?: PackageRecipient;
  /* JB252 / JB254: the signed review loop. */
  /** Every round's signatures (a reviewer sees the sender's and his own). */
  signatures?: PackageSignature[];
  money?: PackageMoney | null;
  /** The sender signed the current round. */
  round_signed?: boolean;
  completed_by_name?: string;
  /** 「确认完毕并归档」 may be pressed now. */
  can_complete?: boolean;
  /** JB307-4: approved, and this reader is head office - the project manager archives it. */
  completes_on_project?: boolean;
  /** Returned: records and files may be added for the next round. */
  takes_supplements?: boolean;
  /** What was added for the next round and not sent yet. */
  staged_items?: PackageItem[];
  /** 总部（系统内）: whether this reader may review for head office now. */
  /** JB309-5 `waiting`: on a subcontractor's claim, why not yet (`qs_first`, `same_signer`). */
  headquarters_review?: { recipient: string; can_review: boolean; waiting?: ThreePartyWaiting | null } | null;
  /** JB309-5: the QS 或授权审核负责人 of a subcontractor's Progress Claim. */
  qs_review?: PackageQsReview | null;
  /** JB309-5: the three signatures of every round; null on any other package. */
  three_party?: ThreePartyView | null;
  /** The consultant's view: he may sign a review now. */
  can_review?: boolean;
  purpose?: RecipientPurpose;
}

/** One package at the other end of a resend (JB189). */
export interface PackageResendLink {
  id: string;
  package_no: string;
  name: string;
  confirmed_at: string | null;
  /** Who the resend went to (on `resends` only). */
  recipient_name?: string;
  recipient_kind?: RecipientKind | "";
}

/**
 * One package conversation on 「沟通记录」 (JB189): a package and one of its
 * recipients - that recipient's own thread. `id` is the recipient's id.
 */
export interface PackageThreadRow {
  id: string;
  package: string;
  package_no: string;
  package_name: string;
  recipient_name: string;
  recipient_kind: RecipientKind;
  revoked: boolean;
  project: string;
  project_name: string;
  message_count: number;
  last: { author_name: string; body: string; attachment_name: string; side: "OFFICE" | "RECIPIENT" } | null;
  last_at: string;
  /** JB191: the messages sent to this reader they have not read yet (the red number). */
  unread?: number;
  /** The package's records, on the one row asked for by `recipient` only (「关于哪一笔记录」). */
  items?: {
    id: string;
    record_kind: ArchiveRecordKind;
    reference: string;
    outgoing_kind?: ArchiveOutgoingKind | null;
    /** JB327: `PERMIT` is named 「施工准证」. */
    hazard_kind?: "HAZARD" | "PERMIT" | null;
  }[];
}

/** What the package link's page shows (H17 八 3): no money, one thread. */
export interface PackageLinkPage {
  company_name: string;
  company_logo: string;
  project_name: string;
  project_code: string;
  package_no: string;
  package_name: string;
  remarks: string;
  round: number;
  confirmed_at: string | null;
  recipient: {
    display_name: string;
    kind: RecipientKind;
    organization: string;
    status: RecipientStatus;
    signed_name: string;
    signed_at: string | null;
    expires_at: string | null;
    seen_round: number;
  };
  exported: boolean;
  can_decide: boolean;
  /** Records of this round still waiting for this link's signed review. */
  pending_count?: number;
  /** Always false since every answer is signed (QA1 audit #11). */
  can_sign: boolean;
  items: PackageLinkItem[];
  /** JB307-1: the files the project manager uploaded into the package. */
  files?: PackageSentFile[];
  messages: PackageMessage[];
}

export interface PackageLinkItem {
  id: string;
  record_kind: ArchiveRecordKind;
  /** A material outgoing's own kind (JB193): `ISSUE` is named 「材料领用」. */
  outgoing_kind?: ArchiveOutgoingKind | null;
  /** A 整改 / EHS record's own type (JB327): `PERMIT` is named 「施工准证」. */
  hazard_kind?: "HAZARD" | "PERMIT" | null;
  reference: string;
  fields: import("@/interfaces/contractor").MySubmissionField[];
  photo_count: number;
  document_count: number;
  file_count: number;
  /** J34-11: its photographs and slips as stamped thumbnails (the first few; its PDF has all). */
  pictures?: Array<{ id: string; thumbnail_url: string; url: string; caption: string; captured_at: string | null }>;
  round_no: number;
  review_state: PackageItemReviewState;
  returned_reason: string;
  answered_by: string;
  answered_at: string | null;
}

/**
 * Why a row of a module's list cannot be ticked into the package being put
 * together (2026-10-10, 添加资料及勾选关联); "" when it can.
 */
export type PackRowReason =
  | ""
  | "in_package"
  | "package_closed"
  | "not_finished"
  | "other_project"
  | "no_package"
  /** A voided rain record (JB192 做法 二.6): 「不能再勾选打包」. */
  | "voided"
  /** A document not yet archived (JB193 三 3, the client's 10-26 rule JB25). */
  | "not_archived"
  /** JB304: a rejected / withdrawn 杂费报销. */
  | "ended"
  /** JB309: another subcontractor Progress Claim holds it under the same 施工分类 (`claimed_by`). */
  | "claimed";

/** One row of a module's list, as Multi Engine sees it. */
export interface PackRowStatus {
  /** 「已打包 X 次」: standing links; a link taken out of a draft does not count. */
  count: number;
  /** 「已加入当前资料包」. */
  in_package: boolean;
  can_add: boolean;
  reason: PackRowReason;
  /** JB309: with `reason: "claimed"`, the claim that holds it. */
  claimed_by?: ClaimedBy;
}

/** The package being put together, as far as a module's list needs it. */
export interface PackBrief {
  id: string;
  package_no: string;
  name: string;
  project: string;
  state: PackageState;
}

/** `pack_status`: one page of a module's list, three queries whatever its length. */
export interface PackStatus {
  package: PackBrief | null;
  records: Record<string, PackRowStatus>;
}

/** What 「加入当前资料包」 did. */
export interface PackageLinkResult {
  added: number;
  already_in: number;
  refused: { id: string; reason: string }[];
  package: PackBrief & { item_count: number };
}

/** One package a record was packed into (「已打包 X 次」 opened). */
export interface RecordPackageRow {
  package: string;
  package_no: string;
  name: string;
  project_name: string;
  state: PackageState;
  review_state: PackageReviewState;
  sent_to_name: string;
  sent_at: string | null;
  confirmed_at: string | null;
  added_at: string;
  added_by_name: string;
  item_review_state: PackageItemReviewState;
  returned_reason: string;
  /** H17 七: one line per recipient - 「PKG · 顾问 A：退回——照片不清楚」. */
  answers?: PackageAnswer[];
  round_no?: number;
}

/** One line of "what did not make it into the PDF, and why" (D-141). */
/** JB331-7: where the package's PDF is (`""` for a package made before). */
export type PackagePdfState = "" | "BUILDING" | "READY" | "FAILED";

/** The PDF cannot be opened yet: 「PDF 生成中…」 or 「PDF 没有生成成功」. */
export function packagePdfPending(pkg: { pdf_state?: PackagePdfState }): boolean {
  return pkg.pdf_state === "BUILDING" || pkg.pdf_state === "FAILED";
}

export interface PackageMergeNote {
  item_id: string;
  reference: string;
  reason: string;
  detail: string;
}


/* -------------------------------------------------------------------------
 * Claim Engine (T-236)
 *
 * A claim is what one site is asking for in one month. The review and return
 * of it is not modelled here: a confirmed claim carries an
 * `EvidencePackage`, and that is what the consultant works on (D-158) - so
 * these types carry the package's id and state rather than a second copy of
 * its review machinery.
 * ---------------------------------------------------------------------- */

/** 「一般」 Claim (I10, ID50): no records to tick - a description, an amount, papers. */
export type ClaimKind = "MATERIAL_ON_SITE" | "PROGRESS" | "GENERAL";
export type ClaimState = "DRAFT" | "CONFIRMED";
export type ClaimItemState = "SELECTED" | "CLAIMED" | "RETURNED";
export type ClaimPaymentState = "NOT_RECEIVED" | "PARTIAL" | "RECEIVED";

export interface ClaimRow {
  id: string;
  claim_no: string;
  kind: ClaimKind;
  /** The first day of the month being claimed for (D-164). */
  period: string;
  state: ClaimState;
  remarks: string;
  project: string;
  project_name: string;
  project_code: string;
  package: string | null;
  package_state: string;
  package_review_state: string;
  payment_state: ClaimPaymentState;
  payment_note: string;
  payment_updated_at: string | null;
  /** HD17: the amount this claim asks for. */
  amount?: string | null;
  item_count: number;
  returned_count: number;
  confirmed_at: string | null;
  confirmed_by_name: string;
  created_by_name: string;
  created_at: string;
  /** The project's claim category (I10, ID6); null is 未分类. */
  category: string | null;
  /** 「Other Claim · what was typed」 for the fixed 「其他」 (ID43). */
  category_name: string | null;
  category_is_other?: boolean;
  other_name?: string;
  /** 分包商 (I10, ID7): a company on the supplier list marked subcontractor. */
  subcontractor?: string | null;
  subcontractor_name?: string | null;
  /** What a general claim is for (ID50). */
  description?: string;
}

export interface ClaimItem {
  id: string;
  record_kind: ArchiveRecordKind;
  record_id: string;
  state: ClaimItemState;
  returned_reason: string;
  returned_at: string | null;
  returned_by_name: string;
  created_at: string;
  /** The record itself, built by the same source table the queue uses. */
  record: ArchiveQueueRow | null;
  source_missing: boolean;
}

export interface ClaimDetail extends ClaimRow {
  items: ClaimItem[];
  /** HD17: the payment vouchers, write-once. */
  payment_proofs?: PaymentProof[];
  /** Records the last tick would not take: already claimed, or not this site's. */
  refused?: string[];
}

/** 符合条件／已查看／已选／未查看 (D-134). */
export interface ClaimCounts {
  eligible: number;
  seen: number;
  unseen: number;
  selected: number;
}

export interface ClaimCandidateRow extends ArchiveQueueRow {
  /** Read from `core.RecordSeen`, per person (F-353). */
  seen: boolean;
  selected: boolean;
}

export interface ClaimCandidatePage {
  results: ClaimCandidateRow[];
  count: number;
  counts: ClaimCounts;
}

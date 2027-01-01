"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Camera,
  ClipboardList,
  CloudRain,
  DoorOpen,
  FilePlus2,
  FileSignature,
  HardHat,
  ListChecks,
  Loader2,
  PackageOpen,
  Plus,
  Recycle,
  Container,
  ScanLine,
  Timer,
  ShieldAlert,
  Trash2,
  Truck,
  ReceiptText,
  UserRoundCheck,
} from "lucide-react";
import { CategoryOptionItems } from "@/components/shared/category-options";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  MaterialOutgoingWorkspace,
  SiteEquipmentWorkspace,
  SiteProgressWorkspace,
} from "@/components/contractor-ops/operations-workspaces";
import {
  InternalDisposalWorkspace,
  SiteDisposalWorkspace,
} from "@/components/contractor-ops/site-disposal-workspaces";
import { DeliveryNoteReadStatus, useDeliveryNoteReader } from "@/hooks/use-delivery-note-reader";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldDraft, useClearDraft, useDraftEventId, useDraftState } from "@/components/field-staff/field-draft";
import { FieldSlots } from "@/components/field-staff/field-slots";
import { SundryClaimCapture } from "@/components/field-staff/sundry-claim-capture";
import { SiteStaffHoursView } from "@/components/equipment-hours/site-staff-hours-view";
import { RainInProgressMark, RainyWeatherCapture } from "@/components/field-staff/rainy-weather-capture";
import { MaterialRequestForm } from "@/components/material-requests/request-form";
import { RequestLinkPicker, refreshLinkOptionsAfter, useRequestsOff } from "@/components/material-requests/request-links";
import { GateRecordsPanel } from "@/components/site-access/gate-records";
import { SupplierQrScanner } from "@/components/field-staff/supplier-qr-scanner";
import { SupplierReturnBadge } from "@/components/suppliers/supplier-return-badge";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import {
  completedFieldEvidence,
  createEmptyFieldEvidence,
  FIELD_EVIDENCE_PHOTO_COUNT,
  FieldEvidenceGrid,
  hasRequiredFieldEvidence,
} from "@/components/field-staff/field-evidence-grid";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { FieldPermits } from "@/components/permits/field-permits";
import { FieldLoadNote } from "@/components/field-staff/field-load-note";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { FieldCamera } from "@/components/shared/field-camera";
import { Safety } from "@/components/site-operations/safety";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/interfaces/api";
import { missingSiteEntry, siteEntryRequired } from "@/lib/material-site-entry";
import { phoneTileName } from "@/lib/menu-names";
import { NO_SUPPLIER_ITEM, supplierFromSelect, supplierSelectValue } from "@/lib/receipt-supplier";
import { matchSupplier } from "@/lib/supplier-match";
import type { FieldTask, ProjectCategory } from "@/interfaces/contractor-ops";
import {
  type DeliveryNoteOCRLineItem,
  type MaterialUnit,
  type SupplierQRCode,
} from "@/interfaces/contractor";
import { ManufacturerPicker } from "@/components/shared/manufacturer-picker";
import { useMaterialUnits, useUnitName } from "@/hooks/use-material-units";
import { columnAutofill } from "@/lib/material-autofill";
import { isOtherMaterial, offeredSpecs, specChoice } from "@/lib/material-catalogue";
import {
  getQRCodes,
  getSuppliers,
  readDeliveryNote,
  scanQRCode,
  scanSupplierQr,
} from "@/services/contractor.service";
import {
  submitConsultantSubmissionOfflineAware,
  submitMaterialReceiptOfflineAware,
  type SafetyIncidentSubmission,
  submitWasteOutgoingOfflineAware,
} from "@/services/offline-sync.service";
import {
  getProjectCategories,
} from "@/services/contractor-ops.service";
import { LocationField } from "@/components/field-staff/location-field";
import type { LocationValue } from "@/lib/field-location";
import type { DeliverySampleDraft } from "@/interfaces/material-sample";
import { getOrCreateFieldDeviceId } from "@/services/field-access.service";
// JB334 (客户 12-03 事项 12): 进场时取样 and 后期取样.
import { DeliverySampling, LaterSamplePanel, SamplingIcon, useSamplingTile } from "@/components/field-staff/material-sampling";
import { getWasteOutgoingOptions } from "@/services/waste-outgoing.service";
import { WASTE_UNITS } from "@/interfaces/waste-outgoing";


export type FieldRecordMode =
  | "material"
  | "equipment"
  | "operatorHours"
  | "progress"
  | "rain"
  | "disposal"
  | "scrap"
  | "outgoing"
  | "waste"
  | "safety"
  | "permit"
  | "consultant"
  | "sundry"
  | "request"
  | "visitor"
  | "gate"
  // JB334: 后期取样.
  | "sampling";

interface RecordOption {
  key: FieldRecordMode;
  permission: string | string[];
  icon: typeof Camera;
  tone: string;
}

const RECORD_OPTIONS: RecordOption[] = [
  { key: "material", permission: "receipt.create", icon: ClipboardList, tone: "bg-info/10 text-info" },
  // JB334 (客户 12-03 事项 12): 「后期取样」 - the delivery's people.
  { key: "sampling", permission: "receipt.create", icon: SamplingIcon, tone: "bg-success/10 text-success" },
  { key: "equipment", permission: "equipment.capture", icon: HardHat, tone: "bg-warning/15 text-warning" },
  // 设备操作员工时 (2026-10 B15): the project's recent machine hours. Since
  // JB227 (客户 11-19 事项 7, 「现场人员不能代替设备司机打卡」) only to read:
  // the bound driver clocks on his own phone. Same permission as before.
  { key: "operatorHours", permission: "equipment.capture", icon: Timer, tone: "bg-info/10 text-info" },
  { key: "progress", permission: "progress.manage", icon: ListChecks, tone: "bg-primary/10 text-primary" },
  // Rainy Weather 雨天记录 (JB192, 客户 11-13 晚上): a photo when the rain
  // starts, one when it stops. Same permission as 工程进度 - it is a progress
  // record, and the same people send it.
  { key: "rain", permission: "progress.manage", icon: CloudRain, tone: "bg-info/10 text-info" },
  { key: "disposal", permission: "disposal.submit", icon: Recycle, tone: "bg-success/10 text-success" },
  // 废料处理 (JB248, 客户 11-23b 事项 1 第二点: 「增设独立「废料处理」按钮。两者
  // 使用相同操作流程，提交后自动归入后台对应业务分类」): 垃圾清运's own screen
  // and flow, raising and listing 废料处理 jobs. Same permission.
  { key: "scrap", permission: "disposal.submit", icon: Container, tone: "bg-warning/15 text-warning" },
  { key: "outgoing", permission: "material_outgoing.submit", icon: Truck, tone: "bg-destructive/10 text-destructive" },
  { key: "waste", permission: "waste_outgoing.submit", icon: Recycle, tone: "bg-success/10 text-success" },
  { key: "safety", permission: "safety.manage", icon: ShieldAlert, tone: "bg-warning/15 text-warning" },
  // 施工准证 (2026-10-10): its own entry, apart from 隐患整改 - 新申请, the
  // permits I applied for, and the ones sent to me to approve.
  { key: "permit", permission: "safety.view", icon: FileSignature, tone: "bg-info/10 text-info" },
  { key: "consultant", permission: "consultant.submit", icon: UserRoundCheck, tone: "bg-primary/10 text-primary" },
  // No 「现场资料」 tile (D-285): it filed photographs under 现场资料分类, a
  // module the customer never defined. Every tile here is a business entry.
  // 杂费报销 (D-232): submitted here, followed on 「我提交过的」.
  { key: "sundry", permission: "sundry_claim.submit", icon: ReceiptText, tone: "bg-warning/15 text-warning" },
  // MR / Other Request (C01): asked from the current project, followed on
  // 「我提交过的」 with its conversation.
  { key: "request", permission: "material_request.submit", icon: FilePlus2, tone: "bg-primary/10 text-primary" },
  // 门岗 (I14, ID32): one entry for the guard - 「门岗扫访客二维码为什么分开
  // 两个模块？」. Inside, 「拍照」 and 「扫访客二维码」; the separate 访客扫码
  // tile is gone (an old link to it still opens the scan, below).
  { key: "gate", permission: "site_access.scan", icon: DoorOpen, tone: "bg-info/10 text-info" },
];

export function FieldRecordsPanel({
  initialMode = null,
  initialSupplierToken = "",
  task = null,
  onModeChange,
  onWorkflowSaved,
}: {
  initialMode?: FieldRecordMode | null;
  initialSupplierToken?: string;
  task?: FieldTask | null;
  onModeChange?: (mode: FieldRecordMode | null) => void;
  onWorkflowSaved?: (mode: FieldRecordMode, result?: SafetyIncidentSubmission) => void;
} = {}) {
  const t = useTranslations("fieldStaffPwa");
  const { can, user } = useAuth();
  const locale = useLocale();
  // JB251 (QA2): a tile that is a renamed menu page shows the company's name.
  const samplingTile = useSamplingTile();
  const clearance = useTranslations("jb248");
  const tile = (key: FieldRecordMode) =>
    (key === "sampling" ? samplingTile : null) ??
    phoneTileName(user?.company_preferences?.menu_names, locale, key) ?? t(`records.${key}`);
  const boundProject = user?.is_field_staff ? user.active_project?.project_id : undefined;
  const [localMode, setLocalMode] = useState<FieldRecordMode | null>(initialMode);
  const mode = onModeChange ? initialMode : localMode;
  // JB250: the gate's tile needs 门岗记录 or 工地门禁 open for the company.
  const modulesOff = new Set(user?.modules_off ?? []);
  const options = RECORD_OPTIONS.filter((option) =>
    (Array.isArray(option.permission)
      ? option.permission.every((permission) => can(permission))
      : can(option.permission)) &&
    !(option.key === "gate" && modulesOff.has("gate_records") && modulesOff.has("site_access")),
  );

  const chooseMode = (next: FieldRecordMode | null) => {
    if (!onModeChange) setLocalMode(next);
    onModeChange?.(next);
  };

  if (mode === "material") {
    return <RecordFrame title={tile("material")} onBack={() => chooseMode(null)}><FieldSlots scope={`material:${task?.id ?? "new"}`} jobKinds={["MATERIAL_RECEIPT"]}><MaterialCapturePanel initialSupplierToken={initialSupplierToken} initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onSaved={() => chooseMode(null)} /></FieldSlots></RecordFrame>;
  }
  if (mode === "sampling") {
    return <RecordFrame title={tile("sampling")} onBack={() => chooseMode(null)}><LaterSamplePanel initialProject={task?.project ?? boundProject} onSaved={() => chooseMode(null)} /></RecordFrame>;
  }
  if (mode === "equipment") {
    return <RecordFrame title={tile("equipment")} onBack={() => chooseMode(null)}><FieldSlots scope={`equipment:${task?.id ?? "new"}`} jobKinds={["EQUIPMENT_MOVEMENT"]}><SiteEquipmentWorkspace initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={() => chooseMode(null)} /></FieldSlots></RecordFrame>;
  }
  if (mode === "operatorHours") {
    return <RecordFrame title={tile("operatorHours")} onBack={() => chooseMode(null)}><SiteStaffHoursView initialProject={task?.project ?? boundProject} /></RecordFrame>;
  }
  if (mode === "progress") {
    return <RecordFrame title={tile("progress")} onBack={() => chooseMode(null)}><FieldDraft scope={`progress:${task?.id ?? "new"}`}><SiteProgressWorkspace initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={() => chooseMode(null)} onClose={() => chooseMode(null)} /></FieldDraft></RecordFrame>;
  }
  if (mode === "rain") {
    return <RecordFrame title={tile("rain")} onBack={() => chooseMode(null)}><RainyWeatherCapture initialProject={task?.project ?? boundProject} /></RecordFrame>;
  }
  if (mode === "disposal") {
    if (
      task?.linked_record_type === "DISPOSAL_EXECUTION" &&
      task.linked_record_id
    ) {
      return <RecordFrame title={tile("disposal")} onBack={() => chooseMode(null)}><InternalDisposalWorkspace disposalId={task.linked_record_id} onSubmitted={() => chooseMode(null)} /></RecordFrame>;
    }
    return <RecordFrame title={tile("disposal")} onBack={() => chooseMode(null)}><FieldSlots scope={`disposal:${task?.id ?? "new"}`} jobKinds={["DISPOSAL_REQUEST"]}><SiteDisposalWorkspace initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={() => chooseMode(null)} clearanceKind="GARBAGE" /></FieldSlots></RecordFrame>;
  }
  if (mode === "scrap") {
    return <RecordFrame title={tile("scrap")} onBack={() => chooseMode(null)}><FieldSlots scope={`scrap:${task?.id ?? "new"}`} jobKinds={["DISPOSAL_REQUEST"]}><SiteDisposalWorkspace initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={() => chooseMode(null)} clearanceKind="SCRAP" /></FieldSlots></RecordFrame>;
  }
  if (mode === "outgoing") {
    return <RecordFrame title={tile("outgoing")} onBack={() => chooseMode(null)}><FieldDraft scope={`outgoing:${task?.id ?? "new"}`}><MaterialOutgoingWorkspace initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={() => chooseMode(null)} /></FieldDraft></RecordFrame>;
  }
  if (mode === "waste") {
    return <RecordFrame title={tile("waste")} onBack={() => chooseMode(null)}><FieldSlots scope={`waste:${task?.id ?? "new"}`} jobKinds={["WASTE_OUTGOING"]}><WasteOutgoingCapturePanel initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onSaved={() => chooseMode(null)} /></FieldSlots></RecordFrame>;
  }
  if (mode === "safety") {
    return <RecordFrame title={tile("safety")} onBack={() => chooseMode(null)}><FieldDraft scope={`safety:${task?.id ?? "new"}`}><Safety fieldMode initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onRecordSaved={(result) => { chooseMode(null); onWorkflowSaved?.("safety", result); }} /></FieldDraft></RecordFrame>;
  }
  if (mode === "permit") {
    return <RecordFrame title={tile("permit")} onBack={() => chooseMode(null)}><FieldPermits initialProject={task?.project ?? boundProject} /></RecordFrame>;
  }
  if (mode === "consultant") {
    return <RecordFrame title={tile("consultant")} onBack={() => chooseMode(null)}><FieldDraft scope={`consultant:${task?.id ?? "new"}`}><ConsultantCapturePanel initialProject={task?.project ?? boundProject} fieldTaskId={task?.id} onSaved={() => chooseMode(null)} /></FieldDraft></RecordFrame>;
  }
  if (mode === "request") {
    return <RecordFrame title={tile("request")} onBack={() => chooseMode(null)}><FieldDraft scope={`request:${task?.id ?? "new"}`}><MaterialRequestForm initialProject={task?.project ?? boundProject} onSaved={() => chooseMode(null)} /></FieldDraft></RecordFrame>;
  }
  if (mode === "gate" || mode === "visitor") {
    // `visitor` is an older link to the scan: the same 门岗, on 扫访客二维码.
    return <RecordFrame title={tile("gate")} onBack={() => chooseMode(null)}><GateRecordsPanel initialProject={task?.project ?? boundProject} initialAction={mode === "visitor" ? "scan" : "photo"} /></RecordFrame>;
  }
  if (mode === "sundry") {
    return <RecordFrame title={tile("sundry")} onBack={() => chooseMode(null)}><FieldDraft scope={`sundry:${task?.id ?? "new"}`}><SundryClaimCapture initialProject={task?.project ?? boundProject} onSaved={() => chooseMode(null)} /></FieldDraft></RecordFrame>;
  }


  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-bold leading-tight">{t("records.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("records.subtitle")}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {options.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.key}
              type="button"
              className="surface-panel flex min-h-28 min-w-0 flex-col items-start justify-between rounded-xl p-3 text-left transition-colors hover:border-primary/50 active:scale-[0.98]"
              onClick={() => chooseMode(option.key)}
            >
              <span className="flex w-full items-start justify-between gap-2">
                <span className={`grid size-10 place-items-center rounded-lg ${option.tone}`}>
                  <Icon className="size-5" />
                </span>
                {/* 「进行中」: a rain record started and not sent (JB192). */}
                {option.key === "rain" && user?.id ? (
                  <RainInProgressMark ownerId={user.id} project={boundProject} />
                ) : null}
              </span>
              <span className="mt-4 break-words text-sm font-semibold leading-5">
                {tile(option.key)}
                {/* 垃圾清运 and 废料处理 are the same steps: say here which is
                    which, before one is chosen (Lucas 2027-01-02). */}
                {option.key === "disposal" || option.key === "scrap" ? (
                  <span className="mt-0.5 block text-xs font-normal leading-4 text-muted-foreground">
                    {clearance(`hint.${option.key === "scrap" ? "SCRAP" : "GARBAGE"}`)}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function RecordFrame({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations("fieldStaffPwa");
  return (
    <section className="space-y-4">
      <div className="flex min-w-0 items-center gap-3 border-b pb-3">
        <Button size="icon" variant="outline" title={t("action.back")} onClick={onBack}>
          <ArrowLeft />
        </Button>
        <h2 className="min-w-0 text-lg font-bold leading-tight">{title}</h2>
      </div>
      {children}
    </section>
  );
}

interface MaterialDraft {
  project: string;
  supplier: string;
  /** Required destination column for this submission. */
  category: string;
  movementType: "ENTRY" | "RETURN";
  returnReason: string;
  returnReasonOther: string;
  /**
   * What OCR read off the DO, kept as a reference only since I19 (ID46): the
   * record's material name is its material category's name.
   */
  materialName: string;
  /** Typed only when 「其他」 is the specification (I19). */
  materialSpecification: string;
  /**
   * The specification from the project's material data (I19, ID45); its unit
   * decides the unit. Optional so a draft saved before it still loads.
   */
  specCategory?: string;
  quantity: string;
  unit: MaterialUnit;
  totalWeightKg: string;
  vehiclePlate: string;
  deliveryNoteNo: string;
  /**
   * 送货单金额 (RM), 2026-10 A6. Prefilled when OCR read it, typed otherwise,
   * never required. Optional so a draft saved before this field still loads.
   */
  documentAmount?: string;
  notes: string;
  /**
   * The factory that made it (2026-10 D1). Filled in when the category
   * designates exactly one; optional so a draft saved before it still loads.
   */
  manufacturer?: string;
  /** 当天货不对 (10-02 D08): this delivery is being turned away, not taken in. */
  rejecting?: boolean;
  rejectionReason?: string;
}

const EMPTY_MATERIAL: MaterialDraft = {
  project: "",
  supplier: "",
  category: "",
  movementType: "ENTRY",
  returnReason: "",
  returnReasonOther: "",
  materialName: "",
  materialSpecification: "",
  specCategory: "",
  quantity: "",
  unit: "TONNE",
  totalWeightKg: "",
  vehiclePlate: "",
  deliveryNoteNo: "",
  documentAmount: "",
  notes: "",
  manufacturer: "",
  rejecting: false,
  rejectionReason: "",
};

export function MaterialCapturePanel({
  initialSupplierToken,
  initialProject = "",
  fieldTaskId,
  onSaved,
}: {
  initialSupplierToken?: string;
  initialProject?: string;
  fieldTaskId?: string;
  onSaved: () => void;
}) {
  const t = useTranslations("fieldStaffPwa");
  const { user } = useAuth();
  const qc = useQueryClient();
  const [draft, setDraft] = useDraftState<MaterialDraft>("material", { ...EMPTY_MATERIAL, project: initialProject });
  const [materialEvidence, setMaterialEvidence] = useDraftState("materialEvidence", createEmptyFieldEvidence);
  const [receiverSignature, setReceiverSignature] = useDraftState<File | undefined>("receiverSignature");
  const [supplierSignature, setSupplierSignature] = useDraftState<File | undefined>("supplierSignature");
  // JB279 (客户 11-26 事项 20): the MR / 其他申请 this delivery is for.
  const tLink = useTranslations("jb279.link");
  // JB406: MR／其他申请 off - no picker, and a kept draft's ticks are not sent.
  const requestsOff = useRequestsOff();
  const tLink337 = useTranslations("jb337.link");
  const [linkedRequests, setLinkedRequests] = useDraftState<string[]>("materialRequests", []);
  const [samples, setSamples] = useDraftState<DeliverySampleDraft[]>("materialSamples", []);
  const receiptEventId = useDraftEventId("material-receipt");
  const clearDraft = useClearDraft();
  const [scannedQr, setScannedQr] = useState<SupplierQRCode>();
  // The supplier a scanned code named - a docket or a supplier card. It wins
  // over the category's supplier list (Q1): the lorry at the gate is the fact.
  const [scannedSupplier, setScannedSupplier] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [ocrProof, setOcrProof] = useState("");
  // The amount OCR read, kept apart from the input so the hint can say
  // "read from the DO, check it" or "not read, type it" (A6).
  const [ocrAmount, setOcrAmount] = useState("");
  const [ocrLineItems, setOcrLineItems] = useState<DeliveryNoteOCRLineItem[]>([]);
  // A supplier the DO's name is close to but not the same as (A5): offered,
  // not filled in, because the wrong supplier on a delivery is worse than
  // asking.
  const [supplierGuess, setSupplierGuess] = useState<{ read: string; id: string; name: string } | null>(null);
  const [location, setLocation] = useState<LocationValue>();
  const [error, setError] = useState("");
  const initialScanRef = useRef("");
  const completedMaterialEvidence = completedFieldEvidence(materialEvidence);
  const deliveryNote = materialEvidence[3];
  const sitePhotos = [
    ...materialEvidence.slice(0, 3),
    ...materialEvidence.slice(FIELD_EVIDENCE_PHOTO_COUNT),
  ].filter((file): file is File => Boolean(file));
  const materialEvidenceLabels = [
    t("materialEvidence.arrival"),
    t("materialEvidence.unloading"),
    t("materialEvidence.emptyVehicle"),
    t("materialEvidence.deliveryOrder"),
  ];

  // Only this project's 「可用供应商」 (JB115): 「现场人员负责扫码核实供应商身份
  // 及材料收货」 for the suppliers head office gave the project.
  const suppliers = useQuery({
    queryKey: ["suppliers", "field-material", draft.project],
    queryFn: () =>
      getSuppliers({ page_size: 200, sort_by: "name", ...(draft.project ? { project: draft.project } : {}) }),
  });
  const dockets = useQuery({
    queryKey: ["qr-codes", "field-material"],
    queryFn: () => getQRCodes({ page_size: 300 }),
  });
  const updateLineItem = (
    index: number,
    patch: Partial<DeliveryNoteOCRLineItem>,
  ) =>
    setOcrLineItems((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  const removeLineItem = (index: number) =>
    setOcrLineItems((rows) => rows.filter((_, i) => i !== index));
  const loadLineItem = (item: DeliveryNoteOCRLineItem) =>
    setDraft((old) =>
      withColumn(
        {
          ...old,
          materialName: item.material_name,
          quantity: numericSuggestion(item.quantity) || old.quantity,
          unit: (item.unit as MaterialUnit) || old.unit,
        },
        // The reader now hands back the column id, so the line does not have
        // to be matched back to one by its code.
        item.category_id || old.category,
      ),
    );
  // The material columns of this site. Only the material ones: a site-record
  // column is not somewhere a delivery can be filed, and the server refuses
  // one here (T-161).
  const columns = useQuery({
    queryKey: ["project-categories", "field-material", draft.project],
    queryFn: () =>
      getProjectCategories({
        project: draft.project,
        kind: "MATERIAL",
        // IB1: switched off - or its 分类组 switched off - or hidden from the
        // phone, it is not offered here.
        pwa: true,
        page_size: 200,
        sort_by: "sort_order",
        sort_order: "asc",
      }),
    enabled: Boolean(draft.project),
    staleTime: 30_000,
  });
  const columnRows: ProjectCategory[] = columns.data?.results ?? [];
  const selectedColumn = columnRows.find((row) => row.id === draft.category);
  /**
   * The draft with `category` chosen and what the category fills in applied
   * (2026-10 A4, D1, Q1): its unit, its only supplier, its only designated
   * manufacturer. A scanned supplier still wins. Called wherever a category
   * is chosen - by hand, from a scanned line, from the OCR reading.
   */
  const withColumn = (old: MaterialDraft, category: string): MaterialDraft => {
    if (category === old.category && category !== "") return old;
    const column = columnRows.find((row) => row.id === category);
    const filled = columnAutofill(
      column,
      { unit: old.unit, supplier: old.supplier, manufacturer: old.manufacturer ?? "" },
      { scannedSupplier },
    );
    return {
      ...old,
      category,
      // A specification belongs to its material (I19).
      specCategory: "",
      materialSpecification: "",
      unit: filled.unit,
      supplier: filled.supplier,
      manufacturer: filled.manufacturer,
    };
  };
  const fill = columnAutofill(
    selectedColumn,
    { unit: draft.unit, supplier: draft.supplier, manufacturer: draft.manufacturer ?? "" },
    { scannedSupplier },
  );
  // The specification (I19, ID46): its unit is the unit, shown and locked;
  // 「其他」 is typed, with the unit chosen. Before one is chosen, a locked
  // category still decides the unit, as before.
  const specs = offeredSpecs(selectedColumn, draft.specCategory ?? "");
  const specPick = specChoice(selectedColumn, draft.specCategory ?? "");
  // 规格 is offered, never required (J39, Lucas 10-22: 「规格名称不能限制」):
  // left empty, or 「其他」 with nothing typed, the delivery is 「待补规格」
  // and the office fills it in.
  const specOffered = specs.length > 0;
  const unitLocked = specPick.unitLocked || (!specPick.typed && fill.unitLocked);
  // The unit a locked specification or category decides is the one sent,
  // whatever a scanned line or an older draft put in `draft.unit`.
  const unit = specPick.unitLocked ? specPick.unit : fill.unitLocked && !specPick.typed ? fill.unit : draft.unit;
  // JB337: what the MR list judges each MR by - the material, 规格 and unit
  // this form will send (the same words as `save` below).
  const fitName =
    selectedColumn && !isOtherMaterial(selectedColumn) ? selectedColumn.name : draft.materialName.trim();
  const fitSpec = specPick.typed
    ? draft.materialSpecification.trim()
    : (specPick.spec?.name ?? draft.materialSpecification.trim());
  // A new array each render is fine: the picker keys its query by the words.
  const fitMaterials =
    draft.category || fitName
      ? [{ category: draft.category, material_name: fitName, specification: fitSpec, unit }]
      : [];
  const unitName = useUnitName();
  const units = useMaterialUnits();
  const supplierRows = (suppliers.data?.results ?? []).filter(
    (row) =>
      row.is_active &&
      (!fill.supplierIds || fill.supplierIds.includes(row.id) || row.id === scannedSupplier),
  );
  /**
   * 只能从分类管理下拉选 (J14-3, Q14-2): the phone no longer opens material
   * columns from typed or scanned words - that is how one material came to
   * be filed under several spellings. A material not on the list goes under
   * the project's fixed 「其他材料」 with its name typed, and the office puts
   * it on the list in Category Management.
   */
  const otherMaterial = columnRows.find((row) => isOtherMaterial(row) && row.can_upload);
  const fileUnderOther = (name: string, index?: number) => {
    if (!otherMaterial) return;
    setDraft((old) => ({ ...withColumn(old, otherMaterial.id), materialName: name }));
    if (index !== undefined) {
      updateLineItem(index, {
        category_id: otherMaterial.id,
        category_code: otherMaterial.code,
        category_name: otherMaterial.name,
        classified: true,
      });
    }
  };
  const qrCode = useMemo(
    () => scannedQr && scannedQr.project === draft.project && scannedQr.supplier === draft.supplier
      ? scannedQr
      : (dockets.data?.results ?? []).find(
        (row) => row.is_active && row.project === draft.project && row.supplier === draft.supplier,
      ),
    [dockets.data, draft.project, draft.supplier, scannedQr],
  );

  /*
    Two different codes get printed on a site and a clerk cannot tell them
    apart by looking. A *docket* names one delivery and brings the project and
    the supplier with it; a *supplier* code is the company's own card and names
    only the supplier. Only the first was ever resolved, so scanning the second
    said "this code is not valid" - which reads as a broken sticker rather than
    the wrong lookup, and there is no way for the person holding the phone to
    tell the difference (F-101).

    So: try the docket, and on a miss try the supplier before giving up. The
    supplier fills itself in and the project stays for the clerk to pick,
    because a supplier code genuinely does not know which site it is on.
  */
  const qrScan = useMutation({
    mutationFn: async (token: string) => {
      try {
        const code = await scanQRCode(token);
        if (initialProject && code.project !== initialProject) throw new ApiError(t("material.qrInvalid"), 400);
        return { kind: "DOCKET" as const, code };
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 404) throw reason;
        return { kind: "SUPPLIER" as const, supplier: await scanSupplierQr(token, draft.project || undefined) };
      }
    },
    onSuccess: (result) => {
      setError("");
      if (result.kind === "DOCKET") {
        setScannedQr(result.code);
        setScannedSupplier(result.code.supplier);
        setDraft((old) => ({
          ...old,
          project: result.code.project,
          supplier: result.code.supplier,
        }));
        return;
      }
      setScannedQr(undefined);
      setScannedSupplier(result.supplier.id);
      setDraft((old) => ({ ...old, supplier: result.supplier.id }));
    },
    onError: (reason) => setError(
      reason instanceof ApiError ? reason.message : t("material.qrInvalid"),
    ),
  });

  useEffect(() => {
    if (
      !initialSupplierToken ||
      initialScanRef.current === initialSupplierToken
    ) {
      return;
    }
    initialScanRef.current = initialSupplierToken;
    qrScan.mutate(initialSupplierToken);
  }, [initialSupplierToken, qrScan]);

  // The delivery-note read every module shares (useDeliveryNoteReader).
  const ocr = useDeliveryNoteReader({
    read: readDeliveryNote,
    onRead: (result, typed) => {
      setOcrProof(result.proof);
      const readAmount = result.suggestions.document_amount ?? "";
      setOcrAmount(readAmount);
      const items = result.line_items ?? [];
      setOcrLineItems(items);
      const firstCategory = items[0]?.category_id ?? "";
      // Punctuation, case and the Sdn Bhd / SB ending ignored (A5): the same
      // name fills itself in, a close one is offered for the worker to confirm.
      const readSupplier = result.suggestions.supplier_name?.trim() ?? "";
      const match = matchSupplier(
        readSupplier,
        (suppliers.data?.results ?? []).filter((row) => row.is_active),
      );
      setSupplierGuess(
        match && !match.exact
          ? { read: readSupplier, id: match.supplier.id, name: match.supplier.name }
          : null,
      );
      setDraft((old) => withColumn({
        ...old,
        supplier: match?.exact ? match.supplier.id : old.supplier,
        // What the worker typed while the read ran is theirs (hotfix 10-08).
        deliveryNoteNo: typed.has("deliveryNoteNo")
          ? old.deliveryNoteNo
          : result.suggestions.delivery_note_no || old.deliveryNoteNo,
        vehiclePlate: typed.has("vehiclePlate")
          ? old.vehiclePlate
          : result.suggestions.vehicle_plate || old.vehiclePlate,
        // With a line-item table, prefill from its first row; otherwise fall
        // back to the single-field suggestion.
        materialName:
          items[0]?.material_name ||
          result.suggestions.material_name ||
          old.materialName,
        quantity:
          numericSuggestion(items[0]?.quantity) ||
          numericSuggestion(result.suggestions.quantity) ||
          old.quantity,
        unit: (items[0]?.unit as MaterialUnit) || old.unit,
        documentAmount: readAmount || old.documentAmount || "",
      }, firstCategory || old.category));
    },
    onReset: () => {
      setOcrProof("");
      setOcrAmount("");
      setOcrLineItems([]);
      setSupplierGuess(null);
    },
  });


  // This form only takes deliveries in (A01); a return to the supplier is
  // its own application under 材料退场. A delivery needs plate, DO number and
  // both signatures (D-280); one turned away at the gate (D08) only the two
  // signatures.
  const rejecting = Boolean(draft.rejecting);
  const siteEntry = siteEntryRequired("ENTRY") && !rejecting;
  const missingEntry = missingSiteEntry(
    "ENTRY",
    {
      vehiclePlate: draft.vehiclePlate,
      deliveryNoteNo: draft.deliveryNoteNo,
      receiverSignature,
      supplierSignature,
    },
    { rejecting },
  );

  const save = useMutation({
    mutationFn: () => {
      if (!user || !location) {
        throw new Error("missing_evidence");
      }
      const eventId = receiptEventId();
      return submitMaterialReceiptOfflineAware(user.id, {
        receipt: {
          project: draft.project,
          supplier: draft.supplier,
          qr_code: qrCode?.id ?? null,
          movement_type: "ENTRY",
          return_reason: "",
          // Same form, other button (D08): recorded and rejected in one step.
          acceptance_status: rejecting ? "REJECTED" : undefined,
          rejection_reason: rejecting ? (draft.rejectionReason ?? "").trim() : undefined,
          // The material's own name (I19, ID46): nobody types it at the gate.
          // Under 「其他材料」 the name typed for it (J14-3).
          material_name:
            selectedColumn && !isOtherMaterial(selectedColumn)
              ? selectedColumn.name
              : draft.materialName.trim(),
          material_specification: specPick.typed
            ? draft.materialSpecification.trim()
            : (specPick.spec?.name ?? draft.materialSpecification.trim()),
          spec_category: draft.specCategory || null,
          quantity: draft.quantity,
          unit,
          total_weight_kg: draft.totalWeightKg || null,
          // Whose make (2026-10 D1); optional, never refused for being
          // another factory - the office sees 「非指定厂商」 instead.
          manufacturer: draft.manufacturer || null,
          // Sent as typed; the server keeps OCR as the source when it still
          // matches the reading, and fills it from the reading when blank.
          document_amount: (draft.documentAmount ?? "").trim() || null,
          category: draft.category,
          vehicle_plate: draft.vehiclePlate.trim(),
          delivery_note_no: draft.deliveryNoteNo.trim(),
          notes: draft.notes.trim(),
          received_by_name: user.full_name,
          original_captured_at: new Date().toISOString(),
          client_event_id: eventId,
          field_task: fieldTaskId,
          latitude: location.latitude,
          longitude: location.longitude,
          location_accuracy_m: location.accuracy,
          ocr_proof: ocrProof || undefined,
          material_requests: !requestsOff && linkedRequests.length ? linkedRequests.join(",") : undefined,
        },
        signature: receiverSignature,
        supplierSignature,
        deliveryNotePhoto: deliveryNote,
        sitePhotos,
        deviceId: getOrCreateFieldDeviceId(),
        samples,
      });
    },
    // 提交 pressed while the DO is still being read: the worker typed the
    // details, so the read stops here rather than sending its photo over the
    // same site signal as the delivery's own upload.
    onMutate: () => {
      if (ocr.reading) ocr.cancel();
    },
    onSuccess: () => {
      // Submitted while the DO was still being read: that read is for this
      // delivery, not the next one, and must not fill the cleared form.
      ocr.cancel();
      void qc.invalidateQueries({ queryKey: ["receipts"] });
      clearDraft();
      onSaved();
    },
    onError: (reason) => {
      // JB313: an MR that became 已完成 meanwhile - offered no more; the form stays.
      refreshLinkOptionsAfter(qc, reason);
      setError(
        reason instanceof ApiError ? Object.values(reason.errors).join("; ") || reason.message : t("error.action"),
      );
    },
  });

  return (
    <div className="space-y-4 surface-panel rounded-xl p-4">
      <Button
        className="h-12 w-full text-sm"
        variant="outline"
        disabled={qrScan.isPending}
        onClick={() => setScannerOpen(true)}
      >
        {qrScan.isPending ? <Loader2 className="animate-spin" /> : <ScanLine />}
        {t("material.scanSupplierQr")}
      </Button>
      <FieldWrapper label={t("material.project")} required>
        <ProjectPicker
          value={draft.project}
          onValueChange={(project) => {
            ocr.cancel();
            setScannedQr(undefined);
            setScannedSupplier("");
            setMaterialEvidence(createEmptyFieldEvidence());
            // A column belongs to one site, so the one chosen for the old
            // project is not a valid answer for the new one.
            setDraft((old) => ({ ...old, project, category: "", specCategory: "" }));
            // A request belongs to one project too (JB279).
            setLinkedRequests([]);
          }}
          placeholder={t("material.chooseProject")}
          className="h-12 w-full"
          // The task already decided the site, so this only shows it. A
          // mis-tap here would file the delivery against the wrong project
          // with nothing downstream able to tell. Reached without a task
          // there is nothing to lock to, and the picker stays usable.
          disabled={Boolean(initialProject)}
        />
      </FieldWrapper>
      <FieldWrapper label={t("material.column")} required>
        <Select value={draft.category || undefined} onValueChange={(category) => setDraft((old) => withColumn(old, category))} disabled={!draft.project || columns.isLoading}>
          <SelectTrigger className="h-12 w-full"><SelectValue placeholder={t("material.column")} /></SelectTrigger>
          {/* 分类组 → 材料 (I11): the group a heading only when there are several. */}
          <SelectContent><CategoryOptionItems rows={columnRows.filter((row) => row.can_upload)} /></SelectContent>
        </Select>
        <FieldLoadNote query={columns} what={t("what.columns")} />
        {draft.project && columns.isSuccess && !columnRows.length && <p className="text-sm text-muted-foreground">{t("material.noColumnsYet")}</p>}
      </FieldWrapper>
      {/* 「其他材料」 (J14-3): the one material whose name is typed - when the
          worker knows it. Never required (JB152, 客户 11-10 第二批事项 1: 「不填
          也能上传，必须能上传，因为后台可以改正」): blank, the delivery carries
          the material chosen and the office types the name with 修改. */}
      {isOtherMaterial(selectedColumn) && (
        <FieldWrapper label={t("material.otherName")} hint={t("material.otherNameHint")}>
          <Input
            className="h-12"
            value={draft.materialName}
            maxLength={200}
            onChange={(event) => setDraft((old) => ({ ...old, materialName: event.target.value }))}
          />
        </FieldWrapper>
      )}
      {/* 规格 (I19, ID46): this material's specifications and 「其他」; the unit
          comes with it. Not set up yet? 「其他」 and type it - a lorry is never
          held at the gate over a list. */}
      {draft.category && specOffered && (
        <FieldWrapper label={t("material.spec")} hint={t("material.specOptionalHint")}>
          <Select
            value={draft.specCategory || undefined}
            onValueChange={(next) => setDraft((old) => ({ ...old, specCategory: next, materialSpecification: "" }))}
          >
            <SelectTrigger className="h-12 w-full"><SelectValue placeholder={t("material.chooseSpec")} /></SelectTrigger>
            <SelectContent>
              {specs.map((spec) => (
                <SelectItem key={spec.id} value={spec.id}>{spec.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldWrapper>
      )}
      {specPick.typed && (
        <FieldWrapper label={t("material.specName")} hint={t("material.specNameHint")}>
          <Input
            className="h-12"
            value={draft.materialSpecification}
            maxLength={200}
            onChange={(event) => setDraft((old) => ({ ...old, materialSpecification: event.target.value }))}
          />
        </FieldWrapper>
      )}
      <FieldWrapper label={t("materialEvidence.title")} required>
        <FieldEvidenceGrid
          labels={materialEvidenceLabels}
          files={materialEvidence}
          progressLabel={t("evidenceProgress", {
            current: completedMaterialEvidence.length,
            required: FIELD_EVIDENCE_PHOTO_COUNT,
          })}
          onChange={(next) => {
            const nextDeliveryNote = next[3];
            setMaterialEvidence(next);
            if (nextDeliveryNote !== deliveryNote) {
              ocr.inspect(draft.project, nextDeliveryNote);
            }
          }}
        />
      </FieldWrapper>
      <DeliveryNoteReadStatus reader={ocr} />
      {/* JB334: 「独立的取样拍照区域」 - optional, under the delivery's own photos. */}
      <DeliverySampling value={samples} onChange={setSamples} unit={unit} />
      {/* Optional, no star (I23, ID57; Lucas 10-22 again: 「手机端的供应商不是
          必填项…需要补回去「未填供应商」」): a worker who does not know whose
          lorry it is leaves 「未填供应商」 - the first item and the default - and
          the office fills it in, rather than picking any one and putting the
          load on the wrong supplier's books. A scanned code still chooses its
          supplier. */}
      <FieldWrapper label={t("material.supplier")}>
        <Select
          value={supplierSelectValue(draft.supplier)}
          onValueChange={(value) => {
            setScannedQr(undefined);
            setScannedSupplier("");
            setDraft((old) => ({ ...old, supplier: supplierFromSelect(value) }));
          }}
        >
          <SelectTrigger className="h-12 w-full"><SelectValue placeholder={t("material.chooseSupplier")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_SUPPLIER_ITEM}>{t("material.noSupplier")}</SelectItem>
            {supplierRows.map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.name}
                <SupplierReturnBadge supplier={row} interactive={false} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* 「有退货资料」 (2026-10 C10): a real supplier's returns, one press away. */}
        {draft.supplier ? (
          <SupplierReturnBadge supplier={supplierRows.find((row) => row.id === draft.supplier)} />
        ) : (
          <p className="text-xs text-muted-foreground">{t("material.noSupplierHint")}</p>
        )}
        {/* Q1: one supplier on the category fills itself in; several are the
            only ones offered. A scanned code names its own. */}
        {fill.supplierFromColumn && draft.supplier && !scannedSupplier ? (
          <p className="text-xs text-muted-foreground">{t("material.autoFilledFromCategory")}</p>
        ) : fill.supplierIds && fill.supplierIds.length > 1 ? (
          <p className="text-xs text-muted-foreground">{t("material.supplierLimited")}</p>
        ) : null}
        {supplierGuess && draft.supplier !== supplierGuess.id && (
          <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-info/25 bg-info/5 px-3 py-2">
            <p className="min-w-0 flex-1 text-xs leading-5">
              {t("material.supplierGuess", { read: supplierGuess.read, name: supplierGuess.name })}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setScannedQr(undefined);
                setScannedSupplier("");
                setDraft((old) => ({ ...old, supplier: supplierGuess.id }));
                setSupplierGuess(null);
              }}
            >
              {t("material.supplierGuessUse")}
            </Button>
          </div>
        )}
        <FieldLoadNote query={suppliers} what={t("what.suppliers")} />
        <FieldLoadNote query={dockets} what={t("what.dockets")} />
        {draft.project && draft.supplier && !dockets.isError && (
          <p className="text-xs text-muted-foreground">
            {qrCode ? t("material.qrMatched") : t("material.qrNotIssued")}
          </p>
        )}
      </FieldWrapper>
      <FieldWrapper label={t("material.manufacturer")}>
        <ManufacturerPicker
          value={draft.manufacturer ?? ""}
          onChange={(manufacturer) => setDraft((old) => ({ ...old, manufacturer }))}
          designated={selectedColumn?.manufacturer_options ?? []}
          autoFilled={fill.manufacturerFromColumn || (
            (selectedColumn?.manufacturer_options ?? []).length === 1 &&
            draft.manufacturer === selectedColumn?.manufacturer_options?.[0]?.id
          )}
          triggerClassName="h-12"
        />
      </FieldWrapper>
      <FieldWrapper label={t("material.unit")} required>
        {unitLocked ? (
          // The specification - or, before one is chosen, the category -
          // decided it (I19, ID46; A4, Q1): shown, not asked.
          <div className="flex h-12 items-center justify-between rounded-lg border bg-muted/40 px-3">
            <span className="text-sm font-medium">
              {unitName(unit, specPick.unitLocked ? specPick.spec?.default_unit_label : selectedColumn?.default_unit_label)}
            </span>
            <span className="text-xs text-muted-foreground">
              {specPick.unitLocked ? t("material.autoFilledFromSpec") : t("material.autoFilledFromCategory")}
            </span>
          </div>
        ) : (
          <>
            <Select value={draft.unit || undefined} onValueChange={(next) => setDraft((old) => ({ ...old, unit: next }))}>
              <SelectTrigger className="h-12 w-full"><SelectValue placeholder={t("material.unit")} /></SelectTrigger>
              <SelectContent>
                {(units.data ?? []).map((row) => (
                  <SelectItem key={row.code} value={row.code}>{unitName(row.code, row.label)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldLoadNote query={units} what={t("material.unit")} />
          </>
        )}
      </FieldWrapper>
      <FieldWrapper label={t("material.quantity")} required><Input className="h-12" type="number" min="0" step="0.001" inputMode="decimal" value={draft.quantity} onChange={(event) => setDraft((old) => ({ ...old, quantity: event.target.value }))} /></FieldWrapper>
      {ocrLineItems.length > 0 && (
        <div className="rounded-lg border">
          <div className="border-b bg-muted/40 px-3 py-2">
            <p className="text-xs font-semibold text-muted-foreground">
              {t("material.ocrItems.title")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("material.ocrItems.editHint")}
            </p>
          </div>
          <ul className="divide-y">
            {ocrLineItems.map((item, index) => (
              <li key={index} className="space-y-2 px-3 py-3">
                <div className="flex items-center gap-2">
                  <Input
                    className="h-10 flex-1"
                    value={item.material_name}
                    placeholder={t("material.name")}
                    onChange={(event) =>
                      updateLineItem(index, { material_name: event.target.value })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9 shrink-0 text-destructive hover:bg-destructive/10"
                    title={t("material.ocrItems.remove")}
                    onClick={() => removeLineItem(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    className="h-10"
                    type="number"
                    min="0"
                    step="0.001"
                    inputMode="decimal"
                    value={item.quantity}
                    placeholder={t("material.quantity")}
                    onChange={(event) =>
                      updateLineItem(index, { quantity: event.target.value })
                    }
                  />
                  <Select
                    value={item.unit || "none"}
                    onValueChange={(value) =>
                      updateLineItem(index, { unit: value === "none" ? "" : value })
                    }
                  >
                    <SelectTrigger className="h-10 w-full"><SelectValue placeholder={t("material.unit")} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("material.ocrItems.noUnit")}</SelectItem>
                      {(units.data ?? []).map((row) => (
                        <SelectItem key={row.code} value={row.code}>
                          {unitName(row.code, row.label)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2">
                  <p className="flex-1 text-xs text-muted-foreground">
                    {item.category_name || t("material.ocrItems.unclassified")}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 shrink-0"
                    onClick={() => loadLineItem(item)}
                  >
                    {t("material.ocrItems.use")}
                  </Button>
                </div>
                {/* A material nobody has a column for. Classifying could only
                    ever pick a column that already existed (F-200), so a line
                    the reader could not place used to be a dead label. */}
                {!item.category_id && otherMaterial && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-10 w-full"
                    onClick={() => fileUnderOther(item.material_name.trim(), index)}
                  >
                    <Plus />
                    {t("material.ocrItems.useOther")}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* 送货单金额 (A6): what the material budget counts. Prefilled from the
          DO reading; when OCR could not read it the worker is asked to type
          it, but it is never required - a lorry is not held at the gate over
          a number the office can correct later. */}
      <FieldWrapper label={t("material.documentAmount")}>
        <Input
          className="h-12"
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={draft.documentAmount ?? ""}
          onChange={(event) => setDraft((old) => ({ ...old, documentAmount: event.target.value }))}
        />
        <p className="text-xs text-muted-foreground">
          {ocrAmount
            ? t("material.documentAmountRead")
            : t("material.documentAmountTypeHint")}
        </p>
      </FieldWrapper>
      {/* On the form, not under 补充资料: the server refuses a delivery
          without them (D-280), so hiding them behind 选填 sent workers to a
          refusal they could not explain. A return (退场) is not asked. */}
      <div className="grid grid-cols-2 gap-3">
        <FieldWrapper label={t("material.vehicle")} required={siteEntry}><Input className="h-12" value={draft.vehiclePlate} onChange={(event) => { ocr.noteTyped("vehiclePlate"); setDraft((old) => ({ ...old, vehiclePlate: event.target.value.toUpperCase() })); }} /></FieldWrapper>
        <FieldWrapper label={t("material.doNo")} required={siteEntry}><Input className="h-12" value={draft.deliveryNoteNo} onChange={(event) => { ocr.noteTyped("deliveryNoteNo"); setDraft((old) => ({ ...old, deliveryNoteNo: event.target.value })); }} /></FieldWrapper>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSignaturePad label={t("material.receiverSignature")} clearLabel={t("action.clearSignature")} required={siteEntry} value={receiverSignature} onChange={setReceiverSignature} />
        <FieldSignaturePad label={t("material.supplierSignature")} clearLabel={t("action.clearSignature")} required={siteEntry} value={supplierSignature} onChange={setSupplierSignature} />
      </div>
      <details className="border-y py-3">
        <summary className="cursor-pointer text-sm font-medium">{t("material.additionalDetails")}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <FieldWrapper label={t("material.totalWeightKg")}><Input className="h-12" type="number" min="0" step="0.001" inputMode="decimal" value={draft.totalWeightKg} onChange={(event) => setDraft((old) => ({ ...old, totalWeightKg: event.target.value }))} /></FieldWrapper>
        </div>
      </details>
      <LocationField
        label={t("material.location")}
        readyLabel={t("attendance.locationReady")}
        value={location ?? null}
        onChange={(fix) => setLocation(fix ?? undefined)}
        allowMissing
        required
      />
      <Textarea value={draft.notes} onChange={(event) => setDraft((old) => ({ ...old, notes: event.target.value }))} placeholder={t("material.notes")} />
      {/* JB279: 「必须能够选择并关联本项目对应的 MR／其他申请记录」 - optional here;
          the office links it before 确认归档 when the site did not. JB337
          (客户 12-03 事项 15 / 19): the MRs holding this material, 规格 and unit
          are marked 「推荐」 and listed first - never ticked for the worker
          (「由工作人员确认关联」), never required (「不得强制关联」); one holding
          none of it is greyed. */}
      {!requestsOff && (
        <FieldWrapper label={tLink("phoneLabel")} hint={tLink337("phoneHelp")}>
          <RequestLinkPicker
            project={draft.project}
            value={linkedRequests}
            onChange={setLinkedRequests}
            materials={fitMaterials}
          />
        </FieldWrapper>
      )}
      {/* 当天货不对 (10-02 D08): the same delivery, turned away here with
          both signatures - no return application, no conversation first. It
          stays on record and never counts as received. */}
      <div className={`space-y-3 rounded-lg border p-3 ${rejecting ? "border-destructive/40 bg-destructive/5" : ""}`}>
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">
            <span className="font-medium">{t("material.reject.toggle")}</span>
            <span className="block text-xs text-muted-foreground">{t("material.reject.help")}</span>
          </span>
          <Switch
            checked={rejecting}
            onCheckedChange={(next) => setDraft((old) => ({ ...old, rejecting: next, rejectionReason: next ? old.rejectionReason : "" }))}
            aria-label={t("material.reject.toggle")}
          />
        </label>
        {rejecting && (
          <FieldWrapper label={t("material.reject.reason")} required>
            <Input
              className="h-12"
              value={draft.rejectionReason ?? ""}
              placeholder={t("material.reject.reasonPlaceholder")}
              onChange={(event) => setDraft((old) => ({ ...old, rejectionReason: event.target.value }))}
            />
          </FieldWrapper>
        )}
      </div>
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button className="h-12 w-full text-sm" variant={rejecting ? "destructive" : "default"} requires={[[draft.project, t("material.project")], [draft.category, t("material.column")], [Number(draft.quantity) > 0, t("material.quantity")], [!rejecting || (draft.rejectionReason ?? "").trim(), t("material.reject.reason")], [!missingEntry.includes("vehiclePlate"), t("material.vehicle")], [!missingEntry.includes("deliveryNoteNo"), t("material.doNo")], [!missingEntry.includes("receiverSignature"), t("material.receiverSignature")], [!missingEntry.includes("supplierSignature"), t("material.supplierSignature")], [hasRequiredFieldEvidence(materialEvidence), t("materialEvidence.title")], [location, t("material.location")]]} disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? <Loader2 className="animate-spin" /> : <PackageOpen />}
        {rejecting ? t("material.reject.submit") : t("material.submit")}
      </Button>
      <SupplierQrScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(token) => {
          setScannerOpen(false);
          qrScan.mutate(token);
        }}
      />
    </div>
  );
}

function numericSuggestion(value?: string): string {
  if (!value) return "";
  const match = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  return match?.[0] ?? "";
}

/**
 * What the phone asks the consultant to look at (2026-10 Q2, Q19, F4) - the
 * consultant application types of the same names, so the office's
 * 「整理成顾问申请」 opens on the right one.
 */
export const CONSULTANT_ASK_FOR = [
  "MATERIAL_APPROVAL",
  "MATERIAL_CERT_SUBMISSION",
  "RFI",
  "OTHER",
] as const;

type ConsultantAskFor = (typeof CONSULTANT_ASK_FOR)[number];

const isConsultantAskFor = (value: string): value is ConsultantAskFor =>
  (CONSULTANT_ASK_FOR as readonly string[]).includes(value);

/**
 * 顾问资料提交, the way the client reads it (2026-10 F4, Q19).
 *
 * 「这里要选择的是什么？为什么会有整改 VO？」 - the form showed a 「材料分类」
 * list holding hazard categories and a 「申请类别」 nobody had explained. Now
 * there is no category of any kind: project (locked) → one question with four
 * big buttons → photos (at least one; the four subjects that used to be
 * compulsory are a hint) → an optional description → submit.
 *
 * A draft saved by the old form keeps its photographs (the same `evidence`
 * key, its empty slots dropped); its old `category` and `column` values are
 * simply not read, so nothing old is shown and nothing errors.
 */
function ConsultantCapturePanel({ initialProject = "", fieldTaskId, onSaved }: { initialProject?: string; fieldTaskId?: string; onSaved: () => void }) {
  const t = useTranslations("fieldStaffPwa");
  const { user } = useAuth();
  const qc = useQueryClient();
  // F-282: draft state, so a mis-tap does not throw the form away.
  const [project, setProject] = useDraftState("project", initialProject);
  const [askFor, setAskFor] = useDraftState("askFor", "");
  const [evidence, setEvidence] = useDraftState("evidence", createEmptyFieldEvidence);
  const [note, setNote] = useDraftState("note", "");
  const clearDraft = useClearDraft();
  // Deliberately *not* saved. A restored draft submitted the next day would
  // send `captured_at: now` with yesterday's coordinates - a false evidence
  // record rather than a recovered one.
  const [location, setLocation] = useState<LocationValue>();
  const [error, setError] = useState("");
  const photos = completedFieldEvidence(evidence);
  const chosen = isConsultantAskFor(askFor) ? askFor : "";

  const save = useMutation({
    mutationFn: () => {
      if (!user || !location) throw new Error("missing_evidence");
      return submitConsultantSubmissionOfflineAware(user.id, {
        project,
        note: note.trim(),
        // Not answered: 「其他」, which the office's 「整理成顾问申请」 decides
        // (JB152; I1: 「不需要选择部门或详细分类，由后台处理」).
        application_category: chosen || "OTHER",
        description: note.trim(),
        captured_at: new Date().toISOString(),
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy_m: location.accuracy,
        device_id: getOrCreateFieldDeviceId(),
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        photos,
      });
    },
    onSuccess: () => {
      // Only after the submission was accepted - or the offline queue took
      // ownership of it - is the typing safe to throw away.
      clearDraft();
      void qc.invalidateQueries({ queryKey: ["field-tasks"] });
      onSaved();
    },
    onError: (reason) => setError(
      reason instanceof ApiError ? reason.message : t("error.action"),
    ),
  });

  return (
    <div className="space-y-4 surface-panel rounded-xl p-4">
      <FieldWrapper label={t("consultantCapture.project")} required>
        <ProjectPicker
          value={project}
          onValueChange={setProject}
          placeholder={t("consultantCapture.chooseProject")}
          className="h-12 w-full"
          disabled={Boolean(initialProject)}
        />
      </FieldWrapper>
      {/* Asked, not required (JB152, 客户 11-10 第二批事项 1: 「不填也能上传…因为
          后台可以改正」): the office settles the type when it organises the
          submission into a consultant application. */}
      <FieldWrapper label={t("consultantCapture.askFor")} hint={t("consultantCapture.askForHint")}>
        <div role="radiogroup" aria-label={t("consultantCapture.askFor")} className="grid grid-cols-2 gap-2">
          {CONSULTANT_ASK_FOR.map((value) => (
            <Button
              key={value}
              type="button"
              role="radio"
              aria-checked={chosen === value}
              variant={chosen === value ? "default" : "outline"}
              className="h-16 whitespace-normal text-base"
              onClick={() => setAskFor(value)}
            >
              {t(`consultantCapture.askOption.${value}`)}
            </Button>
          ))}
        </div>
      </FieldWrapper>
      <FieldWrapper label={t("consultantCapture.photos")} required hint={t("consultantCapture.photoHint")}>
        <div className="grid grid-cols-2 gap-2">
          {photos.map((file, index) => (
            <FieldCamera
              key={`${file.name}-${file.lastModified}-${index}`}
              label={t("consultantCapture.photoNumber", { number: index + 1 })}
              file={file}
              fileCount={1}
              onCapture={(replacement) =>
                setEvidence(photos.map((current, itemIndex) => (itemIndex === index ? replacement : current)))
              }
              onClear={() => setEvidence(photos.filter((_, itemIndex) => itemIndex !== index))}
            />
          ))}
          <FieldCamera
            label={t(photos.length ? "consultantCapture.morePhoto" : "consultantCapture.takePhoto")}
            fileCount={0}
            onCapture={(file) => setEvidence([...photos, file])}
          />
        </div>
      </FieldWrapper>
      <LocationField
        label={t("consultantCapture.location")}
        readyLabel={t("attendance.locationReady")}
        value={location ?? null}
        onChange={(fix) => setLocation(fix ?? undefined)}
        allowMissing
        required
      />
      <FieldWrapper label={t("consultantCapture.description")} optional={t("consultantCapture.optional")}>
        <Textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t("consultantCapture.descriptionPlaceholder")}
        />
      </FieldWrapper>
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        className="h-12 w-full text-sm"
        requires={[
          [project, t("consultantCapture.project")],
          [photos.length >= 1, t("consultantCapture.photos")],
          [location, t("consultantCapture.location")],
        ]}
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {save.isPending ? <Loader2 className="animate-spin" /> : <UserRoundCheck />}
        {t("consultantCapture.submit")}
      </Button>
    </div>
  );
}

function WasteOutgoingCapturePanel({
  initialProject = "",
  fieldTaskId,
  onSaved,
}: {
  initialProject?: string;
  fieldTaskId?: string;
  onSaved: () => void;
}) {
  const t = useTranslations("wasteOutgoing");
  const { user } = useAuth();
  const qc = useQueryClient();
  // F-282: same shell-without-wiring as the consultant panel above.
  const [project, setProject] = useDraftState("project", initialProject);
  const [category, setCategory] = useDraftState("category", "");
  // 「其他」 (I10, ID43): what it is, typed.
  const [otherName, setOtherName] = useDraftState("otherName", "");
  const [quantity, setQuantity] = useDraftState("quantity", "");
  const [unit, setUnit] = useDraftState("unit", "");
  const [note, setNote] = useDraftState("note", "");
  const [evidence, setEvidence] = useDraftState("evidence", createEmptyFieldEvidence);
  const clearDraft = useClearDraft();
  // Not saved - see the note on the consultant panel.
  const [location, setLocation] = useState<LocationValue>();
  const [error, setError] = useState("");
  const photos = completedFieldEvidence(evidence);
  const evidenceLabels = [
    t("evidence.overview"),
    t("evidence.quantity"),
    t("evidence.vehicle"),
    t("evidence.loading"),
  ];

  const options = useQuery({
    // The project's own groups' categories too (I11).
    queryKey: ["waste-outgoing", "options", project],
    queryFn: () => getWasteOutgoingOptions(project || undefined),
  });
  const categories = (options.data?.categories ?? []).filter(
    (row) => row.is_active,
  );
  const chosenCategory = categories.find((row) => row.id === category);

  const save = useMutation({
    mutationFn: () => {
      if (!user || !location) throw new Error("invalid_waste_submission");
      return submitWasteOutgoingOfflineAware(user.id, {
        project,
        category,
        quantity: quantity.trim() || undefined,
        unit: quantity.trim() ? unit : undefined,
        note: note.trim() || undefined,
        ...(chosenCategory?.is_other ? { other_name: otherName.trim() } : {}),
        latitude: location.latitude,
        longitude: location.longitude,
        device_id: getOrCreateFieldDeviceId(),
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        photos,
      });
    },
    onSuccess: () => {
      setError("");
      clearDraft();
      void qc.invalidateQueries({ queryKey: ["field-staff", "tasks"] });
      onSaved();
    },
    onError: (failure) => {
      if (failure instanceof ApiError) {
        setError(Object.values(failure.errors)[0] || failure.message);
        return;
      }
      setError(t("form.submitFailed"));
    },
  });


  const quantityIncomplete = quantity.trim() !== "" && unit === "";

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">{t("form.help")}</p>
      <FieldWrapper label={t("field.project")} required>
        <ProjectPicker
          value={project}
          onValueChange={(next) => { setProject(next); setCategory(""); }}
          placeholder={t("filter.selectProject")}
          className="h-12 w-full"
          disabled={Boolean(initialProject)}
        />
      </FieldWrapper>
      <FieldWrapper label={t("field.category")} required>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="h-12 w-full">
            <SelectValue placeholder={t("field.selectCategory")} />
          </SelectTrigger>
          <SelectContent>
            {categories.map((row) => (
              // A system preset in the phone's language (2026-10-09); a
              // sub-category with its parent (I11).
              <SelectItem key={row.id} value={row.id}>
                {row.parent_name ? `${row.parent_name} › ` : ""}
                {row.label || row.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldLoadNote query={options} what={t("what.categories")} />
      </FieldWrapper>
      {/* 「其他」: what it is, when known (ID43: 「其他分类（可填写事项名称）」).
          Not required since JB152 (客户 11-10 第二批事项 1): blank, it reads
          「其他」 and the office puts it right. */}
      {chosenCategory?.is_other && (
        <FieldWrapper label={t("field.otherName")} hint={t("field.otherNameHint")}>
          <Input className="h-12" value={otherName} onChange={(event) => setOtherName(event.target.value)} />
        </FieldWrapper>
      )}
      <div className="grid grid-cols-2 gap-3">
        <FieldWrapper label={t("field.quantity")} optional={t("field.optional")}>
          <Input className="h-12" type="number" min="0" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </FieldWrapper>
        <FieldWrapper label={t("field.unit")} required={quantity.trim() !== ""} error={quantityIncomplete ? t("field.unitRequired") : undefined}>
          <Select value={unit} onValueChange={setUnit}>
            <SelectTrigger className="h-12 w-full"><SelectValue placeholder={t("field.selectUnit")} /></SelectTrigger>
            <SelectContent>
              {WASTE_UNITS.map((value) => (
                <SelectItem key={value} value={value}>{t(`unit.${value}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldWrapper>
      </div>
      {/*
        No collection-address input here, and D-224 is the reason now.

        客户第 37 条：取货地址按**发起人角色**分流。「现场人员从手机端发起时
        **直接使用手机当前定位**并确认位置在项目范围内，**不需要再填具体门口或
        取货点**」. The office is the party that has to type an address,
        because they are the ones not standing on site.

        This is also what D-117 concluded from the other direction: two people
        typing the same address was the original problem, and the site's answer
        won silently. Blank is not a loss - `set_pickup_address` falls back to
        the project address and marks the source PROJECT, and the office names
        the gate when it raises the order.
      */}
      <FieldWrapper label={t("field.note")} optional={t("field.optional")}>
        <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      <FieldWrapper label={t("evidence.title")} required>
        <FieldEvidenceGrid
          labels={evidenceLabels}
          files={evidence}
          progressLabel={t("evidence.progress", {
            current: photos.length,
            required: FIELD_EVIDENCE_PHOTO_COUNT,
          })}
          onChange={setEvidence}
        />
      </FieldWrapper>
      <LocationField
        label={t("field.location")}
        readyLabel={t("field.locationReady")}
        value={location ?? null}
        onChange={(fix) => setLocation(fix ?? undefined)}
        allowMissing
        required
      />
      {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
      <Button className="h-12 w-full text-sm" requires={[[project, t("field.project")], [category, t("field.category")], [!quantityIncomplete, t("field.unit")], [hasRequiredFieldEvidence(evidence), t("evidence.title")], [location, t("field.location")]]} disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? <Loader2 className="animate-spin" /> : <Recycle />}
        {t("action.submit")}
      </Button>
    </div>
  );
}

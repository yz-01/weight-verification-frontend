"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  Check,
  ChevronRight,
  ClipboardList,
  Eye,
  FilePlus2,
  FileText,
  ImagePlus,
  ListTodo,
  Loader2,
  PackageOpen,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  History as HistoryIcon,
  ScanLine,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { PhotoThumb, rowPhotos } from "@/components/shared/photo-thumb";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import {
  NEEDS_ACTION_PARAM,
  NeedsActionChip,
  NeedsActionMarker,
  useNeedsActionParam,
} from "@/components/shared/needs-action";
import { FieldTaskSheet } from "@/components/dashboard/field-task-sheet";
import { AssigneeName } from "@/components/contractor-ops/assignee-left-tag";
import { useListQuery } from "@/hooks/use-list-query";
import {
  fieldTaskStageKey,
  STAGE_TONE,
  stageFromParam,
  stageQuery,
  TASK_STAGES,
} from "@/lib/task-stages";
import { useRef, useState } from "react";

import { AddToPackageButton } from "@/components/contractor-ops/add-to-package";
import { CloseTaskButton } from "@/components/contractor-ops/close-task-button";
import {
  RecordRequestLinksPanel,
  RequestLinkPicker,
  refreshLinkOptionsAfter,
  useRequestsOff,
} from "@/components/material-requests/request-links";
import { useAuth } from "@/components/providers/auth-provider";
import {
  useCurrentProject,
  useFollowRecordProject,
  usePageProject,
} from "@/components/providers/current-project-provider";
import { DeliveryNoteReadStatus, useDeliveryNoteReader } from "@/hooks/use-delivery-note-reader";
import { useClearSearchParam, useUrlSelection } from "@/hooks/use-url-selection";
import { FieldDraft, useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import {
  completedFieldEvidence,
  createEmptyFieldEvidence,
  FIELD_EVIDENCE_PHOTO_COUNT,
  FieldEvidenceGrid,
  hasRequiredFieldEvidence,
} from "@/components/field-staff/field-evidence-grid";
import { DeleteRecordButton } from "@/components/shared/delete-record-button";
import { ExportButton } from "@/components/shared/export-button";
import { FieldCamera } from "@/components/shared/field-camera";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import {
  useEquipmentClasses,
} from "@/components/contractor-ops/equipment-classes";
import { EquipmentNameSelect } from "@/components/contractor-ops/equipment-name-select";
import {
  CategoryNameFields,
  hasAName,
  namesOf,
  namesPayload,
} from "@/components/contractor-ops/category-name-fields";
import { SupplierQrScanner } from "@/components/field-staff/supplier-qr-scanner";
import { OpenExitOfficeFiles } from "@/components/field-staff/office-sent-files";
import { RecordConversationButton } from "@/components/shared/record-conversation-button";
import { RecordDetailDialog, RecordDetailShell, RecordRecorder } from "@/components/shared/record-detail-shell";
import { ReconciliationVouchers } from "@/components/contractor-ops/reconciliation-vouchers";
import { ReconciliationPanel } from "@/components/contractor-ops/return-checks";
import { useRecordArchived } from "@/components/shared/record-closure";
import { GateShotPhotos, ReturnFlowSteps, exitConfirmLockedReason } from "@/components/contractor-ops/return-flow-steps";
import {
  CORRECTED_ROW_CLASS,
  CorrectedTag,
  RecordCorrectionButton,
  RecordCorrectionHistory,
} from "@/components/shared/record-correction";
import {
  FillReturnSupplierButton,
  ReturnSupplierNeeded,
  SupplierPendingTag,
} from "@/components/contractor-ops/return-supplier";
import { companyModulesOff } from "@/lib/company-modules";
import { compactStamp } from "@/lib/compact-stamp";
import { DEFAULT_TOLERANCE, TOLERANCE_CHOICES, percentText } from "@/lib/mr-tolerance";
import { PENDING_HQ, outgoingStatusText } from "@/lib/head-office-approval";
import { PendingHeadOfficeNote, SubmitToHeadOfficeButton } from "@/components/shared/submit-to-head-office";
import { returnNeedsSupplier } from "@/lib/return-supplier";
import { useDateFormat } from "@/lib/dates";
import { isSignOffCancelled } from "@/lib/sign-off";
import { parseRecordNo } from "@/lib/record-no";
import { roleName } from "@/lib/role-labels";
import { cn } from "@/lib/utils";
import { NEW_PHASE_OPTION, NewPhaseDialog } from "@/components/progress/new-phase-dialog";
import {
  FieldWrapper,
  FilterBar,
  ListHeader,
  LoadFailed,
  QueryFailedNote,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { LocationField } from "@/components/field-staff/location-field";
import type { LocationValue } from "@/lib/field-location";
import { PERMIT_COLUMN_CODE } from "@/lib/hazard-columns";
import { MultiPickList } from "@/components/shared/multi-pick-list";
import { useDebounce } from "@/hooks/use-debounce";
import { getManufacturers } from "@/services/material-setup.service";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import type {
  ConstructionPhase,
  EquipmentPayload,
  FieldTask,
  FieldTaskPayload,
  EquipmentMovement,
  MaterialOutgoing,
  ProjectCategory,
  ProjectCategoryKind,
  CategorySubmissionMode,
  ProjectCategoryPayload,
  SiteEquipment,
} from "@/interfaces/contractor-ops";
import { ApiError } from "@/interfaces/api";
import { useMaterialUnits, useUnitExportValues, useUnitName } from "@/hooks/use-material-units";
import { ManufacturerCell, ManufacturerPicker } from "@/components/shared/manufacturer-picker";
import {
  createConstructionPhase,
  deleteConstructionPhase,
  updateConstructionPhase,
  addFieldTaskReferences,
  createFieldTask,
  getTaskPeople,
  createProjectCategory,
  createSiteEquipment,
  getConstructionPhases,
  getFieldTask,
  exportFieldTasks,
  getFieldTaskAssignees,
  getFieldTasks,
  addMaterialOutgoingPhotos,
  exportMaterialOutgoing,
  getMaterialOutgoing,
  getMaterialOutgoingRecord,
  ocrEquipmentDeliveryNote,
  getProjectCategories,
  getSiteEquipment,
  reviewMaterialOutgoing,
  submitMaterialOutgoingToHeadOffice,
  transitionFieldTask,
  updateFieldTask,
  deleteFieldTask,
  updateProjectCategory,
  updateSiteEquipment,
  getNextEquipmentNo,
} from "@/services/contractor-ops.service";
import { consultantTaskTitle } from "@/lib/consultant-task-title";
import { disposalTaskTitle } from "@/lib/field-task-title";
import {
  getProjectAssignments,
  getSuppliers,
  materialUnitSummary,
  scanSupplierQr,
} from "@/services/contractor.service";
import { getRoles } from "@/services/users.service";
import { MaterialSpecsEditor } from "@/components/contractor-ops/material-specs-editor";
import { isOtherMaterial, offeredSpecs, specChoice } from "@/lib/material-catalogue";
import { OutgoingSupplierField } from "@/components/contractor-ops/outgoing-supplier-field";
import { ReturnNoteDialog, ReturnNotePanel } from "@/components/contractor-ops/return-note";
import { MaterialItemRefusedNote, isItemRefusal } from "@/components/receipts/material-tabs";
import {
  EquipmentExitApplyDialog,
  EquipmentExitHandoverDialog,
  MachineNumberField,
  MachineScanButton,
} from "@/components/contractor-ops/equipment-exit";
import { exitStep, movementStatusText } from "@/lib/equipment-exit";
import {
  SupplierReturnBadge,
  type ReturnBadgeSupplier,
} from "@/components/suppliers/supplier-return-badge";
import { columnAutofill } from "@/lib/material-autofill";
import { offersOutgoingExit } from "@/lib/outgoing-exit";
import {
  IssueDialog,
  IssueHandoverForm,
  IssueLinesPanel,
  IssueSubmittedNote,
  OutgoingKindChooser,
  isIssue,
  issueStatusKey,
  useIssueFacts,
} from "@/components/contractor-ops/material-issue";
import { photoMeta } from "@/lib/photo-meta";
import { consultantHoldsItem } from "@/lib/consultant-modules";
import {
  newClientEventId,
  queuedOutgoingExit,
  submitEquipmentMovementOfflineAware,
  submitMaterialOutgoingExitOfflineAware,
  submitMaterialOutgoingOfflineAware,
  submitSiteProgressOfflineAware,
} from "@/services/offline-sync.service";

/** 设备进出场最多 5 张（含 Delivery Order），E2 / D-257; the server enforces it too. */
/**
 * Equipment movement photographs: at least four, no ceiling, on the phone and
 * in the office (L6, 10-02: 「设备最少 4、无上限，手机和后台都要」), the
 * delivery-order photo counted in - the server's own count. Replaced D-257's
 * 4-5.
 */
const EQUIPMENT_PHOTO_MIN = 4;

export function ProjectFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("contractorOps");
  // The top bar's 「当前项目」 is this filter (B13); the picker still keeps a
  // page that holds its own copy of the project on it.
  const topBar = useCurrentProject();
  if (topBar.active) {
    return (
      <ProjectPicker value={value} onValueChange={(next) => onChange(next === "all" ? "" : next)} placeholder="" allowAll />
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs font-medium text-muted-foreground">
        {t("field.project")}
      </span>
      <ProjectPicker
        value={value}
        onValueChange={(next) => onChange(next === "all" ? "" : next)}
        placeholder={t("field.selectProject")}
        allowAll
        allLabel={t("field.allProjects")}
        className="w-full sm:w-72"
      />
    </div>
  );
}

function WorkspaceState({
  loading,
  error,
  empty,
  errorMessage,
}: {
  loading: boolean;
  error: boolean;
  empty: boolean;
  errorMessage?: string;
}) {
  const t = useTranslations("contractorOps");
  if (loading)
    return (
      <div className="grid min-h-48 place-items-center">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  if (error)
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">
        {errorMessage || t("state.loadError")}
      </div>
    );
  if (empty)
    return (
      <div className="rounded-xl border border-dashed border-panel-border px-6 py-8 text-center text-sm text-muted-foreground">
        {t("state.empty")}
      </div>
    );
  return null;
}

export function tone(
  status: string,
): "neutral" | "positive" | "warning" | "danger" | "info" {
  if (
    [
      "ACTIVE",
      "ON_SITE",
      "ACCEPTED",
      "CONFIRMED",
      "APPROVED",
      "RELEASED",
    ].includes(status)
  )
    return "positive";
  if (["RETURNED", "REJECTED", "CANCELLED", "RETIRED"].includes(status))
    return "danger";
  // 「待总部审批」 (JB367-JB374) waits like 待审批.
  if (["SUBMITTED", "PENDING", "PENDING_HQ", "IN_PROGRESS", "MAINTENANCE"].includes(status))
    return "warning";
  return "neutral";
}

/**
 * The editor for one project column, opened in place from Category Management.
 *
 * Lucas 2026-09-25: 「全部栏目都可以直接在同个页面新增，不需要跳转到其他页面，
 * 就是会有弹窗表格」 (D-264). So this is the only column form: the separate
 * `/project-categories` and `/material-columns` screens are gone, and a
 * material column's budget and warning lines are edited here too (D-263).
 *
 * What is deliberately not on it (D-265, D-266):
 * - no parent column, except for equipment (2026-10 B2, X1): 大类 → 小类, two
 *   levels. Every other kind is one flat list and old links stay unused;
 * - no "who can upload" and no "who can edit" lists. Everyone who can see a
 *   column can upload to it, field staff included, and editing follows the
 *   `category.manage` permission alone.
 *
 * "Who can see this column" (`access_mode`) stays - it was not part of what
 * Lucas asked to remove.
 */
export function CategoryDialog({
  project,
  defaultKind,
  row,
  nextSortOrder,
  group = null,
  parent: presetParent = null,
  onClose,
  onSaved,
}: {
  project: string;
  /** The module the screen is showing, so a new column joins that list. */
  defaultKind: ProjectCategoryKind;
  row: ProjectCategory | null;
  /** Where a new column goes in the list: after the ones already there. */
  nextSortOrder: number;
  /** The 分类组 a new category joins (I11); null - the module's own group. */
  group?: string | null;
  /** 「+ 子分类」 (I11): the category a new one goes under. */
  parent?: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const modules = useTranslations("categoryManagement");
  const tRoot = useTranslations();
  const { can } = useAuth();
  const roles = useQuery({
    queryKey: ["roles", "category-access"],
    queryFn: () => getRoles({ page_size: 200, sort_by: "name" }),
    enabled: can("role.view"),
  });
  const people = useQuery({
    queryKey: ["project-assignments", project, "category-access"],
    queryFn: () => getProjectAssignments(project),
  });
  const [form, setForm] = useState<ProjectCategoryPayload>({
    project,
    // The category a sub-category sits under: equipment's major class (B2,
    // X1), and since I11 (ID3) any module's category.
    parent: row?.parent ?? presetParent ?? null,
    group: row?.group ?? group ?? null,
    code: row?.code ?? "",
    name: row?.name ?? "",
    // Both names as stored (JB293, every category since JB323); `name` above
    // is the reader's language. A row with its one name only: that name in
    // the box its characters say.
    name_zh: namesOf(row).zh,
    name_en: namesOf(row).en,
    // A new column joins the list it was created from. An existing row keeps
    // whatever it already is, including the BOTH marker on a column the split
    // could not classify; the picker below is where somebody who knows
    // settles it.
    kind: row?.kind ?? defaultKind,
    submission_mode: row?.submission_mode ?? "REVIEW",
    description: row?.description ?? "",
    sort_order: row?.sort_order ?? nextSortOrder,
    is_visible_in_pwa: row?.is_visible_in_pwa ?? true,
    is_active: row?.is_active ?? true,
    access_mode: row?.access_mode ?? "ALL",
    allowed_roles: row?.allowed_roles ?? [],
    allowed_users: row?.allowed_users ?? [],
  });
  // No budget here since JB262 (客户 11-26 事项 3: 「材料分类管理应该只保留材料
  // 名称、规格、单位、编号及默认单价等基础资料设置」「不要在两个不同的页面分别设定
  // 目标及预算」): it is set on 材料管理 → 材料目标 (`MaterialBudgetDialog`),
  // and this form never sends it, so saving the basic data leaves it as it is.
  // 2026-10 A4, D1 (Q1, Q13): what the phone fills in when this category is
  // chosen - its one unit, its suppliers, its designated manufacturers.
  const [defaultUnit, setDefaultUnit] = useState(row?.default_unit ?? "");
  // 允许偏差 (JB349, 客户 12-07 事项 2: 「具体允许偏差比例可按材料类别设定为3%至5%」):
  // a material's MR lines within it count as received in full; 5 % to start.
  const [tolerance, setTolerance] = useState(row?.tolerance_percent ?? DEFAULT_TOLERANCE);
  const [supplierIds, setSupplierIds] = useState<string[]>(row?.suppliers ?? []);
  const [manufacturerIds, setManufacturerIds] = useState<string[]>(row?.manufacturers ?? []);
  const [supplierTerm, setSupplierTerm] = useState("");
  const [manufacturerTerm, setManufacturerTerm] = useState("");
  const supplierSearch = useDebounce(supplierTerm.trim(), 300);
  const manufacturerSearch = useDebounce(manufacturerTerm.trim(), 300);
  const [error, setError] = useState("");
  const isMaterial = form.kind === "MATERIAL";
  const isEquipment = form.kind === "EQUIPMENT";
  // EHS (H18, HD4): the server makes the code and keeps it; 施工准证申请 is
  // the permit module's own, renamed but never switched off.
  const isEhs = form.kind === "EHS";
  const isPermit = isEhs && row?.code === PERMIT_COLUMN_CODE;
  // Progress Claim categories (I10, ID6): made by the project, flat or with
  // sub-categories like EHS.
  const isClaim = form.kind === "CLAIM";
  // A new category is named and filed under its parent, nothing else: the
  // server numbers it and the rest keeps its defaults under 「更多设定」 -
  // equipment since I38 (ID81), every module since J28 (客户 10-19). The
  // code is shown, never typed, and never changes once made.
  const simpleNew = !row;
  // EHS and claims (I11): the category a sub-category goes under, from this
  // group's top-level categories. Equipment keeps its own picker below; a
  // material's second level is its specifications (I19), set further down.
  const takesParent = isEhs || isClaim;
  const parentChoices = useQuery({
    queryKey: ["project-categories", "parents", form.project, form.kind, form.group ?? ""],
    queryFn: () =>
      getProjectCategories({
        project: form.project,
        kind: form.kind,
        page_size: 200,
        ...(form.group ? { group: form.group } : {}),
      }),
    enabled: takesParent && Boolean(form.project),
  });
  const parentRows = (parentChoices.data?.results ?? []).filter(
    (choice) => !choice.parent && choice.id !== row?.id,
  );
  const hasChildren = Boolean(
    row && (parentChoices.data?.results ?? []).some((choice) => choice.parent === row.id),
  );
  // The major classes it may go under: this project's top-level equipment
  // categories, not itself (X1). One with sub classes of its own stays a
  // major class, so the choice is not offered.
  const equipmentClasses = useEquipmentClasses(isEquipment ? form.project : "");
  const majorChoices = equipmentClasses.tree.majors.filter((major) => major.id !== row?.id);
  const hasSubClasses = Boolean(row && equipmentClasses.tree.subClasses(row.id).length);
  const units = useMaterialUnits({ enabled: isMaterial });
  const unitName = useUnitName();
  const supplierChoices = useQuery({
    queryKey: ["suppliers", "category-dialog", supplierSearch],
    queryFn: () =>
      getSuppliers({ page_size: 100, sort_by: "name", ...(supplierSearch ? { search: supplierSearch } : {}) }),
    enabled: isMaterial,
  });
  const manufacturerChoices = useQuery({
    queryKey: ["manufacturers", "category-dialog", manufacturerSearch],
    queryFn: () =>
      getManufacturers({ page_size: 100, ...(manufacturerSearch ? { search: manufacturerSearch } : {}) }),
    enabled: isMaterial,
  });
  const save = useMutation({
    mutationFn: () => {
      // The two names (JB293 a material, every category since JB323); the
      // server keeps `name` from them.
      const names = namesPayload(form.name_zh ?? "", form.name_en ?? "");
      const payload: ProjectCategoryPayload = isMaterial
        ? {
            ...form,
            ...names,
            default_unit: defaultUnit,
            // A material's own (top level); a specification takes its material's.
            ...(form.parent ? {} : { tolerance_percent: tolerance }),
            suppliers: supplierIds,
            manufacturers: manufacturerIds,
          }
        : isEquipment || takesParent
          ? { ...form, ...names, parent: form.parent || null }
          : // A material's second level is its specifications (I19); not sent.
            { ...form, ...names, parent: undefined };
      // The server numbers a new category (J28); an old one keeps its code.
      if (!row) payload.code = "";
      if (row) delete payload.group;
      else if (!payload.group) delete payload.group;
      return row
        ? updateProjectCategory(row.id, payload)
        : createProjectCategory(payload);
    },
    onSuccess: onSaved,
    onError: (reason) =>
      setError(
        reason instanceof ApiError ? reason.message : modules("saveFailed"),
      ),
  });
  // One save per press (QA293): a double click on 【保存】 made the same new
  // material twice (two MAT- codes) before the button could grey out.
  const saving = useRef(false);
  const saveOnce = () => {
    if (saving.current) return;
    saving.current = true;
    save.mutate(undefined, {
      onSettled: () => {
        saving.current = false;
      },
    });
  };
  const set = <K extends keyof ProjectCategoryPayload>(
    key: K,
    value: ProjectCategoryPayload[K],
  ) => setForm((old) => ({ ...old, [key]: value }));
  const toggle = (
    key: "allowed_roles" | "allowed_users",
    id: string,
    checked: boolean,
  ) =>
    set(
      key,
      checked
        ? [...new Set([...(form[key] ?? []), id])]
        : (form[key] ?? []).filter((value) => value !== id),
    );
  const restrictedEmpty =
    form.access_mode === "RESTRICTED" &&
    !(form.allowed_roles?.length || form.allowed_users?.length);
  // 中文名称 and 英文名称 (JB293 a material; every category, specification
  // and sub-category since JB323, 客户 12-03 事项 1): at least one, shown by
  // the reader's language.
  const anyName = hasAName(form.name_zh ?? "", form.name_en ?? "");
  const nameField = (
    <CategoryNameFields
      zh={form.name_zh ?? ""}
      en={form.name_en ?? ""}
      onZhChange={(value) => set("name_zh", value)}
      onEnChange={(value) => set("name_en", value)}
      material={isMaterial && !form.parent}
      className="sm:col-span-2"
    />
  );
  const equipmentParentField = (

            <FieldWrapper
              label={modules("equipment.majorClassOf")}
              hint={modules("equipment.majorClassHint")}
            >
              <Select
                value={form.parent || "__major__"}
                onValueChange={(value) => set("parent", value === "__major__" ? null : value)}
                disabled={hasSubClasses}
              >
                <SelectTrigger className="w-full" aria-label={modules("equipment.majorClassOf")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__major__">{modules("equipment.isMajorClass")}</SelectItem>
                  {majorChoices.map((major) => (
                    <SelectItem key={major.id} value={major.id}>
                      {major.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <QueryFailedNote query={equipmentClasses.query} what={t("what.columns")} />
            </FieldWrapper>
  );
  // 子分类 (I11, ID3): EHS and claim categories go one level down.
  const subCategoryParentField = (
    <FieldWrapper
      label={modules("subCategory.parent")}
      hint={modules("subCategory.parentHint")}
    >
      <Select
        value={form.parent || "__top__"}
        onValueChange={(value) => set("parent", value === "__top__" ? null : value)}
        disabled={hasChildren || Boolean(row?.is_fixed)}
      >
        <SelectTrigger className="w-full" aria-label={modules("subCategory.parent")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__top__">{modules("subCategory.isTop")}</SelectItem>
          {parentRows.map((choice) => (
            <SelectItem key={choice.id} value={choice.id}>
              {choice.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <QueryFailedNote query={parentChoices} what={t("what.columns")} />
    </FieldWrapper>
  );
  // The settings a new category keeps at their defaults are folded away
  // (I38, J28); an existing one opens with everything, as it always did.
  const more = (fields: React.ReactNode) =>
    simpleNew ? (
      <details className="rounded-lg border p-3 sm:col-span-2">
        <summary className="cursor-pointer text-sm font-medium">
          {modules("equipment.moreSettings")}
        </summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">{fields}</div>
      </details>
    ) : (
      fields
    );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t(row ? "categories.editTitle" : "categories.createTitle")}
          </DialogTitle>
          <DialogDescription>{t("categories.formHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Shown, not chosen: the column is made in the project the screen
              was opened on. */}
          <FieldWrapper label={t("field.project")} required className="sm:col-span-2">
            <ProjectPicker
              value={form.project}
              onValueChange={(next) => set("project", next)}
              placeholder={t("field.selectProject")}
              disabled
            />
          </FieldWrapper>
          {simpleNew && (
            <>
              {nameField}
              {isEquipment && equipmentParentField}
              {takesParent && subCategoryParentField}
            </>
          )}
          {more(<>
          {/* Never typed (J28), and not even shown on a new one (JB103 第 4 点,
              客户 11-05 「所有分类编号由系统自动生成」); read-only once made -
              MR's 材料编号 and old records point at it. */}
          {row && (
            <FieldWrapper label={t("field.code")} hint={modules("codeAuto")}>
              <Input value={row.code} disabled />
            </FieldWrapper>
          )}
          {!simpleNew && nameField}
          <FieldWrapper label={t("categories.kind")} required>
            <Select
              value={form.kind}
              onValueChange={(value) =>
                set("kind", value as ProjectCategoryKind)
              }
              // A category stays in its group's module (I11): the group on
              // the left decides it. Only a legacy BOTH column is settled here.
              disabled={row?.kind !== "BOTH"}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* Named exactly as Category Management names the module,
                    so the picker and the list on the left agree (one name per
                    module). Choosing another moves the column to that
                    module's list - and the server refuses the move if
                    records are already filed in it. */}
                <SelectItem value="MATERIAL">
                  {modules("module.material")}
                </SelectItem>
                {/* Equipment only on a column that already is one: no new
                    equipment classes since JB96 (客户 11-03 第 1 点). */}
                {row?.kind === "EQUIPMENT" && (
                  <SelectItem value="EQUIPMENT">
                    {modules("module.equipment")}
                  </SelectItem>
                )}
                {/* EHS only for an EHS category (H18): it is made from its
                    own group and stays there. Progress, clearance, consultant
                    and sundry have no categories at all (X5). */}
                {isEhs && <SelectItem value="EHS">{modules("module.ehs")}</SelectItem>}
                {isClaim && <SelectItem value="CLAIM">{modules("module.claim")}</SelectItem>}
                {/* Only offered on a column that already carries the marker.
                    It is not a scheme somebody should pick on purpose - it
                    means "not separated yet" - but taking it off the form
                    would silently reclassify a legacy column on the next
                    unrelated edit. */}
                {row?.kind === "BOTH" && (
                  <SelectItem value="BOTH">
                    {t("categories.kindBoth")}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </FieldWrapper>
          {/* 大类 → 小类 (2026-10 B2, X1): equipment only. Empty makes it a
              major class; a machine is registered on a sub class. */}
          {!simpleNew && isEquipment && equipmentParentField}
          {/* 子分类 (I11, ID3): EHS and claim categories go one level down. */}
          {!simpleNew && takesParent && subCategoryParentField}
          {/* 提交方式 (I12, ID28): who accepts what is filed here - material
              and equipment only. EHS has its own assignment and acceptance
              (ID9), and a claim is the office's own. */}
          {(isMaterial || isEquipment) && (
            <FieldWrapper
              label={t("categories.submissionMode")}
              required
              hint={t(`categories.submissionHint.${form.submission_mode ?? "REVIEW"}`)}
            >
              <Select
                value={form.submission_mode}
                onValueChange={(value) =>
                  set("submission_mode", value as CategorySubmissionMode)
                }
              >
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DIRECT">{t("categories.submissionDirect")}</SelectItem>
                  <SelectItem value="REVIEW">{t("categories.submissionReview")}</SelectItem>
                  <SelectItem value="CONSULTANT">{t("categories.submissionConsultant")}</SelectItem>
                  <SelectItem value="HQ">{t("categories.submissionHq")}</SelectItem>
                </SelectContent>
              </Select>
            </FieldWrapper>
          )}
          <FieldWrapper
            label={t("field.description")}
            className="sm:col-span-2"
          >
            <Textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("categories.accessTitle")}
            required
            className="sm:col-span-2"
          >
            <Select
              value={form.access_mode}
              onValueChange={(value) =>
                set("access_mode", value as "ALL" | "RESTRICTED")
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">{t("categories.accessAll")}</SelectItem>
                <SelectItem value="RESTRICTED">
                  {t("categories.accessRestricted")}
                </SelectItem>
              </SelectContent>
            </Select>
          </FieldWrapper>
          {form.access_mode === "RESTRICTED" && (
            <>
              <FieldWrapper label={t("categories.accessRoles")}>
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border p-3">
                  {(roles.data?.results ?? []).map((role) => (
                    <label
                      key={role.id}
                      className="flex min-h-10 items-center gap-3"
                    >
                      <Checkbox
                        checked={form.allowed_roles?.includes(role.id)}
                        onCheckedChange={(checked) =>
                          toggle("allowed_roles", role.id, checked === true)
                        }
                      />
                      {/* In the reader's language, as everywhere else (JB219 sibling). */}
                      <span className="text-sm font-medium">{roleName(role, tRoot)}</span>
                    </label>
                  ))}
                  {!roles.isLoading && !roles.isError && !roles.data?.results.length && (
                    <p className="text-sm text-muted-foreground">
                      {t("categories.noRoles")}
                    </p>
                  )}
                  <QueryFailedNote query={roles} what={t("what.roles")} />
                </div>
              </FieldWrapper>
              <FieldWrapper label={t("categories.accessUsers")}>
                <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border p-3">
                  {(people.data?.results ?? []).map((person) => (
                    <label
                      key={person.user}
                      className="flex min-h-10 items-center gap-3"
                    >
                      <Checkbox
                        checked={form.allowed_users?.includes(person.user)}
                        onCheckedChange={(checked) =>
                          toggle("allowed_users", person.user, checked === true)
                        }
                      />
                      <span className="text-sm font-medium">
                        {person.user_name}
                      </span>
                    </label>
                  ))}
                  {!people.isLoading && !people.isError && !people.data?.results.length && (
                    <p className="text-sm text-muted-foreground">
                      {t("categories.noUsers")}
                    </p>
                  )}
                  <QueryFailedNote query={people} what={t("what.projectPeople")} />
                </div>
              </FieldWrapper>
            </>
          )}
          {isMaterial && (
            <div className="grid gap-4 border-t pt-4 sm:col-span-2">
              <div>
                <h4 className="panel-title">{modules("material.title")}</h4>
                <p className="mt-1 text-xs text-muted-foreground">{modules("material.help")}</p>
              </div>
              <FieldWrapper
                label={modules("material.defaultUnit")}
                hint={modules("material.defaultUnitHint")}
              >
                <Select
                  value={defaultUnit || "__none__"}
                  onValueChange={(value) => setDefaultUnit(value === "__none__" ? "" : value)}
                >
                  <SelectTrigger className="w-full sm:w-64"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{modules("material.noUnit")}</SelectItem>
                    {(units.data ?? []).map((unit) => (
                      <SelectItem key={unit.code} value={unit.code}>{unitName(unit.code, unit.label)}</SelectItem>
                    ))}
                    {/* A unit switched off since it was chosen stays chosen. */}
                    {defaultUnit && !(units.data ?? []).some((unit) => unit.code === defaultUnit) && (
                      <SelectItem value={defaultUnit}>{unitName(defaultUnit, row?.default_unit_label)}</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                <QueryFailedNote query={units} what={modules("units.what")} />
              </FieldWrapper>
              {!form.parent && (
                <FieldWrapper label={tRoot("jb349.tolerance")} hint={tRoot("jb349.toleranceHint")}>
                  <Select value={tolerance} onValueChange={setTolerance}>
                    <SelectTrigger className="w-full sm:w-64" aria-label={tRoot("jb349.tolerance")} data-slot="material-tolerance">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TOLERANCE_CHOICES.map((value) => (
                        <SelectItem key={value} value={value}>
                          {tRoot("jb349.toleranceOption", { percent: percentText(value) })}
                        </SelectItem>
                      ))}
                      {/* A value set another way (4.5) stays chosen. */}
                      {!(TOLERANCE_CHOICES as readonly string[]).includes(tolerance) && (
                        <SelectItem value={tolerance}>{tRoot("jb349.toleranceOption", { percent: percentText(tolerance) })}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                  <p className="mt-1.5 text-xs text-muted-foreground" data-slot="material-tolerance-line">
                    {tRoot("jb349.toleranceLine", { percent: percentText(tolerance) })}
                  </p>
                </FieldWrapper>
              )}
              <FieldWrapper label={modules("material.suppliers")} hint={modules("material.suppliersHint")}>
                <MultiPickList
                  selected={supplierIds}
                  onChange={setSupplierIds}
                  options={(supplierChoices.data?.results ?? [])
                    .filter((option) => option.is_active || supplierIds.includes(option.id))
                    .map((option) => ({
                      ...option,
                      // 「有退场资料」 (2026-10 C10), as a mark in the list.
                      suffix: <SupplierReturnBadge supplier={option} interactive={false} />,
                    }))}
                  knownNames={Object.fromEntries(
                    (row?.supplier_options ?? []).map((option) => [option.id, option.name]),
                  )}
                  search={supplierTerm}
                  onSearch={setSupplierTerm}
                  searchPlaceholder={modules("material.search")}
                  ariaLabel={modules("material.suppliers")}
                />
                <QueryFailedNote query={supplierChoices} what={modules("material.what.suppliers")} />
              </FieldWrapper>
              <FieldWrapper label={modules("material.manufacturers")} hint={modules("material.manufacturersHint")}>
                <MultiPickList
                  selected={manufacturerIds}
                  onChange={setManufacturerIds}
                  options={(manufacturerChoices.data?.results ?? []).filter(
                    (option) => option.is_active || manufacturerIds.includes(option.id),
                  )}
                  knownNames={Object.fromEntries(
                    (row?.manufacturer_options ?? []).map((option) => [option.id, option.name]),
                  )}
                  search={manufacturerTerm}
                  onSearch={setManufacturerTerm}
                  searchPlaceholder={modules("material.search")}
                  ariaLabel={modules("material.manufacturers")}
                />
                <QueryFailedNote query={manufacturerChoices} what={tRoot("manufacturers.what")} />
              </FieldWrapper>
            </div>
          )}
          {/* 规格 and their units (I19, ID45): under a saved material. */}
          {isMaterial && (
            <div className="border-t pt-4 sm:col-span-2">
              {row ? (
                <MaterialSpecsEditor material={row} />
              ) : (
                <p className="text-xs text-muted-foreground">{modules("specs.afterSave")}</p>
              )}
            </div>
          )}
          {/* 预算 moved to 材料管理 → 材料目标 (JB262). */}
          {isMaterial && (
            <p className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground sm:col-span-2" data-slot="budget-moved">
              {tRoot("jb262.budgetMoved")}
            </p>
          )}
          <FieldWrapper label={t("field.sortOrder")}>
            <Input
              type="number"
              min="0"
              value={form.sort_order}
              onChange={(e) => set("sort_order", Number(e.target.value))}
            />
          </FieldWrapper>
          <div className="grid gap-2 pt-6">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={form.is_visible_in_pwa}
                onCheckedChange={(checked) =>
                  set("is_visible_in_pwa", checked === true)
                }
              />
              {t("field.showInPwa")}
            </label>
            <label className="flex items-center gap-2 text-sm" title={isPermit ? modules("systemHelp") : undefined}>
              <Checkbox
                checked={form.is_active}
                disabled={isPermit}
                onCheckedChange={(checked) =>
                  set("is_active", checked === true)
                }
              />
              {t("field.active")}
            </label>
          </div>
          </>)}
        </div>
        {restrictedEmpty && (
          <p
            role="alert"
            className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-warning"
          >
            {t("categories.accessRequired")}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.project, t("field.project")],
              [anyName, tRoot("jb293.anyName")],
              [!restrictedEmpty, t("categories.accessTitle")],
            ]}
            disabled={save.isPending}
            onClick={saveOnce}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FieldTasksWorkspace({
  taskType,
}: { taskType?: FieldTask["task_type"] } = {}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  // The four 「这次要顾问看什么」 answers by name, not by code (2026-10 F4).
  const askFor = useTranslations("fieldStaffPwa.consultantCapture");
  const flow = useTranslations("taskFlow");
  // A phone submission's title names its type in the reader's words (F4); a
  // site disposal's task is 「执行清运 DR-…」, as on the phone (JB215).
  const taskTitle = (row: FieldTask) =>
    disposalTaskTitle(row, (reference) => flow("work.disposalTitle", { reference })) ??
    consultantTaskTitle(row, (code) =>
      askFor.has(`askOption.${code}`) ? askFor(`askOption.${code}` as never) : null,
    );
  const { can, user } = useAuth();
  const df = useDateFormat();
  const companyTimeZone =
    user?.company_preferences?.timezone || user?.timezone || "Asia/Kuala_Lumpur";
  const stageLabel = (status: FieldTask["status"]) => {
    const key = fieldTaskStageKey(status);
    return key === "CANCELLED" ? t("taskStatus.CANCELLED") : flow(`stage.${key}`);
  };
  const router = useRouter();
  const qc = useQueryClient();
  // A task card links here with ?task=<id>: show that one task, with a way
  // back to the whole list.
  const searchParams = useSearchParams();
  // The top bar's 「当前项目」 (B13); a link's `?project=` moves it.
  const [project, setProject] = usePageProject(searchParams.get("project") ?? "");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<FieldTask | null>(null);
  const referenceInput = useRef<HTMLInputElement>(null);
  const [addingRefsTo, setAddingRefsTo] = useState<FieldTask | null>(null);
  const focusedTaskId = searchParams.get("task");
  const showAllTasks = useClearSearchParam("task");
  // The detail of a task (C17; every task since E8, Q31): opened by hand, or
  // by a link here with ?task= - the assignee's My Tasks card, a task card.
  const [openedTask, setOpenedTask] = useState<string | null>(null);
  // The 公司总部 Dashboard's 未完成 / 逾期 figures (C13) link here with the
  // same filter the server counted them by, so the list shows exactly them.
  const drill = searchParams.get("overdue") === "1"
    ? "overdue"
    : searchParams.get("open") === "1"
      ? "open"
      : null;
  const clearOverdue = useClearSearchParam("overdue");
  const clearOpen = useClearSearchParam("open");
  // 「待处理 N」 (2026-10-09): only the tasks sent in and waiting for this
  // reader's 验收 - the sidebar's number for 现场任务.
  const [waitingParam, setWaitingOnly] = useNeedsActionParam();
  const waitingOnly = !taskType && waitingParam;
  // 现场任务's own filters (I1): 关键词、负责人、日期、状态 (待处理 / 待验收 /
  // 已完成), combined, in the address - and the 历史档案 view of the
  // confirmed ones. The consultant inbox (`taskType`) keeps its own list.
  const list = useListQuery(["assigned_to", "stage", "date_from", "date_to", "view"]);
  const history = !taskType && list.filters.view === "history";
  const chosenStage = taskType ? null : stageFromParam(list.filters.stage);
  const filters = taskType
    ? {}
    : {
        search: list.search || undefined,
        assigned_to: list.filters.assigned_to,
        date_from: list.filters.date_from,
        date_to: list.filters.date_to,
        stage: stageQuery(chosenStage, history),
      };
  const assignees = useQuery({
    queryKey: ["field-task-assignees", project],
    queryFn: () => getFieldTaskAssignees(project || undefined),
    enabled: !taskType,
  });
  const rows = useQuery({
    queryKey: ["field-tasks", project, taskType, drill, waitingOnly, filters],
    queryFn: () =>
      getFieldTasks({
        page_size: 200,
        // 「根据最后确认时间的排序」 (JB63, client 10-29): newest on top.
        sort_by: "last_confirmed_at",
        sort_order: "desc",
        project: project || undefined,
        task_type: taskType,
        ...filters,
        ...(drill ? { [drill]: "1" } : {}),
        ...(waitingOnly ? { [NEEDS_ACTION_PARAM]: "1" } : {}),
      }),
  });
  const listedTask = focusedTaskId
    ? rows.data?.results.find((row) => row.id === focusedTaskId)
    : undefined;
  // A task a notice links to may be on another project than the top bar's
  // (a notice from before links carried the project, a pasted link): it is
  // read by its id, and the top bar moves to its project (Q33.3, B13 audit #1).
  // query-failure: a task that cannot be read is reported by the 「not found」 strip below.
  const linkedTask = useQuery({
    queryKey: ["field-tasks", "detail", focusedTaskId],
    queryFn: () => getFieldTask(focusedTaskId as string),
    enabled: Boolean(focusedTaskId) && rows.isSuccess && !listedTask,
  });
  const focusedTask = listedTask ?? (focusedTaskId ? linkedTask.data : undefined);
  useFollowRecordProject("task", focusedTask);
  const shownTasks = focusedTaskId
    ? focusedTask
      ? [focusedTask]
      : []
    : rows.data?.results ?? [];
  // Any task opened by its id (?task=) opens in the record popup (E8, Q31).
  const sheetTask = openedTask ?? focusedTask?.id ?? null;
  const transition = useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string;
      status: FieldTask["status"];
      note?: string;
    }) => transitionFieldTask(id, status, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["field-tasks"] }),
  });
  const addReferences = useMutation({
    mutationFn: ({ id, files }: { id: string; files: File[] }) =>
      addFieldTaskReferences(id, files),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["field-tasks"] }),
  });
  // 确认完成 only (ID11): no 退回 button. The confirmer says what is still
  // wrong in the task's conversation, with 「需要继续整改」 switched on.
  const confirmTask = (row: FieldTask) =>
    transition.mutate({ id: row.id, status: "ACCEPTED", note: "" });
  return (
    <div className="space-y-4">
      <ListHeader
        title={
          history
            ? flow("fieldTasks.historyTitle")
            : t(taskType === "CONSULTANT" ? "tasks.consultantInboxTitle" : "tasks.title")
        }
        subtitle={t(
          taskType === "CONSULTANT"
            ? "tasks.consultantInboxSubtitle"
            : "tasks.subtitle",
        )}
        action={
          !taskType ? (
            <>
              {!history && (
                <NeedsActionChip
                  count={rows.data?.needs_action_count}
                  active={waitingOnly}
                  onToggle={setWaitingOnly}
                />
              )}
              <Button
                variant={history ? "default" : "outline"}
                onClick={() =>
                  list.setFilters({ view: history ? undefined : "history", stage: undefined })
                }
              >
                <HistoryIcon />
                {flow(history ? "fieldTasks.backToList" : "fieldTasks.history")}
              </Button>
              {/* The tasks listed, as a file (H16, HD13). */}
              <ExportButton
                disabled={!rows.data?.count}
                disabledReason={t("state.empty")}
                title={t("tasks.title")}
                onExport={(format) =>
                  exportFieldTasks({
                    format,
                    title: t("tasks.title"),
                    query: {
                      project: project || undefined,
                      ...filters,
                      ...(drill ? { [drill]: "1" } : {}),
                      ...(waitingOnly ? { [NEEDS_ACTION_PARAM]: "1" } : {}),
                    },
                    columns: [
                      { key: "record_no", label: tRoot("recordNo.column") },
                      { key: "title", label: t("field.title") },
                      { key: "project_name", label: t("field.project") },
                      { key: "assigned_to_name", label: t("field.assignee") },
                      { key: "due_at", label: t("field.dueAt") },
                      {
                        key: "status",
                        label: t("field.status"),
                        values: Object.fromEntries(
                          (["OPEN", "IN_PROGRESS", "SUBMITTED", "ACCEPTED", "RETURNED", "CANCELLED"] as const).map(
                            (code) => [code, t(`taskStatus.${code}`)],
                          ),
                        ),
                      },
                      {
                        key: "stage",
                        label: flow("fieldTasks.stageColumn"),
                        values: Object.fromEntries(
                          TASK_STAGES.map((stage) => [stage, flow(`stage.${stage}`)]),
                        ),
                      },
                      { key: "photo_count", label: t("field.photos") },
                      { key: "result_note", label: t("field.notes") },
                      { key: "reviewed_by_name", label: flow("fieldTasks.confirmedBy") },
                      { key: "reviewed_at", label: flow("fieldTasks.confirmedAt") },
                      { key: "last_confirmed_at", label: t("tasks.lastConfirmedColumn") },
                    ],
                  })
                }
              />
              {/* JB265 (客户 11-26 事项 6, 图 6): a consultant with 「发起及指派
                  现场任务」 ticked on this project sets a task too. */}
              {can("field_task.manage") || consultantHoldsItem(user, "field_tasks.assign") ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus />
                  {t("tasks.assign")}
                </Button>
              ) : null}
            </>
          ) : undefined
        }
      />
      <FilterBar className="empty:hidden">
        <ProjectFilter value={project} onChange={setProject} />
        {!taskType && (
          <>
            <Input
              type="search"
              aria-label={flow("fieldTasks.search")}
              placeholder={flow("fieldTasks.search")}
              key={list.search}
              defaultValue={list.search}
              onKeyDown={(event) => {
                if (event.key === "Enter") list.setSearch(event.currentTarget.value.trim());
              }}
              onBlur={(event) => {
                if (event.currentTarget.value.trim() !== list.search) {
                  list.setSearch(event.currentTarget.value.trim());
                }
              }}
              className="w-full sm:w-56"
            />
            <Select
              value={list.filters.assigned_to ?? "all"}
              onValueChange={(value) => list.setFilter("assigned_to", value === "all" ? undefined : value)}
            >
              <SelectTrigger className="w-full sm:w-48" aria-label={t("field.assignee")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{flow("fieldTasks.allAssignees")}</SelectItem>
                {(assignees.data ?? []).map((person) => (
                  <SelectItem key={person.id} value={person.id}>{person.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!history && (
              <Select
                value={chosenStage ?? "all"}
                onValueChange={(value) => list.setFilter("stage", value === "all" ? undefined : value)}
              >
                <SelectTrigger className="w-full sm:w-40" aria-label={t("field.status")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{flow("stage.all")}</SelectItem>
                  {TASK_STAGES.map((stage) => (
                    <SelectItem key={stage} value={stage}>{flow(`stage.${stage}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Input
              type="date"
              aria-label={flow("fieldTasks.dateFrom")}
              value={list.filters.date_from ?? ""}
              onChange={(event) => list.setFilter("date_from", event.target.value || undefined)}
              className="w-full sm:w-40"
            />
            <Input
              type="date"
              aria-label={flow("fieldTasks.dateTo")}
              value={list.filters.date_to ?? ""}
              onChange={(event) => list.setFilter("date_to", event.target.value || undefined)}
              className="w-full sm:w-40"
            />
            <QueryFailedNote className="w-full" query={assignees} what={t("field.assignee")} />
          </>
        )}
      </FilterBar>
      {drill && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {t(drill === "overdue" ? "tasks.onlyOverdue" : "tasks.onlyOpen")}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={drill === "overdue" ? clearOverdue : clearOpen}
          >
            {t("tasks.showAll")}
          </Button>
        </div>
      )}
      {sheetTask && (
        <FieldTaskSheet
          id={sheetTask}
          onClose={() => {
            setOpenedTask(null);
            if (focusedTaskId) showAllTasks();
          }}
        />
      )}
      {focusedTaskId && !rows.isLoading && !linkedTask.isLoading && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {focusedTask
              ? t("tasks.focused")
              : t("tasks.focusedMissing")}
          </span>
          <Button size="sm" variant="outline" onClick={showAllTasks}>
            {t("tasks.showAll")}
          </Button>
        </div>
      )}
      <WorkspaceState
        loading={rows.isLoading}
        error={rows.isError}
        empty={!rows.data?.count && !focusedTask}
      />
      {shownTasks.length > 0 && (
        /*
         * One compact strip per task (B17): 项目、任务名称、负责人、期限、状态、
         * 照片摘要、处理入口. The reference material and every returned photo
         * are in the task's detail - the record popup every module uses (E8,
         * Q31), opened from the strip - so a page of tasks is a list rather
         * than a wall of photographs. A task opened by its id (?task=) opens
         * in that popup.
         */
        <div className="grid gap-2">
          {shownTasks
            .map((row) => {
            // B15: the site sends the request to the manager, who checks it,
            // talks it through, and sends it on to the consultant from this
            // same item - once. A request already sent on links to it.
            // JB381 (客户 12-07 事项 34): no way into 顾问申请 when the company
            // does not have it.
            const sentOn = companyModulesOff(user).has("consultant_applications") ? null : row.consultant_application ?? null;
            const canPrepareApplication =
              taskType === "CONSULTANT" &&
              can("consultant.submit") &&
              !user?.is_field_staff &&
              !sentOn &&
              ["SUBMITTED", "ACCEPTED"].includes(row.status);
            const canEdit =
              can("field_task.manage") && ["OPEN", "RETURNED"].includes(row.status);
            // A head-office task (C17) is reported and decided in its own
            // detail: only its publisher confirms it, and the assignee
            // submits words and files from the desk.
            const headOffice = row.origin === "HQ";
            // The server's answer (I1): the setter or a task manager, never
            // the assignee.
            const canReview = Boolean(row.can_confirm) && row.status === "SUBMITTED" && !headOffice;
            return (
              <article
                key={row.id}
                data-testid="field-task-row"
                className={cn("cursor-pointer overflow-hidden surface-panel rounded-xl", row.was_corrected && CORRECTED_ROW_CLASS)}
                onClick={(event) => {
                  if (clickOpensRow(event)) setOpenedTask(row.id);
                }}
              >
                {/* On a desk screen every strip shares one column grid
                    (2026-10-17): status, photos, marker and buttons each have
                    a fixed slot, so a task without buttons leaves its slot
                    empty instead of pulling the other columns across. Below
                    lg the strip wraps as before. */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 lg:grid lg:grid-cols-[minmax(0,1fr)_7.5rem_4.5rem_5.5rem_minmax(0,17rem)] lg:gap-x-4">
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    aria-label={t("tasks.expand", { task: taskTitle(row) })}
                    onClick={() => setOpenedTask(row.id)}
                    className="flex min-w-0 flex-[1_1_18rem] items-center gap-2.5 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    <span className="grid min-w-0 flex-1 gap-0.5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-3">
                      <span className="min-w-0">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {/* 「已修改」 (J20): the task's detail holds its history. */}
                          {row.was_corrected && <CorrectedTag />}
                          <span className="truncate font-medium">{taskTitle(row)}</span>
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {/* 记录编号 (I6): the short FT-012, the whole one on hover. */}
                          {row.record_no && (
                            <span
                              className="tabular font-semibold text-foreground"
                              title={row.record_no}
                            >
                              {parseRecordNo(row.record_no)?.short ?? row.record_no}
                              {" · "}
                            </span>
                          )}
                          {row.project_name}
                        </span>
                        {/* 最后确认时间 (JB63): the date the list is ordered by. */}
                        {row.last_confirmed_at ? (
                          <span
                            className="tabular block whitespace-nowrap text-xs text-muted-foreground"
                            data-testid="field-task-last-confirmed"
                            title={df.dateTime(row.last_confirmed_at)}
                          >
                            {/* 「28/10 14:35」, never cut short (JB71 fix round). */}
                            {t("tasks.lastConfirmed", {
                              value: compactStamp(row.last_confirmed_at, companyTimeZone, df.time(row.last_confirmed_at)),
                            })}
                          </span>
                        ) : null}
                      </span>
                      <span className="truncate text-sm">
                        <AssigneeName name={row.assigned_to_name} left={row.assignee_left_project} />
                        {/* JB265: who started it, when a consultant did. */}
                        {row.created_by_consultant ? (
                          <span className="block truncate text-xs text-muted-foreground" data-slot="consultant-started">
                            {tRoot("jb265.startedBy", { name: row.created_by_name ?? "" })}
                          </span>
                        ) : null}
                      </span>
                      <span className="tabular truncate text-sm text-muted-foreground">
                        {row.due_at
                          ? t("tasks.dueShort", { value: new Date(row.due_at).toLocaleString() })
                          : t("tasks.noDue")}
                      </span>
                    </span>
                  </button>
                  <span className="contents lg:flex lg:min-w-0">
                  {taskType ? (
                    <StatusBadge
                      label={t(`taskStatus.${row.status}`)}
                      tone={tone(row.status)}
                    />
                  ) : (
                    // 待处理 / 待验收 / 已完成 (I1); a cancelled one says so.
                    <StatusBadge
                      label={stageLabel(row.status)}
                      tone={
                        fieldTaskStageKey(row.status) === "CANCELLED"
                          ? "neutral"
                          : STAGE_TONE[fieldTaskStageKey(row.status) as keyof typeof STAGE_TONE]
                      }
                    />
                  )}
                  </span>
                  <span
                    className="flex items-center gap-1"
                    title={t("tasks.photos", {
                      current: row.photos.length + (row.linked_photos?.length ?? 0),
                      required: row.evidence_required,
                    })}
                  >
                    {/* The task's photograph, all of them on click (E3). */}
                    <PhotoThumb
                      coverUrl={row.cover_photo_url}
                      count={row.photo_count}
                      icon={ListTodo}
                      reference={row.title}
                      // With the photographs of the record it was done with (JB39).
                      photos={rowPhotos([...row.photos, ...(row.linked_photos ?? [])], row.title)}
                    />
                    <span className="tabular text-xs text-muted-foreground">
                      {row.photos.length + (row.linked_photos?.length ?? 0)}/{row.evidence_required}
                    </span>
                  </span>
                  <span className="contents lg:flex lg:min-w-0">
                    <NeedsActionMarker show={row.needs_action} />
                  </span>
                  {(canEdit || canReview || canPrepareApplication || headOffice || row.can_close) && (
                    // One spacing and the 删除 last (JB166, Lucas 11-11:
                    // 「这些按钮不consistent」).
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {headOffice ? (
                        <Button size="sm" onClick={() => setOpenedTask(row.id)}>
                          <ClipboardList />
                          {t("tasks.openHeadOffice")}
                        </Button>
                      ) : null}
                      {canEdit ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setEditing(row)}>
                            <Pencil />
                            {t("tasks.edit")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={addReferences.isPending}
                            onClick={() => {
                              setAddingRefsTo(row);
                              referenceInput.current?.click();
                            }}
                          >
                            <Paperclip />
                            {t("tasks.addReferences")}
                          </Button>
                        </>
                      ) : null}
                      {/* 「确认完成」 after talking it through (JB129). */}
                      <CloseTaskButton
                        task={row}
                        onDone={() => void qc.invalidateQueries({ queryKey: ["field-tasks"] })}
                      />
                      {canReview && user?.account_type === "CONSULTANT" ? (
                        // A consultant 验收 / 退回 in the task's window, where
                        // he can say why (JB210, walk 11-17 F-A5).
                        <Button size="sm" onClick={() => setOpenedTask(row.id)}>
                          <Check />
                          {flow("consultantReview.open")}
                        </Button>
                      ) : canReview ? (
                        <Button
                          size="sm"
                          disabled={transition.isPending}
                          onClick={() => confirmTask(row)}
                        >
                          <Check />
                          {t("tasks.confirmDone")}
                        </Button>
                      ) : null}
                      {canPrepareApplication ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            router.push(
                              `/consultant-applications/create?source_field_task=${row.id}`,
                            )
                          }
                        >
                          <FilePlus2 />
                          {t("tasks.prepareApplication")}
                        </Button>
                      ) : null}
                      {/* JB25: a task nobody has started can go - PIN, total. */}
                      {canEdit && row.status === "OPEN" ? (
                        <DeleteRecordButton
                          what={row.record_no || row.title}
                          onDelete={() => deleteFieldTask(row.id)}
                          onDeleted={() => void qc.invalidateQueries({ queryKey: ["field-tasks"] })}
                        />
                      ) : null}
                    </div>
                  )}
                </div>
                {sentOn && (
                  <div className="border-t bg-muted/20 px-4 py-2 text-sm">
                    <Link
                      href={`/consultant-applications/${sentOn.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {t(sentOn.forwarded_at ? "tasks.forwardedAs" : "tasks.draftedAs", {
                        reference: sentOn.application_no,
                      })}
                    </Link>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {creating && (
        <TaskDialog
          // A consultant sets it on the project he is working in (JB265).
          project={project || (user?.account_type === "CONSULTANT" ? user.active_project?.project_id ?? "" : "")}
          onClose={() => setCreating(false)}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["field-tasks"] });
            setCreating(false);
          }}
        />
      )}
      {editing && (
        <TaskDialog
          project={editing.project}
          task={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["field-tasks"] });
            setEditing(null);
          }}
        />
      )}
      {/* One input for the whole list: the card that opened it is remembered
          in state, so every row does not carry a hidden file field. */}
      <input
        ref={referenceInput}
        className="hidden"
        type="file"
        multiple
        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (addingRefsTo && files.length) {
            addReferences.mutate({ id: addingRefsTo.id, files });
          }
          event.target.value = "";
          setAddingRefsTo(null);
        }}
      />
    </div>
  );
}

/**
 * Assign a task, or correct one nobody has started.
 *
 * The project stays fixed when correcting. Moving a task to another site
 * would leave it assigned to someone who is not on that site's team, and the
 * assignee list on this form is drawn from the project - so the two would
 * disagree without anything on screen saying why.
 */

/**
 * 派发 / 编辑现场任务.
 *
 * No 任务类型 and no 分类 since JB73 (客户 10-29 晚 事项 1): 「现场任务是项目
 * 经理向员工分配工作、检查事项及拍照反馈的功能」. Choosing 材料, 设备 or 工程进度
 * sent the worker's phone into those modules' own forms, mixing two kinds of
 * work. A new task is a plain one (`PHOTO`, no category); editing one sent
 * before leaves its stored type alone.
 */
function TaskDialog({
  project,
  task,
  onClose,
  onSaved,
}: {
  project: string;
  task?: FieldTask;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const left = useTranslations("jb245");
  const [form, setForm] = useState<FieldTaskPayload>({
    project: task?.project ?? project,
    title: task?.title ?? "",
    task_type: task?.task_type ?? "PHOTO",
    instructions: task?.instructions ?? "",
    work_location: task?.work_location ?? "",
    assigned_to: task?.assigned_to ?? "",
    category: task?.category ?? null,
    priority: task?.priority ?? "NORMAL",
    due_at: task?.due_at ?? null,
    evidence_required: task?.evidence_required ?? 1,
    submission_category: task?.submission_category ?? "",
  });
  // The project's people and head office (JB130, 客户 11-07 事项 5: 「除了
  // 本项目人员，还必须显示有权限接收任务的总部人员」).
  const team = useQuery({
    queryKey: ["field-task-people", form.project],
    queryFn: () => getTaskPeople(form.project),
    enabled: Boolean(form.project),
  });
  const set = <K extends keyof FieldTaskPayload>(
    key: K,
    value: FieldTaskPayload[K],
  ) => setForm((old) => ({ ...old, [key]: value }));
  const save = useMutation({
    mutationFn: () => task
      ? updateFieldTask(task.id, {
          title: form.title,
          instructions: form.instructions,
          work_location: form.work_location,
          assigned_to: form.assigned_to,
          priority: form.priority,
          due_at: form.due_at,
          evidence_required: form.evidence_required,
        })
      : createFieldTask(form),
    onSuccess: onSaved,
  });
  const chooseProject = (next: string) =>
    setForm((old) => ({
      ...old,
      project: next,
      assigned_to: "",
      category: null,
    }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(task ? "tasks.editTitle" : "tasks.createTitle")}</DialogTitle>
          <DialogDescription>{t("tasks.formHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrapper
            label={t("field.project")}
            required
            className="sm:col-span-2"
          >
            {task ? (
              <p className="rounded-lg border bg-muted/30 p-3 text-sm">
                {task.project_name}
                <span className="mt-1 block text-xs text-muted-foreground">
                  {t("tasks.projectFixed")}
                </span>
              </p>
            ) : (
              <ProjectPicker
                value={form.project}
                onValueChange={chooseProject}
                placeholder={t("field.selectProject")}
              />
            )}
          </FieldWrapper>
          <FieldWrapper
            label={t("field.title")}
            required
            className="sm:col-span-2"
          >
            <Input
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.assignee")} required>
            <Select
              value={form.assigned_to || undefined}
              onValueChange={(v) => set("assigned_to", v)}
              disabled={!form.project}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("field.selectStaff")} />
              </SelectTrigger>
              <SelectContent>
                {(team.data ?? []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.head_office
                      ? t("tasks.headOfficePerson", { name: item.full_name })
                      : item.full_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={team} what={t("what.projectPeople")} />
            {task?.assignee_left_project && form.assigned_to === task.assigned_to ? (
              // JB245: the one it was given to was taken off the project.
              <p className="text-xs text-warning" data-testid="assignee-left-help">
                {left("leftProjectHelp", { name: task.assigned_to_name })}
              </p>
            ) : null}
          </FieldWrapper>
          <FieldWrapper label={t("field.priority")}>
            <Select
              value={form.priority}
              onValueChange={(v) =>
                set("priority", v as FieldTaskPayload["priority"])
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["LOW", "NORMAL", "HIGH", "URGENT"].map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`priority.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.workLocation")}>
            <Input
              value={form.work_location ?? ""}
              onChange={(e) => set("work_location", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.dueAt")}>
            <Input
              type="datetime-local"
              defaultValue={localDateTime(form.due_at)}
              onChange={(e) =>
                set(
                  "due_at",
                  e.target.value
                    ? new Date(e.target.value).toISOString()
                    : null,
                )
              }
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.photoRequired")}>
            <Input
              type="number"
              min="1"
              max="20"
              value={form.evidence_required}
              onChange={(e) => set("evidence_required", Number(e.target.value))}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.instructions")}
            className="sm:col-span-2"
          >
            <Textarea
              rows={4}
              value={form.instructions}
              onChange={(e) => set("instructions", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("tasks.referenceFiles")}
            className={task ? "hidden" : "sm:col-span-2"}
          >
            <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed bg-muted/20 px-4 py-3 text-center hover:border-primary/50 hover:bg-primary/5">
              <Paperclip className="mb-2 size-6 text-primary" />
              <span className="text-sm font-medium">
                {t("tasks.addReferences")}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                {t("tasks.referenceHelp")}
              </span>
              <input
                className="hidden"
                type="file"
                multiple
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                onChange={(event) =>
                  set("references", Array.from(event.target.files ?? []))
                }
              />
            </label>
            {!!form.references?.length && (
              <p className="mt-2 text-xs font-medium text-primary">
                {t("tasks.referencesSelected", {
                  count: form.references.length,
                })}
              </p>
            )}
          </FieldWrapper>
        </div>
        {save.isError && !isSignOffCancelled(save.error) && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {save.error instanceof ApiError
              ? save.error.message
              : t("tasks.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.project, t("field.project")],
              [form.title, t("field.title")],
              [form.assigned_to, t("field.assignee")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {t(task ? "action.save" : "action.assign")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A datetime-local field wants local wall-clock text, not an ISO instant. */
function localDateTime(value?: string | null) {
  if (!value) return "";
  const at = new Date(value);
  if (Number.isNaN(at.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** The dropdown's value for 「新设备」 - never a machine's id. */
const NEW_MACHINE = "__new__";

/**
 * 「名称 · 车牌」 (F3), and the code only to tell apart two machines that
 * share both.
 */
export function machineLabeller(rows: readonly SiteEquipment[]) {
  const plain = (row: SiteEquipment) =>
    row.registration_no ? `${row.name} · ${row.registration_no}` : row.name;
  const seen = new Map<string, number>();
  for (const row of rows) seen.set(plain(row), (seen.get(plain(row)) ?? 0) + 1);
  return (row: SiteEquipment) =>
    (seen.get(plain(row)) ?? 0) > 1 ? `${plain(row)} (${row.code})` : plain(row);
}

/**
 * The phone's 设备进退场 (D-273, T-393; 2026-10 C8, F3, A9, I13, I22, I24).
 *
 * 「设备进退场的数据是不需要显示的，他们的工作就只是拍照而已」: the field
 * worker takes the photos, the office reads the figures. So this screen has no
 * totals, no equipment data cards and no movement history - those live on the
 * office list (`SiteEquipmentOffice`).
 *
 * What is left: the project (locked to the worker's site), 进场 or 退场, and
 * one dropdown, 「名称 · 车牌」 with no category anywhere on the phone (F3),
 * with 「扫描设备二维码」 beside it (I24, ID60). 进场 offers 「新设备」 first,
 * because nobody knows in advance which machine will arrive (Lucas
 * 2026-10-07), then the machines on file that are not on site, for one coming
 * back; it is taken in one step like 材料进场 (X2) and the office accepts it.
 * 退场 offers the machines on site on this project and goes the way material
 * leaves site (I13, ID30): 申请退场 → the office approves on its Return Note →
 * 实际退场 here → the office confirms. The step a machine is at is said beside
 * it, and only the next step is offered. Since JB32 (客户 10-26 事项 8) 退场
 * asks for the number on the machine (or its plate) instead of a dropdown -
 * 「进场时已经绑定有二维码和设备号码」 - and shows the machine found, name and
 * plate, to check; the QR scan stays. Its exit under way shows
 * 「后台发来的文件」 (JB33, 事项 9): what the office sent, not figures.
 *
 * No red stars (I22, ID56): each field says in a line what it needs, and the
 * submit button names what is missing.
 *
 * Opened from a scanned sticker (`/scan/equipment`), the address names the
 * machine and the way (`?machine=&direction=`): it is chosen until the
 * worker picks another.
 *
 * Only the phone mounts this component (field-records-panel.tsx).
 */
/**
 * The way a machine named by the address is going. A sticker scanned with the
 * phone's own camera names only the machine (JB204-1, Lucas 11-16 audit), so
 * the way is where it is: 退场 for a machine on site, 进场 for one that is not
 * - what the in-app scan and the office's own link already chose.
 */
export function linkedDirection(
  named: string | null,
  machine: Pick<SiteEquipment, "status"> | undefined,
): "ENTRY" | "EXIT" {
  if (named !== null) return named === "EXIT" ? "EXIT" : "ENTRY";
  return machine?.status === "ON_SITE" ? "EXIT" : "ENTRY";
}

export function SiteEquipmentWorkspace({ initialProject = "", fieldTaskId, onRecordSaved }: { initialProject?: string; fieldTaskId?: string; onRecordSaved?: () => void } = {}) {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const { can } = useAuth();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const [project, setProject] = useState(initialProject);
  const [creating, setCreating] = useState(searchParams.get("create") === "1");
  // Kept in the draft, so tapping this 挂号 again reopens the way, the
  // machine and the form it was in (D-259). Outside a draft this is ordinary
  // state.
  const [draftDirection, setDraftDirection] = useDraftState<"ENTRY" | "EXIT">(
    "open:equipmentDirection",
    searchParams.get("direction") === "EXIT" ? "EXIT" : "ENTRY",
  );
  const [draftChosen, setDraftChosen] = useDraftState("open:chosenEquipment", "");
  // A machine named by the address (a scanned sticker, I24) wins over the
  // draft until the worker chooses for themselves.
  const linkedMachine = searchParams.get("machine") ?? "";
  const [linkSettled, setLinkSettled] = useState(false);
  const followLink = Boolean(linkedMachine) && !linkSettled;
  const rows = useQuery({
    queryKey: ["site-equipment", "field", project],
    queryFn: () =>
      getSiteEquipment({
        project: project || undefined,
        page_size: 200,
      }),
  });
  const direction: "ENTRY" | "EXIT" = followLink
    ? linkedDirection(
        searchParams.get("direction"),
        rows.data?.results.find((row) => row.id === linkedMachine),
      )
    : draftDirection;
  const chosen = followLink ? linkedMachine : draftChosen;
  const choose = (next: string, way: "ENTRY" | "EXIT" = direction) => {
    setLinkSettled(true);
    setDraftDirection(way);
    setDraftChosen(next);
    if (linkedMachine) {
      // The link has done its job: coming back to this screen later starts
      // from the worker's own choice, not the sticker scanned before.
      const url = new URL(window.location.href);
      url.searchParams.delete("machine");
      url.searchParams.delete("direction");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  };
  const [entering, setEntering] = useDraftState("open:enteringEquipment", false);
  const going = direction === "EXIT";
  // A machine switched off is not offered for a new entry or exit. 退场 takes
  // a machine on site on this project; 进场 one that is not.
  const equipment = (rows.data?.results ?? []).filter((row) => row.is_active);
  const offered = equipment.filter((row) => (row.status === "ON_SITE") === going);
  const machine = offered.find((row) => row.id === chosen) ?? null;
  const isNew = !going && chosen === NEW_MACHINE;
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["site-equipment"] });
    void qc.invalidateQueries({ queryKey: ["equipment-movements"] });
    void qc.invalidateQueries({ queryKey: ["equipment-summary"] });
    void qc.invalidateQueries({ queryKey: ["equipment-exit"] });
    void qc.invalidateQueries({ queryKey: ["my-submissions"] });
  };
  const equipmentError =
    rows.error instanceof Error ? rows.error.message : undefined;
  const label = machineLabeller(equipment);
  // 「进场待验收」 beside a machine in the 进场 dropdown. An exit's step is
  // said once its machine is found (I13, JB32).
  const stateWord = (row: SiteEquipment) =>
    row.awaiting_acceptance === "ENTRY" ? t("equipment.entryWaiting") : "";
  const entryWaiting = !going && machine?.awaiting_acceptance === "ENTRY";
  const step = exitStep(machine?.open_exit);
  return (
    <div className="space-y-4">
      <ListHeader
        title={t("equipment.title")}
        subtitle={t("equipment.subtitle")}
        action={
          can("equipment.manage") ? (
            <Button
              requires={[[project, t("field.project")]]}
              onClick={() => setCreating(true)}
            >
              <Plus />
              {t("equipment.add")}
            </Button>
          ) : undefined
        }
      />
      <FieldWrapper
        label={t("field.project")}
        required="quiet"
        hint={t("equipment.projectHint")}
        className="surface-panel rounded-xl px-4 py-3 sm:px-6 sm:py-4"
      >
        <ProjectPicker
          value={project}
          onValueChange={(next) => {
            setProject(next === "all" ? "" : next);
            choose("");
          }}
          placeholder={t("field.selectProject")}
          className="w-full sm:w-72"
          // The worker's site decides it (C8: 项目锁定); reached without one,
          // the picker stays usable.
          disabled={Boolean(initialProject)}
        />
      </FieldWrapper>
      <WorkspaceState
        loading={rows.isLoading}
        error={rows.isError}
        errorMessage={equipmentError}
        empty={false}
      />
      {/* 进场 or 退场 first: it decides which machines are offered. */}
      <div className="grid grid-cols-2 gap-2" data-testid="field-equipment-direction">
        {(["ENTRY", "EXIT"] as const).map((way) => (
          <Button
            key={way}
            type="button"
            variant={direction === way ? "default" : "outline"}
            aria-pressed={direction === way}
            className="h-12 text-base"
            onClick={() => {
              choose("", way);
              setEntering(false);
            }}
          >
            {t(`direction.${way}`)}
          </Button>
        ))}
      </div>
      {going ? (
        // 退场: the number on the machine, typed (JB32, 客户 10-26 事项 8:
        // 「设备下拉搜索挑选的改去填写设备号码」); once found, its name and
        // plate are shown below to check, with 「换一台」.
        !machine && (
          <>
            <MachineNumberField
              project={project}
              machines={equipment}
              offered={offered}
              disabled={!project || rows.isLoading}
              onChosen={(row) => {
                choose(row.id);
                setEntering(false);
              }}
            />
            {rows.isSuccess && offered.length === 0 && (
              <p className="-mt-2 text-sm text-muted-foreground">{t("equipment.noMachineOnSite")}</p>
            )}
          </>
        )
      ) : (
        /* A9: one dropdown instead of the long list of every machine. */
        <FieldWrapper
          label={t("equipment.chooseMachine")}
          required="quiet"
          hint={t("equipment.chooseMachineHint")}
        >
          <Select
            value={chosen || undefined}
            onValueChange={(next) => {
              choose(next);
              setEntering(false);
            }}
            disabled={!project || rows.isLoading}
          >
            <SelectTrigger className="h-12 w-full" data-testid="field-equipment-select">
              <SelectValue placeholder={t("equipment.chooseMachinePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {/* First, not a fallback (2026-10-07): nobody knows in advance
                  which machine will arrive, so most entries start here. */}
              {can("equipment.capture") && (
                <SelectItem value={NEW_MACHINE}>{t("equipment.newMachine")}</SelectItem>
              )}
              {offered.map((row) => (
                <SelectItem key={row.id} value={row.id}>
                  {stateWord(row) ? `${label(row)} · ${stateWord(row)}` : label(row)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldWrapper>
      )}
      {/* 「扫描设备二维码」 (I24, ID60): the sticker on the machine picks it. */}
      {!(going && machine) && (
        <MachineScanButton
          project={project}
          machines={equipment}
          offered={offered}
          going={going}
          disabled={!project || rows.isLoading}
          onChosen={(row) => {
            choose(row.id);
            setEntering(false);
          }}
        />
      )}
      {machine && (
        <section
          data-testid="field-equipment-next-step"
          className="surface-panel flex flex-wrap items-center gap-3 rounded-xl p-4"
        >
          {going ? (
            // The machine the number found, 「名称 · 车牌」, for the worker
            // to check before going on (JB32).
            <div className="min-w-0 flex-1 basis-full">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium" data-testid="field-equipment-found">
                  {label(machine)}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="shrink-0"
                  onClick={() => {
                    choose("");
                    setEntering(false);
                  }}
                >
                  {t("equipmentExit.changeMachine")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("equipmentExit.confirmMachine")}</p>
            </div>
          ) : (
            <span className="min-w-0 flex-1 truncate font-medium">{label(machine)}</span>
          )}
          {!going ? (
            entryWaiting ? (
              <span className="text-sm text-warning">{t("equipment.entryWaiting")}</span>
            ) : (
              can("equipment.capture") && (
                <Button onClick={() => setEntering(true)}>
                  <Camera />
                  {t("equipment.recordEntry")}
                </Button>
              )
            )
          ) : step === "apply" ? (
            can("equipment.capture") && (
              <Button onClick={() => setEntering(true)}>
                <Camera />
                {t("equipmentExit.apply")}
              </Button>
            )
          ) : step === "leave" ? (
            can("equipment.capture") && (
              <Button onClick={() => setEntering(true)}>
                <Camera />
                {t("equipmentExit.handover")}
              </Button>
            )
          ) : (
            <span className="text-sm text-warning">
              {movementStatusText("EXIT", machine.open_exit?.status ?? "PENDING", t, tHq)}
            </span>
          )}
        </section>
      )}
      {/* 「后台发来的文件」 of its exit under way (JB33, 客户 10-26 事项 9):
          the Gate Pass, the Return Note and the office's files. */}
      {going && machine?.open_exit && <OpenExitOfficeFiles movementId={machine.open_exit.id} />}
      {isNew && !entering && can("equipment.capture") && (
        <Button className="h-12 w-full" onClick={() => setEntering(true)}>
          <Camera />
          {t("equipment.newMachineEntry")}
        </Button>
      )}
      {creating && (
        <EquipmentDialog
          project={project}
          onClose={() => setCreating(false)}
          onSaved={() => {
            refresh();
            setCreating(false);
          }}
        />
      )}
      {entering && !going && (machine || isNew) && !entryWaiting && (
        <EquipmentEntryDialog
          project={project || machine?.project || ""}
          machine={isNew ? null : machine}
          fieldTaskId={fieldTaskId}
          onClose={() => setEntering(false)}
          onSaved={() => {
            refresh();
            setEntering(false);
            choose("");
            onRecordSaved?.();
          }}
        />
      )}
      {entering && going && machine && step === "apply" && (
        <EquipmentExitApplyDialog
          project={project || machine.project}
          machine={machine}
          fieldTaskId={fieldTaskId}
          onClose={() => setEntering(false)}
          onSaved={() => {
            refresh();
            setEntering(false);
            choose("");
            onRecordSaved?.();
          }}
        />
      )}
      {entering && going && machine?.open_exit && step === "leave" && (
        <EquipmentExitHandoverDialog
          movementId={machine.open_exit.id}
          project={project || machine.project}
          machine={machine}
          onClose={() => setEntering(false)}
          onSaved={() => {
            refresh();
            setEntering(false);
            choose("");
            onRecordSaved?.();
          }}
        />
      )}
    </div>
  );
}

/**
 * Register a machine, or complete and correct its profile (2026-10 A8, X4).
 *
 * Optional ahead of time: nobody knows which machine will arrive (Lucas
 * 2026-10-07), so this is also where a 「新设备」 reported from site is
 * completed. Since JB96 (客户 11-03) there is no 大类 / 小类: the machine is
 * named from the company's 「设备名称」 list (or a new name), and its number is
 * the system's - the project's next EQ number shown when registering,
 * confirmed on save, never typed or changed. The project is chosen here on a
 * new machine. The plate is the 「车牌号码」;
 * the serial number is no longer asked (its data stays). The movements
 * already logged against a machine are untouched, which is also why the site
 * is not offered when correcting.
 */
export function EquipmentDialog({
  project,
  equipment,
  onClose,
  onSaved,
}: {
  project: string;
  equipment?: SiteEquipment;
  onClose: () => void;
  onSaved: (row: SiteEquipment) => void;
}) {
  const t = useTranslations("contractorOps");
  const suppliers = useQuery({
    queryKey: ["suppliers", "equipment-options"],
    queryFn: () => getSuppliers({ page_size: 200, sort_by: "name" }),
  });
  const [form, setForm] = useState<EquipmentPayload>({
    project: equipment?.project ?? project,
    name: equipment?.name ?? "",
    registration_no: equipment?.registration_no ?? "",
    supplier: equipment?.supplier ?? null,
    description: equipment?.description ?? "",
    certificate_expires_on: equipment?.certificate_expires_on ?? null,
    insurance_expires_on: equipment?.insurance_expires_on ?? null,
    pma_expires_on: equipment?.pma_expires_on ?? null,
    permit_expires_on: equipment?.permit_expires_on ?? null,
    road_tax_expires_on: equipment?.road_tax_expires_on ?? null,
    is_active: equipment?.is_active ?? true,
  });
  const set = <K extends keyof EquipmentPayload>(
    key: K,
    value: EquipmentPayload[K],
  ) => setForm((old) => ({ ...old, [key]: value }));
  /*
   * The project's next number, shown when 登记设备 opens (JB96, 客户 11-03 第 5
   * 点 「打开『登记设备』页面时，系统自动显示该项目下一个可用编号。正式保存时确认
   * 编号」). Only shown: the save gives the real one, which the toast says.
   */
  // query-failure: the number line says 「保存时由系统给」 when it cannot be read
  const nextNumber = useQuery({
    queryKey: ["equipment-next-no", form.project],
    queryFn: () => getNextEquipmentNo(form.project),
    enabled: !equipment && Boolean(form.project),
    staleTime: 0,
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: () => equipment
      ? updateSiteEquipment(equipment.id, {
          name: form.name,
          registration_no: form.registration_no,
          supplier: form.supplier,
          description: form.description,
          certificate_expires_on: form.certificate_expires_on,
          insurance_expires_on: form.insurance_expires_on,
          pma_expires_on: form.pma_expires_on,
          permit_expires_on: form.permit_expires_on,
          road_tax_expires_on: form.road_tax_expires_on,
          is_active: form.is_active,
        })
      : createSiteEquipment(form),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (reason) =>
      setError(
        reason instanceof ApiError
          ? Object.values(reason.errors).join("; ") || reason.message
          : t("state.loadError"),
      ),
  });
  const dateField = (
    key:
      | "certificate_expires_on"
      | "insurance_expires_on"
      | "pma_expires_on"
      | "permit_expires_on"
      | "road_tax_expires_on",
    labelKey: string,
    hint?: string,
  ) => (
    <FieldWrapper label={t(labelKey)} hint={hint}>
      <Input
        type="date"
        aria-label={t(labelKey)}
        value={form[key] ?? ""}
        onChange={(e) => set(key, e.target.value || null)}
      />
    </FieldWrapper>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(equipment ? "equipment.editTitle" : "equipment.createTitle")}</DialogTitle>
          <DialogDescription>{t("equipment.formHelp")}</DialogDescription>
        </DialogHeader>
        {equipment?.needs_profile && (
          <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
            {t("equipment.needsProfileHelp")}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {/* The office registers the machine first (A8); a project chosen
              here, not borrowed from the page's filter. Fixed once registered. */}
          <FieldWrapper label={t("field.project")} required className="sm:col-span-2">
            <ProjectPicker
              value={form.project}
              onValueChange={(next) =>
                setForm((old) => ({
                  ...old,
                  project: next === "all" ? "" : next,
                }))
              }
              placeholder={t("field.selectProject")}
              className="w-full"
              disabled={Boolean(equipment)}
            />
          </FieldWrapper>
          {/* 设备编号 (JB96, 客户 11-03 第 3–5 点): the system's, shown and
              never typed - the next one when registering (confirmed on save),
              the machine's own when correcting. */}
          <FieldWrapper label={t("equipment.number")} className="sm:col-span-2">
            <p className="text-sm font-semibold tabular" data-testid="equipment-site-no">
              {equipment
                ? equipment.site_no || equipment.code || "—"
                : !form.project
                  ? t("field.chooseProjectFirst")
                  : nextNumber.data
                    ? t("equipment.numberNext", { no: nextNumber.data })
                    : nextNumber.isError
                      ? t("equipment.numberOnSave")
                      : "…"}
            </p>
            <p className="text-xs text-muted-foreground">{t("equipment.numberHelp")}</p>
          </FieldWrapper>
          {/* 设备名称 from the company's list, or a new one (JB96 第 1、2 点);
              no 大类 / 小类 any more. */}
          <FieldWrapper label={t("equipmentName.label")} required className="sm:col-span-2">
            <EquipmentNameSelect
              project={form.project || undefined}
              value={form.name}
              onChange={(name) => set("name", name)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.plateNo")}>
            <Input
              aria-label={t("field.plateNo")}
              value={form.registration_no}
              onChange={(e) => set("registration_no", e.target.value.toUpperCase())}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.supplier")}>
            <Select
              value={form.supplier ?? "none"}
              onValueChange={(v) => set("supplier", v === "none" ? null : v)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("field.noSupplier")}</SelectItem>
                {(suppliers.data?.results ?? []).map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.code} - {item.name}
                    <SupplierReturnBadge supplier={item} interactive={false} />
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* 「有退场资料」 (2026-10 C10). */}
            <SupplierReturnBadge
              supplier={(suppliers.data?.results ?? []).find((item) => item.id === form.supplier)}
            />
            <QueryFailedNote query={suppliers} what={t("what.suppliers")} />
          </FieldWrapper>
          {/* Where the reminders get their dates (B14, X4). Optional, because a
              contractor may not hold the paperwork for every item and a
              required field would be filled with a guess. */}
          {dateField("road_tax_expires_on", "field.roadTaxExpiresOn", t("field.expiryHelp"))}
          {dateField("certificate_expires_on", "field.certificateExpiresOn")}
          {dateField("insurance_expires_on", "field.insuranceExpiresOn")}
          {dateField("pma_expires_on", "field.pmaExpiresOn")}
          {dateField("permit_expires_on", "field.permitExpiresOn")}
          <FieldWrapper
            label={t("field.description")}
            className="sm:col-span-2"
          >
            <Textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </FieldWrapper>
          {equipment && (
            <label className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm sm:col-span-2">
              <span>
                <span className="block font-medium">{t("equipment.stillInUse")}</span>
                <span className="text-xs text-muted-foreground">
                  {t("equipment.stillInUseHelp")}
                </span>
              </span>
              <Checkbox
                checked={form.is_active}
                onCheckedChange={(checked) => set("is_active", Boolean(checked))}
              />
            </label>
          )}
          {/* The machine's entries and exits, on 设备进退场 (B2). */}
          {equipment && (
            <Link
              href={`/site-equipment?equipment=${equipment.id}`}
              // Closes the dialog: on /site-equipment the list changes under it
              // otherwise (Fable B4 #22).
              onClick={onClose}
              className="text-sm text-primary underline-offset-2 hover:underline sm:col-span-2"
            >
              {t("equipment.movementsLink")}
            </Link>
          )}
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.project, t("field.project")],
              [form.name, t("equipmentName.label")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The fields the entry dialog marks in place; everything else the server
 * refuses has to be said in the dialog's own alert. The machine's name field
 * is only there for a 「新设备」.
 */
export function entryInlineFields(machinePicked: boolean): ReadonlySet<string> {
  return new Set([
    "photos",
    "delivery_note_no",
    "supplier",
    "receiver_signature",
    "supplier_signature",
    "latitude",
    "longitude",
    "accuracy_m",
    ...(machinePicked ? [] : ["equipment"]),
  ]);
}

/**
 * What the entry dialog's alert says about a refusal (2026-10-08).
 *
 * The alert used to join every field's message, or fall back to the
 * envelope's sentence when that came out empty - which for `validation_failed`
 * is 「请检查标红的字段后重试。」. A refusal on a field the dialog does not show
 * (the picked machine, the project, the task) then read as "check the red
 * fields" with nothing red. Now: the fields the dialog cannot mark are named
 * and said here; a refusal that only concerns marked fields leaves the
 * envelope's sentence, which is then true.
 */
export function entryRefusalText(
  errors: Record<string, string>,
  { inline, labels }: { inline: ReadonlySet<string>; labels: Record<string, string> },
): string {
  return Object.entries(errors)
    .filter(([name, message]) => message && !inline.has(name))
    .map(([name, message]) => (labels[name] ? `${labels[name]}: ${message}` : message))
    .join(" ");
}

/**
 * 设备进场 in one step, the way 材料进场 is taken (2026-10 X2, C8, F3).
 *
 * The machine is one already on file, or - most often, since nobody knows in
 * advance which will arrive - a 「新设备」: a name and, if it has one, a plate;
 * then the photographs (`FieldEvidenceGrid`, the same as 材料进场), the DO -
 * photographed and read, its number filled in - the supplier's QR, both
 * signatures and the GPS fix. No category, no quantity, no unit: one entry is
 * one machine, and its class is the office's business. Offline-capable
 * through the same queue as every capture; the office then accepts it.
 *
 * Entries only. 设备退场 is applied for and approved first, like material
 * leaving site (2026-10 I13, ID30): `equipment-exit.tsx`.
 *
 * No red stars (2026-10 I22, ID56): every field says in a line what it needs,
 * and the submit button names what is still missing.
 */
export function EquipmentEntryDialog({
  project,
  machine,
  fieldTaskId,
  onClose,
  onSaved,
}: {
  project: string;
  /** Null for a 「新设备」 nobody registered yet (an entry only). */
  machine: SiteEquipment | null;
  fieldTaskId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const field = useTranslations("fieldStaffPwa");
  const { user, can } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const key = machine?.id ?? "new";
  const [newName, setNewName] = useDraftState(`entryName:${key}`, "");
  // Optional: not every machine has a plate. One already on file is that
  // machine coming back - the server files the entry on it.
  const [newPlate, setNewPlate] = useDraftState(`entryPlate:${key}`, "");
  const [deliveryNote, setDeliveryNote] = useDraftState(`entryDeliveryNote:${key}`, "");
  const [supplier, setSupplier] = useDraftState<ReturnBadgeSupplier | null>(`entrySupplier:${key}`, null);
  const [notes, setNotes] = useDraftState(`entryNotes:${key}`, "");
  const [photos, setPhotos] = useDraftState<File[]>(`entryPhotos:${key}`, []);
  const [fieldEvidence, setFieldEvidence] = useDraftState(`entryEvidence:${key}`, createEmptyFieldEvidence);
  const [deliveryNotePhoto, setDeliveryNotePhoto] = useDraftState<File | undefined>(`entryDeliveryNotePhoto:${key}`);
  const [ocrProof, setOcrProof] = useDraftState(`entryOcrProof:${key}`, "");
  const [receiverSignature, setReceiverSignature] = useDraftState<File | undefined>(`entryReceiverSignature:${key}`);
  const [supplierSignature, setSupplierSignature] = useDraftState<File | undefined>(`entrySupplierSignature:${key}`);
  const clearDraft = useClearDraft();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [location, setLocation] = useState<LocationValue | null>(null);
  const fieldPhotos = completedFieldEvidence(fieldEvidence);
  const submissionPhotos = isFieldStaff ? fieldPhotos : photos;
  const evidenceLabels = [
    t("equipmentEvidence.overview"),
    t("equipmentEvidence.identity"),
    t("equipmentEvidence.transport"),
    t("equipmentEvidence.condition"),
  ];
  const ocr = useDeliveryNoteReader({
    read: ocrEquipmentDeliveryNote,
    onRead: (result, typed) => {
      setOcrProof(result.proof ?? "");
      const suggestions = result.suggestions as Record<string, string | undefined>;
      // A DO number typed while the read ran is the worker's (hotfix 10-08).
      if (suggestions.delivery_note_no && !typed.has("deliveryNote")) setDeliveryNote(suggestions.delivery_note_no);
    },
    onReset: () => setOcrProof(""),
  });
  // A docket or a supplier card - only the supplier's card names a supplier
  // for a machine; it needs the network, and a failed scan leaves it blank.
  const scan = useMutation({
    mutationFn: (token: string) => scanSupplierQr(token),
    onMutate: () => setError(""),
    onSuccess: (row) =>
      setSupplier({ id: row.id, name: row.name, completed_return_count: row.completed_return_count }),
    // The scan's own reason, not only the envelope's sentence: for a refused
    // token that is "check the highlighted fields", and no field is marked.
    onError: (reason) =>
      setError(
        reason instanceof ApiError
          ? Object.values(reason.errors).filter(Boolean).join(" ") || reason.message
          : t("equipment.scanFailed"),
      ),
  });
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      return submitEquipmentMovementOfflineAware(user.id, {
        // One client_event_id for the job, kept across every retry of it.
        entry: true,
        project,
        equipment: machine?.id ?? "",
        equipment_name: machine ? undefined : newName.trim(),
        registration_no: machine ? undefined : newPlate.trim().toUpperCase() || undefined,
        supplier: supplier?.id,
        direction: "ENTRY",
        operator_name: user.full_name,
        delivery_note_no: deliveryNote.trim(),
        vehicle_plate: machine?.registration_no || undefined,
        notes: notes.trim(),
        ocr_confirmed: Boolean(deliveryNotePhoto || deliveryNote.trim()),
        ocr_proof: deliveryNotePhoto && ocrProof ? ocrProof : undefined,
        original_occurred_at: new Date().toISOString(),
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        latitude: location?.latitude,
        longitude: location?.longitude,
        accuracy_m: location?.accuracy,
        photos: submissionPhotos,
        delivery_note_photo: deliveryNotePhoto,
        receiver_signature: receiverSignature,
        supplier_signature: supplierSignature,
      });
    },
    onMutate: () => {
      setError("");
      setFieldErrors({});
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
    onError: (reason) => {
      if (reason instanceof ApiError) {
        setFieldErrors(reason.errors);
        setError(
          entryRefusalText(reason.errors, {
            inline: entryInlineFields(Boolean(machine)),
            labels: {
              equipment: machine ? machineLabeller([machine])(machine) : t("equipment.newMachineName"),
              project: t("field.project"),
              registration_no: t("field.plateNo"),
              vehicle_plate: t("field.plateNo"),
              notes: t("field.notes"),
            },
          }) ||
            reason.message ||
            t("equipment.submissionError"),
        );
        return;
      }
      setFieldErrors({});
      setError(t("state.loadError"));
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {machine
              ? t("equipment.entryTitle", { name: machineLabeller([machine])(machine) })
              : t("equipment.newMachineEntry")}
          </DialogTitle>
          <DialogDescription>{t("equipment.entryHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {!machine && (
            <FieldWrapper
              label={t("equipment.newMachineName")}
              required="quiet"
              hint={t("equipment.newMachineHelp")}
              error={fieldErrors.equipment}
              className="sm:col-span-2"
            >
              {/* From the company's 「设备名称」, or a new one (JB96, 客户 11-03
                  第 2 点); the number is given when it is saved. */}
              <EquipmentNameSelect
                project={project || undefined}
                value={newName}
                canAdd={can("equipment.capture") || can("equipment.manage")}
                onChange={setNewName}
                triggerClassName="h-12 w-full"
              />
            </FieldWrapper>
          )}
          {!machine && (
            <FieldWrapper
              label={t("field.plateNo")}
              hint={t("equipment.newMachinePlateHelp")}
              className="sm:col-span-2"
            >
              <Input
                aria-label={t("field.plateNo")}
                value={newPlate}
                onChange={(e) => setNewPlate(e.target.value.toUpperCase())}
              />
            </FieldWrapper>
          )}
          <FieldWrapper
            label={t("field.photos")}
            required="quiet"
            hint={t("equipment.photosHint")}
            error={fieldErrors.photos}
            className="sm:col-span-2"
          >
            {isFieldStaff ? (
              <>
                <FieldEvidenceGrid
                  labels={evidenceLabels}
                  files={fieldEvidence}
                  progressLabel={t("evidenceProgress", {
                    current: fieldPhotos.length,
                    required: FIELD_EVIDENCE_PHOTO_COUNT,
                  })}
                  onChange={setFieldEvidence}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("equipment.photoMinimum", { min: EQUIPMENT_PHOTO_MIN })}
                </p>
              </>
            ) : (
              <FieldCamera
                label={t("field.photos")}
                fileCount={photos.length}
                onCapture={(file) => setPhotos((items) => [...items, file])}
                onClear={() => setPhotos([])}
              />
            )}
          </FieldWrapper>
          <FieldWrapper label={t("equipment.deliveryNotePhoto")} className="sm:col-span-2">
            <FieldCamera
              label={
                deliveryNotePhoto
                  ? t("equipment.deliveryNoteReady")
                  : t("equipment.takeDeliveryNote")
              }
              file={deliveryNotePhoto}
              fileCount={deliveryNotePhoto ? 1 : 0}
              onCapture={(image) => {
                setDeliveryNotePhoto(image);
                ocr.inspect(project, image);
              }}
              onClear={() => {
                setDeliveryNotePhoto(undefined);
                ocr.cancel();
              }}
            />
            <DeliveryNoteReadStatus reader={ocr} className="mt-2" />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.deliveryNoteNo")}
            required="quiet"
            hint={t("equipment.deliveryNoteHint")}
            error={fieldErrors.delivery_note_no}
          >
            <Input
              aria-label={t("field.deliveryNoteNo")}
              value={deliveryNote}
              onChange={(e) => {
                ocr.noteTyped("deliveryNote");
                setDeliveryNote(e.target.value);
              }}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.supplier")} error={fieldErrors.supplier}>
            {supplier ? (
              <div className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{supplier.name}</span>
                {/* 「有退场资料」 (2026-10 C10), as wherever a supplier is chosen. */}
                <SupplierReturnBadge supplier={supplier} />
                <Button size="sm" variant="ghost" onClick={() => setSupplier(null)}>
                  {t("action.remove")}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full"
                disabled={scan.isPending}
                onClick={() => setScannerOpen(true)}
              >
                {scan.isPending ? <Loader2 className="animate-spin" /> : <ScanLine />}
                {t("equipment.scanSupplier")}
              </Button>
            )}
          </FieldWrapper>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <div>
              <FieldSignaturePad
                label={t("equipment.siteSignature")}
                clearLabel={field("action.clearSignature")}
                required="quiet"
                hint={t("equipment.signatureHint")}
                value={receiverSignature}
                onChange={setReceiverSignature}
              />
              {fieldErrors.receiver_signature && (
                <p className="mt-1 text-xs font-medium text-destructive">{fieldErrors.receiver_signature}</p>
              )}
            </div>
            <div>
              <FieldSignaturePad
                label={t("equipment.supplierSignature")}
                clearLabel={field("action.clearSignature")}
                required="quiet"
                hint={t("equipment.signatureHint")}
                value={supplierSignature}
                onChange={setSupplierSignature}
              />
              {fieldErrors.supplier_signature && (
                <p className="mt-1 text-xs font-medium text-destructive">{fieldErrors.supplier_signature}</p>
              )}
            </div>
          </div>
          <LocationField
            className="sm:col-span-2"
            label={t("field.location")}
            readyLabel={t("action.locationReady")}
            value={location}
            onChange={setLocation}
            required="quiet"
            allowMissing
            hint={t("equipment.locationHint")}
            error={fieldErrors.latitude || fieldErrors.longitude || fieldErrors.accuracy_m}
          />
          <FieldWrapper label={t("field.notes")} className="sm:col-span-2">
            <Textarea
              aria-label={t("field.notes")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FieldWrapper>
        </div>
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [machine || newName.trim(), t("equipment.newMachineName")],
              [
                isFieldStaff
                  ? hasRequiredFieldEvidence(fieldEvidence)
                  : submissionPhotos.length + (deliveryNotePhoto ? 1 : 0) >= EQUIPMENT_PHOTO_MIN,
                t("field.photos"),
              ],
              [deliveryNote.trim(), t("field.deliveryNoteNo")],
              [receiverSignature, t("equipment.siteSignature")],
              [supplierSignature, t("equipment.supplierSignature")],
              [location, t("field.location")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Camera />}
            {t("equipment.entrySubmit")}
          </Button>
        </DialogFooter>
        <SupplierQrScanner
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          onDetected={(token) => {
            setScannerOpen(false);
            scan.mutate(token);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * 「直接交接」 of an entry applied for before the one-step flow (B13, then X2):
 * at least four photographs, no ceiling (B14), and both signatures - the site
 * person and the supplier or driver. It then waits for the office's
 * acceptance like any entry recorded on site. One movement is one machine
 * (F3): no quantity or unit is asked. Opened from the office's detail of the
 * old application. An old exit application goes the I13 way instead - Return
 * Note, approval, the actual exit on the phone.
 */
export function MovementDialog({
  row,
  movement,
  fieldTaskId,
  onClose,
  onSaved,
}: {
  row: SiteEquipment;
  /** The open application this handover completes. */
  movement: EquipmentMovement;
  fieldTaskId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const field = useTranslations("fieldStaffPwa");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const direction = movement.direction;
  const [receiverSignature, setReceiverSignature] = useDraftState<File | undefined>(`receiverSignature:${row.id}`);
  const [supplierSignature, setSupplierSignature] = useDraftState<File | undefined>(`supplierSignature:${row.id}`);
  // F-282. Keys carry `row.id` because this dialog opens per equipment row
  // while the draft store is scoped per *task*: without the suffix, typing
  // against excavator A and then opening excavator B would show A's figures
  // under B's name, which is a wrong record rather than a recovered one.
  const [operator, setOperator] = useDraftState(`operator:${row.id}`, "");
  const [vehicle, setVehicle] = useDraftState(`vehicle:${row.id}`, "");
  const [deliveryNote, setDeliveryNote] = useDraftState(`deliveryNote:${row.id}`, "");
  const [notes, setNotes] = useDraftState(`notes:${row.id}`, "");
  const [photos, setPhotos] = useDraftState<File[]>(`photos:${row.id}`, []);
  const [fieldEvidence, setFieldEvidence] = useDraftState(`fieldEvidence:${row.id}`, createEmptyFieldEvidence);
  const [deliveryNotePhoto, setDeliveryNotePhoto] = useDraftState<File | undefined>(`deliveryNotePhoto:${row.id}`);
  // The signed read of that photo, sent with the handover so the server
  // does not read it again inside the upload (A9). Kept with the draft: the
  // photo is, and a reopened draft should not lose the read that goes with it.
  const [ocrProof, setOcrProof] = useDraftState(`ocrProof:${row.id}`, "");
  const clearDraft = useClearDraft();
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [location, setLocation] = useState<LocationValue | null>(null);
  const fieldPhotos = completedFieldEvidence(fieldEvidence);
  const submissionPhotos = isFieldStaff ? fieldPhotos : photos;
  const equipmentEvidenceLabels = [
    t("equipmentEvidence.overview"),
    t("equipmentEvidence.identity"),
    t("equipmentEvidence.transport"),
    t("equipmentEvidence.condition"),
  ];
  // Read the moment the delivery order is photographed, exactly as 材料进场
  // does (useDeliveryNoteReader) - no 【读取】 button.
  const ocr = useDeliveryNoteReader({
    read: ocrEquipmentDeliveryNote,
    onRead: (result, typed) => {
      setOcrProof(result.proof ?? "");
      const suggestions = result.suggestions as Record<string, string | undefined>;
      // What was typed while the read ran is the worker's (hotfix 10-08).
      if (suggestions.delivery_note_no && !typed.has("deliveryNote")) setDeliveryNote(suggestions.delivery_note_no);
      if (suggestions.vehicle_plate && !typed.has("vehicle")) setVehicle(suggestions.vehicle_plate);
    },
    // A new or removed photo: the old read no longer describes it.
    onReset: () => setOcrProof(""),
  });
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      return submitEquipmentMovementOfflineAware(user.id, {
        project: row.project,
        equipment: row.id,
        direction,
        operator_name: isFieldStaff ? user.full_name : operator.trim(),
        vehicle_plate: vehicle.trim(),
        delivery_note_no: deliveryNote.trim(),
        notes: notes.trim(),
        ocr_confirmed: Boolean(deliveryNotePhoto || deliveryNote.trim()),
        ocr_proof: deliveryNotePhoto && ocrProof ? ocrProof : undefined,
        original_occurred_at: new Date().toISOString(),
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        movement: movement.id,
        latitude: location?.latitude,
        longitude: location?.longitude,
        accuracy_m: location?.accuracy,
        photos: submissionPhotos,
        delivery_note_photo: deliveryNotePhoto,
        receiver_signature: receiverSignature,
        supplier_signature: supplierSignature,
      });
    },
    onMutate: () => {
      setError("");
      setFieldErrors({});
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
    onError: (reason) => {
      if (reason instanceof ApiError) {
        setFieldErrors(reason.errors);
        const inlineFields = new Set([
          "operator_name",
          "photos",
          "latitude",
          "longitude",
          "accuracy_m",
        ]);
        const hiddenDetails = Object.entries(reason.errors)
          .filter(([field, message]) => !inlineFields.has(field) && message)
          .map(([, message]) => message)
          .join(" ");
        setError(
          hiddenDetails ||
            reason.message ||
            t("equipment.submissionError"),
        );
        return;
      }
      setFieldErrors({});
      setError(t("state.loadError"));
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t(
              direction === "ENTRY"
                ? "equipment.entryTitle"
                : "equipment.exitTitle",
              { name: row.name },
            )}
          </DialogTitle>
          <DialogDescription>{t("equipment.handoverHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {!isFieldStaff ? (
            <FieldWrapper
              label={t("field.operator")}
              required
              error={fieldErrors.operator_name}
            >
              <Input
                value={operator}
                onChange={(e) => setOperator(e.target.value)}
              />
            </FieldWrapper>
          ) : null}
          <FieldWrapper label={t("field.vehiclePlate")}>
            <Input
              value={vehicle}
              onChange={(e) => {
                ocr.noteTyped("vehicle");
                setVehicle(e.target.value.toUpperCase());
              }}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.deliveryNote")}>
            <Input
              value={deliveryNote}
              onChange={(e) => {
                ocr.noteTyped("deliveryNote");
                setDeliveryNote(e.target.value);
              }}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("equipment.deliveryNotePhoto")} required
            className="sm:col-span-2"
          >
            <FieldCamera
              label={
                deliveryNotePhoto
                  ? t("equipment.deliveryNoteReady")
                  : t("equipment.takeDeliveryNote")
              }
              file={deliveryNotePhoto}
              fileCount={deliveryNotePhoto ? 1 : 0}
              onCapture={(image) => {
                setDeliveryNotePhoto(image);
                ocr.inspect(row.project, image);
              }}
              onClear={() => {
                setDeliveryNotePhoto(undefined);
                ocr.cancel();
              }}
            />
            <DeliveryNoteReadStatus reader={ocr} className="mt-2" />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.photos")}
            required
            error={fieldErrors.photos}
            className="sm:col-span-2"
          >
            {isFieldStaff ? (
              <>
                <FieldEvidenceGrid
                  labels={equipmentEvidenceLabels}
                  files={fieldEvidence}
                  progressLabel={t("evidenceProgress", {
                    current: fieldPhotos.length,
                    required: FIELD_EVIDENCE_PHOTO_COUNT,
                  })}
                  onChange={setFieldEvidence}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("equipment.photoMinimum", { min: EQUIPMENT_PHOTO_MIN })}
                </p>
              </>
            ) : (
              <FieldCamera
                label={t("field.photos")}
                fileCount={photos.length}
                onCapture={(file) => setPhotos((items) => [...items, file])}
                onClear={() => setPhotos([])}
              />
            )}
          </FieldWrapper>
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            <FieldSignaturePad
              label={t("equipment.siteSignature")}
              clearLabel={field("action.clearSignature")}
              required
              value={receiverSignature}
              onChange={setReceiverSignature}
            />
            <FieldSignaturePad
              label={t("equipment.supplierSignature")}
              clearLabel={field("action.clearSignature")}
              required
              value={supplierSignature}
              onChange={setSupplierSignature}
            />
          </div>
          <LocationField
            className="sm:col-span-2"
            label={t("field.location")}
            readyLabel={t("action.locationReady")}
            value={location}
            onChange={setLocation}
            required
            allowMissing
            error={fieldErrors.latitude || fieldErrors.longitude || fieldErrors.accuracy_m}
          />
          <FieldWrapper label={t("field.notes")} className="sm:col-span-2">
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </FieldWrapper>
        </div>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [isFieldStaff || operator, t("field.operator")],
              [
                // The office counts four too now (L6), the delivery-order
                // photo included, the way the server counts.
                isFieldStaff
                  ? hasRequiredFieldEvidence(fieldEvidence)
                  : submissionPhotos.length + (deliveryNotePhoto ? 1 : 0) >= EQUIPMENT_PHOTO_MIN,
                t("field.photos"),
              ],
              [receiverSignature, t("equipment.siteSignature")],
              [supplierSignature, t("equipment.supplierSignature")],
              [location, t("field.location")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Camera />
            {t("equipment.handoverSubmit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 记录进度 on the phone (J40, 2026-10-22): the 工程进度 entry opens the form
 * itself - photographs and a note, nothing else. The page of 数字卡, 施工分类
 * tags and big photo cards that used to sit here is gone: 「手机不是后台」.
 * Looking records up, filing them under a 施工分类 and the figures all live on
 * the desktop (office-module-lists).
 */
/**
 * 记录进度 on the phone (J40, 2026-10-22): the 工程进度 entry opens the form
 * itself - photographs and a note, nothing else. The page of 数字卡, 施工分类
 * tags and big photo cards that used to sit here is gone: 「手机不是后台」.
 * Looking records up, filing them under a 施工分类 and the figures all live on
 * the desktop (office-module-lists).
 */
export function SiteProgressWorkspace({ initialProject = "", fieldTaskId, onRecordSaved, onClose }: { initialProject?: string; fieldTaskId?: string; onRecordSaved?: () => void; onClose?: () => void } = {}) {
  const qc = useQueryClient();
  return (
    <ProgressDialog
      project={initialProject}
      fieldTaskId={fieldTaskId}
      onClose={() => (onClose ?? onRecordSaved)?.()}
      onSaved={() => {
        void qc.invalidateQueries({ queryKey: ["site-progress"] });
        void qc.invalidateQueries({ queryKey: ["site-progress-summary"] });
        onRecordSaved?.();
      }}
    />
  );
}

export function PhaseDialog({
  project: initialProject,
  phase,
  onClose,
  onSaved,
}: {
  project: string;
  /** Present when correcting one that already exists. */
  phase?: ConstructionPhase;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const t429 = useTranslations("jb429");
  const [project, setProject] = useState(phase?.project ?? initialProject);
  const [code, setCode] = useState(phase?.code ?? "");
  const [name, setName] = useState(phase?.name ?? "");
  const [description, setDescription] = useState(phase?.description ?? "");
  const [isActive, setIsActive] = useState(phase?.is_active ?? true);
  // The weight this phase carries against the project's other phases (D-127).
  // Prefilled with the server's default of 1, so a phase nobody weighs counts
  // the same as every other; left blank it is simply not sent, and the server
  // keeps the value it has.
  const [plannedWeight, setPlannedWeight] = useState(phase?.planned_weight ?? "1");
  const weight = plannedWeight.trim().replace(",", ".") || undefined;
  const save = useMutation({
    mutationFn: () =>
      phase
        ? updateConstructionPhase(phase.id, {
            code,
            name,
            description,
            // JB429: 「Rainy Weather」 has no weight to change.
            planned_weight: phase.is_rain ? undefined : weight,
            is_active: isActive,
          })
        : createConstructionPhase({ project, name, description, planned_weight: weight }),
    onSuccess: onSaved,
  });
  // Removing a phase made by mistake (p23): armed by a switch, no confirm
  // dialog (spec rule 8). One a progress record points at is refused by the
  // server, which names the records; that sentence stays beside the switch.
  const [removeArmed, setRemoveArmed] = useState(false);
  const [removeRefusal, setRemoveRefusal] = useState("");
  const removal = useMutation({
    mutationFn: () => deleteConstructionPhase(phase!.id),
    onSuccess: onSaved,
    onError: (error) =>
      setRemoveRefusal(error instanceof ApiError ? error.message : t("progress.phaseRemove.failed")),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("progress.phaseTitle")}</DialogTitle>
          <DialogDescription>{t("progress.phaseHelp")}</DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("field.project")} required>
          <ProjectPicker
            value={project}
            onValueChange={setProject}
            placeholder={t("field.selectProject")}
          />
        </FieldWrapper>
        {/* A new 施工分类 gets its code from the server (H14, HD3); an
            existing one keeps the field to correct it. */}
        {phase && (
          <FieldWrapper label={t("field.code")} required>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </FieldWrapper>
        )}
        <FieldWrapper label={t("field.name")} required>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </FieldWrapper>
        <FieldWrapper label={t("field.description")}>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FieldWrapper>
        {/* JB429 (客户 12-17 事项 2 「雨天记录不得参与施工分类权重」). */}
        {phase?.is_rain ? (
          <p className="text-sm text-muted-foreground" data-slot="rain-phase">{t429("rainPhase")}</p>
        ) : (
          <FieldWrapper label={t("progress.plannedWeight")} hint={t("progress.plannedWeightHelp")}>
            <Input
              type="number"
              inputMode="decimal"
              min="0"
              max="9999.999"
              step="0.001"
              value={plannedWeight}
              onChange={(e) => setPlannedWeight(e.target.value)}
            />
          </FieldWrapper>
        )}
        {phase && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            {t("progress.phaseActive")}
          </label>
        )}
        {phase && (
          <div className="space-y-3 rounded-xl border border-tone-rose/25 bg-tone-rose/6 p-3">
            <label className="flex items-start gap-3">
              <Switch
                checked={removeArmed}
                onCheckedChange={(next) => {
                  setRemoveArmed(next);
                  setRemoveRefusal("");
                }}
                aria-label={t("progress.phaseRemove.switch")}
              />
              <span>
                <span className="block text-sm font-medium">
                  {t("progress.phaseRemove.switch")}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {t("progress.phaseRemove.hint")}
                </span>
              </span>
            </label>
            {removeArmed && (
              <Button
                variant="destructive"
                className="w-full"
                disabled={removal.isPending || save.isPending}
                onClick={() => removal.mutate()}
              >
                {removal.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                {t("progress.phaseRemove.confirm")}
              </Button>
            )}
            {removeRefusal && (
              <p role="alert" className="text-sm text-destructive">
                {removeRefusal}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [project, t("field.project")],
              [!phase || code, t("field.code")],
              [name, t("field.name")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProgressDialog({
  project: initialProject,
  fieldTaskId,
  onClose,
  onSaved,
}: {
  project: string;
  fieldTaskId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  // The phase list follows the project chosen here rather than the list filter,
  // so opening this from "all projects" still works: pick a project, and its
  // phases load. A project with no phases yet says so instead of offering an
  // empty select the submit button would silently refuse.
  const t = useTranslations("contractorOps");
  const { user, can } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  // J40: the phone records photographs and a note only - no 施工分类, no
  // percentage. The office sets both afterwards on the desktop.
  const phoneForm = isFieldStaff;
  // F-282
  const [project, setProject] = useDraftState("project", initialProject);
  const [phase, setPhase] = useDraftState("phase", "");
  // No category (2026-10 B1, X5): a draft saved with one before simply
  // leaves it unread.
  const [percent, setPercent] = useDraftState("percent", "");
  const [description, setDescription] = useDraftState("description", "");
  const [photos, setPhotos] = useDraftState<File[]>("photos", []);
  const [fieldEvidence, setFieldEvidence] = useDraftState("fieldEvidence", createEmptyFieldEvidence);
  const clearDraft = useClearDraft();
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [error, setError] = useState("");
  const fieldPhotos = completedFieldEvidence(fieldEvidence);
  const submissionPhotos = isFieldStaff ? fieldPhotos : photos;
  const progressEvidenceLabels = [
    t("progressEvidence.overview"),
    t("progressEvidence.activity"),
    t("progressEvidence.detail"),
    t("progressEvidence.reference"),
  ];
  const phases = useQuery({
    queryKey: ["construction-phases", project],
    queryFn: () => getConstructionPhases({ project, page_size: 200 }),
    enabled: !!project && !phoneForm,
  });
  const options = phases.data?.results ?? [];
  // 「＋新增施工分类」 in the dropdown itself (H14, HD3); the desktop only.
  const [addingPhase, setAddingPhase] = useState(false);
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      return submitSiteProgressOfflineAware(user.id, {
        project,
        ...(phoneForm ? {} : { phase, percent_complete: percent }),
        description,
        captured_at: new Date().toISOString(),
        latitude: location?.latitude,
        longitude: location?.longitude,
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        photos: submissionPhotos,
      });
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
    onError: (reason) =>
      setError(
        reason instanceof ApiError ? reason.message : t("progress.saveError"),
      ),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("progress.recordTitle")}</DialogTitle>
          <DialogDescription>
            {phoneForm ? t("progress.recordHelpPhone") : t("progress.recordHelp")}
          </DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("field.project")} required>
          <ProjectPicker
            value={project}
            onValueChange={(next) => {
              setProject(next);
              setPhase("");
            }}
            placeholder={t("field.selectProject")}
          />
        </FieldWrapper>
        {!phoneForm && (
        <FieldWrapper
          label={t("field.phase")}
          required
          error={
            !!project && !phases.isLoading && !phases.isError && !options.length
              ? t("progress.noPhasesHelp")
              : undefined
          }
        >
          <Select
            value={phase || undefined}
            onValueChange={(value) =>
              value === NEW_PHASE_OPTION ? setAddingPhase(true) : setPhase(value)
            }
            // Open with no categories too: 「＋新增施工分类」 is in it.
            disabled={!project || phases.isLoading}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t("field.selectPhase")} />
            </SelectTrigger>
            <SelectContent>
              {options.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.code} - {item.name}
                </SelectItem>
              ))}
              {can("progress.manage") && (
                <SelectItem value={NEW_PHASE_OPTION} className="font-medium text-primary">
                  {t("progress.newPhase.add")}
                </SelectItem>
              )}
            </SelectContent>
          </Select>
          <QueryFailedNote query={phases} what={t("what.phases")} />
        </FieldWrapper>
        )}
        {/* Optional, no star (H5/H11, HD2): 「百分比可以保留，但是不一定要填」. */}
        {!phoneForm && (
        <FieldWrapper label={t("field.percentComplete")}>
          <Input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </FieldWrapper>
        )}
        <FieldWrapper label={t("field.photos")} required>
          {isFieldStaff ? (
            // The four subjects are suggestions now (HD2, as Q19): one
            // photograph in any slot is enough.
            <FieldEvidenceGrid
              labels={progressEvidenceLabels}
              files={fieldEvidence}
              progressLabel={t("progressEvidenceSuggested", {
                current: fieldPhotos.length,
              })}
              onChange={setFieldEvidence}
            />
          ) : (
            <FieldCamera
              label={t("field.photos")}
              fileCount={photos.length}
              onCapture={(file) => setPhotos((items) => [...items, file])}
              onClear={() => setPhotos([])}
            />
          )}
        </FieldWrapper>
        <LocationField
          label={t("field.location")}
          readyLabel={t("action.locationReady")}
          value={location}
          onChange={setLocation}
          required
          allowMissing
        />
        {/* 备注, the client's word for it (H14, HD2). */}
        <FieldWrapper label={t("progress.note")}>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FieldWrapper>
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {addingPhase && !phoneForm && (
          <NewPhaseDialog
            project={project}
            onClose={() => setAddingPhase(false)}
            onCreated={(created) => {
              setAddingPhase(false);
              setPhase(created.id);
            }}
          />
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [project, t("field.project")],
              [phoneForm || phase, t("field.phase")],
              // One photograph, on the phone too (HD2); no percentage needed.
              [submissionPhotos.length >= 1, t("field.photos")],
              [location, t("field.location")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Camera />
            {t("action.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MaterialOutgoingWorkspace({ initialProject = "", fieldTaskId, onRecordSaved }: { initialProject?: string; fieldTaskId?: string; onRecordSaved?: () => void } = {}) {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const tRoot = useTranslations();
  const { can } = useAuth();
  const qc = useQueryClient();
  const [project, setProject] = useState(initialProject);
  const unitName = useUnitName();
  // JB324: the PDF prints the screen's words, never a code.
  const unitValues = useUnitExportValues();
  // Kept in the draft, so tapping this 挂号 again reopens the form it was in
  // (D-259). Outside a draft (the office) this is ordinary state.
  const [creating, setCreating] = useDraftState("open:creating", Boolean(fieldTaskId));
  // 「材料领用」 (JB168): the second of the two choices.
  const [creatingIssue, setCreatingIssue] = useDraftState("open:creatingIssue", false);
  // The 领用编号 said once the application has uploaded (客户 11-11).
  const [justFiled, setJustFiled] = useState<MaterialOutgoing | null>(null);
  const rows = useQuery({
    queryKey: ["material-outgoing", project],
    queryFn: () =>
      getMaterialOutgoing({ project: project || undefined, page_size: 200 }),
  });
  const review = useMutation({
    mutationFn: ({
      id,
      status,
      note,
    }: {
      id: string;
      status: MaterialOutgoing["status"];
      note?: string;
    }) => reviewMaterialOutgoing(id, status, note),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["material-outgoing"] }),
  });
  /*
   * Rejecting opens a dialog; approving and releasing do not (T-297, D-211).
   *
   * The reason used to be collected with `window.prompt`. Three things were
   * wrong with that and only the first is cosmetic: it is not translatable, so
   * a Malay-speaking clerk was asked in English; it cannot be styled or marked
   * required, so the one field the customer insisted on looked optional; and
   * some browsers suppress it outright on a page that has not been interacted
   * with, in which case the reject silently did nothing.
   *
   * 「驳回 → 该次申请结束」 (D-211), so the reason is the last thing anybody
   * will ever be told about why - it is worth a real form.
   */
  const [rejecting, setRejecting] = useState<MaterialOutgoing | null>(null);
  // The site's return after approval, and the office's detail view (D-211,
  // T-358). One state each rather than a mode flag: they are different
  // people's steps and never open together.
  const [returning, setReturning] = useState<MaterialOutgoing | null>(null);
  const [viewing, setViewing] = useState<MaterialOutgoing | null>(null);
  // The 「已批准」 notice links `/field-staff?...&outgoing=<id>` (audit #15):
  // that return opens at the step it is at - the exit, for the site, while it
  // waits for the lorry; otherwise its detail. Closing takes the id back out
  // of the address, so the same notice pressed again opens it again.
  const [linkedId, setLinkedId] = useUrlSelection("outgoing");
  const linked = useQuery({
    queryKey: ["material-outgoing", "detail", linkedId],
    queryFn: () => getMaterialOutgoingRecord(linkedId as string),
    enabled: Boolean(linkedId),
  });
  const linkedRow = linkedId && linked.data?.id === linkedId ? linked.data : null;
  const linkedExit =
    linkedRow?.status === "APPROVED" && can("material_outgoing.submit") ? linkedRow : null;
  const runExport = (format: "xlsx" | "pdf") =>
    exportMaterialOutgoing({
      format,
      title: t("outgoing.title"),
      emptyLabel: t("state.empty"),
      query: { project: project || undefined },
      columns: [
        { key: "reference_no", label: t("outgoing.referenceNo") },
        { key: "material_name", label: t("field.material") },
        { key: "quantity", label: t("field.quantity") },
        { key: "unit", label: t("field.unit"), values: unitValues },
        { key: "destination", label: t("field.destination") },
        // DO and plate head every record that has them (2026-10 C12).
        { key: "delivery_note_no", label: t("field.deliveryNote") },
        { key: "vehicle_plate", label: t("field.vehiclePlate") },
        {
          key: "status",
          label: t("field.status"),
          values: Object.fromEntries(
            (["PENDING", "PENDING_HQ", "APPROVED", "REJECTED", "RELEASED", "PROCESSED", "COMPLETED"] as const).map(
              (state) => [state, outgoingStatusText(state, t, tHq)],
            ),
          ),
        },
        { key: "submitted_by_name", label: t("outgoing.submittedBy") },
        { key: "captured_at", label: t("outgoing.capturedAt") },
      ],
      // Totals at the foot of the PDF per material + specification + unit
      // (JB232, 客户 11-20 事项 4) - never added across materials or specs.
      summary: materialUnitSummary(tRoot, t("field.unit")),
    });
  const reviewRow = (
    row: MaterialOutgoing,
    status: MaterialOutgoing["status"],
  ) => {
    if (status === "REJECTED") {
      setRejecting(row);
      return;
    }
    review.mutate({ id: row.id, status, note: "" });
  };
  return (
    <div className="space-y-4">
      <ListHeader
        title={t("outgoing.title")}
        subtitle={t("outgoing.subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            {can("report.export") && (
              <ExportButton
                onExport={runExport}
                disabled={!rows.data?.count}
              />
            )}
          </div>
        }
      />
      {/* 「提供「材料出场」及「材料领用」两个操作选项」 (JB168): two big choices first. */}
      {can("material_outgoing.submit") ? (
        <OutgoingKindChooser onReturn={() => setCreating(true)} onIssue={() => setCreatingIssue(true)} />
      ) : null}
      <FilterBar className="empty:hidden">
        <ProjectFilter value={project} onChange={setProject} />
      </FilterBar>
      {linkedId && linked.isError ? (
        <LoadFailed what={t("what.outgoingRecord")} onRetry={() => void linked.refetch()} />
      ) : null}
      <WorkspaceState
        loading={rows.isLoading}
        error={rows.isError}
        empty={!rows.data?.count}
      />
      {!!rows.data?.count && (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.data.results.map((row) => (
            <article
              key={row.id}
              className="surface-panel cursor-pointer rounded-xl p-4"
              onClick={(event) => {
                if (clickOpensRow(event)) setViewing(row);
              }}
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <PackageOpen className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold">{row.reference_no}</h3>
                    <StatusBadge
                      label={isIssue(row) ? t(issueStatusKey(row.status)) : outgoingStatusText(row.status, t, tHq)}
                      tone={tone(row.status)}
                    />
                  </div>
                  {isIssue(row) ? (
                    // 材料领用 (JB168): the machine and who takes it, not a supplier.
                    <>
                      <p className="mt-1 text-sm font-medium">{t("issue.chooseIssue")}</p>
                      <p className="text-sm">
                        {(row.lines ?? [])
                          .map((line) => `${line.material_name} ${line.issued_quantity ?? line.quantity} ${unitName(line.unit)}`)
                          .join("; ") || row.material_name}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t("issue.equipmentNo")}: {row.equipment_no || "—"}
                        {" · "}
                        {t("issue.recipientShort")}: {row.recipient_name || "—"}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1 text-sm">
                        {row.material_name} · {row.quantity} {unitName(row.unit, row.unit_label)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t("outgoing.executor")}: {row.executor_name}
                      </p>
                      {/* Who it goes back to (2026-10 C7), not the destination
                          text; since C9 a return may name no supplier: 「—」. */}
                      <p className="mt-2 text-sm text-muted-foreground">
                        {t("field.supplier")}: {row.supplier_name || "—"}
                      </p>
                    </>
                  )}
                </div>
              </div>
              {/* Record Communication on the card itself (T-360, D-211). 「后台沟通」
                  is a step of this flow - 申请 → 后台沟通 → 批准／驳回 - so it has to
                  be where the application is, not in the archive queue. */}
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setViewing(row)}
                >
                  <Eye />
                  {t("outgoing.viewDetail")}
                </Button>
                <RecordConversationButton
                  kind="MATERIAL_OUTGOING"
                  recordId={row.id}
                  reference={row.reference_no}
                />
              </div>
              <div className="mt-4 space-y-2 border-t pt-3 empty:hidden">
                <OutgoingActions
                  row={row}
                  pending={review.isPending}
                  onReview={(status) => reviewRow(row, status)}
                  onReturn={() => setReturning(row)}
                />
              </div>
            </article>
          ))}
        </div>
      )}
      {(returning ?? linkedExit) && (
        <ReturnProcessingDialog
          row={(returning ?? linkedExit) as MaterialOutgoing}
          onClose={() => {
            setReturning(null);
            setLinkedId(null);
          }}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["material-outgoing"] });
            void qc.invalidateQueries({ queryKey: ["my-submissions"] });
            setReturning(null);
            setLinkedId(null);
          }}
        />
      )}
      {(viewing ?? (linkedRow && !linkedExit ? linkedRow : null)) && (
        <OutgoingDetailDialog
          id={(viewing ?? linkedRow)!.id}
          onClose={() => {
            setViewing(null);
            setLinkedId(null);
          }}
          renderActions={(current) => (
            <OutgoingActions
              row={current}
              pending={review.isPending}
              onReview={(status) => reviewRow(current, status)}
              onReturn={() => setReturning(current)}
            />
          )}
        />
      )}
      {rejecting && (
        <RejectOutgoingDialog
          row={rejecting}
          pending={review.isPending}
          onClose={() => setRejecting(null)}
          onConfirm={(note) => {
            review.mutate({ id: rejecting.id, status: "REJECTED", note });
            setRejecting(null);
          }}
        />
      )}
      {creatingIssue && (
        <IssueDialog
          project={project}
          onClose={() => setCreatingIssue(false)}
          onSaved={({ eventId, queued }) => {
            void qc.invalidateQueries({ queryKey: ["material-outgoing"] });
            setCreatingIssue(false);
            if (!queued && eventId) {
              // The 领用编号 the system gave it, said at once.
              void getMaterialOutgoing({ client_event_id: eventId, kind: "ISSUE", page_size: 1 })
                .then((found) => setJustFiled(found.results[0] ?? null))
                .catch(() => undefined);
            }
          }}
        />
      )}
      {justFiled && <IssueSubmittedNote row={justFiled} onClose={() => setJustFiled(null)} />}
      {creating && (
        <OutgoingDialog
          project={project}
          fieldTaskId={fieldTaskId}
          onClose={() => setCreating(false)}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["material-outgoing"] });
            setCreating(false);
            onRecordSaved?.();
          }}
        />
      )}
    </div>
  );
}

/**
 * What can be done to one outgoing application, for whoever is looking.
 *
 * One component for the phone card and the office detail's right column
 * (C-020: 「那些按钮放在图 2 的圈起来的位置」), so the two can never offer
 * different steps for the same state.
 *
 * 2026-10 C9: the office fills the Return Note first - 【批准】 stays off,
 * saying why, until it is filled (the server refuses it too). The note's
 * dialog lives here, so every place that shows these buttons offers it.
 *
 * 2026-10-09: 实际退场（双方签名） is the phone's step only
 * (`lib/outgoing-exit`): the office console shows that the return waits for
 * the site, and the exit's photographs and signatures once they arrive.
 */
export function OutgoingActions({
  row,
  pending,
  onReview,
  onReturn,
}: {
  row: MaterialOutgoing;
  pending: boolean;
  onReview: (status: MaterialOutgoing["status"]) => void;
  /** Opens the exit form. Only the field app passes it. */
  onReturn?: () => void;
}) {
  const t = useTranslations("contractorOps");
  const tFlow = useTranslations("jb281");
  const tHq = useTranslations("jb369");
  const { can, user } = useAuth();
  // Lucas 11-26 「手机不应该出现审批才对」 + 事项 22 「后台负责人审核及批准」:
  // the Return Note, 批准 / 驳回 and 「确认正式退场」 are office steps - the
  // server refuses the signed ones on a phone (`sign_off_office_only`). A
  // phone shows where the record stands and its own step only (实际退场).
  const onPhone = Boolean(user?.is_field_staff);
  const pathname = usePathname();
  const qc = useQueryClient();
  const offersExit =
    Boolean(onReturn) &&
    offersOutgoingExit({ pathname, status: row.status, canSubmit: can("material_outgoing.submit") });
  const [noting, setNoting] = useState(false);
  // 材料领用 (JB168) is approved on the application: no Return Note.
  const issue = isIssue(row);
  const needsNote = !issue && !row.has_return_note;
  // 「未选择供应商不能确认归档」 (JB169, 客户 11-11): the office's 确认 waits for
  // the supplier, with 「补供应商」 and the reason beside it.
  const needsSupplier = !issue && returnNeedsSupplier(row);
  // JB281 (客户 11-26 事项 22): 「确认正式退场」 waits for the gate's photographs.
  const gateLocked = issue ? null : exitConfirmLockedReason(row, tFlow);
  const gateStep = row.return_steps?.find((step) => step.key === "gate");
  return (
    <>
      {onPhone && row.status === "PENDING" && (
        <p className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm" data-phone-waits-office>
          {tFlow("phoneWaitApproval")}
        </p>
      )}
      {/* 「待总部审批」 (JB371): the phone only waits; the project's office
          sees who sent it to head office and when. */}
      {onPhone && row.status === PENDING_HQ && (
        <p className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm" data-phone-waits-office>
          {tHq("phoneWaiting")}
        </p>
      )}
      {!onPhone && row.status === PENDING_HQ && !row.may_approve && <PendingHeadOfficeNote row={row} />}
      {!onPhone &&
        can("material_outgoing.approve") &&
        (row.status === "PENDING" || (row.status === PENDING_HQ && row.may_approve)) && (
        // The record panel's size, the destructive step last and drawn as
        // every other one (JB166, Lucas 11-11: 「这些按钮不consistent」).
        <div className="space-y-2">
          {row.status === PENDING_HQ && <PendingHeadOfficeNote row={row} />}
          <div className="flex flex-wrap items-center gap-2">
            {!issue && (
              <Button size="sm" variant={needsNote ? "default" : "outline"} onClick={() => setNoting(true)}>
                <FileText />
                {needsNote ? t("returnNote.fill") : t("returnNote.edit")}
              </Button>
            )}
            <Button
              size="sm"
              disabled={pending || needsNote}
              disabledReason={needsNote ? t("returnNote.needNoteFirst") : undefined}
              onClick={() => onReview("APPROVED")}
            >
              <Check />
              {t("action.approve")}
            </Button>
            {/* 事项24 「在批准按钮旁边加多一个提交总部审批按钮」 (JB371): the
                project's decider sends the same record to head office. */}
            {row.status === "PENDING" && !issue && row.may_submit_to_head_office && (
              <SubmitToHeadOfficeButton
                disabled={pending}
                onSubmit={async (note) => {
                  await submitMaterialOutgoingToHeadOffice(row.id, note);
                  await qc.invalidateQueries({ queryKey: ["material-outgoing"] });
                }}
              />
            )}
            {/* Return ends the application: a reason, no conversation first (C9). */}
            <Button size="sm" variant="outline-destructive" onClick={() => onReview("REJECTED")}>
              <RotateCcw />
              {t("outgoing.returnAction")}
            </Button>
          </div>
        </div>
      )}
      {/* 已批准 / 等待退场: the site records the exit with both signatures -
          on the phone; the office is told it waits for the site. */}
      {row.status === "APPROVED" &&
        (offersExit ? (
          <Button className="h-12 w-full text-base" onClick={onReturn}>
            <Camera />
            {issue ? t("issue.handover") : t("outgoing.returnProcessing")}
          </Button>
        ) : (
          <p className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm">
            {issue ? t("issue.waitingForSite") : t("outgoing.waitingForSite")}
          </p>
        ))}
      {/* 待后台确认: the office confirms what left, which closes it. */}
      {row.status === "PROCESSED" &&
        (!onPhone && can("material_outgoing.approve") ? (
          <div className="space-y-2">
            {needsSupplier && <ReturnSupplierNeeded row={row} />}
            {gateLocked && (
              <p role="status" className="rounded-md bg-warning/10 px-2 py-1.5 text-sm font-medium text-warning" data-exit-confirm-locked>
                {gateLocked}
              </p>
            )}
            {/* JB281 step 6: 「后台负责人核对门岗上传的资料」 - the three shots here. */}
            {!issue && !gateLocked && gateStep?.state === "done" && (gateStep.gate_photos?.length ?? 0) > 0 && (
              <div className="space-y-1" data-exit-confirm-gate-photos>
                <p className="text-xs text-muted-foreground">{tFlow("checkGatePhotos")}</p>
                <GateShotPhotos step={gateStep} />
              </div>
            )}
            <Button
              size="sm"
              disabled={pending || needsSupplier || Boolean(gateLocked)}
              disabledReason={needsSupplier ? t("outgoing.needSupplierFirst") : gateLocked ?? undefined}
              onClick={() => onReview("COMPLETED")}
            >
              <Check />
              {issue ? t("issue.finalConfirm") : t("outgoing.finalConfirm")}
            </Button>
          </div>
        ) : (
          <p className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm">
            {t("outgoing.waitingForOffice")}
          </p>
        ))}
      {noting && (
        <ReturnNoteDialog
          row={row}
          onClose={() => setNoting(false)}
          onSaved={() => {
            setNoting(false);
            void qc.invalidateQueries({ queryKey: ["material-outgoing"] });
          }}
        />
      )}
    </>
  );
}

/**
 * Apply to send material back to its supplier (2026-10 C9).
 *
 * As little as the phone can ask (「手机端越简单越好」): the material - a
 * category, whose unit comes with it (A4) - how much, the lorry's plate,
 * why, and the photographs. The supplier is optional, chosen or scanned; no
 * original delivery is asked for any more (X20, the 「原进场记录」 the
 * customer circled in 图 4). The office fills the Return Note and approves;
 * both sides sign when the material actually leaves (`ReturnProcessingDialog`).
 */
export function OutgoingDialog({
  project: initialProject,
  fieldTaskId,
  onClose,
  onSaved,
}: {
  project: string;
  fieldTaskId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  // F-282
  const [project, setProject] = useDraftState("project", initialProject);
  const [form, setForm] = useDraftState("form", {
    category: "",
    // The specification (I19, ID46); its unit is the unit. 「其他」 is typed.
    spec_category: "",
    material_specification: "",
    material_name: "",
    unit: "",
    supplier: "",
    quantity: "",
    executor_name: "",
    vehicle_plate: "",
    reason: "",
    // Whose make (2026-10 D1): the category's one designated maker, if any.
    manufacturer: "",
  });
  const [scannedSupplier, setScannedSupplier] = useState("");
  const [photos, setPhotos] = useDraftState("photos", createEmptyFieldEvidence);
  // JB279 (客户 11-26 事项 20): the MR / 其他申请 this return belongs to.
  const tLink = useTranslations("jb279.link");
  // JB406: MR／其他申请 off - no picker, and a kept draft's ticks are not sent.
  const requestsOff = useRequestsOff();
  const [linkedRequests, setLinkedRequests] = useDraftState<string[]>("materialRequests", []);
  const clearDraft = useClearDraft();
  const [location, setLocation] = useState<LocationValue | null>(null);
  const columns = useQuery({
    queryKey: ["project-categories", "outgoing", project],
    queryFn: () =>
      getProjectCategories({
        project,
        kind: "MATERIAL",
        is_active: true,
        page_size: 200,
        sort_by: "sort_order",
        sort_order: "asc",
      }),
    enabled: Boolean(project),
    staleTime: 30_000,
  });
  const columnRows: ProjectCategory[] = columns.data?.results ?? [];
  const selected = columnRows.find((row) => row.id === form.category);
  const fill = columnAutofill(
    selected,
    { unit: form.unit, supplier: form.supplier, manufacturer: form.manufacturer },
    { scannedSupplier },
  );
  const specs = offeredSpecs(selected, form.spec_category ?? "");
  const specPick = specChoice(selected, form.spec_category ?? "");
  // 规格 is offered, never required (J39, Lucas 10-22): one left empty, or
  // 「其他」 with nothing typed, is 「待补规格」 and the office fills it in.
  const specOffered = specs.length > 0;
  // 「其他材料」 (J14-3, 只能从分类管理下拉选): the one material typed by name.
  const typedMaterial = isOtherMaterial(selected);
  const unitLocked = specPick.unitLocked || (!specPick.typed && fill.unitLocked);
  const unit = specPick.unitLocked ? specPick.unit : fill.unitLocked && !specPick.typed ? fill.unit : form.unit;
  const units = useMaterialUnits();
  const unitName = useUnitName();
  const chooseMaterial = (category: string) =>
    setForm((old) => {
      const filled = columnAutofill(
        columnRows.find((row) => row.id === category),
        { unit: old.unit, supplier: old.supplier, manufacturer: old.manufacturer },
        { scannedSupplier },
      );
      return {
        ...old,
        category,
        // A specification belongs to its material (I19).
        spec_category: "",
        material_specification: "",
        unit: filled.unit,
        supplier: filled.supplier,
        manufacturer: filled.manufacturer,
      };
    });
  const photoPrompts = [
    t("outgoing.evidence.overview"),
    t("outgoing.evidence.quantity"),
    t("outgoing.evidence.vehicle"),
    t("outgoing.evidence.loading"),
  ];
  const evidencePhotos = photos.filter((file): file is File => Boolean(file));
  const photoCaptions = evidencePhotos.map((_, index) =>
    index < photoPrompts.length
      ? photoPrompts[index]
      : t("outgoing.evidence.other"),
  );
  const set = (key: keyof typeof form, value: string) =>
    setForm((old) => ({ ...old, [key]: value }));
  const linkQueries = useQueryClient();
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      return submitMaterialOutgoingOfflineAware(user.id, {
        project,
        category: form.category,
        spec_category: form.spec_category || undefined,
        material_specification: specPick.typed ? (form.material_specification ?? "").trim() : undefined,
        // 「其他材料」 (J14-3): the one material whose name is typed.
        material_name: typedMaterial ? (form.material_name ?? "").trim() : undefined,
        unit,
        supplier: form.supplier || undefined,
        manufacturer: form.manufacturer || undefined,
        quantity: form.quantity,
        vehicle_plate: form.vehicle_plate,
        reason: form.reason,
        executor_name: isFieldStaff ? user.full_name : form.executor_name,
        latitude: location?.latitude,
        longitude: location?.longitude,
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        material_requests: !requestsOff && linkedRequests.length ? linkedRequests.join(",") : undefined,
        photos: evidencePhotos,
        photo_captions: photoCaptions,
      });
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },    // JB313: an MR that became 已完成 meanwhile - offered no more; the form stays.
    onError: (failure) => refreshLinkOptionsAfter(linkQueries, failure),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("outgoing.createTitle")}</DialogTitle>
          <DialogDescription>{t("outgoing.returnFormHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrapper
            label={t("field.project")}
            required
            className="sm:col-span-2"
          >
            <ProjectPicker
              value={project}
              onValueChange={(next) => {
                setProject(next);
                // A category belongs to one site.
                setForm((old) => ({ ...old, category: "", spec_category: "", material_specification: "", unit: "" }));
                // A request too (JB279).
                setLinkedRequests([]);
              }}
              placeholder={t("field.selectProject")}
              disabled={Boolean(initialProject) && isFieldStaff}
            />
          </FieldWrapper>
          <FieldWrapper label={t("outgoing.material")} required className="sm:col-span-2">
            <Select
              value={form.category || undefined}
              disabled={!project || columns.isLoading}
              onValueChange={chooseMaterial}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("outgoing.chooseMaterial")} />
              </SelectTrigger>
              <SelectContent>
                {columnRows.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={columns} what={t("what.materials")} />
            {project && columns.isSuccess && !columnRows.length ? (
              <p className="text-xs text-muted-foreground">{t("outgoing.noMaterials")}</p>
            ) : null}
          </FieldWrapper>
          {/* Typed when known, never required (JB152, 客户 11-10 第二批事项 1:
              「下拉材料名称已有了，还要填写才能上传不合里，不填也能上传」): left
              blank, the return carries the material chosen above. */}
          {typedMaterial && (
            <FieldWrapper label={t("outgoing.materialName")} hint={t("outgoing.materialNameHint")}>
              <Input
                value={form.material_name ?? ""}
                maxLength={200}
                onChange={(e) => set("material_name", e.target.value)}
              />
            </FieldWrapper>
          )}
          {/* 规格 (I19, ID46): the unit comes with it; 「其他」 is typed. */}
          {form.category && specOffered && (
            <FieldWrapper label={t("outgoing.spec")} hint={t("outgoing.specOptionalHint")}>
              <Select
                value={form.spec_category || undefined}
                onValueChange={(next) => setForm((old) => ({ ...old, spec_category: next, material_specification: "" }))}
              >
                <SelectTrigger className="w-full" aria-label={t("outgoing.spec")}>
                  <SelectValue placeholder={t("outgoing.chooseSpec")} />
                </SelectTrigger>
                <SelectContent>
                  {specs.map((spec) => (
                    <SelectItem key={spec.id} value={spec.id}>
                      {spec.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldWrapper>
          )}
          {specPick.typed && (
            <FieldWrapper label={t("outgoing.specName")}>
              <Input
                value={form.material_specification ?? ""}
                maxLength={200}
                onChange={(e) => set("material_specification", e.target.value)}
              />
            </FieldWrapper>
          )}
          <FieldWrapper label={t("outgoing.returnQuantity")} required>
            <Input
              type="number"
              min="0.001"
              step="0.001"
              inputMode="decimal"
              value={form.quantity}
              onChange={(e) => set("quantity", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.unit")} required>
            {unitLocked ? (
              // The specification - or the category - decided it (I19; A4, Q1): shown, not asked.
              <div className="flex h-10 items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 pointer-coarse:h-11">
                <span className="text-sm font-medium">{unitName(unit, specPick.unitLocked ? specPick.spec?.default_unit_label : selected?.default_unit_label)}</span>
                <span className="text-xs text-muted-foreground">{t("outgoing.autoFilled")}</span>
              </div>
            ) : (
              <>
                <Select value={form.unit || undefined} onValueChange={(next) => set("unit", next)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t("field.unit")} />
                  </SelectTrigger>
                  <SelectContent>
                    {(units.data ?? []).map((row) => (
                      <SelectItem key={row.code} value={row.code}>
                        {unitName(row.code, row.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <QueryFailedNote query={units} what={t("field.unit")} />
              </>
            )}
          </FieldWrapper>
          <OutgoingSupplierField
            className="sm:col-span-2"
            value={form.supplier}
            allowedIds={fill.supplierIds}
            onChange={(supplier, scanned) => {
              setScannedSupplier(scanned ? supplier : "");
              set("supplier", supplier);
            }}
          />
          {selected ? (
            <FieldWrapper label={tRoot("manufacturers.column")} className="sm:col-span-2">
              <ManufacturerPicker
                value={form.manufacturer ?? ""}
                onChange={(manufacturer) => set("manufacturer", manufacturer)}
                designated={selected.manufacturer_options ?? []}
                autoFilled={fill.manufacturerFromColumn}
                triggerClassName="h-11"
              />
            </FieldWrapper>
          ) : null}
          {!isFieldStaff ? (
            <FieldWrapper label={t("field.executor")} required>
              <Input
                value={form.executor_name}
                onChange={(e) => set("executor_name", e.target.value)}
              />
            </FieldWrapper>
          ) : null}
          <FieldWrapper label={t("field.vehiclePlate")}>
            <Input
              value={form.vehicle_plate}
              onChange={(e) =>
                set("vehicle_plate", e.target.value.toUpperCase())
              }
            />
          </FieldWrapper>
          {isFieldStaff ? (
            <FieldWrapper
              label={t("outgoing.evidence.title")}
              required
              className="sm:col-span-2"
            >
              <FieldEvidenceGrid
                labels={photoPrompts}
                files={photos}
                progressLabel={t("outgoing.evidence.progress", {
                  current: evidencePhotos.length,
                  required: FIELD_EVIDENCE_PHOTO_COUNT,
                })}
                onChange={setPhotos}
              />
            </FieldWrapper>
          ) : null}
          <LocationField
            className="sm:col-span-2"
            label={t("field.location")}
            readyLabel={t("action.locationReady")}
            value={location}
            onChange={setLocation}
            required={isFieldStaff}
            allowMissing
          />
          <FieldWrapper
            label={t("field.reason")}
            required
            className="sm:col-span-2"
          >
            <Textarea
              value={form.reason}
              placeholder={t("outgoing.reasonPlaceholder")}
              onChange={(e) => set("reason", e.target.value)}
            />
          </FieldWrapper>
          {/* JB279: 「必须能够选择并关联本项目对应的 MR／其他申请记录」 - optional
              here; the office links it before 确认归档 when the site did not. */}
          {!requestsOff && (
            <FieldWrapper label={tLink("phoneLabel")} hint={tLink("phoneHelp")} className="sm:col-span-2">
              <RequestLinkPicker project={project} value={linkedRequests} onChange={setLinkedRequests} kind="MATERIAL_OUTGOING" />
            </FieldWrapper>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [project, t("field.project")],
              [form.category, t("outgoing.material")],
              [unit, t("field.unit")],
              [Number(form.quantity) > 0, t("outgoing.returnQuantity")],
              [isFieldStaff || form.executor_name, t("field.executor")],
              [form.reason.trim(), t("field.reason")],
              [
                !isFieldStaff || hasRequiredFieldEvidence(photos),
                t("outgoing.evidence.title"),
              ],
              [!isFieldStaff || location, t("field.location")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Why a material-outgoing application is being sent back (T-297, D-211).
 *
 * 「申请 → 后台沟通 → 驳回 → **该次申请结束**」 - and by D-227 a returned
 * application is not reopened, so this sentence is the last thing anybody will
 * ever be told about why. That is the whole reason it is a required field in a
 * real dialog rather than the `window.prompt` this replaced.
 */
export function RejectOutgoingDialog({
  row,
  pending,
  onClose,
  onConfirm,
}: {
  row: MaterialOutgoing;
  pending: boolean;
  onClose: () => void;
  onConfirm: (note: string) => void;
}) {
  const t = useTranslations("contractorOps");
  const common = useTranslations("common");
  const [note, setNote] = useState("");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("outgoing.rejectTitle")}</DialogTitle>
          <DialogDescription>
            {t("outgoing.rejectHelp", { reference: row.reference_no })}
          </DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("outgoing.rejectReason")} required>
          <Textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </FieldWrapper>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button
            variant="destructive"
            requires={[[note.trim(), t("outgoing.rejectReason")]]}
            disabled={pending}
            onClick={() => onConfirm(note.trim())}
          >
            <RotateCcw />
            {t("action.reject")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Why a field task is going back to the person who filled it.
 *
 * Shared shape with the material-outgoing rejection below, but a separate
 * component on purpose: a returned *task* is handed back to be redone, while a
 * returned *application* is finished (D-227). One dialog for both would tempt
 * the next person to unify the copy, and the two sentences have to say
 * opposite things about what happens next.
 */
/**
 * The material actually leaving, on the same record (2026-10 C9, F3).
 *
 * After approval (已批准 / 等待退场): photographs of what leaves, the
 * material as it left, how much actually went, the lorry's plate (no DO since
 * J38-2: a return goes on its RN), the supplier (scanned if possible) and
 * both signatures - the site person's
 * and the supplier's or driver's. It then waits for the office's
 * confirmation (待后台确认); only that takes it off the net quantity (Q4).
 *
 * Reads the record itself, so the phone's history sheet - which only holds
 * the id and the number - opens it with everything filled in.
 *
 * Works without signal (Q29.3): what is typed, photographed and signed is
 * kept in this exit's own draft until it has gone - uploaded, or into the
 * phone's queue with its photos and both signatures - and an exit already
 * waiting in the queue is said so, not asked for a second time.
 */
export function ReturnProcessingDialog({
  row,
  onClose,
  onSaved,
}: {
  /** The phone's history row carries only the id and the reference. */
  row: Pick<MaterialOutgoing, "id" | "reference_no"> &
    Partial<Pick<MaterialOutgoing, "quantity" | "unit">>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const { user } = useAuth();
  const record = useQuery({
    queryKey: ["material-outgoing", "detail", row.id],
    queryFn: () => getMaterialOutgoingRecord(row.id),
  });
  // query-failure: a phone that cannot read its own queue shows the form, as before
  const queued = useQuery({
    queryKey: ["material-outgoing", "exit-queued", row.id],
    queryFn: () => queuedOutgoingExit(user!.id, row.id),
    enabled: Boolean(user?.id),
  });
  // 材料领用 (JB168): its own words and its own form - each material's
  // actual quantity, 发料负责人 and 领用人.
  const issue = isIssue(record.data);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{issue ? t("issue.handoverTitle") : t("outgoing.returnProcessing")}</DialogTitle>
          <DialogDescription>
            {issue
              ? t("issue.handoverHelp", { reference: row.reference_no })
              : t("outgoing.returnHelp", { reference: row.reference_no })}
          </DialogDescription>
        </DialogHeader>
        {queued.data ? (
          <p role="status" className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm">
            {t("outgoing.exitWaitingUpload")}
          </p>
        ) : record.isError ? (
          <LoadFailed what={t("what.outgoingRecord")} onRetry={() => void record.refetch()} />
        ) : !record.data ? (
          <div className="grid min-h-32 place-items-center">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        ) : (
          <FieldDraft scope={`outgoing-exit:${record.data.id}`}>
            {issue ? (
              <IssueHandoverForm record={record.data} onClose={onClose} onSaved={onSaved} />
            ) : (
              <ExitForm record={record.data} onClose={onClose} onSaved={onSaved} />
            )}
          </FieldDraft>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExitForm({
  record,
  onClose,
  onSaved,
}: {
  record: MaterialOutgoing;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("contractorOps");
  const common = useTranslations("common");
  const field = useTranslations("fieldStaffPwa");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const unitName = useUnitName();
  // In this exit's draft (Q29.3): a send that fails, a closed dialog or a
  // reload at the gate loses none of the photos or signatures.
  const draft = (name: string) => `exit:${record.id}:${name}`;
  const [photos, setPhotos] = useDraftState(draft("photos"), createEmptyFieldEvidence);
  const [note, setNote] = useDraftState(draft("note"), "");
  const [category, setCategory] = useDraftState(draft("category"), record.category ?? "");
  const [returned, setReturned] = useDraftState(
    draft("returned"),
    String(Number(record.return_note_quantity ?? record.quantity ?? 0) || ""),
  );
  const [plate, setPlate] = useDraftState(draft("plate"), record.vehicle_plate ?? "");
  const [supplier, setSupplier] = useDraftState(draft("supplier"), record.supplier ?? "");
  const [siteSignature, setSiteSignature] = useDraftState<File | undefined>(draft("siteSignature"));
  const [supplierSignature, setSupplierSignature] = useDraftState<File | undefined>(draft("supplierSignature"));
  // One id for this exit, minted at the first press and kept with the draft:
  // every try - online, queued, replayed - is the same exit to the server.
  const [clientEventId, setClientEventId] = useDraftState(draft("clientEventId"), "");
  const clearDraft = useClearDraft();
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [error, setError] = useState("");
  const columns = useQuery({
    queryKey: ["project-categories", "outgoing", record.project],
    queryFn: () =>
      getProjectCategories({
        project: record.project,
        kind: "MATERIAL",
        is_active: true,
        page_size: 200,
        sort_by: "sort_order",
        sort_order: "asc",
      }),
    staleTime: 30_000,
  });
  const columnRows: ProjectCategory[] = columns.data?.results ?? [];
  const chosen = columnRows.find((row) => row.id === category);
  const unit = chosen?.default_unit || record.unit;
  const taken = photos.filter((file): file is File => Boolean(file));
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      const eventId = clientEventId || newClientEventId("outgoing-exit");
      if (!clientEventId) setClientEventId(eventId);
      return submitMaterialOutgoingExitOfflineAware(user.id, {
        outgoing: record.id,
        reference_no: record.reference_no,
        photos: taken,
        note: note.trim() || undefined,
        latitude: location?.latitude,
        longitude: location?.longitude,
        returned_quantity: returned,
        site_signature: siteSignature as File,
        supplier_signature: supplierSignature as File,
        vehicle_plate: plate.trim() || undefined,
        // No DO on a return (J38-2, the client 10-22): it goes on its RN.
        supplier: supplier || undefined,
        category: category && category !== record.category ? category : undefined,
        client_event_id: eventId,
      });
    },
    // Uploaded, or safely in the phone's queue: the draft has done its job.
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
    onError: (failure) =>
      setError(failure instanceof ApiError ? Object.values(failure.errors).join("; ") || failure.message : t("outgoing.returnFailed")),
  });
  return (
    <>
      <FieldWrapper label={t("outgoing.processingPhotos")} required>
        <FieldEvidenceGrid
          labels={[
            t("outgoing.evidence.overview"),
            t("outgoing.evidence.quantity"),
            t("outgoing.evidence.vehicle"),
            t("outgoing.evidence.loading"),
          ]}
          files={photos}
          progressLabel={t("outgoing.evidence.progress", {
            current: taken.length,
            required: isFieldStaff ? FIELD_EVIDENCE_PHOTO_COUNT : 1,
          })}
          onChange={setPhotos}
        />
      </FieldWrapper>
      <FieldWrapper label={t("outgoing.material")} required>
        <Select value={category || undefined} onValueChange={setCategory}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder={record.material_name || t("outgoing.chooseMaterial")} />
          </SelectTrigger>
          <SelectContent>
            {columnRows.map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <QueryFailedNote query={columns} what={t("what.materials")} />
      </FieldWrapper>
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldWrapper
          label={`${t("outgoing.returnedQuantity")} (${unitName(unit, record.unit_label)})`}
          required
        >
          <Input
            type="number"
            min="0.001"
            step="0.001"
            inputMode="decimal"
            value={returned}
            onChange={(event) => setReturned(event.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("field.vehiclePlate")}>
          <Input value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} />
        </FieldWrapper>
      </div>
      {/* Still optional on the phone (C9; Lucas 11-11: 「手机不是可以填未填供应商
          然后后台去补吗」): the office fills it in before 确认归档 (JB169). */}
      <OutgoingSupplierField value={supplier} onChange={(next) => setSupplier(next)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSignaturePad
          label={t("outgoing.siteSignature")}
          clearLabel={field("action.clearSignature")}
          required
          value={siteSignature}
          onChange={setSiteSignature}
        />
        <FieldSignaturePad
          label={t("outgoing.supplierSignature")}
          clearLabel={field("action.clearSignature")}
          required
          value={supplierSignature}
          onChange={setSupplierSignature}
        />
      </div>
      <FieldWrapper label={t("outgoing.processingNote")} optional={common("optional")}>
        <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      <LocationField
        label={t("outgoing.processingLocation")}
        readyLabel={t("outgoing.processingLocationReady")}
        value={location}
        onChange={setLocation}
        allowMissing
      />
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {/* What the spinner is waiting on, so nobody closes it half-way. */}
      {save.isPending && (
        <p role="status" className="flex items-center gap-2 rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm">
          <Loader2 className="size-4 shrink-0 animate-spin" />
          {t("outgoing.exitUploading", { photos: taken.length })}
        </p>
      )}
      <DialogFooter className="gap-2 sm:gap-2">
        <Button variant="outline" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button
          requires={[
            [
              isFieldStaff ? hasRequiredFieldEvidence(photos) : taken.length > 0,
              t("outgoing.processingPhotos"),
            ],
            [category || record.material_name, t("outgoing.material")],
            [Number(returned) > 0, t("outgoing.returnedQuantity")],
            [siteSignature, t("outgoing.siteSignature")],
            [supplierSignature, t("outgoing.supplierSignature")],
          ]}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          {t("outgoing.sendReturn")}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * One application on its own (T-358): what was applied for, what came back,
 * and the office's own attachments - kept apart so the before and after of
 * the same event are not mixed into one grid.
 */
/**
 * One outgoing application on the shared detail shell (T-369, C-020).
 *
 * Photographs from all three steps in one strip, each labelled with its step;
 * the right column says who did which step and when, then the buttons for the
 * step the application is at; the conversation underneath.
 */
export function OutgoingDetailDialog({
  id,
  onClose,
  renderActions,
}: {
  id: string;
  onClose: () => void;
  /** The step buttons, from whoever owns the review dialogs. */
  renderActions?: (row: MaterialOutgoing) => React.ReactNode;
}) {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const tRootDetail = useTranslations();
  const unitNameDetail = useUnitName();
  const df = useDateFormat();
  const { can, user: reader } = useAuth();
  const isFieldStaffReader = Boolean(reader?.is_field_staff);
  const qc = useQueryClient();
  const detail = useQuery({
    queryKey: ["material-outgoing", "detail", id],
    queryFn: () => getMaterialOutgoingRecord(id),
  });
  const [files, setFiles] = useState<File[]>([]);
  const upload = useMutation({
    mutationFn: () => addMaterialOutgoingPhotos(id, files),
    onSuccess: () => {
      setFiles([]);
      void qc.invalidateQueries({ queryKey: ["material-outgoing"] });
    },
  });
  const row = detail.data;
  const issueFacts = useIssueFacts();
  // 材料领用 (JB168): 「Material Issue Note（材料领用单）」, its machine,
  // people and materials in place of a return's supplier, DO and lorry.
  const issue = isIssue(row);
  const finished = row ? ["COMPLETED", "REJECTED", "RELEASED"].includes(row.status) : true;
  // JB276 (客户 11-26 事项 17、22): an archived 材料退场 takes nothing from anybody.
  const archived = useRecordArchived("MATERIAL_OUTGOING", id);
  const finalReturn = archived && Boolean(row) && !issue;
  const when = (name?: string | null, at?: string | null) =>
    name ? `${name}${at ? ` · ${df.dateTime(at)}` : ""}` : "—";
  return (
    <RecordDetailDialog
      title={row?.reference_no ?? t("outgoing.title")}
      description={
        row
          ? issue
            ? `${t("issue.docTitle")} · ${row.material_name}`
            : // QA1: the unit by its name (吨（Ton）), never the code (TONNE) - 中英文统一.
              `${row.material_name} · ${row.quantity} ${unitNameDetail(row.unit, row.unit_label)}`
          : undefined
      }
      exportRecord={
        row
          ? { kind: "MATERIAL_OUTGOING", recordId: row.id, reference: row.reference_no }
          : null
      }
      onClose={onClose}
    >
      {detail.isError ? (
        // Walk 11-20 (E225): an item head office did not tick for this
        // consultant is said in its own words, nothing to retry. Any other
        // failure as before.
        isItemRefusal(detail.error) ? (
          <MaterialItemRefusedNote shown />
        ) : (
          <LoadFailed what={t("what.outgoingRecord")} onRetry={() => void detail.refetch()} />
        )
      ) : detail.isLoading || !row ? (
        <div className="grid min-h-32 place-items-center">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : (
        <RecordDetailShell
          reference={row.reference_no}
          facts={issue ? [
            {
              label: t("field.status"),
              value: <StatusBadge label={t(issueStatusKey(row.status))} tone={tone(row.status)} />,
            },
            { label: t("field.project"), value: row.project_name },
            ...issueFacts(row),
            ...(row.review_note
              ? [{ label: t("outgoing.reviewNote"), value: row.review_note, wide: true }]
              : []),
            ...(row.processing_note
              ? [{ label: t("issue.note"), value: row.processing_note, wide: true }]
              : []),
          ] : [
            {
              label: t("field.status"),
              value: (
                <StatusBadge
                  label={outgoingStatusText(row.status, t, tHq)}
                  tone={tone(row.status)}
                />
              ),
            },
            { label: t("field.project"), value: row.project_name },
            // B11: the supplier and the delivery it sends back, on the same
            // record as the application, the approval and the signatures.
            ...(row.supplier_name
              ? [{ label: t("outgoing.supplier"), value: row.supplier_name }]
              : returnNeedsSupplier(row)
                ? [{ label: t("outgoing.supplier"), value: <SupplierPendingTag /> }]
                : []),
            // D1: whose make, with 「非指定厂商」 when the category names others.
            ...(row.manufacturer_name
              ? [{
                  label: tRootDetail("manufacturers.column"),
                  value: <ManufacturerCell name={row.manufacturer_name} offList={row.manufacturer_off_list} />,
                }]
              : []),
            ...(row.source_receipt_no
              ? [{ label: t("outgoing.sourceReceipt"), value: row.source_receipt_no }]
              : []),
            {
              label: t("field.material"),
              value: [row.material_name, row.material_specification].filter(Boolean).join(" · "),
            },
            { label: t("outgoing.returnQuantity"), value: `${row.quantity} ${unitNameDetail(row.unit, row.unit_label)}` },
            ...(row.returned_quantity
              ? [{ label: t("outgoing.returnedQuantity"), value: `${row.returned_quantity} ${unitNameDetail(row.unit, row.unit_label)}` }]
              : []),
            { label: t("field.destination"), value: row.destination },
            { label: t("outgoing.executor"), value: row.executor_name },
            { label: t("field.vehiclePlate"), value: row.vehicle_plate },
            { label: t("outgoing.capturedAt"), value: df.dateTime(row.captured_at) },
            { label: t("field.reason"), value: row.reason, wide: true },
            ...(row.review_note
              ? [{ label: t("outgoing.reviewNote"), value: row.review_note, wide: true }]
              : []),
            ...(row.processing_note
              ? [{ label: t("outgoing.processingNote"), value: row.processing_note, wide: true }]
              : []),
          ]}
          photos={row.photos.map((shot) => {
            // An issue's handover photographs are 「领用照片」, not a return's exit (JB168).
            const stage =
              issue && shot.stage === "PROCESSING"
                ? t("issue.handoverPhotos")
                : t(`outgoing.stage.${shot.stage ?? "APPLICATION"}`);
            return {
              id: shot.id,
              url: shot.watermarked || shot.image,
              label: shot.caption ? `${stage} · ${shot.caption}` : stage,
              // Its time and GPS, else the application's fix (2026-10-09).
              ...photoMeta(shot, row),
            };
          })}
          photoActions={
            can("material_outgoing.approve") && !finished && !finalReturn ? (
              <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
                <FieldWrapper label={t("outgoing.uploadFiles")} required>
                  <Input
                    type="file"
                    multiple
                    accept="image/*,application/pdf"
                    className="h-8 text-xs"
                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                  />
                </FieldWrapper>
                <Button
                  size="sm"
                  requires={[[files.length > 0, t("outgoing.uploadFiles")]]}
                  disabled={upload.isPending}
                  onClick={() => upload.mutate()}
                >
                  {upload.isPending ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                  {t("outgoing.uploadFiles")}
                </Button>
              </div>
            ) : null
          }
          signatures={[
            ...(
              [
                ["siteSignature", row.site_signature],
                ["supplierSignature", row.supplier_signature],
              ] as const
            )
              .filter(([, source]) => Boolean(source))
              .map(([who, source]) => ({
                // An issue's two sides: 发料负责人 and 领用人 (JB168).
                label: issue
                  ? t(who === "siteSignature" ? "issue.issuerSignature" : "issue.recipientSignature")
                  : t(`outgoing.${who}`),
                url: source as string,
              })),
            // The Return Note's approver (2026-10 C9).
            ...(row.approver_signature
              ? [{ label: t("returnNote.approverSignature"), url: row.approver_signature }]
              : []),
          ]}
          panel={
            <>
            {/* The Return Note it is approved on (2026-10 C9); an issue's materials (JB168). */}
            {issue ? <IssueLinesPanel row={row} /> : <ReturnNotePanel row={row} />}
            {/* JB281: a return's seven steps - done / current / locked, who and when. */}
            {!issue && row.return_steps ? (
              <ReturnFlowSteps steps={row.return_steps} />
            ) : (
            <section className="rounded-lg border bg-card p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("outgoing.flowTitle")}
              </h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                <dt className="text-muted-foreground">{t("outgoing.submittedBy")}</dt>
                <dd className="font-medium">{when(row.submitted_by_name, row.captured_at)}</dd>
                <dt className="text-muted-foreground">{t("outgoing.approvedBy")}</dt>
                <dd className="font-medium">{when(row.approved_by_name, row.approved_at)}</dd>
                <dt className="text-muted-foreground">
                  {issue ? t("issue.handover") : t("outgoing.processedBy")}
                </dt>
                <dd className="font-medium">{when(row.processed_by_name, row.processed_at)}</dd>
                {/* An issue closes with its handover on site (JB168): no separate 完成人. */}
                {issue ? null : (
                  <>
                    <dt className="text-muted-foreground">{t("outgoing.completedBy")}</dt>
                    <dd className="font-medium">{when(row.completed_by_name, row.completed_at)}</dd>
                  </>
                )}
              </dl>
            </section>
            )}
            {/* JB279 (客户 11-26 事项 20): the MR / 其他申请 this 退场 / 领用
                belongs to - linked before 确认归档. The office's; the phone
                chose it when filing. */}
            {!isFieldStaffReader && <RecordRequestLinksPanel kind="MATERIAL_OUTGOING" recordId={row.id} />}
            </>
          }
          actions={
            <>
              {renderActions?.(row)}
              <div className="flex flex-wrap items-center gap-2 border-t pt-2 empty:hidden">
                {/* 【改正】 (I30): supplier, DO, plate, material, quantity… */}
                <RecordCorrectionButton
                  kind="MATERIAL_OUTGOING"
                  recordId={row.id}
                  onCorrected={() => void qc.invalidateQueries({ queryKey: ["material-outgoing"] })}
                />
                <AddToPackageButton
                  kind="MATERIAL_OUTGOING"
                  recordId={row.id}
                  projectId={row.project}
                  reference={row.reference_no}
                />
              </div>
              {/* JB276: why 改正 / 补供应商 / 上传文件 are gone. */}
              {finalReturn && (
                <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground" data-archived-final>
                  {tRootDetail("jb276.lockedNote")}
                </p>
              )}
            </>
          }
          corrections={<RecordCorrectionHistory kind="MATERIAL_OUTGOING" recordId={row.id} />}
          recorder={<RecordRecorder record={row} />}
          // JB278 (客户 11-26 事项 19 第 3、4 点): under 「已归档」 - 核对状态,
          // 核对编号, 核对人及日期, 结算状态, 结算编号; each number opens its
          // window. A finished 退场 / 领用 only: before that there is nothing to
          // check. Read only - the record itself never changes by it.
          aside={
            row.status === "COMPLETED" ? (
              <>
                <ReconciliationPanel
                  links={row.reconciliation}
                  // QA1 audit #23: a 领用 with no 所属公司 cannot be checked -
                  // say so and what to press, instead of 「待核对」 for ever.
                  noCompany={issue && !(row.equipment_company ?? "").trim()}
                />
                {/* JB308: its 核对 / 结算 vouchers and amounts, on the record. */}
                <ReconciliationVouchers links={row.reconciliation} stacked />
              </>
            ) : undefined
          }
          conversation={{ kind: "MATERIAL_OUTGOING", recordId: row.id }}
          // JB217: 出门条批准（安全经理） · 外部审批 · 门岗放行 - a return only (D1).
          exitPass={issue ? null : { kind: "MATERIAL_OUTGOING", recordId: row.id }}
          // 【确认归档】 once the return is finished (C4) - and names its
          // supplier (JB169: 「未选择供应商不能确认归档」).
          closure={{
            kind: "MATERIAL_OUTGOING",
            recordId: row.id,
            blocked:
              !issue && returnNeedsSupplier(row)
                ? {
                    reason: t("outgoing.needSupplierFirst"),
                    action: <FillReturnSupplierButton row={row} />,
                  }
                : null,
          }}
        />
      )}
    </RecordDetailDialog>
  );
}

"use client";

/**
 * The office pages of material outgoing, equipment movement and project
 * progress, in the receipt list's layout (图 4, T-370) with each record opening
 * on the shared detail shell (图 1／图 2, T-369).
 *
 * Only the office. The phone keeps the cards in `operations-workspaces.tsx`
 * (「手机端不受影响」), and every dialog and step button here is the one the
 * phone uses - imported, not copied - so the two cannot offer different steps
 * for the same record.
 *
 * Each title is the sidebar's own key (`nav.submodule.*`), so the page cannot
 * be called one thing while the menu calls it another (C-020 第 7 条, the
 * 材料收货／材料进场 complaint).
 */

import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Camera,
  ChartNoAxesCombined,
  HardHat,
  ImagePlus,
  ListTree,
  Loader2,
  MapPin,
  PackageMinus,
  Pencil,
  Plus,
  Printer,
  QrCode,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { MaterialItemRefusedNote, MaterialTabs, isItemRefusal } from "@/components/receipts/material-tabs";
import { DailyReportBook } from "@/components/progress/daily-reports";
import { LinkedRecordsDialog } from "@/components/schedule-planning/schedule-records";
import type { ScheduleTask } from "@/interfaces/schedule-planning";
import { SpecCell } from "@/components/receipts/spec-pending-tag";
import { ReturnSupplierCell } from "@/components/contractor-ops/return-supplier";
import {
  EquipmentMovementActions,
  equipmentReturnNoteSource,
  movementTone,
} from "@/components/contractor-ops/equipment-applications";
import { EquipmentQrDialog } from "@/components/contractor-ops/equipment-qr";
import { ReturnNotePanel } from "@/components/contractor-ops/return-note";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import { useFileActions } from "@/components/shared/file-actions";
import { Checkbox } from "@/components/ui/checkbox";
import { movementStatusText } from "@/lib/equipment-exit";
import { useArchiveLocksChanges } from "@/lib/archive-policy";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MaterialIssueList, OutgoingKindSwitch } from "@/components/contractor-ops/material-issue";
import { outgoingKindsFor } from "@/lib/consultant-modules";
import {
  ReconcileSettleButton,
  ReturnCheckButton,
  ReturnCheckTabs,
  ReturnCheckWindow,
  ReturnChecksList,
  SettleButton,
  SettlementWindow,
  SettlementsList,
  returnTabOf,
  type ReturnTab,
} from "@/components/contractor-ops/return-checks";
import { useMemo, useState } from "react";

import { AddToPackageButton } from "@/components/contractor-ops/add-to-package";
import {
  ProgressPercentFact,
} from "@/components/contractor-ops/progress-percent-editor";
import { EquipmentNameFilter } from "@/components/contractor-ops/equipment-name-select";
import {
  EquipmentDialog,
  MovementDialog,
  OutgoingActions,
  OutgoingDetailDialog,
  ProgressDialog,
  RejectOutgoingDialog,
  tone,
} from "@/components/contractor-ops/operations-workspaces";
import { usePageTitle } from "@/components/layout/page-title-override";
import {
  RainStatus,
  RainVoidButton,
  useRainFacts,
  useRainPhotoLabel,
} from "@/components/progress/rain-records";
import { useAuth } from "@/components/providers/auth-provider";
import { ExportButton } from "@/components/shared/export-button";
import { photoColumn, rowPhotos } from "@/components/shared/photo-thumb";
import { RecordNo } from "@/components/shared/record-no";
import {
  EquipmentSupplierCountsPanel,
  useEquipmentSupplierCounts,
} from "@/components/contractor-ops/equipment-supplier-counts";
import { SupplierDateListFilter } from "@/components/shared/supplier-date-filter";
import { ManufacturerCell, hideEmptyManufacturerColumn } from "@/components/shared/manufacturer-picker";
import { useUnitExportValues, useUnitName } from "@/hooks/use-material-units";
import {
  ColumnFilter,
  FilterSelect,
  ModuleRecordsTable,
  PlainHeader,
  ProjectListFilter,
  sortable,
  SummaryStrip,
} from "@/components/shared/module-records-table";
import { NewPhaseDialog } from "@/components/progress/new-phase-dialog";
import { FieldWrapper, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { useRecordArchived } from "@/components/shared/record-closure";
import {
  RecordCorrectionButton,
  RecordCorrectionHistory,
} from "@/components/shared/record-correction";
import { RecordDetailDialog, RecordDetailShell, RecordRecorder } from "@/components/shared/record-detail-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import { equipmentDirectionTitleKey } from "@/lib/equipment-title";
import { useUrlSelection } from "@/hooks/use-url-selection";
import {
  useFollowRecordProject,
  useOnProjectChange,
} from "@/components/providers/current-project-provider";
import type {
  EquipmentMovement,
  MaterialOutgoing,
  SiteEquipment,
  SiteProgressRecord,
} from "@/interfaces/contractor-ops";
import { useDateFormat } from "@/lib/dates";
import { hasPercent, usePercentText } from "@/lib/progress-percent";
import { photoMeta } from "@/lib/photo-meta";
import {
  addEquipmentMovementPhotos,
  addEquipmentPhotos,
  exportEquipmentMovements,
  exportEquipmentRegister,
  exportMaterialOutgoing,
  equipmentQrStickers,
  addProgressPhotos,
  addProgressRemark,
  exportSiteProgressRecords,
  getConstructionPhases,
  getEquipmentMovements,
  getEquipmentSummary,
  getCategoryRecord,
  getMaterialOutgoing,
  getSiteEquipment,
  getSiteEquipmentItem,
  getSiteProgressRecords,
  getSiteProgressSummary,
  reviewMaterialOutgoing,
} from "@/services/contractor-ops.service";
import { materialUnitSummary } from "@/services/contractor.service";
import { getEquipmentToday } from "@/services/equipment-hours.service";
import { DocumentInPlace } from "@/components/document-workflow/documents";
import {
  EquipmentInspectionButton,
  EquipmentInspectionDialog,
  EquipmentInspectionPanel,
  InspectionStateBadge,
} from "@/components/document-workflow/equipment-inspection";
import { MachineDriversPanel } from "@/components/equipment-hours/device-drivers";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LIST_FITS } from "@/lib/list-fits";
import { PENDING_HQ, outgoingStatusText } from "@/lib/head-office-approval";

const OUTGOING_STATES = [
  "PENDING",
  // 「待总部审批」 (JB371, 客户 12-07 事项24).
  PENDING_HQ,
  "APPROVED",
  "PROCESSED",
  "COMPLETED",
  "REJECTED",
] as const;
const PROGRESS_STATES = ["SUBMITTED", "CONFIRMED", "RETURNED"] as const;

/** The create button, top right, in the receipt list's shape. */
function CreateButton({
  label,
  onClick,
  icon = <Plus className="h-4 w-4" />,
  variant,
}: {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  variant?: "outline";
}) {
  return (
    <Button
      variant={variant}
      onClick={onClick}
    >
      {icon}
      {label}
    </Button>
  );
}

/**
 * The office's 【上传文件】 under a record's photographs (D-209): choose, then
 * upload. One control for every record that takes office uploads here.
 */
function OfficeUpload({ onUpload }: { onUpload: (files: File[]) => Promise<unknown> }) {
  const t = useTranslations("contractorOps");
  const [files, setFiles] = useState<File[]>([]);
  const upload = useMutation({
    mutationFn: () => onUpload(files),
    onSuccess: () => setFiles([]),
  });
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
      <FieldWrapper label={t("outgoing.uploadFiles")} required>
        <PhotoFileInput
          label={t("outgoing.uploadFiles")}
          multiple
          files={files}
          onChange={setFiles}
          inputClassName="h-8 text-xs"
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
  );
}

function Unfiled({ name }: { name: string | null | undefined }) {
  const t = useTranslations("moduleTable");
  return name ? (
    <span className="text-foreground">{name}</span>
  ) : (
    // Not blank: "not filed yet" is a backlog somebody acts on.
    <span className="text-muted-foreground">{t("unfiled")}</span>
  );
}

/* ------------------------------------------------------------------ */
/* 材料出场                                                             */
/* ------------------------------------------------------------------ */

export function MaterialOutgoingOffice() {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const list = useListQuery([
    "project",
    "status",
    "category",
    "uncategorised",
    "supplier",
    "manufacturer",
    // One specification (I19), as a material target opens its returns (I18).
    "spec_category",
    "date_from",
    "date_to",
  ]);
  const unitName = useUnitName();
  const unitValues = useUnitExportValues();
  // 「供应商退货」 or 「材料领用」 (JB168): `?kind=ISSUE` opens the issues, so
  // a notice about one lands on its own view. The returns' list is unchanged
  // and asks for returns only.
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // JB225 (客户 11-19 事项 5): a consultant sees the side(s) head office
  // ticked - 材料退场 = 供应商退货, 材料领用 = 材料领用 - and opens on his.
  const kinds = outgoingKindsFor(user?.features);
  const asked: "RETURN" | "ISSUE" = searchParams.get("kind") === "ISSUE" ? "ISSUE" : "RETURN";
  const view: "RETURN" | "ISSUE" = kinds.includes(asked) ? asked : kinds[0] ?? asked;
  // A side named in the address that is not ticked for him is said, not
  // swapped in silence (audit 11-19 F8); so is a view of /receipts he was
  // sent here from (the address's mark, ``MaterialItemRefusedNote``).
  const named = searchParams.get("kind");
  const refusedNote = (
    <MaterialItemRefusedNote
      className="mb-2"
      shown={(named === "RETURN" || named === "ISSUE") && !kinds.includes(named)}
    />
  );
  const switchView = (next: "RETURN" | "ISSUE") => {
    const params = new URLSearchParams();
    const keep = searchParams.get("project");
    if (keep) params.set("project", keep);
    if (next === "ISSUE") params.set("kind", "ISSUE");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  // 「待核对｜已核对｜已结算」 on both sides (JB188 做法 1; JB278 第 2 点 for
  // 材料领用 and the 已结算 tab), kept in the address (`?tab=checked`,
  // `?tab=settled`, with `kind=ISSUE` kept) so a refresh or the back button
  // stays on it.
  const tab: ReturnTab = returnTabOf(searchParams.get("tab"));
  const switchTab = (next: ReturnTab) => {
    const params = new URLSearchParams();
    const keep = searchParams.get("project");
    if (keep) params.set("project", keep);
    if (view === "ISSUE") params.set("kind", "ISSUE");
    if (next !== "pending") params.set("tab", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  // One 核对 / 结算 open over its list, by state: closing it closes it (JB187).
  const [checkOpen, setCheckOpen] = useState<string | null>(null);
  const [settlementOpen, setSettlementOpen] = useState<string | null>(null);
  // 「待核对」 is the list as it was, without the checked returns (Lucas
  // 11-13 决定 3) - on screen and in its export.
  const returnsQuery = { ...list.query, kind: "RETURN", unchecked: "1" };
  const rows = useQuery({
    queryKey: ["material-outgoing", "office", returnsQuery],
    queryFn: () => getMaterialOutgoing(returnsQuery),
    enabled: view === "RETURN" && tab === "pending",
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
  // No 「新增退场申请」 and no `?create=1` here (2026-10 A1, X9): the site
  // applies on the phone; the office decides. A task card links here with
  // ?record=<id>.
  const [viewing, setViewing] = useUrlSelection("record");
  const [rejecting, setRejecting] = useState<MaterialOutgoing | null>(null);
  // No 实际退场 here (2026-10-09, `lib/outgoing-exit`): the phone records the
  // exit; this page shows that it waits for the site, then what it recorded.
  const onReview = (
    row: MaterialOutgoing,
    status: MaterialOutgoing["status"],
  ) =>
    // A rejection asks for its reason first (D-211); the others are one press.
    status === "REJECTED"
      ? setRejecting(row)
      : review.mutate({ id: row.id, status, note: "" });
  const total = rows.data?.count ?? 0;
  const title = tRoot("nav.submodule.materialOutgoing");

  const columns = useMemo<ColumnDef<MaterialOutgoing, unknown>[]>(
    () => [
      {
        accessorKey: "reference_no",
        // 「进退场记录编号」 on the in-and-out lists (I6, the client's words).
        meta: { label: tRoot("recordNo.inOutColumn") },
        header: () => <PlainHeader label={tRoot("recordNo.inOutColumn")} />,
        // Short number big, project small (2026-10 D4).
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <RecordNo value={row.original.reference_no} />
          </div>
        ),
      },
      // The record's photograph beside its main column (E3).
      photoColumn<MaterialOutgoing>({
        label: tRoot("moduleTable.photos"),
        icon: PackageMinus,
        reference: (row) => row.reference_no,
        photos: (row) => rowPhotos(row.photos, row.reference_no, row),
      }),
      {
        accessorKey: "status",
        meta: { label: t("field.status") },
        header: sortable(t("field.status")),
        cell: ({ row }) => (
          <div className="min-w-0">
            <StatusBadge
              label={outgoingStatusText(row.original.status, t, tHq)}
              tone={tone(row.original.status)}
            />
            {row.original.status === "REJECTED" && row.original.review_note ? (
              <p className="mt-1 max-w-64 truncate text-xs font-medium text-destructive">
                {row.original.review_note}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "category_name",
        meta: { label: t("field.category") },
        header: () => <PlainHeader label={t("field.category")} />,
        cell: ({ row }) => <Unfiled name={row.original.category_name} />,
      },
      {
        accessorKey: "captured_at",
        meta: { label: t("outgoing.capturedAt") },
        header: sortable(t("outgoing.capturedAt")),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {df.date(row.original.captured_at)}
          </span>
        ),
      },
      {
        accessorKey: "material_name",
        meta: { label: t("field.material") },
        header: sortable(t("field.material")),
        cell: ({ row }) => (
          <span
            className="block max-w-50 truncate font-medium text-foreground"
            title={row.original.material_name}
          >
            {row.original.material_name}
          </span>
        ),
      },
      // 规格 in its own column, after the material (J2-2, Q2-2).
      {
        id: "material_specification",
        meta: { label: t("outgoing.specification") },
        header: () => <PlainHeader label={t("outgoing.specification")} />,
        // 「待补规格」 when the phone sent none (J39).
        cell: ({ row }) => (
          <SpecCell
            spec={row.original.material_specification || row.original.spec_category_name || ""}
            needsSpec={row.original.needs_spec}
          />
        ),
      },
      {
        id: "quantity",
        meta: { label: t("field.quantity") },
        header: () => <PlainHeader label={t("field.quantity")} />,
        cell: ({ row }) => (
          <span className="tabular">
            {row.original.quantity} {unitName(row.original.unit, row.original.unit_label)}
          </span>
        ),
      },
      // The supplier it goes back to (2026-10 C7), in place of the
      // destination - since 10-02 a return goes to its supplier, and the
      // destination only repeated the supplier's name. Since C9 a return
      // may name none - 「待补供应商」 until the office fills it in (JB169:
      // 「未选择供应商不能确认归档」).
      {
        accessorKey: "supplier_name",
        meta: { label: t("field.supplier") },
        header: () => <PlainHeader label={t("field.supplier")} />,
        cell: ({ row }) => <ReturnSupplierCell row={row.original} />,
      },
      // 指定厂商（MR） (2026-10 D1; 2026-10-10), copied from the delivery it
      // went back from. Shown only when a row in view names one.
      {
        accessorKey: "manufacturer_name",
        meta: { label: tRoot("manufacturers.column") },
        header: () => <PlainHeader label={tRoot("manufacturers.column")} />,
        cell: ({ row }) => (
          <span className="block max-w-50">
            <ManufacturerCell
              name={row.original.manufacturer_name}
              offList={row.original.manufacturer_off_list}
            />
          </span>
        ),
      },
      {
        accessorKey: "executor_name",
        meta: { label: t("outgoing.executor") },
        header: () => <PlainHeader label={t("outgoing.executor")} />,
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => (
          <p className="max-w-45 truncate">{row.original.project_name}</p>
        ),
      },
    ],
    [t, tHq, tRoot, df, unitName],
  );

  const runExport = (format: "xlsx" | "pdf") =>
    exportMaterialOutgoing({
      format,
      title,
      subtitle: tRoot("moduleTable.count", { count: total }),
      emptyLabel: t("state.empty"),
      query: returnsQuery,
      columns: [
        { key: "reference_no", label: tRoot("recordNo.inOutColumn") },
        { key: "category_name", label: t("field.category") },
        // Who it went back to (2026-10 C7).
        { key: "supplier_name", label: t("field.supplier") },
        { key: "manufacturer_name", label: tRoot("manufacturers.column") },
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
            [...OUTGOING_STATES, "RELEASED"].map((state) => [state, outgoingStatusText(state, t, tHq)]),
          ),
        },
        { key: "submitted_by_name", label: t("outgoing.submittedBy") },
        { key: "captured_at", label: t("outgoing.capturedAt") },
        // The Return Note it was approved on (2026-10 C9).
        { key: "return_note_no", label: t("returnNote.number") },
        { key: "approver_name", label: t("returnNote.approverName") },
      ],
      // Per material + specification + unit, never per unit alone (JB232).
      summary: materialUnitSummary(tRoot, t("field.unit")),
    });

  const detailAndDialogs = (
    <>
      {viewing && (
        <OutgoingDetailDialog
          id={viewing}
          onClose={() => setViewing(null)}
          renderActions={(current) => (
            <OutgoingActions
              row={current}
              pending={review.isPending}
              onReview={(status) => onReview(current, status)}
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
    </>
  );

  if (view === "ISSUE") {
    // 材料领用's 「待核对｜已核对｜已结算」 and 【核对与结算】 (JB278 第 1、2 点):
    // 待核对 is the list as it was without the checked issues; 已核对 the
    // checks not settled yet; 已结算 the settlements.
    const issueTabs = <ReturnCheckTabs value={tab} onChange={switchTab} />;
    const issueAction = (
      <ReconcileSettleButton
        kind="ISSUE"
        step={tab === "checked" ? "settle" : "check"}
        permission="material_outgoing.approve"
        onChecked={() => switchTab("checked")}
        onSettled={() => switchTab("settled")}
      />
    );
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">{title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            {issueAction}
            <OutgoingKindSwitch value={view} onChange={switchView} kinds={kinds} />
          </div>
        </div>
        {refusedNote}
        {tab === "checked" ? (
          <ReturnChecksList kind="ISSUE" title={title} above={issueTabs} onOpen={setCheckOpen} />
        ) : tab === "settled" ? (
          <SettlementsList kind="ISSUE" title={title} above={issueTabs} onOpen={setSettlementOpen} />
        ) : (
          <>
            {issueTabs}
            <MaterialIssueList onOpen={(id) => setViewing(id)} unchecked />
          </>
        )}
        {checkOpen ? <ReturnCheckWindow id={checkOpen} kind="ISSUE" onClose={() => setCheckOpen(null)} /> : null}
        {settlementOpen ? (
          <SettlementWindow id={settlementOpen} kind="ISSUE" onClose={() => setSettlementOpen(null)} />
        ) : null}
        {detailAndDialogs}
      </div>
    );
  }

  if (tab === "settled") {
    // 「已结算」 of the returns (JB278 第 2 点).
    return (
      <>
        {refusedNote}
        <div className="mb-2 flex justify-end">
          <OutgoingKindSwitch value={view} onChange={switchView} kinds={kinds} />
        </div>
        <SettlementsList
          kind="RETURN"
          title={title}
          above={<ReturnCheckTabs value={tab} onChange={switchTab} />}
          onOpen={setSettlementOpen}
        />
        {settlementOpen ? (
          <SettlementWindow id={settlementOpen} kind="RETURN" onClose={() => setSettlementOpen(null)} />
        ) : null}
      </>
    );
  }

  if (tab === "checked") {
    // 「已核对」: one line per 核对, newest first (JB188 做法 1).
    return (
      <>
        {refusedNote}
        <div className="mb-2 flex justify-end">
          <OutgoingKindSwitch value={view} onChange={switchView} kinds={kinds} />
        </div>
        <ReturnChecksList
          title={title}
          above={
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ReturnCheckTabs value={tab} onChange={switchTab} />
              {/* 【结算】 over the checks of one supplier (JB278). */}
              <SettleButton kind="RETURN" permission="material_outgoing.approve" onSaved={() => switchTab("settled")} />
            </div>
          }
          onOpen={setCheckOpen}
        />
        {checkOpen ? <ReturnCheckWindow id={checkOpen} onClose={() => setCheckOpen(null)} /> : null}
      </>
    );
  }

  return (
    <>
      {refusedNote}
      <div className="mb-2 flex justify-end">
        <OutgoingKindSwitch value={view} onChange={switchView} kinds={kinds} />
      </div>
      <ModuleRecordsTable
        corrected={{ kind: "MATERIAL_OUTGOING" }}
        title={title}
        countLabel={tRoot("moduleTable.count", { count: total })}
        // 【退货核对】 above 「待核对」, for whoever may approve (JB188 做法 2);
        // saved, the page goes to 「已核对」 with the new check on top.
        headerAction={<ReturnCheckButton onSaved={() => switchTab("checked")} />}
        // Material Out in 材料管理's views (B09, C14), with the supplier and
        // date filter beside them (B5). Returns typed 退场 on the receipt
        // form before 10-02 are listed on their own, one click away.
        above={
          <div className="flex flex-col gap-2">
            <ReturnCheckTabs value={tab} onChange={switchTab} />
            <MaterialTabs>
              <SupplierDateListFilter list={list} showManufacturer />
            </MaterialTabs>
            <Link href="/receipts?direction=OUT" className="self-end text-xs text-primary underline-offset-2 hover:underline">
              {tRoot("receipts.tabs.legacyReturns")}
            </Link>
          </div>
        }
        list={list}
        columns={hideEmptyManufacturerColumn(columns, rows.data?.results)}
        rows={rows.data?.results ?? []}
        totalCount={total}
        needsActionCount={rows.data?.needs_action_count}
        isLoading={rows.isLoading}
        isError={rows.isError}
        // `.v2` with the manufacturer column (2026-10 D1).
        storageKey={LIST_FITS.materialOutgoing.storageKey}
        phoneCard={LIST_FITS.materialOutgoing.phoneCard}
        defaultHidden={LIST_FITS.materialOutgoing.hidden}
        pack="MATERIAL_OUTGOING"
        toolbar={
          <>
            <ProjectListFilter list={list} />
            <ColumnFilter list={list} kind="MATERIAL" withSpecs />
            <FilterSelect
              list={list}
              param="status"
              allLabel={tRoot("moduleTable.allStatuses")}
              options={OUTGOING_STATES.map((state) => ({
                value: state,
                label: outgoingStatusText(state, t, tHq),
              }))}
            />
            {can("report.export") ? (
              <ExportButton onExport={runExport} disabled={total === 0} />
            ) : null}
          </>
        }
        onOpen={(row) => setViewing(row.id)}
      />
      {detailAndDialogs}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* 设备进退场                                                           */
/* ------------------------------------------------------------------ */

/**
 * Two tables under one title: the movements, which are the records (what the
 * archive files as EQUIPMENT_MOVEMENT and what has a conversation), and the
 * register of machines they are recorded against. A tab rather than two
 * tables stacked, so the page keeps the receipt list's one-table shape.
 */
const TODAY_TONE = { WORKING: "positive", FINISHED: "info", IDLE: "neutral", LEFT: "neutral" } as const;

export function SiteEquipmentOffice() {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const qc = useQueryClient();
  const list = useListQuery([
    "view",
    "project",
    "direction",
    "category",
    "uncategorised",
    // 设备名称 (JB96): what the lists filter by since the classes went.
    "equipment_name",
    "expiring",
    // One machine's entries and exits, from its profile (2026-10 B2).
    "equipment",
    // By supplier and by date (2026-10 I5): chosen from a list, kept in the
    // address, and read by the export too. The server has always taken them
    // (`_movement_queryset`: the supplier scanned at the movement, else the
    // machine's).
    "supplier",
    "date_from",
    "date_to",
    // 在场状态 of the register (I36): on, off, or every machine.
    "presence",
  ]);
  // The dashboard's expiring-certificates card links here with ?expiring=1,
  // which is a question about machines, so it opens the register.
  const expiring = list.filters.expiring === "1";
  const register = list.filters.view === "register" || expiring;
  const movements = useQuery({
    queryKey: ["equipment-movements", "office", list.query],
    queryFn: () => getEquipmentMovements(list.query),
    enabled: !register,
  });
  const machines = useQuery({
    queryKey: ["site-equipment", "office", list.query],
    queryFn: () => getSiteEquipment(list.query),
    enabled: register,
  });
  // On site / total per supplier, for the register (I36).
  const supplierCounts = useEquipmentSupplierCounts(list, register);
  const summary = useQuery({
    queryKey: ["equipment-summary", list.filters.project ?? ""],
    queryFn: () => getEquipmentSummary(list.filters.project || undefined),
  });
  const searchParams = useSearchParams();
  const [creating, setCreating] = useState(searchParams.get("create") === "1");
  const [editing, setEditing] = useState<SiteEquipment | null>(null);
  // 「直接交接」 of an application made before the one-step flow (C8, Q27).
  // Nothing is applied for any more, entry or exit: the site records the
  // movement on the phone and the office accepts it here.
  const [moving, setMoving] = useState<{ machine: SiteEquipment; movement: EquipmentMovement } | null>(null);
  const [viewingMovement, setViewingMovement] =
    useState<EquipmentMovement | null>(null);
  // 设备清单's QR (2026-10 I24, ID59): one machine's code, and the machines
  // ticked for a sheet of stickers.
  const [qrMachine, setQrMachine] = useState<SiteEquipment | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const stickers = useFileActions();
  const [viewingMachine, setViewingMachine] = useState<SiteEquipment | null>(
    null,
  );
  // JB330 (客户 12-03 事项 8): 【设备检验】 on a row, and its result opened in place.
  const [inspectingMachine, setInspectingMachine] = useState<SiteEquipment | null>(null);
  const [inspectionDocument, setInspectionDocument] = useState<string | null>(null);
  // A notification or a card links to one movement or one machine (C8, B14).
  const [linkedMovement, setLinkedMovement] = useUrlSelection("movement");
  const [linkedMachine, setLinkedMachine] = useUrlSelection("machine");
  // query-failure: a link to a movement that cannot be read leaves the list as it is.
  const linkedMovementQuery = useQuery({
    queryKey: ["equipment-movements", "one", linkedMovement],
    queryFn: () => getEquipmentMovements({ id: linkedMovement ?? "", page_size: 1 }),
    enabled: Boolean(linkedMovement) && !viewingMovement,
  });
  // query-failure: a link to a machine that cannot be read leaves the list as it is.
  const linkedMachineQuery = useQuery({
    queryKey: ["site-equipment", "one", linkedMachine],
    queryFn: () => getSiteEquipmentItem(linkedMachine ?? ""),
    enabled: Boolean(linkedMachine) && !viewingMachine,
  });
  const shownMovement =
    viewingMovement ?? (linkedMovement ? linkedMovementQuery.data?.results[0] ?? null : null);
  const shownMachine = viewingMachine ?? (linkedMachine ? linkedMachineQuery.data ?? null : null);
  const closeMovement = () => {
    setViewingMovement(null);
    setLinkedMovement(null);
  };
  const closeMachine = () => {
    setViewingMachine(null);
    setLinkedMachine(null);
  };
  // 「补齐档案」 from an entry waiting for acceptance (C8).
  const completeProfile = async (machineId: string) => {
    setEditing(await getSiteEquipmentItem(machineId));
  };
  const refresh = () => refreshEquipment(qc);
  // The title follows the direction being looked at (B14): a list of exits
  // is 「设备退场」, not 「设备进退场」, here, in the top bar and in the export.
  const directionTitleKey = equipmentDirectionTitleKey(
    list.filters.direction,
    register,
  );
  const directionTitle = directionTitleKey ? tRoot(directionTitleKey) : null;
  usePageTitle(directionTitle);
  const title = directionTitle ?? tRoot("nav.submodule.siteEquipment");
  const project = list.filters.project ?? "";
  // A movement or machine opened by hand belongs to the project it was opened
  // on, and closes when the top bar moves (B13 audit #8). One a link opened
  // moves the top bar to its project first (Q33.3).
  useOnProjectChange(project, () => {
    setViewingMovement(null);
    setViewingMachine(null);
  });
  useFollowRecordProject(
    "movement",
    linkedMovement ? linkedMovementQuery.data?.results[0] : null,
  );
  useFollowRecordProject("machine", linkedMachine ? linkedMachineQuery.data : null);

  const movementColumns = useMemo<ColumnDef<EquipmentMovement, unknown>[]>(
    () => [
      // 进退场记录编号 (I6): EI for an entry, EO for an exit.
      {
        accessorKey: "record_no",
        meta: { label: tRoot("recordNo.inOutColumn") },
        header: () => <PlainHeader label={tRoot("recordNo.inOutColumn")} />,
        cell: ({ row }) => <RecordNo value={row.original.record_no} />,
      },
      {
        accessorKey: "occurred_at",
        meta: { label: t("equipment.occurredAt") },
        header: sortable(t("equipment.occurredAt")),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="tabular text-muted-foreground">
              {df.dateTime(row.original.occurred_at)}
            </span>
            {row.original.latitude && row.original.longitude ? (
              <MapPin
                className="h-3 w-3 text-success"
                aria-label={tRoot("moduleTable.located")}
              />
            ) : null}
          </div>
        ),
      },
      // The record's photographs, four a row, left by the menu (J34-2, 图 4).
      photoColumn<EquipmentMovement>({
        label: tRoot("moduleTable.photos"),
        icon: HardHat,
        reference: (row) => row.equipment_name,
        photos: (row) => rowPhotos(row.photos, row.equipment_name, row),
        strip: true,
      }),
      {
        accessorKey: "direction",
        meta: { label: t("equipment.directionLabel") },
        header: sortable(t("equipment.directionLabel")),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`direction.${row.original.direction}`)}
            tone={row.original.direction === "ENTRY" ? "positive" : "neutral"}
          />
        ),
      },
      {
        // 等待后台验收 / 已验收 / 未通过 (C8, Q27); an application from before
        // the one-step flow keeps its own state; rows from before 10-02 are
        // all handed over.
        id: "status",
        meta: { label: t("field.status") },
        header: () => <PlainHeader label={t("field.status")} />,
        // An exit's states read like material leaving site (I13).
        cell: ({ row }) => (
          <StatusBadge
            label={movementStatusText(row.original.direction, row.original.status, t, tHq)}
            tone={movementTone(row.original.status)}
          />
        ),
      },
      {
        id: "equipment",
        meta: { label: t("field.name") },
        header: () => <PlainHeader label={t("field.name")} />,
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="max-w-50 truncate font-medium text-foreground">
              {row.original.equipment_name}
            </p>
            <p className="tabular truncate text-xs text-muted-foreground">
              {row.original.equipment_registration_no || row.original.equipment_code}
            </p>
          </div>
        ),
      },
      {
        id: "quantity",
        meta: { label: t("field.quantity") },
        header: () => <PlainHeader label={t("field.quantity")} />,
        cell: ({ row }) => (
          <span className="tabular">
            {row.original.quantity} {row.original.unit}
          </span>
        ),
      },
      {
        accessorKey: "supplier_name",
        meta: { label: t("field.supplier") },
        header: () => <PlainHeader label={t("field.supplier")} />,
        cell: ({ row }) => row.original.supplier_name || "—",
      },
      {
        accessorKey: "delivery_note_no",
        meta: { label: t("field.deliveryNote") },
        header: () => <PlainHeader label={t("field.deliveryNote")} />,
      },
      {
        accessorKey: "operator_name",
        meta: { label: t("field.operator") },
        header: sortable(t("field.operator")),
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => (
          <p className="max-w-45 truncate">{row.original.project_name}</p>
        ),
      },
    ],
    [t, tHq, tRoot, df],
  );

  const pageMachines = machines.data?.results;
  // 今日状态 (J27): 工作中 / 已收工 / 未开工 / 已离场, read with the register.
  const today = useQuery({
    queryKey: ["equipment-hours", "today", list.filters.project ?? ""],
    queryFn: () => getEquipmentToday(list.filters.project || undefined),
    enabled: register,
  });
  const todayRows = today.data?.rows;
  const machineColumns = useMemo<ColumnDef<SiteEquipment, unknown>[]>(
    () => [
      {
        // Tick machines for one sheet of QR stickers (I24, ID59). Its own
        // click: ticking does not open the machine.
        id: "qrSelect",
        enableHiding: false,
        header: () => {
          const onPage = (pageMachines ?? []).map((row) => row.id);
          const all = onPage.length > 0 && onPage.every((id) => ticked.includes(id));
          const some = onPage.some((id) => ticked.includes(id));
          return (
            <Checkbox
              checked={all ? true : some ? "indeterminate" : false}
              disabled={onPage.length === 0}
              aria-label={t("equipmentQr.tickAll")}
              title={t("equipmentQr.tickAll")}
              onCheckedChange={(next) =>
                setTicked((current) =>
                  next === true
                    ? [...current.filter((id) => !onPage.includes(id)), ...onPage]
                    : current.filter((id) => !onPage.includes(id)),
                )
              }
            />
          );
        },
        cell: ({ row }) => (
          <span
            className="inline-flex"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Checkbox
              checked={ticked.includes(row.original.id)}
              aria-label={t("equipmentQr.tick", { name: row.original.name })}
              onCheckedChange={(next) =>
                setTicked((current) =>
                  next === true
                    ? [...current.filter((id) => id !== row.original.id), row.original.id]
                    : current.filter((id) => id !== row.original.id),
                )
              }
            />
          </span>
        ),
      },
      {
        // 设备编号 (IB18, I24): the number the office gives the machine on
        // site and prints big on its QR sticker. Set on 设备编号管理.
        id: "today",
        meta: { label: t("equipmentToday.column") },
        header: () => <PlainHeader label={t("equipmentToday.column")} />,
        cell: ({ row }) => {
          const state = todayRows?.find((entry) => entry.equipment === row.original.id);
          if (!state) return <span className="text-muted-foreground">—</span>;
          return (
            <div className="min-w-0" data-testid="equipment-today">
              <StatusBadge label={t(`equipmentToday.status.${state.status}`)} tone={TODAY_TONE[state.status]} />
              {state.operator_name ? (
                <p className="truncate text-xs text-muted-foreground">
                  {[state.operator_name, state.cidb_no ? `CIDB ${state.cidb_no}` : ""].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        // 检验 (J11-1, J11-2; JB330 事项 8): the latest result's 有效 / 30 天内到期 /
        // 已过期 / 不合格 and its 有效期限 - clicked, the whole record opens in
        // place - and 【设备检验】 for the people who file one.
        id: "inspection",
        meta: { label: t("equipmentInspection.column") },
        header: () => <PlainHeader label={t("equipmentInspection.column")} />,
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1">
            <InspectionStateBadge
              inspection={row.original.inspection}
              onOpen={(inspection) => setInspectionDocument(inspection.document)}
            />
            {can("inspection.record") && (
              <EquipmentInspectionButton machine={row.original} onClick={() => setInspectingMachine(row.original)} />
            )}
          </div>
        ),
      },
      {
        id: "site_no",
        meta: { label: t("equipmentQr.siteNo") },
        header: () => <PlainHeader label={t("equipmentQr.siteNo")} />,
        cell: ({ row }) => (
          <span className="tabular font-medium text-foreground">
            {row.original.site_no || "—"}
          </span>
        ),
      },
      {
        // 「编号」 is the plate (2026-10 A8, X4): what the office reads off the
        // machine. The register's own number stays underneath, short (D4).
        accessorKey: "code",
        meta: { label: t("field.plateNo") },
        header: sortable(t("field.plateNo")),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-medium text-foreground">
              {row.original.registration_no || t("state.noPlate")}
            </p>
            <RecordNo value={row.original.code} />
          </div>
        ),
      },
      // The record's photograph beside its main column (E3).
      photoColumn<SiteEquipment>({
        label: tRoot("moduleTable.photos"),
        icon: HardHat,
        reference: (row) => row.name,
        photos: (row) => rowPhotos(row.photos, row.name),
      }),
      {
        accessorKey: "name",
        meta: { label: t("equipmentName.label") },
        header: sortable(t("equipmentName.label")),
        // 设备名称 is all a machine is filed by since JB96 (no 大类 › 小类); a
        // 「新设备」 from the phone still says the office has not seen it (C8).
        cell: ({ row }) => (
          <div className="min-w-0">
            <span className="font-medium text-foreground">
              {row.original.name}
            </span>
            {row.original.needs_profile && (
              <StatusBadge label={t("equipment.needsProfile")} tone="warning" />
            )}
          </div>
        ),
      },
      {
        // 司机 (JB355, 客户 12-07 事项 8): 「绑定成功后，设备清单及设备详情立即
        // 显示司机姓名，无须等待开工打卡」 - the bound drivers at once, and who is
        // running it when someone is clocked in.
        id: "drivers",
        meta: { label: tRoot("jb355.column") },
        header: () => <PlainHeader label={tRoot("jb355.column")} />,
        cell: ({ row }) => {
          const names = row.original.driver_names ?? [];
          const running = row.original.operating_driver_name;
          return (
            <div className="min-w-0 max-w-40" data-testid="equipment-drivers">
              {names.length > 0 ? (
                <p className="line-clamp-2 text-sm font-medium text-foreground" title={names.join(tRoot("common.listSeparator"))}>
                  {names.join(tRoot("common.listSeparator"))}
                </p>
              ) : row.original.clockable !== false ? (
                <p className="text-xs text-muted-foreground">{tRoot("jb355.columnNone")}</p>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
              {running ? (
                <p className="truncate text-xs font-medium text-tone-green-fg">
                  {tRoot("jb355.operatingLine", { name: running })}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        meta: { label: t("field.status") },
        header: sortable(t("field.status")),
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1">
            <StatusBadge
              label={t(`equipmentStatus.${row.original.status}`)}
              tone={tone(row.original.status)}
            />
            {/* An exit waiting for 验收 is still on site: both say so. */}
            {row.original.awaiting_acceptance && (
              <StatusBadge
                label={t(
                  row.original.awaiting_acceptance === "EXIT"
                    ? "equipment.exitWaiting"
                    : "equipment.entryWaiting",
                )}
                tone="warning"
              />
            )}
            {/* An exit applied for or approved, not left yet (I13). */}
            {row.original.open_exit && row.original.open_exit.status !== "SUBMITTED" && (
              <StatusBadge
                label={movementStatusText("EXIT", row.original.open_exit.status, t, tHq)}
                tone="info"
              />
            )}
          </div>
        ),
      },
      {
        accessorKey: "quantity_on_site",
        meta: { label: t("field.quantity") },
        header: () => (
          <div className="tabular text-right">
            <PlainHeader label={t("field.quantity")} />
          </div>
        ),
        cell: ({ row }) => (
          <span className="tabular block text-right">{row.original.quantity_on_site}</span>
        ),
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => (
          <p className="max-w-45 truncate">{row.original.project_name}</p>
        ),
      },
      {
        // The machine's own QR code (I24, ID59): shown, printed, downloaded.
        id: "qr",
        enableHiding: false,
        meta: { label: t("equipmentQr.column") },
        header: () => <PlainHeader label={t("equipmentQr.column")} />,
        cell: ({ row }) => (
          <span
            className="inline-flex"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-primary hover:bg-primary/10"
              title={t("equipmentQr.open")}
              aria-label={t("equipmentQr.open")}
              onClick={() => setQrMachine(row.original)}
            >
              <QrCode className="h-3.5 w-3.5" />
            </Button>
          </span>
        ),
      },
    ],
    [t, tHq, tRoot, ticked, pageMachines, todayRows, can],
  );

  const runExport = (format: "xlsx" | "pdf") =>
    exportEquipmentMovements({
      format,
      title,
      subtitle: tRoot("moduleTable.count", {
        count: movements.data?.count ?? 0,
      }),
      emptyLabel: t("state.empty"),
      query: list.query,
      summary: {
        groupBy: "unit",
        title: tRoot("exportTotals.title"),
        unitLabel: t("field.unit"),
        quantityLabel: tRoot("exportTotals.quantity"),
        note: tRoot("exportTotals.note"),
      },
      columns: [
        { key: "record_no", label: tRoot("recordNo.inOutColumn") },
        { key: "occurred_at", label: t("equipment.occurredAt") },
        { key: "project_name", label: t("field.project") },
        { key: "equipment_code", label: t("field.code") },
        { key: "equipment_name", label: t("field.name") },
        {
          key: "direction",
          label: t("equipment.directionLabel"),
          values: { ENTRY: t("direction.ENTRY"), EXIT: t("direction.EXIT") },
        },
        { key: "quantity", label: t("field.quantity") },
        { key: "unit", label: t("field.unit") },
        { key: "supplier_name", label: t("field.supplier") },
        { key: "delivery_note_no", label: t("field.deliveryNote") },
        { key: "vehicle_plate", label: t("field.vehiclePlate") },
        { key: "operator_name", label: t("field.operator") },
      ],
    });

  const tabs = (
    <div className="flex flex-wrap items-center gap-3">
      <SummaryStrip
        items={
          summary.data || summary.isError
            ? (
                [
                  "today",
                  "month",
                  "year",
                  "project_total",
                  "quantity_on_site",
                ] as const
              ).map((key) => ({
                key,
                label: t(`equipment.summary.${key}`),
                value: summary.isError ? "—" : summary.data?.[key],
              }))
            : []
        }
      />
      <QueryFailedNote query={summary} what={t("what.equipmentSummary")} />
      {/* 供应商 and 日期 (I5): with 分类 and 进退场, all at once. */}
      {!register && <SupplierDateListFilter list={list} />}
      {/* 设备清单 (I36): the numbers, then 供应商 and 在场状态 beside 分类 and search. */}
      {register && <EquipmentSupplierCountsPanel list={list} counts={supplierCounts} />}
      {register && (
        <div className="flex basis-full flex-wrap items-end gap-3">
          <SupplierDateListFilter list={list} showDates={false} noneLabel={t("equipment.supplierCounts.noSupplier")} />
          <FilterSelect
            list={list}
            param="presence"
            allLabel={t("equipment.supplierCounts.presenceAll")}
            options={(["on", "off"] as const).map((value) => ({
              value,
              label: t(`equipment.supplierCounts.presence.${value}`),
            }))}
          />
        </div>
      )}
      {/* Opened from a machine's profile (B2): its entries and exits only. */}
      {list.filters.equipment && !register && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs">
          {t("equipment.oneMachineOnly")}
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => list.setFilter("equipment", undefined)}
          >
            {tRoot("moduleTable.showAll")}
          </button>
        </p>
      )}
      {expiring && (
        <p className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
          {tRoot("moduleTable.expiringOnly")}
          <button
            type="button"
            className="font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => list.setFilter("expiring", undefined)}
          >
            {tRoot("moduleTable.showAll")}
          </button>
        </p>
      )}
      <div className="ml-auto inline-flex h-10 w-fit rounded-lg border bg-muted/30 p-1 text-sm pointer-coarse:h-11">
        {(["movements", "register"] as const).map((view) => {
          const active = (view === "register") === register;
          return (
            <button
              key={view}
              type="button"
              aria-pressed={active}
              className={`rounded-md px-3 font-medium transition ${active ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              onClick={() =>
                list.setFilters({
                  view: view === "register" ? "register" : undefined,
                  // Each table has its own filters; carrying one across gives
                  // the other table a parameter it does not read.
                  direction: undefined,
                  category: undefined,
                  uncategorised: undefined,
                  equipment_name: undefined,
                  expiring: undefined,
                  equipment: undefined,
                  supplier: undefined,
                  presence: undefined,
                  date_from: undefined,
                  date_to: undefined,
                  // 「待处理」 is the movements' (the register has none).
                  needs_action: undefined,
                })
              }
            >
              {tRoot(`moduleTable.equipmentView.${view}`)}
            </button>
          );
        })}
      </div>
    </div>
  );

  const headerAction = can("equipment.manage") ? (
    <CreateButton
      label={t("equipment.add")}
      onClick={() => setCreating(true)}
    />
  ) : undefined;

  return (
    <>
      {register ? (
        <ModuleRecordsTable
          title={title}
          countLabel={tRoot("moduleTable.count", {
            count: machines.data?.count ?? 0,
          })}
          headerAction={headerAction}
          above={
            <>
              {tabs}
              {/* 今日：只算在场设备，已离场不算 (J27). */}
              {today.data ? (
                <p className="text-sm text-muted-foreground" data-testid="equipment-today-summary">
                  {t("equipmentToday.summary", {
                    working: today.data.counts.WORKING,
                    finished: today.data.counts.FINISHED,
                    idle: today.data.counts.IDLE,
                  })}
                </p>
              ) : null}
              <QueryFailedNote query={today} what={t("equipmentToday.column")} />
            </>
          }
          list={list}
          columns={machineColumns}
          rows={machines.data?.results ?? []}
          totalCount={machines.data?.count ?? 0}
          isLoading={machines.isLoading}
          isError={machines.isError}
          storageKey={LIST_FITS.equipmentRegister.storageKey}
          phoneCard={LIST_FITS.equipmentRegister.phoneCard}
        defaultHidden={LIST_FITS.equipmentRegister.hidden}
          toolbar={
            <>
              <ProjectListFilter list={list} />
              {/* 设备名称, not 大类 / 小类 (JB96). */}
              <EquipmentNameFilter list={list} />
              {/* A sheet of QR stickers for the ticked machines (I24, ID59). */}
              <Button
                variant="outline"
                disabled={ticked.length === 0 || Boolean(stickers.busy)}
                disabledReason={ticked.length === 0 ? t("equipmentQr.tickFirst") : t("equipmentQr.preparing")}
                onClick={() =>
                  void stickers.run("preview", {
                    load: () => equipmentQrStickers(ticked),
                    title: t("equipmentQr.stickersTitle"),
                  })
                }
              >
                {stickers.busy ? <Loader2 className="animate-spin" /> : <Printer />}
                {ticked.length > 0
                  ? t("equipmentQr.printTicked", { count: ticked.length })
                  : t("equipmentQr.print")}
              </Button>
              {/* The register listed, as a file (H16, HD13). */}
              <ExportButton
                disabled={!machines.data?.count}
                disabledReason={t("state.empty")}
                title={tRoot("moduleTable.equipmentView.register")}
                onExport={async (format) =>
                  exportEquipmentRegister({
                    format,
                    title: tRoot("moduleTable.equipmentView.register"),
                    // The numbers on screen are printed at the top (I36),
                    // waited for when the export is pressed before they came.
                    subtitle: (supplierCounts.text || (await supplierCounts.exportText())) || undefined,
                    query: list.query,
                    columns: [
                      { key: "registration_no", label: t("field.plateNo") },
                      { key: "code", label: t("field.code") },
                      { key: "name", label: t("field.name") },
                      {
                        key: "status",
                        label: t("field.status"),
                        values: Object.fromEntries(
                          (["ON_SITE", "OFF_SITE", "MAINTENANCE", "RETIRED"] as const).map((code) => [
                            code,
                            t(`equipmentStatus.${code}`),
                          ]),
                        ),
                      },
                      { key: "supplier_name", label: t("field.supplier") },
                      { key: "quantity_on_site", label: t("field.quantity") },
                      { key: "project_name", label: t("field.project") },
                      { key: "road_tax_expires_on", label: t("field.roadTaxExpiresOn") },
                      { key: "certificate_expires_on", label: t("field.certificateExpiresOn") },
                      { key: "insurance_expires_on", label: t("field.insuranceExpiresOn") },
                      { key: "pma_expires_on", label: t("field.pmaExpiresOn") },
                      { key: "permit_expires_on", label: t("field.permitExpiresOn") },
                    ],
                  })
                }
              />
            </>
          }
          onOpen={setViewingMachine}
        />
      ) : (
        <ModuleRecordsTable
        corrected={{ kind: "EQUIPMENT_MOVEMENT" }}
          title={title}
          countLabel={tRoot("moduleTable.count", {
            count: movements.data?.count ?? 0,
          })}
          headerAction={headerAction}
          above={tabs}
          list={list}
          columns={movementColumns}
          rows={movements.data?.results ?? []}
          totalCount={movements.data?.count ?? 0}
          needsActionCount={movements.data?.needs_action_count}
          isLoading={movements.isLoading}
          isError={movements.isError}
          storageKey={LIST_FITS.equipmentMovements.storageKey}
        defaultHidden={LIST_FITS.equipmentMovements.hidden}
          phoneCard={LIST_FITS.equipmentMovements.phoneCard}
          pack="EQUIPMENT_MOVEMENT"
          toolbar={
            <>
              <ProjectListFilter list={list} />
              {/* 设备名称, not 大类 / 小类 (JB96). */}
              <EquipmentNameFilter list={list} />
              <FilterSelect
                list={list}
                param="direction"
                allLabel={tRoot("moduleTable.allDirections")}
                options={(["ENTRY", "EXIT"] as const).map((direction) => ({
                  value: direction,
                  label: t(`direction.${direction}`),
                }))}
              />
              {can("report.export") ? (
                <ExportButton
                  onExport={runExport}
                  disabled={!movements.data?.count}
                />
              ) : null}
            </>
          }
          onOpen={setViewingMovement}
        />
      )}

      {shownMovement && (
        <MovementRecordDialog
          movement={shownMovement}
          onClose={closeMovement}
          onShow={setViewingMovement}
          onHandover={async (movement) => {
            const machine = await getSiteEquipmentItem(movement.equipment);
            setMoving({ machine, movement });
          }}
          onCompleteProfile={(machineId) => void completeProfile(machineId)}
          onOpenMachine={async (machineId) => {
            const machine = await getSiteEquipmentItem(machineId);
            closeMovement();
            setViewingMachine(machine);
          }}
        />
      )}

      {qrMachine && <EquipmentQrDialog machine={qrMachine} onClose={() => setQrMachine(null)} />}
      {inspectingMachine && (
        <EquipmentInspectionDialog machine={inspectingMachine} onClose={() => setInspectingMachine(null)} />
      )}
      {inspectionDocument && (
        <DocumentInPlace id={inspectionDocument} onClose={() => setInspectionDocument(null)} />
      )}
      {stickers.element}

      {shownMachine && (
        <MachineRecordDialog
          machine={shownMachine}
          onClose={closeMachine}
          onEdit={setEditing}
          onChanged={(fresh) => {
            setViewingMachine(fresh);
            refresh();
          }}
          movementsLink
        />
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
      {editing && (
        <EquipmentDialog
          project={editing.project}
          equipment={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            refresh();
            const edited = editing.id;
            setEditing(null);
            // JB355 (客户 12-07 事项 8 「保存后自动更新相关资料」): the machine's
            // own window stays open with what was saved; any other closes.
            if (shownMachine?.id === edited) {
              void getSiteEquipmentItem(edited).then(setViewingMachine);
            } else {
              closeMachine();
            }
            // The entry it was completed for can now be accepted (C8).
            if (shownMovement) {
              void getEquipmentMovements({ id: shownMovement.id, page_size: 1 }).then(
                (page) => page.results[0] && setViewingMovement(page.results[0]),
              );
            }
          }}
        />
      )}
      {moving && (
        <MovementDialog
          row={moving.machine}
          movement={moving.movement}
          onClose={() => setMoving(null)}
          onSaved={() => {
            refresh();
            setMoving(null);
            closeMachine();
            closeMovement();
          }}
        />
      )}
    </>
  );
}

/**
 * Whether the office decided after the site recorded it - an acceptance (C8,
 * Q27) - rather than approving an application before the handover (B13).
 */
/**
 * One machine's original record (H16): its register entry, photographs and
 * moves. The equipment register opens it, and so does 分类管理's 查看记录, in
 * place (Lucas 10-30: 「打开每个事项的原记录，可是不要跳转页面」).
 */
export function MachineRecordDialog({
  machine,
  onClose,
  onEdit,
  onChanged,
  movementsLink = false,
}: {
  machine: SiteEquipment;
  onClose: () => void;
  onEdit: (machine: SiteEquipment) => void;
  onChanged: (fresh: SiteEquipment) => void;
  /** The link to its entries and exits, which leaves the page. */
  movementsLink?: boolean;
}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  // JB330 (事项 8): 【设备检验】 from here too, and an inspection opened in place.
  const [inspecting, setInspecting] = useState(false);
  const [inspectionDocument, setInspectionDocument] = useState<string | null>(null);
  // JB355: its entries and exits in a pop-up, on this page.
  const [movementsOpen, setMovementsOpen] = useState(false);
  return (
    <>
    <RecordDetailDialog
      title={`${machine.registration_no || machine.code} - ${machine.name}`}
      description={t(`equipmentStatus.${machine.status}`)}
      onClose={onClose}
      // The machine on its own (H16, HD13 overrides T-386's "a machine is
      // not a record kind"): its register entry, photographs and moves.
      exportRecord={{
        kind: "SITE_EQUIPMENT",
        recordId: machine.id,
        reference: machine.registration_no || machine.code,
        href: `/site-equipment?view=register&equipment=${machine.id}`,
      }}
    >
      <RecordDetailShell
        reference={machine.code}
        // Its own photographs and those from every entry and exit, on
        // one page (T-298, #20).
        photos={(machine.photos ?? []).map((shot) => ({
          id: shot.id,
          url: shot.url,
          label: shot.caption || tRoot(`moduleTable.equipmentPhotoSource.${shot.source}`),
          ...photoMeta(shot),
        }))}
        photoActions={
          can("equipment.manage") ? (
            <OfficeUpload
              onUpload={async (files) => {
                onChanged(await addEquipmentPhotos(machine.id, files));
              }}
            />
          ) : null
        }
        facts={[
          {
            label: t("field.status"),
            value: (
              <StatusBadge
                label={t(`equipmentStatus.${machine.status}`)}
                tone={tone(machine.status)}
              />
            ),
          },
          { label: t("field.project"), value: machine.project_name },
          // 车牌号码 (X4); the serial number is no longer shown.
          {
            label: t("field.plateNo"),
            value: machine.registration_no || "—",
          },
          { label: t("equipment.number"), value: machine.site_no || machine.code },
          {
            label: t("field.supplier"),
            value: machine.supplier_name,
          },
          {
            label: t("field.quantity"),
            value: machine.quantity_on_site,
          },
          {
            label: t("field.roadTaxExpiresOn"),
            value: machine.road_tax_expires_on ? df.date(machine.road_tax_expires_on) : "—",
          },
          {
            label: t("field.certificateExpiresOn"),
            value: machine.certificate_expires_on
              ? df.date(machine.certificate_expires_on)
              : "—",
          },
          {
            label: t("field.insuranceExpiresOn"),
            value: machine.insurance_expires_on
              ? df.date(machine.insurance_expires_on)
              : "—",
          },
          {
            label: t("field.pmaExpiresOn"),
            value: machine.pma_expires_on ? df.date(machine.pma_expires_on) : "—",
          },
          {
            label: t("field.permitExpiresOn"),
            value: machine.permit_expires_on ? df.date(machine.permit_expires_on) : "—",
          },
          ...(machine.description
            ? [
                {
                  label: t("field.description"),
                  value: machine.description,
                  wide: true,
                },
              ]
            : []),
        ]}
        actions={
          can("equipment.capture") || can("equipment.manage") ? (
            <div className="flex flex-col items-start gap-2">
              {/* Recorded on the phone, accepted on the movement (Q27). */}
              {machine.awaiting_acceptance && (
                <StatusBadge
                  label={t(
                    machine.awaiting_acceptance === "EXIT"
                      ? "equipment.exitWaiting"
                      : "equipment.entryWaiting",
                  )}
                  tone="warning"
                />
              )}
              {/* The record panel's size at its own width (JB166): it was a
                  full-size bar across the panel. */}
              {can("equipment.manage") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onEdit(machine)}
                >
                  <Pencil />
                  {t("action.edit")}
                </Button>
              )}
              {/* Its entries and exits (B2), listed in place (Lucas 10-30:
                  「不要跳转页面」); from 设备清单 in a pop-up - JB355 (客户 12-07
                  事项 8): 「设备登记、进退场及检验管理」 on this one page, 「无须退出
                  页面或切换其他模块」. */}
              {!movementsLink && <div className="w-full"><MachineMovements machine={machine} /></div>}
              {movementsLink && (
                <Button
                  size="sm"
                  variant="outline"
                  className="self-stretch"
                  data-slot="machine-movements-open"
                  onClick={() => setMovementsOpen(true)}
                >
                  {t("equipment.movementsLink")}
                </Button>
              )}
              {/* JB346 (客户 12-03 事项 24 「双向追溯」): its 设备工时, the page
                  opened on this machine. */}
              <Link
                href={`/equipment-operator-hours?project=${machine.project}&equipment=${machine.id}`}
                onClick={onClose}
                className="self-stretch text-center text-sm text-primary underline-offset-2 hover:underline"
                data-slot="machine-hours-link"
              >
                {tRoot("jb346.openHours")}
              </Link>
            </div>
          ) : null
        }
        // 「设备档案：利用现有右侧空白区域，显示完整检验资料、报告附件及历史检验记录」
        // (JB330, 客户 12-03 事项 8). JB355 (客户 12-07 事项 8): the machine's
        // drivers above it - bound, running it now, and every driver action in
        // a pop-up; each save reads the machine (and the register) again.
        aside={
          <>
            <MachineDriversPanel
              machine={machine}
              onChanged={() => {
                void getSiteEquipmentItem(machine.id).then(onChanged);
              }}
            />
            <EquipmentInspectionPanel
              machine={machine}
              canFile={can("inspection.record")}
              onInspect={() => setInspecting(true)}
              onOpen={(inspection) => setInspectionDocument(inspection.document)}
            />
          </>
        }
      />
    </RecordDetailDialog>
    {inspecting && <EquipmentInspectionDialog machine={machine} onClose={() => setInspecting(false)} />}
    {inspectionDocument && (
      <DocumentInPlace id={inspectionDocument} onClose={() => setInspectionDocument(null)} />
    )}
    {movementsOpen && (
      <Dialog open onOpenChange={(open) => !open && setMovementsOpen(false)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" data-testid="machine-movements-dialog">
          <DialogHeader>
            <DialogTitle>
              {tRoot("jb355.movements.title", { machine: `${machine.site_no || machine.code} ${machine.name}` })}
            </DialogTitle>
          </DialogHeader>
          <MachineMovements machine={machine} emptyLabel={tRoot("jb355.movements.empty")} />
        </DialogContent>
      </Dialog>
    )}
    </>
  );
}

/** The list's and the in-place window's refresh after a change to a machine or a move. */
function refreshEquipment(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: ["site-equipment"] });
  void qc.invalidateQueries({ queryKey: ["equipment-movements"] });
  void qc.invalidateQueries({ queryKey: ["equipment-summary"] });
}

/**
 * One entry or exit's full record (设备进出场): facts, photographs, the
 * acceptance, 改正, 修改记录, 沟通 and 确认归档. The movement list opens it,
 * and so does 分类管理's 查看记录 through `EquipmentMovementInPlace` - the
 * same window, so the two cannot drift (Lucas 10-30: 「不要跳转页面」).
 */
function MovementRecordDialog({
  movement: shownMovement,
  onClose,
  onShow,
  onHandover,
  onCompleteProfile,
  onOpenMachine,
}: {
  movement: EquipmentMovement;
  onClose: () => void;
  /** The movement as the server now has it, after a change made here. */
  onShow: (fresh: EquipmentMovement) => void;
  /** 「直接交接」 of an application from before the one-step flow. */
  onHandover: (movement: EquipmentMovement) => void | Promise<void>;
  /** 「补齐档案」: the machine's profile, from an entry waiting for acceptance. */
  onCompleteProfile: (machineId: string) => void;
  /**
   * JB346 (客户 12-03 事项 24 「双向追溯」): back to the machine's own record
   * (设备档案), which lists this movement - offered on 设备进退场's own list.
   */
  onOpenMachine?: (machineId: string) => void;
}) {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const qc = useQueryClient();
  // After a correction (I30): the open movement shows its new values.
  const refreshMovement = async () => {
    const page = await getEquipmentMovements({ id: shownMovement.id, page_size: 1 });
    if (page.results[0]) onShow(page.results[0]);
    refreshEquipment(qc);
  };
  return (
    <RecordDetailDialog
      title={`${shownMovement.equipment_registration_no || shownMovement.equipment_code} - ${shownMovement.equipment_name}`}
      recordNo={shownMovement.record_no}
      description={`${t(`direction.${shownMovement.direction}`)} · ${df.dateTime(shownMovement.occurred_at)}`}
      exportRecord={{
        kind: "EQUIPMENT_MOVEMENT",
        recordId: shownMovement.id,
        reference: `${shownMovement.equipment_code}-${shownMovement.direction}`,
      }}
      onClose={onClose}
    >
      <RecordDetailShell
        reference={`${shownMovement.equipment_code}-${shownMovement.direction}`}
        // 记录人 (E8): who recorded it, with a number to call.
        recorder={<RecordRecorder record={shownMovement} />}
        facts={[
          {
            label: t("equipment.directionLabel"),
            value: (
              <StatusBadge
                label={t(`direction.${shownMovement.direction}`)}
                tone={
                  shownMovement.direction === "ENTRY"
                    ? "positive"
                    : "neutral"
                }
              />
            ),
          },
          {
            label: t("field.status"),
            value: (
              <StatusBadge
                label={movementStatusText(shownMovement.direction, shownMovement.status, t, tHq)}
                tone={movementTone(shownMovement.status)}
              />
            ),
          },
          ...(shownMovement.requested_by_name
            ? [{ label: t("equipment.requestedBy"), value: shownMovement.requested_by_name }]
            : []),
          ...(shownMovement.approved_by_name
            ? [
                {
                  // 验收人 since the one-step flow (the office decides
                  // after the site); 审批人 on an application from before.
                  label: t(
                    acceptedAfterSubmission(shownMovement)
                      ? "equipment.acceptedBy"
                      : "equipment.reviewedBy",
                  ),
                  value: `${shownMovement.approved_by_name}${shownMovement.approved_at ? ` · ${df.dateTime(shownMovement.approved_at)}` : ""}`,
                },
              ]
            : []),
          ...(shownMovement.review_note
            ? [
                {
                  label: t(
                    shownMovement.status === "REJECTED"
                      ? "equipment.acceptance.reason"
                      : "equipment.returnReason",
                  ),
                  value: shownMovement.review_note,
                  wide: true,
                },
              ]
            : []),
          // The office's final 确认 of an exit approved first (I13).
          ...(shownMovement.accepted_by_name
            ? [
                {
                  label: t("equipment.acceptedBy"),
                  value: `${shownMovement.accepted_by_name}${shownMovement.accepted_at ? ` · ${df.dateTime(shownMovement.accepted_at)}` : ""}`,
                },
              ]
            : []),
          ...(shownMovement.acceptance_note
            ? [
                {
                  label: t("equipment.acceptance.reason"),
                  value: shownMovement.acceptance_note,
                  wide: true,
                },
              ]
            : []),
          {
            label: t("field.project"),
            value: shownMovement.project_name,
          },
          {
            label: t("field.name"),
            value: onOpenMachine ? (
              <span className="flex flex-wrap items-center gap-2">
                <span>{`${shownMovement.equipment_name} · ${shownMovement.equipment_registration_no || shownMovement.equipment_code}`}</span>
                <Button size="sm" variant="outline" onClick={() => onOpenMachine(shownMovement.equipment)}>
                  {tRoot("jb346.openMachine")}
                </Button>
              </span>
            ) : (
              `${shownMovement.equipment_name} · ${shownMovement.equipment_registration_no || shownMovement.equipment_code}`
            ),
          },
          // One movement is one machine (F3, Q27); a record from before
          // that in another quantity still says how many.
          ...(Number(shownMovement.quantity) !== 1
            ? [
                {
                  label: t("field.quantity"),
                  value: `${shownMovement.quantity} ${shownMovement.unit}`,
                },
              ]
            : []),
          {
            label: t("equipment.occurredAt"),
            value: df.dateTime(shownMovement.occurred_at),
          },
          {
            label: t("field.operator"),
            value: shownMovement.operator_name,
          },
          {
            label: t("field.supplier"),
            value: shownMovement.supplier_name,
          },
          {
            label: t("field.vehiclePlate"),
            value: shownMovement.vehicle_plate,
          },
          ...(shownMovement.latitude && shownMovement.longitude
            ? [
                {
                  label: t("field.location"),
                  value: `${shownMovement.latitude}, ${shownMovement.longitude}`,
                },
              ]
            : []),
          ...(shownMovement.notes
            ? [
                {
                  // Why it went, for an exit (Q27); a remark otherwise.
                  label: t(
                    shownMovement.direction === "EXIT"
                      ? "equipment.exitReason"
                      : "field.notes",
                  ),
                  value: shownMovement.notes,
                  wide: true,
                },
              ]
            : []),
        ]}
        photos={shownMovement.photos.map((photo) => ({
          id: photo.id,
          url: photo.watermarked || photo.image,
          // An exit's application photographs apart from its handover's
          // (I13), as material leaving site keeps them.
          label: [
            photo.stage === "APPLICATION" ? t("equipmentExit.photoStage.APPLICATION") : "",
            photo.kind === "SIGNATURE"
              ? t("equipmentExit.signaturePhoto")
              : tRoot(
                  `moduleTable.equipmentPhoto.${photo.kind in PHOTO_KIND ? photo.kind : "OTHER"}`,
                ),
          ]
            .filter(Boolean)
            .join(" · "),
          // A signature kept among the photographs (an exit queued by an
          // older phone): ink on white, whole (JB172).
          ...(photo.kind === "SIGNATURE" ? { paper: true } : {}),
          // The photo's own time and fix, else the entry's (2026-10-09).
          ...photoMeta(photo, shownMovement),
        }))}
        photoActions={
          can("equipment.manage") ? (
            <OfficeUpload
              onUpload={async (files) => {
                const fresh = await addEquipmentMovementPhotos(shownMovement.id, files);
                onShow(fresh);
                refreshEquipment(qc);
              }}
            />
          ) : null
        }
        panel={
          <div className="flex flex-col gap-3">
          {/* The Return Note an exit is approved on (I13), as on
              material leaving site. */}
          {shownMovement.direction === "EXIT" &&
            (shownMovement.has_return_note || shownMovement.status === "PENDING") && (
              <ReturnNotePanel
                machine
                row={equipmentReturnNoteSource(shownMovement, t("equipmentExit.unitMachine"))}
              />
            )}
          <section className="rounded-lg border bg-card p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {tRoot("moduleTable.deliveryPanel")}
            </h3>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
              {/* An exit has no DO since J38-3; an old one still shows its own. */}
              {shownMovement.direction !== "EXIT" || shownMovement.delivery_note_no ? (
                <>
                  <dt className="text-muted-foreground">
                    {t("field.deliveryNote")}
                  </dt>
                  <dd className="break-words font-medium">
                    {shownMovement.delivery_note_no || "—"}
                  </dd>
                </>
              ) : null}
              <dt className="text-muted-foreground">
                {shownMovement.supplier_from_equipment
                  ? t("equipmentExit.supplierFromMachine")
                  : t("field.supplier")}
              </dt>
              <dd className="break-words font-medium">
                {shownMovement.supplier_name || "—"}
              </dd>
              <dt className="text-muted-foreground">
                {t("field.vehiclePlate")}
              </dt>
              <dd className="font-medium">
                {shownMovement.vehicle_plate || "—"}
              </dd>
            </dl>
          </section>
          </div>
        }
        signatures={(
          [
            ["siteSignature", shownMovement.receiver_signature],
            ["supplierSignature", shownMovement.supplier_signature],
          ] as const
        )
          .filter(([, source]) => Boolean(source))
          .map(([who, source]) => ({ label: t(`equipment.${who}`), url: source as string }))}
        actions={
          <div className="space-y-3">
            {/* Accept an entry or an exit (C8, Q27), or hand over an
                application from before directly (「直接交接」). */}
            <EquipmentMovementActions
              movement={shownMovement}
              onDone={(row) => onShow(row)}
              onHandover={onHandover}
              onCompleteProfile={onCompleteProfile}
            />
            {/* One row at the panel's size (JB166): they were stretched
                across the panel, one under another, two sizes. */}
            <div className="flex flex-wrap items-center gap-2 empty:hidden">
              {/* 【改正】 (I30): name, supplier, DO, plate, quantity… with a reason. */}
              <RecordCorrectionButton
                kind="EQUIPMENT_MOVEMENT"
                recordId={shownMovement.id}
                onCorrected={() => void refreshMovement()}
              />
              <AddToPackageButton
                kind="EQUIPMENT_MOVEMENT"
                recordId={shownMovement.id}
                projectId={shownMovement.project}
                reference={`${shownMovement.equipment_code} - ${shownMovement.equipment_name}`}
              />
            </div>
          </div>
        }
        corrections={
          <RecordCorrectionHistory kind="EQUIPMENT_MOVEMENT" recordId={shownMovement.id} />
        }
        conversation={{
          kind: "EQUIPMENT_MOVEMENT",
          recordId: shownMovement.id,
        }}
        // JB217: 出门条批准（安全经理） · 外部审批 · 门岗放行 - an exit only (D1).
        exitPass={shownMovement.direction === "EXIT" ? { kind: "EQUIPMENT_MOVEMENT", recordId: shownMovement.id } : null}
        // 【确认归档】 with the movement itself (C4), once it is done.
        closure={{ kind: "EQUIPMENT_MOVEMENT", recordId: shownMovement.id }}
      />
    </RecordDetailDialog>
  );
}

/**
 * One movement opened by its id over whatever page the reader is on
 * (分类管理 → 查看记录, Lucas 10-30). Its handover and the machine's profile
 * open as windows here too; nothing leaves the page.
 */
/**
 * A machine's 进场 / 退场 inside its window, where the window may not leave
 * the page (分类管理 → 查看记录): each opens its own record - 验收, 确认归档,
 * 更正, 沟通 - over it (Lucas 10-30: 「我的原记录是指可以归档验收那些」).
 */
function MachineMovements({ machine, emptyLabel }: { machine: SiteEquipment; emptyLabel?: string }) {
  const t = useTranslations("contractorOps");
  const tHq = useTranslations("jb369");
  const df = useDateFormat();
  const [opened, setOpened] = useState<string | null>(null);
  // query-failure: the machine's own record still shows; only this list is left out.
  const movements = useQuery({
    queryKey: ["equipment-movements", "machine", machine.id],
    queryFn: () => getEquipmentMovements({ equipment: machine.id, page_size: 50 }),
  });
  const rows = movements.data?.results ?? [];
  // In its own pop-up (JB355) an empty list says so; in place it is left out.
  if (rows.length === 0) {
    return emptyLabel && movements.isSuccess ? <p className="text-sm text-muted-foreground">{emptyLabel}</p> : null;
  }
  return (
    <div className="space-y-1">
      <p className="text-xs font-semibold text-muted-foreground">{t("equipment.movementsLink")}</p>
      <ul className="divide-y rounded-md border">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-muted/40"
              onClick={() => setOpened(row.id)}
            >
              <span>
                {t(`direction.${row.direction}`)} · {df.dateTime(row.occurred_at)}
              </span>
              <span className="text-xs text-muted-foreground">
                {movementStatusText(row.direction, row.status, t, tHq)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {opened && <EquipmentMovementInPlace id={opened} onClose={() => setOpened(null)} />}
    </div>
  );
}

export function EquipmentMovementInPlace({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const qc = useQueryClient();
  // The key a link to one movement reads too; under "equipment-movements",
  // so every change made in the window refreshes it.
  const queryKey = ["equipment-movements", "one", id];
  const movement = useQuery({
    queryKey,
    queryFn: () => getEquipmentMovements({ id, page_size: 1 }),
  });
  const [editing, setEditing] = useState<SiteEquipment | null>(null);
  const [moving, setMoving] = useState<{ machine: SiteEquipment; movement: EquipmentMovement } | null>(null);
  const shown = movement.data?.results[0] ?? null;
  const show = (fresh: EquipmentMovement) =>
    qc.setQueryData<Awaited<ReturnType<typeof getEquipmentMovements>>>(queryKey, (page) =>
      page ? { ...page, results: [fresh] } : page,
    );
  if (!shown) {
    return (
      <RecordDetailDialog title={tRoot("nav.submodule.siteEquipment")} onClose={onClose}>
        <div className="flex min-h-40 items-center justify-center">
          {movement.isError || movement.data ? (
            <p className="text-sm text-destructive">{t("state.loadError")}</p>
          ) : (
            <Loader2 className="size-7 animate-spin text-primary" />
          )}
        </div>
      </RecordDetailDialog>
    );
  }
  return (
    <>
      <MovementRecordDialog
        movement={shown}
        onClose={onClose}
        onShow={show}
        onHandover={async (row) => {
          const machine = await getSiteEquipmentItem(row.equipment);
          setMoving({ machine, movement: row });
        }}
        onCompleteProfile={(machineId) => void getSiteEquipmentItem(machineId).then(setEditing)}
      />
      {editing && (
        <EquipmentDialog
          project={editing.project}
          equipment={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            // The entry it was completed for can now be accepted (C8).
            refreshEquipment(qc);
            setEditing(null);
          }}
        />
      )}
      {moving && (
        <MovementDialog
          row={moving.machine}
          movement={moving.movement}
          onClose={() => setMoving(null)}
          onSaved={() => {
            refreshEquipment(qc);
            setMoving(null);
            onClose();
          }}
        />
      )}
    </>
  );
}

function acceptedAfterSubmission(movement: EquipmentMovement) {
  if (!movement.approved_at || !movement.completed_at) return false;
  return new Date(movement.approved_at).getTime() >= new Date(movement.completed_at).getTime();
}

const PHOTO_KIND = {
  EQUIPMENT: 1,
  DELIVERY_NOTE: 1,
  VEHICLE: 1,
  OTHER: 1,
} as const;

/* ------------------------------------------------------------------ */
/* 工程进度                                                             */
/* ------------------------------------------------------------------ */

/**
 * The progress records, as a list (现场照片 → 进度记录, 2026-10 B17).
 *
 * `above` is the page's tabs: the record list is one view of the progress
 * page now. The phases are managed on the 施工分类 tab, so they are no longer
 * chips here.
 */
export function SiteProgressOffice({ above }: { above?: React.ReactNode } = {}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const percent = usePercentText();
  const { can } = useAuth();
  const qc = useQueryClient();
  // No category filter (2026-10 B1, X5): progress has no categories.
  const list = useListQuery(["project", "phase", "status"]);
  const project = list.filters.project ?? "";
  const rows = useQuery({
    queryKey: ["site-progress", "office", list.query],
    // JB429 (客户 12-17 事项 2 「工程进度记录清单只显示实际施工进度记录及相关照片」):
    // the rain records are in 雨天记录, and the cards above count as this list does.
    queryFn: () => getSiteProgressRecords({ ...list.query, rain: "0" }),
  });
  const phases = useQuery({
    queryKey: ["construction-phases", project],
    queryFn: () =>
      getConstructionPhases({ project: project || undefined, page_size: 200 }),
  });
  const summary = useQuery({
    queryKey: ["site-progress-summary", project],
    queryFn: () => getSiteProgressSummary(project || undefined),
  });
  const searchParams = useSearchParams();
  const [addingRecord, setAddingRecord] = useState(
    searchParams.get("create") === "1",
  );
  const [viewing, setViewing] = useState<SiteProgressRecord | null>(null);
  // 「＋新增施工分类」 from the filter (H14, HD3).
  const [addingPhase, setAddingPhase] = useState(false);
  // The record's window (`ProgressRecordDialog`) keeps its own figure
  // correction form, so another record opens with its figure shown.
  const openRecord = (row: SiteProgressRecord | null) => setViewing(row);
  // The open record follows the list, so a photo or a remark added to it
  // shows without closing and reopening.
  const shown = viewing
    ? (rows.data?.results.find((row) => row.id === viewing.id) ?? viewing)
    : null;
  const total = rows.data?.count ?? 0;
  const title = tRoot("nav.submodule.progressRecords");
  const noPhases =
    !!project && !phases.isLoading && !phases.isError && !phases.data?.count;

  const columns = useMemo<ColumnDef<SiteProgressRecord, unknown>[]>(
    () => [
      // 记录编号 (I6): PG-<project>-001.
      {
        accessorKey: "record_no",
        meta: { label: tRoot("recordNo.column") },
        header: () => <PlainHeader label={tRoot("recordNo.column")} />,
        cell: ({ row }) => <RecordNo value={row.original.record_no} />,
      },
      {
        accessorKey: "captured_at",
        meta: { label: t("progress.capturedAt") },
        header: sortable(t("progress.capturedAt")),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="tabular text-muted-foreground">
              {df.dateTime(row.original.captured_at)}
            </span>
            {row.original.latitude && row.original.longitude ? (
              <MapPin
                className="h-3 w-3 text-success"
                aria-label={tRoot("moduleTable.located")}
              />
            ) : null}
          </div>
        ),
      },
      // The record's photograph beside its main column (E3).
      photoColumn<SiteProgressRecord>({
        label: tRoot("moduleTable.photos"),
        icon: ChartNoAxesCombined,
        reference: (row) => row.phase_name ?? row.record_no ?? "",
        photos: (row) => rowPhotos(row.photos, row.phase_name ?? row.record_no ?? "", row),
      }),
      {
        id: "phase__name",
        accessorFn: (row) => row.phase_name,
        meta: { label: t("field.phase") },
        header: sortable(t("field.phase")),
        cell: ({ row }) => (
          <span className="inline-flex flex-wrap items-center gap-1.5 font-medium text-foreground">
            {/* 待归类 (J40): the office files it from 【改正】 in the detail. */}
            {row.original.phase_name ?? (
              <StatusBadge label={t("progress.unclassified")} tone="warning" />
            )}
          </span>
        ),
      },
      // The site's note (H14): on the list, not only in the detail.
      {
        id: "description",
        meta: { label: t("progress.note") },
        header: () => <PlainHeader label={t("progress.note")} />,
        cell: ({ row }) =>
          row.original.description ? (
            <p className="line-clamp-2 max-w-60 text-sm" title={row.original.description}>
              {row.original.description}
            </p>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: "percent_complete",
        meta: { label: t("field.percentComplete") },
        header: () => <PlainHeader label={t("field.percentComplete")} />,
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            {/* 「未填」 with no bar when the site left it out (HD2). */}
            {hasPercent(row.original.percent_complete) ? (
              <div className="flex w-28 items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{
                      width: `${Math.min(100, Number(row.original.percent_complete))}%`,
                    }}
                  />
                </div>
                <span className="tabular text-xs">
                  {percent(row.original.percent_complete)}
                </span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                {percent(row.original.percent_complete)}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "status",
        meta: { label: t("field.status") },
        header: sortable(t("field.status")),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`progressStatus.${row.original.status}`)}
            tone={tone(row.original.status)}
          />
        ),
      },
      {
        accessorKey: "submitted_by_name",
        meta: { label: t("progress.submittedBy") },
        header: () => <PlainHeader label={t("progress.submittedBy")} />,
        cell: ({ row }) => row.original.submitted_by_name || "—",
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => (
          <p className="max-w-45 truncate">{row.original.project_name}</p>
        ),
      },
    ],
    [t, tRoot, df, percent],
  );

  const runExport = (format: "xlsx" | "pdf") =>
    exportSiteProgressRecords({
      format,
      title,
      subtitle: tRoot("moduleTable.count", { count: total }),
      emptyLabel: t("state.empty"),
      query: { ...list.query, rain: "0" },
      columns: [
        { key: "record_no", label: tRoot("recordNo.column") },
        { key: "captured_at", label: t("progress.capturedAt") },
        { key: "project_name", label: t("field.project") },
        { key: "phase_name", label: t("field.phase") },
        { key: "percent_complete", label: t("field.percentComplete") },
        { key: "description", label: t("field.description") },
        {
          key: "status",
          label: t("field.status"),
          values: Object.fromEntries(
            PROGRESS_STATES.map((state) => [
              state,
              t(`progressStatus.${state}`),
            ]),
          ),
        },
        { key: "submitted_by_name", label: t("progress.submittedBy") },
        { key: "confirmed_by_name", label: t("progress.confirmedBy") },
        { key: "confirmed_at", label: t("progress.confirmedAt") },
        { key: "latitude", label: t("field.latitude") },
        { key: "longitude", label: t("field.longitude") },
      ],
    });

  // The running totals; the phases themselves are on the 施工分类 tab (B17).
  const phaseStrip = (
    <>
      {above}
      <SummaryStrip
        items={
          summary.data || summary.isError
            ? [
                ...(["today", "month", "year", "total"] as const).map((key) => ({
                  key,
                  label: t(`progress.summary.${key}`),
                  value: summary.isError ? "—" : summary.data?.[key],
                })),
                // One project at a time: the phases and their weights belong
                // to a project (D-127).
                ...(project
                  ? [
                      {
                        key: "weighted",
                        label: t("progress.summary.weighted"),
                        value:
                          summary.isError || summary.data?.weighted_progress == null
                            ? "—"
                            : `${summary.data.weighted_progress}%`,
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
      <QueryFailedNote query={summary} what={t("what.progressSummary")} />
      <QueryFailedNote query={phases} what={t("what.phases")} />
      {noPhases && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-panel-border p-3">
          <p className="text-sm text-muted-foreground">
            {t("progress.noPhasesHelp")}
          </p>
          {can("progress.manage") && (
            <Button asChild variant="outline">
              <Link href={`/progress?tab=phases&project=${encodeURIComponent(project)}`}>
                <ListTree />
                {t("progress.addFirstPhase")}
              </Link>
            </Button>
          )}
        </div>
      )}
    </>
  );

  return (
    <>
      <ModuleRecordsTable
        corrected={{ kind: "PROGRESS" }}
        title={title}
        countLabel={tRoot("moduleTable.count", { count: total })}
        headerAction={
          can("progress.manage") ? (
            <CreateButton
              label={t("progress.addRecord")}
              icon={<Camera className="h-4 w-4" />}
              onClick={() => setAddingRecord(true)}
            />
          ) : undefined
        }
        above={phaseStrip}
        list={list}
        columns={columns}
        rows={rows.data?.results ?? []}
        totalCount={total}
        isLoading={rows.isLoading}
        isError={rows.isError}
        storageKey={LIST_FITS.siteProgress.storageKey}
        phoneCard={LIST_FITS.siteProgress.phoneCard}
        defaultHidden={LIST_FITS.siteProgress.hidden}
        pack="PROGRESS"
        toolbar={
          <>
            <ProjectListFilter list={list} />
            <FilterSelect
              list={list}
              param="phase"
              allLabel={tRoot("moduleTable.allPhases")}
              options={(phases.data?.results ?? []).filter((phase) => !phase.is_rain).map((phase) => ({
                value: phase.id,
                label: `${phase.code} · ${phase.name}`,
              }))}
              onAdd={
                can("progress.manage")
                  ? { label: t("progress.newPhase.add"), onSelect: () => setAddingPhase(true) }
                  : undefined
              }
            />
            <FilterSelect
              list={list}
              param="status"
              allLabel={tRoot("moduleTable.allStatuses")}
              options={PROGRESS_STATES.map((state) => ({
                value: state,
                label: t(`progressStatus.${state}`),
              }))}
            />
            {can("report.export") ? (
              <ExportButton onExport={runExport} disabled={total === 0} />
            ) : null}
          </>
        }
        onOpen={openRecord}
      />

      {shown && (
        <ProgressRecordDialog
          // A new record opens with its figure shown, not mid-correction.
          key={shown.id}
          record={shown}
          onClose={() => openRecord(null)}
          onShow={setViewing}
        />
      )}

      {addingPhase && (
        <NewPhaseDialog
          project={project}
          onClose={() => setAddingPhase(false)}
          onCreated={(phase) => {
            setAddingPhase(false);
            list.setFilters({ project: phase.project, phase: phase.id });
          }}
        />
      )}

      {addingRecord && (
        <ProgressDialog
          project={project}
          onClose={() => setAddingRecord(false)}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ["site-progress"] });
            void qc.invalidateQueries({ queryKey: ["site-progress-summary"] });
            setAddingRecord(false);
          }}
        />
      )}
    </>
  );
}

/** A progress record's name: its stage, else its number, and the figure. */
function useProgressReference() {
  const t = useTranslations("contractorOps");
  const percent = usePercentText();
  // 待归类 (J40): a record the phone sent without a 施工分类 reads by its
  // record number until the office files it.
  return (row: SiteProgressRecord) =>
    // A rain record (JB192) has no percentage to speak of: it reads by its own
    // line, 「Rainy Weather 14:05–15:10 (1h 05m)」, not 「Rainy Weather / 未填」.
    row.is_rain
      ? row.description || row.phase_name || row.record_no || ""
      : `${row.phase_name ?? row.record_no ?? t("progress.unclassified")} / ${percent(row.percent_complete)}`;
}

/**
 * One progress record's full record (工程进度 / 现场记录): the figure the
 * office corrects in place, photographs, 备注, 改正, 修改记录, 沟通 and
 * 确认归档. The progress list opens it, and so does 分类管理's 查看记录
 * through `ProgressInPlace` - one window, so the two cannot drift.
 *
 * A rain record (JB192) is a progress record: the same window, with its rain
 * section on top - start and stop with each photo's GPS and the duration -
 * its photos named 「开始下雨」 / 「雨停」, and 【作废】. A voided one is
 * deleted (JB198), so the window closes once it is voided.
 */
export function ProgressRecordDialog({
  record: shown,
  onClose,
  onShow,
}: {
  record: SiteProgressRecord;
  onClose: () => void;
  /** The record as the server now has it, after a change made here. */
  onShow: (fresh: SiteProgressRecord) => void;
}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can, user } = useAuth();
  // 【备注】 is a consultant's too (JB210, Lucas 11-16 Q1 = A): a dated note under
  // his name; the record itself stays the contractor's.
  const mayRemark = can("progress.confirm") || user?.account_type === "CONSULTANT";
  const qc = useQueryClient();
  const reference = useProgressReference();
  // The 实际完成比例 correction form, open in place of the figure (2026-10-09).
  const [editingPercent, setEditingPercent] = useState(false);
  // JB346: the 日报告 and the 施工计划 activity that hold this record, opened here.
  const [openedReport, setOpenedReport] = useState<string | null>(null);
  const [openedTask, setOpenedTask] = useState<NonNullable<SiteProgressRecord["schedule_tasks"]>[number] | null>(
    null,
  );
  // The list, the weighted figure and anything showing a record, refreshed
  // after a change to one (a correction, or the 【确认】 that archives it).
  const refreshProgress = () => {
    void qc.invalidateQueries({ queryKey: ["site-progress"] });
    void qc.invalidateQueries({ queryKey: ["site-progress-summary"] });
  };
  // A06: an archived progress record took no more photographs - until
  // Lucas 10-30 evening (`ARCHIVE_LOCKS_CHANGES`); again on a project MSE
  // locked (「归档后锁定记录」, JB214-3d).
  const archiveLocks = useArchiveLocksChanges(shown.project);
  const shownArchived = useRecordArchived("PROGRESS", shown.id) && archiveLocks;
  // Rainy Weather (JB192): empty for any other progress record. Its
  // 「意见 / 备注」 (JB199) saved here keeps the window open on the answer.
  const rainFacts = useRainFacts(shown, (fresh) => {
    onShow(fresh);
    refreshProgress();
  });
  const rainPhotoLabel = useRainPhotoLabel(shown);
  return (
    <RecordDetailDialog
      title={reference(shown)}
      recordNo={shown.record_no}
      description={shown.project_name}
      exportRecord={{
        kind: "PROGRESS",
        recordId: shown.id,
        reference: reference(shown),
      }}
      onClose={onClose}
    >
      <RecordDetailShell
        reference={reference(shown)}
        // 记录人 (E8): who recorded it, with a number to call.
        recorder={<RecordRecorder record={shown} />}
        facts={[
          ...rainFacts,
          {
            label: t("field.status"),
            // A rain record is 有效; nothing about it waits to be confirmed.
            value: shown.is_rain || shown.is_voided ? (
              <RainStatus />
            ) : (
              <StatusBadge
                label={t(`progressStatus.${shown.status}`)}
                tone={tone(shown.status)}
              />
            ),
          },
          { label: t("field.project"), value: shown.project_name },
          {
            label: t("field.phase"),
            value: shown.phase_name ?? (
              <StatusBadge label={t("progress.unclassified")} tone="warning" />
            ),
          },
          // No 实际完成比例 on a rain record: it measures the rain, not the works.
          ...(shown.is_rain ? [] : [{
            label: t("field.percentComplete"),
            // The office corrects the figure in place (2026-10-09).
            value: (
              <ProgressPercentFact
                key={shown.id}
                record={shown}
                canEdit={can("progress.confirm")}
                editing={editingPercent}
                onEditingChange={setEditingPercent}
                onSaved={(fresh) => {
                  onShow(fresh);
                  refreshProgress();
                  void qc.invalidateQueries({ queryKey: ["record-corrections", "PROGRESS", fresh.id] });
                }}
              />
            ),
            wide: editingPercent,
          }]),
          {
            label: t("progress.submittedBy"),
            value: shown.submitted_by_name,
          },
          {
            label: t("progress.capturedAt"),
            value: df.dateTime(shown.captured_at),
          },
          ...(shown.confirmed_by_name
            ? [
                {
                  label: t("progress.confirmedBy"),
                  value: `${shown.confirmed_by_name}${shown.confirmed_at ? ` · ${df.dateTime(shown.confirmed_at)}` : ""}`,
                },
              ]
            : []),
          // JB346: the 日报告 that hold this record, each opening its book.
          ...(shown.daily_reports?.length
            ? [
                {
                  label: tRoot("jb346.dailyReports"),
                  // Opened over this window, never leaving the page (Lucas 10-30).
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      {shown.daily_reports.map((report) => (
                        <Button
                          key={report.id}
                          size="sm"
                          variant="outline"
                          data-slot="progress-daily-report"
                          onClick={() => setOpenedReport(report.id)}
                        >
                          {/* Its number and its day - its 日报天气 line is the weather alone (JB352). */}
                          {[report.record_no, report.report_date ? df.date(report.report_date) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </Button>
                      ))}
                    </span>
                  ),
                  wide: true,
                },
              ]
            : []),
          // JB346 (客户 11-26 「施工计划…双向关联」): the plan activities that
          // used this record, each opening its own 关联记录 on 施工计划.
          ...(shown.schedule_tasks?.length
            ? [
                {
                  label: tRoot("jb346.scheduleTasks"),
                  value: (
                    <span className="flex flex-col items-start gap-1">
                      {shown.schedule_tasks.map((task) => (
                        <Button
                          key={task.id}
                          size="sm"
                          variant="outline"
                          data-slot="progress-schedule-task"
                          onClick={() => setOpenedTask(task)}
                        >
                          {`${task.wbs_code} ${task.name} · ${task.plan_name}`}
                        </Button>
                      ))}
                    </span>
                  ),
                  wide: true,
                },
              ]
            : []),
          {
            label: t("field.description"),
            value: shown.description || t("state.noDescription"),
            wide: true,
          },
          ...(shown.review_note
            ? [
                {
                  label: tRoot("moduleTable.reviewNote"),
                  value: shown.review_note,
                  wide: true,
                },
              ]
            : []),
        ]}
        photos={shown.photos.map((photo, index) => ({
          id: photo.id,
          url: photo.watermarked || photo.image,
          label: rainPhotoLabel(photo.id) || photo.caption || `${t("field.photos")} ${index + 1}`,
          ...photoMeta(photo, shown),
        }))}
        photoActions={
          can("progress.confirm") && !shownArchived ? (
            <OfficeUpload
              onUpload={async (files) => {
                const fresh = await addProgressPhotos(shown.id, files);
                onShow(fresh);
                void qc.invalidateQueries({ queryKey: ["site-progress"] });
              }}
            />
          ) : null
        }
        panel={
          <section className="rounded-lg border bg-card p-3">
            {/* A record filed before 2026-10 keeps its category, shown
                as it was; nothing new is filed (B1). */}
            {shown.category_name && (
              <>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("field.category")}
                </h3>
                <p className="text-sm font-medium">{shown.category_name}</p>
              </>
            )}
            {(shown.remarks ?? []).length > 0 && (
              <div className="mt-3 border-t pt-2">
                <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {tRoot("moduleTable.remarks")}
                </h3>
                <ul className="space-y-1.5">
                  {(shown.remarks ?? []).map((remark) => (
                    <li key={remark.id} className="text-xs">
                      <p className="whitespace-pre-wrap">{remark.body}</p>
                      <p className="text-muted-foreground">
                        {remark.author_name ?? "—"} · {df.dateTime(remark.created_at)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {mayRemark && (
              <ProgressRemarkBox
                onSave={async (body) => {
                  const fresh = await addProgressRemark(shown.id, body);
                  onShow(fresh);
                  void qc.invalidateQueries({ queryKey: ["site-progress"] });
                }}
              />
            )}
            {/* 【改正】 (I30): the stage and the note; the figure is
                corrected beside it, in the facts. */}
            <RecordCorrectionButton
              kind="PROGRESS"
              recordId={shown.id}
              onCorrected={refreshProgress}
            />
            {/* A voided rain record cannot be packed (JB192 做法 二.6). */}
            {shown.is_voided ? null : (
              <AddToPackageButton
                kind="PROGRESS"
                recordId={shown.id}
                projectId={shown.project}
                reference={reference(shown)}
              />
            )}
            {/* 【作废】: only on a rain record, for whoever confirms progress.
                The record is then deleted (JB198), so its window closes. */}
            <RainVoidButton
              record={shown}
              onVoided={() => {
                refreshProgress();
                onClose();
              }}
            />
          </div>
        }
        // Every change (I30): 实际完成比例, the stage and the note -
        // old → new, who, when, why.
        corrections={<RecordCorrectionHistory kind="PROGRESS" recordId={shown.id} />}
        conversation={{ kind: "PROGRESS", recordId: shown.id }}
        // 【确认归档】 with the record itself (C4). The list reads the
        // closure for its status, so it is refreshed at once (2026-10-09).
        closure={{ kind: "PROGRESS", recordId: shown.id, onConfirmed: refreshProgress }}
      />
      {openedReport ? (
        <DailyReportBook key={openedReport} report={openedReport} onClose={() => setOpenedReport(null)} />
      ) : null}
      {openedTask ? (
        <LinkedRecordsDialog
          // Only its number, name and id are read (JB273's 关联记录 window).
          task={{ id: openedTask.id, wbs_code: openedTask.wbs_code, name: openedTask.name } as ScheduleTask}
          onClose={() => setOpenedTask(null)}
        />
      ) : null}
    </RecordDetailDialog>
  );
}

/**
 * One progress record by its id. The list reads `id` once the server filters
 * on it (the answer is checked, so an unfiltered page is never taken for
 * it); until then the record is found by its number, which 分类管理's own
 * detail of it carries.
 */
async function getProgressRecord(id: string): Promise<SiteProgressRecord> {
  const direct = await getSiteProgressRecords({ id, page_size: 1 });
  if (direct.results[0]?.id === id) return direct.results[0];
  const sheet = await getCategoryRecord("PROGRESS", id);
  const recordNo = sheet.fields.find((field) => field.key === "record_no")?.value;
  if (recordNo) {
    const page = await getSiteProgressRecords({
      search: recordNo,
      ...(sheet.project_id ? { project: sheet.project_id } : {}),
      page_size: 50,
    });
    const found = page.results.find((row) => row.id === id);
    if (found) return found;
  }
  throw new Error("Progress record not found.");
}

/**
 * One progress record opened by its id over whatever page the reader is on
 * (分类管理 → 查看记录, Lucas 10-30: 「不要跳转页面」).
 */
export function ProgressInPlace({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const qc = useQueryClient();
  // Under "site-progress", so every change made in the window refreshes it.
  const queryKey = ["site-progress", "one", id];
  const record = useQuery({ queryKey, queryFn: () => getProgressRecord(id), retry: false });
  if (!record.data) {
    return (
      <RecordDetailDialog title={tRoot("nav.submodule.progressRecords")} onClose={onClose}>
        <div className="flex min-h-40 items-center justify-center">
          {record.isError ? (
            // Walk 11-20 (E225): 施工进度 not ticked for this consultant - its
            // own words, not a network fault. Any other failure as before.
            isItemRefusal(record.error) ? (
              <MaterialItemRefusedNote shown />
            ) : (
              <p className="text-sm text-destructive">{t("state.loadError")}</p>
            )
          ) : (
            <Loader2 className="size-7 animate-spin text-primary" />
          )}
        </div>
      </RecordDetailDialog>
    );
  }
  return (
    <ProgressRecordDialog
      record={record.data}
      onClose={onClose}
      onShow={(fresh) => qc.setQueryData(queryKey, fresh)}
    />
  );
}

/** 【备注】: write a note, save it; it stays on the record with who and when. */
function ProgressRemarkBox({ onSave }: { onSave: (body: string) => Promise<unknown> }) {
  const tRoot = useTranslations();
  const [body, setBody] = useState("");
  const save = useMutation({ mutationFn: () => onSave(body.trim()), onSuccess: () => setBody("") });
  return (
    <div className="w-full space-y-1.5">
      <FieldWrapper label={tRoot("moduleTable.remark")} required>
        <Textarea value={body} onChange={(event) => setBody(event.target.value)} />
      </FieldWrapper>
      <Button
        size="sm"
        variant="outline"
        requires={[[body.trim(), tRoot("moduleTable.remark")]]}
        disabled={save.isPending}
        onClick={() => save.mutate()}
      >
        {tRoot("moduleTable.addRemark")}
      </Button>
    </div>
  );
}

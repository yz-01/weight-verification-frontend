"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  Hash,
  Link2,
  Link2Off,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Truck,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import type { ColumnDef } from "@tanstack/react-table";
import { useSearchParams } from "next/navigation";

import { LocationField } from "@/components/field-staff/location-field";
import { PhotoLink } from "@/components/shared/photo-link";
import type { LocationValue } from "@/lib/field-location";
import { AddToPackageButton } from "@/components/contractor-ops/add-to-package";
import { DisposalFeePanel, FeeAmountText, FeeStateBadge, SettlementNoLink } from "@/components/contractor-ops/disposal-fee-panel";
import { DisposalFeeButton } from "@/components/contractor-ops/disposal-fees";
import { SettlementKindProvider, useSettlementWords } from "@/components/contractor-ops/settlement-kind";
import {
  LorryExitButton,
  LorryExitDialog,
  LorrySignDialog,
  LorrySignLines,
  lorryExitStep,
  nextLorry,
} from "@/components/contractor-ops/disposal-lorry-sheet";
import { useAuth } from "@/components/providers/auth-provider";
import { DrillNote } from "@/components/shared/drill-note";
import { useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import {
  completedFieldEvidence,
  createEmptyFieldEvidence,
  FieldEvidenceGrid,
} from "@/components/field-staff/field-evidence-grid";
import { ExportButton } from "@/components/shared/export-button";
import { SupplierPicker } from "@/components/shared/supplier-picker";
import { SubmitToHeadOfficeDialog } from "@/components/contractor-ops/submit-to-head-office";
import { SupplierDateFilter } from "@/components/shared/supplier-date-filter";
import { QuickAddSupplierButton } from "@/components/suppliers/quick-add-supplier";
import { photoColumn, rowPhotos, type CoveredRow } from "@/components/shared/photo-thumb";
import { RecordNo } from "@/components/shared/record-no";
import { FieldCamera } from "@/components/shared/field-camera";
import {
  FilterSelect,
  ModuleRecordsTable,
  PlainHeader,
  ProjectListFilter,
  sortable,
} from "@/components/shared/module-records-table";
import { EmptyState, FieldWrapper, FilterBar, ListHeader, QueryFailedNote, StatusBadge, TypeBadge } from "@/components/shared/page-primitives";
import { Timeline } from "@/components/shared/timeline";
import { RecordDetailDialog, RecordDetailShell, RecordRecorder } from "@/components/shared/record-detail-shell";
import { useListQuery } from "@/hooks/use-list-query";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { useDateFormat } from "@/lib/dates";
import { settlementLock } from "@/lib/disposal-fees";
import {
  DISPOSAL_SUPPLIER_FILTERS,
  changedPlate,
  disposalPlatesText,
  disposalSupplierText,
  normalisePlate,
  offersSupplierButton,
  supplierChangeNeedsReason,
} from "@/lib/disposal-supplier";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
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
import { ApiError } from "@/interfaces/api";
import { DISPOSAL_CLEARANCE_KINDS } from "@/interfaces/contractor-ops";
import type {
  DisposalAnomaly,
  DisposalAnomalyKind,
  DisposalEvidence,
  DisposalClearanceKind,
  DisposalEvidenceKind,
  DisposalEvidenceStage,
  DisposalRequest,
  DisposalRequestStatus,
  DisposalSiteEvidenceKind,
  DisposalTrip,
  DisposalTripStatus,
  ExternalDisposalTask,
} from "@/interfaces/contractor-ops";
import {
  acceptDisposalTrip,
  addDisposalSiteEvidence,
  addDisposalTrip,
  addExternalDisposalEvidence,
  addInternalDisposalEvidence,
  assignDisposalCollector,
  cancelDisposalRequest,
  correctDisposalTrip,
  endDisposalEarly,
  fillDisposalTripNumbers,
  addExternalDisposalSiteEvidence,
  removeExternalDisposalEvidence,
  getDisposalRequest,
  getDisposalRequests,
  getExternalDisposalTask,
  getInternalDisposalTask,
  regenerateDisposalExternalLink,
  revokeDisposalExternalLink,
  reportDisposalAnomaly,
  exportDisposalRequests,
  recordDisposalNumbers,
  reviewDisposalRequest,
  setDisposalSupplier,
  startExternalDisposalTask,
  startInternalDisposalTask,
  submitDisposalToHeadOffice,
  submitExternalDisposalTask,
  submitInternalDisposalTask,
  type HaulerPhotoSlot,
} from "@/services/contractor-ops.service";
import { getSupplier } from "@/services/contractor.service";
import { submitDisposalRequestOfflineAware } from "@/services/offline-sync.service";
import { LIST_FITS } from "@/lib/list-fits";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import { GPS_SITE_LOCATION, siteLocationText } from "@/lib/recorded-words";

type Coordinates = { latitude: string; longitude: string; accuracy: string };

function getCoordinates(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("location_unavailable"));
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({
        latitude: position.coords.latitude.toFixed(7),
        longitude: position.coords.longitude.toFixed(7),
        accuracy: position.coords.accuracy.toFixed(2),
      }),
      reject,
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  });
}

function statusTone(status: DisposalRequestStatus): "neutral" | "positive" | "warning" | "danger" | "info" {
  // AWAITING_CONFIRMATION is history only: its final proof was submitted,
  // which is the end of the job since E04.
  if (status === "COMPLETED" || status === "AWAITING_CONFIRMATION") return "positive";
  if (["REJECTED", "CANCELLED", "RETURNED"].includes(status)) return "danger";
  // JB363: 「待总部审批」 - waiting on somebody, like a job under way.
  if (status === "IN_PROGRESS" || status === "PENDING_HQ") return "warning";
  if (["APPROVED", "ASSIGNED"].includes(status)) return "info";
  return "neutral";
}

/**
 * A job's status in words (JB363): 「待总部审批」 is package D's own word
 * (`jb363.status.PENDING_HQ`); every other status keeps the screen's own
 * group - the office's `siteDisposal.status`, or the phone task's / the
 * driver link's `.internal.status` / `.external.status`.
 */
export function disposalStatusText(
  t: (key: string) => string,
  w: (key: string) => string,
  status: DisposalRequestStatus,
): string {
  return status === "PENDING_HQ" ? w("status.PENDING_HQ") : t(`status.${status}`);
}

/** A photo's kind in words: 地磅单或处理收据 is package D's own (JB363). */
export function disposalEvidenceText(
  t: (key: string) => string,
  w: (key: string) => string,
  kind: DisposalEvidenceKind,
): string {
  return kind === "DISPOSAL_RECEIPT" ? w("evidenceKind.DISPOSAL_RECEIPT") : t(`evidenceKind.${kind}`);
}

/**
 * Who follows the job up on site (JB363, 客户 12-07 事项 19 二: 「系统自动关联原
 * 申请人为现场跟进人员」): the applicant the system gave the job to, or - once
 * an outside hauler carries it - still the applicant, on site. Nobody before
 * approval, or on a job turned down.
 */
export function followUpName(
  row: Pick<DisposalRequest, "assignment_type" | "assigned_staff_name" | "requested_by_name" | "reviewed_at" | "status">,
): string | null {
  if (row.assignment_type === "INTERNAL") return row.assigned_staff_name || null;
  if (!row.reviewed_at || ["REQUESTED", "PENDING_HQ", "REJECTED"].includes(row.status)) return null;
  return row.requested_by_name || null;
}

// 「GPS captured site location」, the phone's 工地位置, worded where shown
// (JB159). The words live in `@/lib/recorded-words` since JB164, so the
// office's field-task sheet can word them without loading this file.
export { GPS_SITE_LOCATION, siteLocationText };

/**
 * The phone's 垃圾清运, and since JB248 its 「废料处理」 button too (客户 11-23b
 * 事项 1 第二点: 「增设独立「废料处理」按钮。两者使用相同操作流程，提交后自动归入
 * 后台对应业务分类」): the same screen and flow, listing and raising jobs of
 * the one kind it was opened for.
 */
export function SiteDisposalWorkspace({ initialProject = "", fieldTaskId, onRecordSaved, clearanceKind = "GARBAGE" }: { initialProject?: string; fieldTaskId?: string; onRecordSaved?: () => void; clearanceKind?: DisposalClearanceKind } = {}) {
  const t = useTranslations("siteDisposal");
  const kindT = useTranslations("jb248");
  const w363 = useTranslations("jb363");
  const { can } = useAuth();
  // The word 「分类」 for an old record's category lives in `contractorOps`.
  const ops = useTranslations("contractorOps");
  const qc = useQueryClient();
  const [project, setProject] = useState(initialProject);
  // Kept in the draft, so tapping this 挂号 again reopens the form it was in
  // (D-259). Outside a draft (the office) this is ordinary state.
  const [creating, setCreating] = useDraftState("open:creating", Boolean(fieldTaskId));
  const [viewing, setViewing] = useState<DisposalRequest | null>(null);
  // Which step dialog is open, and for which request.
  const [step, setStep] = useState<{ step: DisposalStep; row: DisposalRequest } | null>(null);
  const rows = useQuery({
    queryKey: ["site-disposals", project, clearanceKind],
    queryFn: () => getDisposalRequests({ page_size: 200, project: project || undefined, clearance_kind: clearanceKind }),
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["site-disposals"] });
  // The approval / vehicle notice links to `?disposal=<id>` (C08): that job
  // opens straight away, where its vehicle exit and Gate Pass are taken.
  // Derived, not copied into state: closing it is the only thing remembered.
  const searchParams = useSearchParams();
  const linked = searchParams.get("disposal");
  const [linkClosed, setLinkClosed] = useState(false);
  const linkedRow = linked && !linkClosed ? rows.data?.results.find((row) => row.id === linked) ?? null : null;
  const shownRow = viewing ? (rows.data?.results.find((row) => row.id === viewing.id) ?? viewing) : linkedRow;

  return (
    <div className="flex flex-col gap-4">
      <ListHeader
        title={kindT(`kind.${clearanceKind}`)}
        // What goes here and which way the money goes, each kind its own words
        // (Lucas 2027-01-02: 「要在手机端和建筑商后台写好有什么不同，不然他们不会用」).
        subtitle={kindT(`about.${clearanceKind}`)}
        action={can("disposal.submit") ? <Button onClick={() => setCreating(true)}><Plus />{t("action.new")}</Button> : undefined}
      />
      <FilterBar className="items-center">
        <ProjectPicker
          value={project}
          onValueChange={(value) => setProject(value === "all" ? "" : value)}
          placeholder={t("field.project")}
          allowAll
          allLabel={t("field.allProjects")}
          className="w-full sm:w-80"
        />
        <p className="text-xs text-muted-foreground">{t("count", { count: rows.data?.count ?? 0 })}</p>
      </FilterBar>

      {rows.isLoading && <div className="grid min-h-56 place-items-center"><Loader2 className="size-7 animate-spin text-primary" /></div>}
      {rows.isError && <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-center text-sm text-destructive">{t("error.load")}</div>}
      {!rows.isLoading && !rows.data?.count && <EmptyState icon={Truck} title={t("empty")} />}
      {!!rows.data?.count && (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.data.results.map((row) => (
            /* 「36 小时内仍未收到处理照片…**整条记录显示红色**」 (D-217). The
               whole card, not just a badge: a marker inside a list of grey
               cards is something you have to be looking for, and this one has
               to be noticed by somebody scanning the page. Since JB149 a
               problem reported from the phone turns it red too. */
            <article
              key={row.id}
              className={`surface-panel min-w-0 cursor-pointer rounded-xl p-4 sm:p-6${row.is_abnormal ? " border-destructive/50 bg-destructive/5" : ""}`}
              onClick={(event) => {
                if (clickOpensRow(event)) setViewing(row);
              }}
            >
              <div className="flex items-start gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Truck className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-xs text-muted-foreground">{row.reference_no}</p>
                    <StatusBadge label={disposalStatusText(t, w363, row.status)} tone={statusTone(row.status)} />
                    {row.is_abnormal && (
                      <StatusBadge label={t("overdue.badge")} tone="danger" />
                    )}
                  </div>
                  {row.disposal_evidence_is_overdue && (
                    /* Said, not just coloured. A red card tells a reader
                       something is wrong; it does not tell them what to chase. */
                    <p className="mt-1 text-xs font-medium text-destructive">{t(overdueHelpKey(row))}</p>
                  )}
                  {/* Each reported problem, in a line (JB149). */}
                  {(row.anomalies ?? []).map((anomaly) => (
                    <p key={anomaly.id} className="mt-1 break-words text-xs font-medium text-destructive">
                      {[anomalyKindLabel(t, anomaly.kind), anomaly.trip_seq ? t("trips.seq", { seq: anomaly.trip_seq }) : "", anomaly.reason].filter(Boolean).join(" · ")}
                    </p>
                  ))}
                  <h3 className="mt-1 truncate font-semibold">{row.waste_description}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{row.project_name} / {siteLocationText(row.location_description, t("gpsSiteLocation"))}</p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 border-y border-panel-border py-3 text-sm">
                <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{t("field.requestedBy")}</p><p className="mt-1 break-words font-medium">{row.requested_by_name || "-"}</p></div>
                {/* 「执行人」 became 「供应商」 (I27): the clearance company, or
                    「内部清运 · 负责人」 for the site's own staff. */}
                <div className="min-w-0"><p className="text-xs font-medium text-muted-foreground">{t("field.supplier")}</p><p className="mt-1 break-words font-medium">{disposalSupplierText(row, { internal: t("supplier.internal"), none: t("notAssigned") })}</p></div>
                {/* 「已验收 x / N 车」 (X11), once the job has lorries. */}
                {row.trips_total > 0 && <div className="col-span-2"><p className="text-xs font-medium text-muted-foreground">{t("field.tripsProgress")}</p><p className="mt-1 font-medium tabular">{t("trips.progress", { accepted: row.trips_accepted, total: row.trips_total })}</p></div>}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                {/* Clearance has no categories since 2026-10 (B1, X5); one
                    filed before keeps it, shown as it was. */}
                <span className="mr-auto self-center text-xs text-muted-foreground">{row.category_name ? <>{ops("field.category")}: <span className="font-medium text-foreground">{row.category_name}</span></> : null}</span>
                <Button size="sm" variant="outline" onClick={() => setViewing(row)}><Eye />{t("action.view")}</Button>
                <DisposalActions row={row} onStep={(next) => setStep({ step: next, row })} />
              </div>
            </article>
          ))}
        </div>
      )}

      {creating && <CreateDisposalDialog initialProject={project} fieldTaskId={fieldTaskId} clearanceKind={clearanceKind} onClose={() => setCreating(false)} onSaved={() => { void refresh(); setCreating(false); onRecordSaved?.(); }} />}
      {shownRow && (
        <DisposalDetailDialog
          row={shownRow}
          onClose={() => {
            setViewing(null);
            setLinkClosed(true);
          }}
          onStep={(next) => setStep({ step: next, row: shownRow })}
        />
      )}
      <DisposalStepDialogs step={step?.step ?? null} row={step?.row ?? null} onClose={() => setStep(null)} onChanged={() => void refresh()} />
    </div>
  );
}

function CreateDisposalDialog({ initialProject = "", fieldTaskId, clearanceKind, onClose, onSaved }: { initialProject?: string; fieldTaskId?: string; clearanceKind?: DisposalClearanceKind; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const kindT = useTranslations("jb248");
  // JB248: the tab or phone button it was opened from decides 垃圾清运 or
  // 废料处理; on 全部 the office picks one (垃圾清运 unless changed).
  const [chosenKind, setChosenKind] = useDraftState<DisposalClearanceKind>("clearanceKind", clearanceKind ?? "GARBAGE");
  const kind = clearanceKind ?? chosenKind;
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  // F-282. Saved even when this dialog is opened from the office console:
  // `useDraftState` falls back to plain component state when there is no
  // `<FieldDraft>` above it, so one call site serves both without a branch.
  const [project, setProject] = useDraftState("project", initialProject);
  // No category (2026-10 B1, X5): a draft saved with one leaves it unread.
  const [description, setDescription] = useDraftState("description", "");
  const [locationDescription, setLocationDescription] = useDraftState("locationDescription", "");
  const [volume, setVolume] = useDraftState("volume", "");
  const [weight, setWeight] = useDraftState("weight", "");
  const [preferred, setPreferred] = useDraftState("preferred", "");
  const [note, setNote] = useDraftState("note", "");
  // 「申请时填「预计车次」」 (X11): one number, 1 unless the site says more.
  const [plannedTrips, setPlannedTrips] = useDraftState("plannedTrips", "1");
  const [photos, setPhotos] = useDraftState<File[]>("photos", []);
  const [fieldEvidence, setFieldEvidence] = useDraftState("fieldEvidence", createEmptyFieldEvidence);
  const clearDraft = useClearDraft();
  // Not saved: a stale fix would be submitted as a fresh one.
  const [location, setLocation] = useState<LocationValue | null>(null);
  const fieldPhotos = completedFieldEvidence(fieldEvidence);
  const submissionPhotos = isFieldStaff ? fieldPhotos : photos;
  const evidenceLabels = [
    t("fieldEvidence.overview"),
    t("fieldEvidence.quantity"),
    t("fieldEvidence.access"),
    t("fieldEvidence.surroundings"),
  ];
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      return submitDisposalRequestOfflineAware(user.id, {
        project,
        waste_description: description,
        location_description: isFieldStaff ? GPS_SITE_LOCATION : locationDescription,
        estimated_volume_m3: isFieldStaff ? "" : volume,
        estimated_weight_kg: isFieldStaff ? "" : weight,
        preferred_at: !isFieldStaff && preferred ? new Date(preferred).toISOString() : undefined,
        request_note: note,
        planned_trips: plannedTrips,
        clearance_kind: kind,
        captured_at: new Date().toISOString(),
        latitude: location!.latitude,
        longitude: location!.longitude,
        accuracy_m: location!.accuracy,
        client_event_id: crypto.randomUUID(),
        field_task: fieldTaskId,
        photos: submissionPhotos,
      });
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0"><DialogTitle>{t("create.title")}</DialogTitle><DialogDescription>{t("create.description")}</DialogDescription></DialogHeader>
        <div className="grid min-h-0 min-w-0 flex-1 gap-4 overflow-y-auto overflow-x-hidden pr-1 sm:grid-cols-2">
          <FieldWrapper label={kindT("field")} required className="sm:col-span-2">
            {clearanceKind ? (
              <p data-clearance-kind={kind} className="text-sm font-medium">{kindT(`kind.${kind}`)}</p>
            ) : (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={kindT("field")}>
                {DISPOSAL_CLEARANCE_KINDS.map((option) => (
                  <Button
                    key={option}
                    type="button"
                    size="sm"
                    role="radio"
                    aria-checked={option === kind}
                    variant={option === kind ? "default" : "outline"}
                    onClick={() => setChosenKind(option)}
                  >
                    {kindT(`kind.${option}`)}
                  </Button>
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">{kindT(`about.${kind}`)}</p>
          </FieldWrapper>
          <FieldWrapper label={t("field.project")} required className="sm:col-span-2"><ProjectPicker value={project} onValueChange={setProject} placeholder={t("field.project")} /></FieldWrapper>
          <FieldWrapper label={t("field.waste")} required className="sm:col-span-2"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></FieldWrapper>
          <FieldWrapper label={t("field.plannedTrips")} required><Input inputMode="numeric" type="number" min="1" max={MAX_PLANNED_TRIPS} value={plannedTrips} onChange={(e) => setPlannedTrips(e.target.value)} /></FieldWrapper>
          {!isFieldStaff ? <>
            <FieldWrapper label={t("field.siteLocation")} required className="sm:col-span-2"><Input value={locationDescription} onChange={(e) => setLocationDescription(e.target.value)} /></FieldWrapper>
            <FieldWrapper label={t("field.volume")} optional={t("optional")}><Input type="number" min="0" step="0.1" value={volume} onChange={(e) => setVolume(e.target.value)} /></FieldWrapper>
            <FieldWrapper label={t("field.estimatedWeight")} optional={t("optional")}><Input type="number" min="0" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} /></FieldWrapper>
            <FieldWrapper label={t("field.preferredAt")} optional={t("optional")}><Input type="datetime-local" value={preferred} onChange={(e) => setPreferred(e.target.value)} /></FieldWrapper>
          </> : null}
          <LocationField label={t("field.gps")} readyLabel={t("action.locationReady")} value={location} onChange={setLocation} required allowMissing />
          {/* General waste (L6 / B24): none required on the phone, at most four -
              「一次最多 4 张，不要求拍满」. The office still attaches one. */}
          <FieldWrapper label={t("field.photos")} required={!isFieldStaff} className="sm:col-span-2">
            {isFieldStaff ? (
              <FieldEvidenceGrid
                labels={evidenceLabels}
                files={fieldEvidence}
                progressLabel={t("fieldEvidence.progress", {
                  current: fieldPhotos.length,
                  max: DISPOSAL_PHOTO_MAX,
                })}
                onChange={setFieldEvidence}
                maxFiles={DISPOSAL_PHOTO_MAX}
              />
            ) : (
              <FieldCamera
                label={t("field.photos")}
                fileCount={photos.length}
                onCapture={(file) => setPhotos((current) => [...current, file])}
                onClear={() => setPhotos([])}
              />
            )}
          </FieldWrapper>
          <FieldWrapper label={t("field.note")} optional={t("optional")} className="sm:col-span-2"><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></FieldWrapper>
        </div>
        <DialogFooter className="shrink-0"><Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button><Button requires={[[project, t("field.project")], [description, t("field.waste")], [isFieldStaff || locationDescription, t("field.siteLocation")], [isFieldStaff || submissionPhotos.length >= 1, t("field.photos")], [isFieldStaff ? location : true, t("field.gps")], [validTrips(plannedTrips), t("field.plannedTrips")]]} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <Send />}{t("action.submit")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReviewDisposalDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [note, setNote] = useState("");
  // "Approve 3 lorries" (X11): the site's number, which the approver may change.
  const [trips, setTrips] = useState(String(row.planned_trips || 1));
  /*
   * Approving mints the temporary link and hands it back once (D-217).
   *
   * So this dialog does not close on success: the server keeps only the hash,
   * and closing would throw away the one copy the applicant is supposed to
   * forward. The list behind it is refreshed straight away, so what stays open
   * is only the link.
   */
  const [link, setLink] = useState("");
  const save = useMutation({
    mutationFn: () => reviewDisposalRequest(row.id, decision, note, Number(trips)),
    onSuccess: (data) => {
      onSaved();
      if (data.external_url) setLink(data.external_url);
      else onClose();
    },
  });
  if (link) {
    return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{t("review.linkTitle")}</DialogTitle><DialogDescription>{t("review.linkHelp")}</DialogDescription></DialogHeader><div className="space-y-3"><div className="break-all rounded-lg border bg-muted/30 p-3 font-mono text-sm">{link}</div><Button className="w-full" onClick={() => void navigator.clipboard.writeText(link)}><Copy />{t("action.copyLink")}</Button></div><DialogFooter><Button variant="outline" onClick={onClose}>{t("action.close")}</Button></DialogFooter></DialogContent></Dialog>;
  }
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{t("review.title")}</DialogTitle><DialogDescription>{row.reference_no} / {row.waste_description}</DialogDescription></DialogHeader><div className="grid grid-cols-2 gap-2"><Button variant={decision === "APPROVED" ? "default" : "outline"} onClick={() => setDecision("APPROVED")}><CheckCircle2 />{t("action.approve")}</Button><Button variant={decision === "REJECTED" ? "destructive" : "outline"} onClick={() => setDecision("REJECTED")}><XCircle />{t("action.reject")}</Button></div>{decision === "APPROVED" && <FieldWrapper label={t("field.plannedTrips")} required><Input inputMode="numeric" type="number" min="1" max={MAX_PLANNED_TRIPS} value={trips} onChange={(e) => setTrips(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">{t("review.tripsHelp")}</p></FieldWrapper>}<FieldWrapper label={t("field.reviewNote")} required={decision === "REJECTED"}><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></FieldWrapper><DialogFooter><Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button><Button requires={[[decision !== "REJECTED" || note, t("field.reviewNote")], [decision !== "APPROVED" || validTrips(trips), t("field.plannedTrips")]]} disabled={save.isPending} onClick={() => save.mutate()}>{t("action.save")}</Button></DialogFooter></DialogContent></Dialog>;
}

function defaultLinkExpiry() {
  const value = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
}

/** Now, in the `datetime-local` box's own shape - its earliest choice (JB284). */
export function nowLinkInput(now = new Date()) {
  const value = new Date(now.getTime());
  value.setMinutes(value.getMinutes() - value.getTimezoneOffset());
  return value.toISOString().slice(0, 16);
}

/**
 * JB284 (客户 11-26 事项 25, 图 36: 「红点这段全部填写系统还是说标？」): an expiry
 * already gone. The server refuses it too (`link_expiry_past`); saying it
 * under the box first is what was missing - nothing turned red before.
 */
export function linkExpiryPast(value: string, now = Date.now()): boolean {
  if (!value) return false;
  const at = new Date(value).getTime();
  return !Number.isNaN(at) && at <= now;
}

/** The server's words for one field of a refused save, to show under that field (JB284). */
export function serverFieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fieldError(field) : undefined;
}

/**
 * 【生成外部清运商链接】 (JB363, 客户 12-07 事项 19 二: 「取消「内部工作人员」选择
 * 按钮。系统自动关联原申请人为现场跟进人员…项目后台保留「生成外部清运商链接」功
 * 能」). What was 【选择执行人】's 外部清运商 half: the clearance company from the
 * supplier list, its contact, the link's expiry - and the link, once. The
 * 内部工作人员 half is gone: the applicant follows the job up (the server
 * refuses `assign_internal` too).
 */
function AssignExecutorDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const w363 = useTranslations("jb363");
  const qc = useQueryClient();
  // I27 (ID65): the outside company is chosen from the supplier list, so its
  // clearances can be filtered and settled together.
  const [supplier, setSupplier] = useState(row.assignment_type === "EXTERNAL" ? row.collector_supplier ?? "" : "");
  const [supplierName, setSupplierName] = useState(row.assignment_type === "EXTERNAL" && row.collector_supplier ? row.supplier_name : "");
  const [contact, setContact] = useState(row.assignment_type === "EXTERNAL" ? row.collector_contact_name : "");
  const [phone, setPhone] = useState(row.assignment_type === "EXTERNAL" ? row.collector_phone : "");
  const [email, setEmail] = useState(row.assignment_type === "EXTERNAL" ? row.collector_email : "");
  const [expires, setExpires] = useState(defaultLinkExpiry);
  const [link, setLink] = useState("");
  // The company's own contact fills the blanks; anything typed stays.
  const pickSupplier = (id: string, known?: SupplierContact) => {
    setSupplier(id);
    if (!id) return;
    const fill = (found: SupplierContact) => {
      setSupplierName(found.name);
      setContact((current) => current || found.contact_person || "");
      setPhone((current) => current || found.contact_phone || "");
      setEmail((current) => current || found.contact_email || "");
    };
    if (known) {
      fill(known);
      return;
    }
    void qc
      .fetchQuery({ queryKey: ["suppliers", "detail", id], queryFn: () => getSupplier(id) })
      .then(fill)
      .catch(() => undefined);
  };
  const w = useTranslations("jb284");
  const expiryPast = linkExpiryPast(expires);
  const follower = followUpName(row) ?? row.requested_by_name;
  const save = useMutation({
    mutationFn: () =>
      assignDisposalCollector(row.id, {
        collector_supplier: supplier,
        collector_company_name: supplierName,
        collector_contact_name: contact,
        collector_phone: phone,
        collector_email: email,
        expires_at: new Date(expires).toISOString(),
      }),
    onSuccess: (data) => {
      if (typeof data.external_url === "string") setLink(data.external_url);
      else onClose();
      onSaved();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{w363("link.title")}</DialogTitle>
          <DialogDescription>
            {link ? t("assign.copyNow") : follower ? w363("link.description", { name: follower }) : w363("link.descriptionNoName")}
          </DialogDescription>
        </DialogHeader>
        {link ? (
          <div className="space-y-3">
            <div className="break-all rounded-lg border bg-muted/30 p-3 font-mono text-sm">{link}</div>
            <Button className="w-full" onClick={() => void navigator.clipboard.writeText(link)}><Copy />{t("action.copyLink")}</Button>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldWrapper label={t("field.supplier")} required hint={t("supplierPick.hint")} className="sm:col-span-2" error={serverFieldError(save.error, "collector_supplier")}>
              <SupplierPicker
                value={supplier}
                onChange={(id) => pickSupplier(id)}
                knownName={supplierName || null}
                placeholder={t("supplierPick.placeholder")}
              />
              <QuickAddSupplierButton
                defaults={{ industry: t("supplierPick.defaultIndustry"), main_products: t("supplierPick.defaultProducts") }}
                onCreated={(created) => pickSupplier(created.id, created)}
              />
            </FieldWrapper>
            <FieldWrapper label={t("field.contact")} required error={serverFieldError(save.error, "collector_contact_name")}><Input value={contact} aria-invalid={Boolean(serverFieldError(save.error, "collector_contact_name"))} onChange={(e) => setContact(e.target.value)} /></FieldWrapper>
            <FieldWrapper label={t("field.phone")} required error={serverFieldError(save.error, "collector_phone")}><Input type="tel" value={phone} aria-invalid={Boolean(serverFieldError(save.error, "collector_phone"))} onChange={(e) => setPhone(e.target.value)} /></FieldWrapper>
            <FieldWrapper label={t("field.email")} optional={t("optional")} error={serverFieldError(save.error, "collector_email")}><Input type="email" value={email} aria-invalid={Boolean(serverFieldError(save.error, "collector_email"))} onChange={(e) => setEmail(e.target.value)} /></FieldWrapper>
            {/* JB284: the box cannot pick a time already gone, says so when
                one is typed, and shows the server's words if it refuses. */}
            <FieldWrapper label={t("field.linkExpiry")} required error={expiryPast ? w("expiryPast") : serverFieldError(save.error, "expires_at")}><Input type="datetime-local" min={nowLinkInput()} value={expires} aria-invalid={expiryPast || Boolean(serverFieldError(save.error, "expires_at"))} onChange={(e) => setExpires(e.target.value)} /></FieldWrapper>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{link ? t("action.close") : t("action.cancel")}</Button>
          {!link && (
            <Button
              requires={[
                [supplier, t("field.supplier")],
                [contact.trim(), t("field.contact")],
                [phone.trim(), t("field.phone")],
                [expires, t("field.linkExpiry")],
              ]}
              disabledReason={expiryPast ? w("expiryPast") : undefined}
              disabled={save.isPending || expiryPast}
              onClick={() => save.mutate()}
            >
              <Send />
              {t("action.createLink")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the assign dialog fills the contact fields from. */
type SupplierContact = { name: string; contact_person?: string; contact_phone?: string; contact_email?: string };

/**
 * 「填写 / 更改供应商」 (I27, ID65; I30's 「单子的供应商」): name the job's
 * clearance company after approval - most jobs are never assigned, because
 * the link goes out at approval and the driver just starts (D-217) - or put
 * it right while settling. Replacing a company already named asks why; the
 * server keeps the old and the new name on the timeline.
 */
function SetSupplierDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const needsReason = supplierChangeNeedsReason(row);
  const [supplier, setSupplier] = useState(row.collector_supplier ?? "");
  const [supplierName, setSupplierName] = useState(row.collector_supplier ? row.supplier_name : "");
  const [reason, setReason] = useState("");
  const unchanged = Boolean(supplier) && supplier === row.collector_supplier;
  const save = useMutation({
    mutationFn: () => setDisposalSupplier(row.id, { collector_supplier: supplier, reason: reason.trim() }),
    onSuccess: onSaved,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{row.collector_supplier ? t("supplierPick.changeTitle") : t("supplierPick.setTitle")}</DialogTitle>
          <DialogDescription>
            {row.supplier_name ? t("supplierPick.current", { name: row.supplier_name }) : t("supplierPick.setDescription")}
          </DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("field.supplier")} required hint={t("supplierPick.hint")}>
          <SupplierPicker
            value={supplier}
            onChange={(id) => setSupplier(id)}
            knownName={supplierName || null}
            placeholder={t("supplierPick.placeholder")}
          />
          <QuickAddSupplierButton
            defaults={{ industry: t("supplierPick.defaultIndustry"), main_products: t("supplierPick.defaultProducts") }}
            onCreated={(created) => {
              setSupplier(created.id);
              setSupplierName(created.name);
            }}
          />
        </FieldWrapper>
        <FieldWrapper label={t("supplierPick.reason")} required={needsReason} optional={needsReason ? undefined : t("optional")}>
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
        </FieldWrapper>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button>
          <Button
            requires={[
              [supplier, t("field.supplier")],
              [!needsReason || reason.trim(), t("supplierPick.reason")],
            ]}
            disabledReason={unchanged ? t("supplierPick.unchanged") : undefined}
            disabled={unchanged || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Truck />}
            {t("supplierPick.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RegenerateLinkDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const [expires, setExpires] = useState(defaultLinkExpiry);
  const [link, setLink] = useState("");
  const w = useTranslations("jb284");
  const expiryPast = linkExpiryPast(expires);
  const save = useMutation({ mutationFn: () => regenerateDisposalExternalLink(row.id, new Date(expires).toISOString()), onSuccess: (data) => { setLink(data.external_url); onSaved(); } });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{t("regenerate.title")}</DialogTitle><DialogDescription>{link ? t("regenerate.copyNow") : t("regenerate.description")}</DialogDescription></DialogHeader>{link ? <div className="space-y-3"><div className="break-all rounded-lg border bg-muted/30 p-3 font-mono text-sm">{link}</div><Button className="w-full" onClick={() => void navigator.clipboard.writeText(link)}><Copy />{t("action.copyLink")}</Button></div> : <FieldWrapper label={t("field.linkExpiry")} required error={expiryPast ? w("expiryPast") : serverFieldError(save.error, "expires_at")}><Input type="datetime-local" min={nowLinkInput()} value={expires} aria-invalid={expiryPast || Boolean(serverFieldError(save.error, "expires_at"))} onChange={(event) => setExpires(event.target.value)} /></FieldWrapper>}<DialogFooter><Button variant="outline" onClick={onClose}>{link ? t("action.close") : t("action.cancel")}</Button>{!link && <Button requires={[[expires, t("field.linkExpiry")]]} disabledReason={expiryPast ? w("expiryPast") : undefined} disabled={save.isPending || expiryPast} onClick={() => save.mutate()}><RefreshCw />{t("action.regenerateLink")}</Button>}</DialogFooter></DialogContent></Dialog>;
}

/** 【停用链接】 is offered while the hauler's link works (JB391). */
export function revokeLinkShown(row: Pick<DisposalRequest, "assignment_type" | "external_link_is_valid">, manage: boolean): boolean {
  return manage && row.assignment_type !== "INTERNAL" && Boolean(row.external_link_is_valid);
}

function RevokeLinkDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const w = useTranslations("jb391");
  const save = useMutation({ mutationFn: () => revokeDisposalExternalLink(row.id), onSuccess: onSaved });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{w("revoke.title")}</DialogTitle><DialogDescription>{w("revoke.body")}</DialogDescription></DialogHeader><DialogFooter><Button variant="outline" onClick={onClose}>{t("action.close")}</Button><Button variant="destructive" data-disposal-revoke-confirm disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <Link2Off />}{w("revoke.confirm")}</Button></DialogFooter></DialogContent></Dialog>;
}

function CancelDisposalDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const [reason, setReason] = useState("");
  const save = useMutation({ mutationFn: () => cancelDisposalRequest(row.id, reason), onSuccess: onSaved });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{t("cancel.title")}</DialogTitle><DialogDescription>{t("cancel.description", { reference: row.reference_no })}</DialogDescription></DialogHeader><FieldWrapper label={t("field.cancelReason")} required><Textarea value={reason} onChange={(event) => setReason(event.target.value)} /></FieldWrapper><DialogFooter><Button variant="outline" onClick={onClose}>{t("action.close")}</Button><Button variant="destructive" requires={[[reason, t("field.cancelReason")]]} disabled={save.isPending} onClick={() => save.mutate()}><XCircle />{t("action.cancelDisposal")}</Button></DialogFooter></DialogContent></Dialog>;
}

/**
 * The office fills in weight, trips and DO number after the job (D06, E04).
 *
 * These used to be typed on the confirmation dialog; E04 removed the
 * confirmation (submitting the final proof ends the job), so they get their
 * own small dialog. Not a confirmation, no status change: blank leaves what
 * is there, and the server appends every change to the timeline.
 */
function RecordNumbersDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const [weight, setWeight] = useState(row.actual_weight_kg ?? "");
  const [trips, setTrips] = useState(row.trip_count ? String(row.trip_count) : "");
  const [doNo, setDoNo] = useState(row.disposal_do_no ?? "");
  // A job with lorries counts them (X11): the count is not typed, and one
  // lorry's weight / DO is corrected on that lorry (Q29.7).
  const counted = row.trips_total > 0;
  const save = useMutation({
    mutationFn: () => recordDisposalNumbers(row.id, { actual_weight_kg: weight, trip_count: counted ? undefined : trips, disposal_do_no: doNo }),
    onSuccess: onSaved,
  });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>{t("recordNumbers.title")}</DialogTitle><DialogDescription>{t("recordNumbers.description", { reference: row.reference_no })}</DialogDescription></DialogHeader><div className={`grid gap-3 ${counted ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}><FieldWrapper label={t("field.actualWeight")} optional={t("optional")}><Input inputMode="decimal" type="number" min="0" step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} /></FieldWrapper>{!counted && <FieldWrapper label={t("field.trips")} optional={t("optional")}><Input inputMode="numeric" type="number" min="1" value={trips} onChange={(e) => setTrips(e.target.value)} /></FieldWrapper>}<FieldWrapper label={t("field.doNo")} optional={t("optional")}><Input value={doNo} onChange={(e) => setDoNo(e.target.value)} /></FieldWrapper></div>{counted && <p className="text-sm text-muted-foreground">{t("recordNumbers.tripsCounted")}</p>}<DialogFooter><Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button><Button disabled={save.isPending} onClick={() => save.mutate()}>{t("action.save")}</Button></DialogFooter></DialogContent></Dialog>;
}

const SITE_EVIDENCE_KINDS: DisposalSiteEvidenceKind[] = ["VEHICLE_EXIT", "GATE_PASS"];

/**
 * The site photographs the load leaving: vehicle exit, Gate Pass (C08).
 *
 * Opened from the same disposal after approval. General waste rules (E03):
 * up to four per submission in any mix, none required per kind, note
 * optional. Stored apart from the driver's final proof on the same ID.
 */
function SiteEvidenceDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const [shots, setShots] = useState<Array<{ file: File; kind: DisposalSiteEvidenceKind }>>([]);
  const [note, setNote] = useState("");
  const [location, setLocation] = useState<LocationValue | null>(null);
  const full = shots.length >= DISPOSAL_PHOTO_MAX;
  const save = useMutation({
    mutationFn: () => addDisposalSiteEvidence(row.id, {
      photos: shots,
      note,
      latitude: location?.latitude,
      longitude: location?.longitude,
      accuracy_m: location?.accuracy,
      client_event_id: crypto.randomUUID(),
    }),
    onSuccess: onSaved,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0"><DialogTitle>{t("siteEvidence.title")}</DialogTitle><DialogDescription>{t("siteEvidence.description", { reference: row.reference_no })}</DialogDescription></DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
          <FieldWrapper label={t("siteEvidence.photos")} required>
          <p className="mb-2 text-xs text-muted-foreground">{t("siteEvidence.progress", { current: shots.length, max: DISPOSAL_PHOTO_MAX })}</p>
          <div className="grid gap-3">
          {SITE_EVIDENCE_KINDS.map((kind) => {
            const taken = shots.filter((shot) => shot.kind === kind);
            return (
              <FieldCamera
                key={kind}
                label={t(kind === "VEHICLE_EXIT" ? "siteEvidence.vehicleExit" : "siteEvidence.gatePass")}
                fileCount={taken.length}
                file={taken[taken.length - 1]?.file}
                adds
                disabled={full}
                onCapture={(file) => setShots((current) => (current.length >= DISPOSAL_PHOTO_MAX ? current : [...current, { file, kind }]))}
                onClear={() => setShots((current) => current.filter((shot) => shot.kind !== kind))}
              />
            );
          })}
          </div>
          </FieldWrapper>
          {isFieldStaff && <LocationField label={t("field.gps")} readyLabel={t("action.locationReady")} value={location} onChange={setLocation} required allowMissing />}
          <FieldWrapper label={t("siteEvidence.note")} optional={t("optional")}><Textarea value={note} onChange={(e) => setNote(e.target.value)} /></FieldWrapper>
        </div>
        <DialogFooter className="shrink-0"><Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button><Button requires={[[shots.length > 0, t("siteEvidence.photos")], [isFieldStaff ? location : true, t("field.gps")]]} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <Send />}{t("siteEvidence.submit")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 「每笔异常最少上传2张照片」 (JB149) - the server holds the same number. */
export const ANOMALY_PHOTO_MIN = 2;

/** The lorries a vehicle problem can name: every one not cancelled (JB149). */
export function anomalyTrips(row: Pick<DisposalRequest, "trips">): DisposalTrip[] {
  return row.trips.filter((trip) => trip.status !== "CANCELLED");
}

/**
 * Whether 【提交异常】 has what the server asks for (JB149): a reason, at
 * least two photographs, and - for a vehicle problem - which lorry.
 */
export function anomalyReady(draft: { kind: DisposalAnomalyKind; trip: string; reason: string; photos: number }): boolean {
  return Boolean(draft.reason.trim()) && draft.photos >= ANOMALY_PHOTO_MIN && (draft.kind !== "VEHICLE" || Boolean(draft.trip));
}

/**
 * 「报告异常」 on a running job (JB149, 客户 11-10 事项 6).
 *
 * 「如果是车辆异常，必须注明第几车发生异常。手机端增加异常拍照功能，每笔异常最少
 * 上传2张照片。」 Modelled on the site photographs (`SiteEvidenceDialog`): 车辆异常
 * or 其他异常; for a vehicle problem which lorry (第 N 车) and its plate, filled
 * from the lorry when it has one; the reason; the camera, several shots; GPS
 * on the phone, kept without a fix as every disposal photograph is.
 */
function AnomalyDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const trips = anomalyTrips(row);
  const [kind, setKind] = useState<DisposalAnomalyKind>(trips.length ? "VEHICLE" : "OTHER");
  const [trip, setTrip] = useState("");
  const [plate, setPlate] = useState("");
  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [location, setLocation] = useState<LocationValue | null>(null);
  // One id for this report, kept across retries, so a resend is filed once.
  const [eventId] = useState(() => crypto.randomUUID());
  const pickTrip = (id: string) => {
    setTrip(id);
    setPlate(trips.find((candidate) => candidate.id === id)?.vehicle_plate ?? "");
  };
  const save = useMutation({
    mutationFn: () =>
      reportDisposalAnomaly(row.id, {
        kind,
        trip: kind === "VEHICLE" ? trip : undefined,
        vehicle_plate: kind === "VEHICLE" ? normalisePlate(plate) : undefined,
        reason: reason.trim(),
        photos,
        latitude: location?.latitude,
        longitude: location?.longitude,
        accuracy_m: location?.accuracy,
        client_event_id: eventId,
      }),
    onSuccess: onSaved,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("anomaly.title")}</DialogTitle>
          <DialogDescription>{t("anomaly.description", { reference: row.reference_no, minimum: ANOMALY_PHOTO_MIN })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
          <FieldWrapper label={t("anomaly.kind")} required>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={kind === "VEHICLE" ? "default" : "outline"}
                disabledReason={trips.length ? undefined : t("anomaly.noTrips")}
                disabled={!trips.length}
                onClick={() => setKind("VEHICLE")}
              >
                <Truck />
                {t("anomaly.kindVEHICLE")}
              </Button>
              <Button type="button" variant={kind === "OTHER" ? "default" : "outline"} onClick={() => setKind("OTHER")}>
                <AlertTriangle />
                {t("anomaly.kindOTHER")}
              </Button>
            </div>
            {!trips.length && <p className="mt-1 text-xs text-muted-foreground">{t("anomaly.noTrips")}</p>}
          </FieldWrapper>
          {kind === "VEHICLE" && (
            <>
              <FieldWrapper label={t("anomaly.trip")} required>
                <Select value={trip} onValueChange={pickTrip}>
                  <SelectTrigger className="w-full"><SelectValue placeholder={t("anomaly.chooseTrip")} /></SelectTrigger>
                  <SelectContent>
                    {trips.map((candidate) => (
                      <SelectItem key={candidate.id} value={candidate.id}>
                        {[t("trips.seq", { seq: candidate.seq }), candidate.vehicle_plate].filter(Boolean).join(" · ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldWrapper>
              <FieldWrapper label={t("anomaly.plate")} optional={t("optional")} hint={t("anomaly.plateHint")}>
                <Input value={plate} autoCapitalize="characters" autoComplete="off" onChange={(event) => setPlate(event.target.value)} />
              </FieldWrapper>
            </>
          )}
          <FieldWrapper label={t("anomaly.reason")} required>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("anomaly.photos")} required>
            <p className="mb-2 text-xs text-muted-foreground">{t("anomaly.progress", { count: photos.length, minimum: ANOMALY_PHOTO_MIN })}</p>
            <FieldCamera
              label={t("anomaly.photos")}
              fileCount={photos.length}
              file={photos[photos.length - 1]}
              adds
              onCapture={(file) => setPhotos((current) => [...current, file])}
              onClear={() => setPhotos([])}
            />
          </FieldWrapper>
          {isFieldStaff && <LocationField label={t("field.gps")} readyLabel={t("action.locationReady")} value={location} onChange={setLocation} required allowMissing />}
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button>
          <Button
            variant="destructive"
            requires={[
              [kind !== "VEHICLE" || trip, t("anomaly.trip")],
              [reason.trim(), t("anomaly.reason")],
              [photos.length >= ANOMALY_PHOTO_MIN, t("anomaly.photos")],
              [isFieldStaff ? location : true, t("field.gps")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {t("anomaly.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 「车辆异常」 / 「其他异常」 / 「超时」, as the screen words them (JB149). */
function anomalyKindLabel(t: ReturnType<typeof useTranslations<"siteDisposal">>, kind: DisposalAnomalyKind | "OVERDUE"): string {
  return t(`anomaly.kind${kind}`);
}

/** The clearance company kept on the report, or 「内部清运 · 名字」. */
function anomalySupplier(t: ReturnType<typeof useTranslations<"siteDisposal">>, anomaly: Pick<DisposalAnomaly, "supplier_name" | "internal_clearance">): string {
  if (anomaly.internal_clearance) return [t("supplier.internal"), anomaly.supplier_name].filter(Boolean).join(" · ");
  return anomaly.supplier_name;
}

/**
 * The job's reported problems on its detail (JB149), beside the lorries:
 * what, which lorry and plate, the clearance company as it was then, why,
 * who and when, and the photographs - and the lateness, when it is late.
 */
export function DisposalAnomaliesPanel({ row }: { row: DisposalRequest }) {
  const t = useTranslations("siteDisposal");
  const df = useDateFormat();
  // `?? []`: the screen deploys before the server that sends them.
  const anomalies = row.anomalies ?? [];
  if (!anomalies.length && !row.disposal_evidence_is_overdue) return null;
  return (
    <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-destructive">{t("anomaly.panelTitle")}</h3>
      <ul className="space-y-2">
        {anomalies.map((anomaly) => (
          <li key={anomaly.id} className="rounded-md border border-destructive/30 bg-card px-2 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={anomalyKindLabel(t, anomaly.kind)} tone="danger" />
              {anomaly.trip_seq ? <span className="font-medium">{t("trips.seq", { seq: anomaly.trip_seq })}</span> : null}
              {anomaly.vehicle_plate ? <span className="tabular">{anomaly.vehicle_plate}</span> : null}
            </div>
            <p className="mt-1 break-words">{anomaly.reason}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {[anomalySupplier(t, anomaly), t("anomaly.reportedBy", { name: anomaly.reported_by_name, at: df.dateTime(anomaly.reported_at) })].filter(Boolean).join(" · ")}
            </p>
            {anomaly.evidence.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {anomaly.evidence.map((item, index, all) => (
                  <PhotoLink
                    key={item.id}
                    href={item.watermarked || item.image}
                    image
                    label={t("evidenceKind.ANOMALY")}
                    photos={all.map((one) => ({ id: one.id, url: one.watermarked || one.image, label: t("evidenceKind.ANOMALY") }))}
                    index={index}
                    title={t("evidenceKind.ANOMALY")}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a signed, watermarked evidence URL, not a static asset */}
                    <img loading="lazy" decoding="async" src={item.watermarked || item.image} alt={t("evidenceKind.ANOMALY")} className="size-12 rounded object-cover" />
                  </PhotoLink>
                ))}
              </div>
            )}
          </li>
        ))}
        {row.disposal_evidence_is_overdue && (
          <li className="rounded-md border border-destructive/30 bg-card px-2 py-2 text-sm">
            <StatusBadge label={anomalyKindLabel(t, "OVERDUE")} tone="danger" />
            <p className="mt-1 font-medium text-destructive">{t(overdueHelpKey(row))}</p>
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * What the 「异常记录」 list shows for one job (JB149, 补充 第 1 点): each report,
 * then the lateness - one entry each, in the columns' order.
 */
export function anomalyEntries(row: Pick<DisposalRequest, "anomalies" | "disposal_evidence_is_overdue">): Array<{
  key: string;
  kind: DisposalAnomalyKind | "OVERDUE";
  anomaly: DisposalAnomaly | null;
}> {
  return [
    ...(row.anomalies ?? []).map((anomaly) => ({ key: anomaly.id, kind: anomaly.kind, anomaly })),
    ...(row.disposal_evidence_is_overdue ? [{ key: "overdue", kind: "OVERDUE" as const, anomaly: null }] : []),
  ];
}

/** The stage of one photograph; the server says, this is only a fallback. */
function stageOf(item: { kind: DisposalEvidenceKind; stage?: DisposalEvidenceStage }): DisposalEvidenceStage {
  if (item.stage) return item.stage;
  if (item.kind === "ANOMALY") return "ANOMALY";
  if (item.kind === "REQUEST") return "REQUEST";
  if (["VEHICLE_EXIT", "GATE_PASS", "LOADING"].includes(item.kind)) return "SITE_EXIT";
  if (item.kind === "CONFIRMATION") return "OFFICE_CHECK";
  return "FINAL_PROOF";
}

/** The server's ceiling on one request's lorries (X11). */
const MAX_PLANNED_TRIPS = 50;

function validTrips(value: string) {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 && count <= MAX_PLANNED_TRIPS;
}

/**
 * The detail's photograph rows (B23, X11): a reported problem's photographs
 * first when there are any (JB149), then request, leaving site, then one row
 * per lorry, then any final proof from before C5 (no lorry), then the office
 * check from before E04.
 */
export function disposalPhotoGroups(row: Pick<DisposalRequest, "evidence" | "trips">): string[] {
  const trips = row.trips.filter((trip) => trip.status !== "CANCELLED" || trip.evidence.length > 0);
  const loose = row.evidence.some((item) => !item.trip && stageOf(item) === "FINAL_PROOF");
  return [
    ...(row.evidence.some((item) => stageOf(item) === "ANOMALY") ? ["ANOMALY"] : []),
    "REQUEST",
    "SITE_EXIT",
    ...trips.map((trip) => `TRIP-${trip.seq}`),
    ...(loose || !trips.length ? ["FINAL_PROOF"] : []),
    ...(row.evidence.some((item) => stageOf(item) === "OFFICE_CHECK") ? ["OFFICE_CHECK"] : []),
  ];
}

function photoGroupOf(
  row: Pick<DisposalRequest, "trips">,
  item: { kind: DisposalEvidenceKind; stage?: DisposalEvidenceStage; trip?: string | null },
): string {
  const trip = item.trip ? row.trips.find((candidate) => candidate.id === item.trip) : undefined;
  return trip ? `TRIP-${trip.seq}` : stageOf(item);
}

/** Every photograph in the order of its row. */
function disposalPhotos(row: DisposalRequest) {
  const groups = disposalPhotoGroups(row);
  return [...row.evidence].sort((a, b) => groups.indexOf(photoGroupOf(row, a)) - groups.indexOf(photoGroupOf(row, b)));
}

/**
 * Which sentence explains a red job (D-217, Q29.8): no load yet after the 36
 * hours from approval, or the next lorry 48 hours late after one has come.
 */
export function overdueHelpKey(row: Pick<DisposalRequest, "trips">): "overdue.help" | "overdue.helpNextLoad" {
  return row.trips.some((trip) => trip.status === "SUBMITTED" || trip.status === "ACCEPTED") ? "overdue.helpNextLoad" : "overdue.help";
}

/** A load the office may correct: sent, on a job that runs or has finished (Q29.7). */
export function canCorrectTrip(row: Pick<DisposalRequest, "status">, trip: Pick<DisposalTrip, "status">): boolean {
  return (trip.status === "SUBMITTED" || trip.status === "ACCEPTED") && (RUNNING.includes(row.status) || row.status === "COMPLETED");
}

/**
 * The office corrects one load's weight and/or DO number (Q29.7).
 *
 * 「清运进行中，后台可以更正某一车的重量或 DO，要写原因、留记录」: a reason is
 * required, and the server keeps the original and every change - shown on
 * the load, newest first. Only what was changed is sent.
 */
function CorrectTripDialog({ row, trip, onClose, onSaved }: { row: DisposalRequest; trip: DisposalTrip; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const [weight, setWeight] = useState(trip.weight_kg ?? "");
  const [doNo, setDoNo] = useState(trip.do_no);
  // Which lorry (I27): put right, or filled in for a load sent without one.
  const [plate, setPlate] = useState(trip.vehicle_plate ?? "");
  const [reason, setReason] = useState("");
  const weightChanged = weight.trim() !== "" && (trip.weight_kg === null || Number(weight) !== Number(trip.weight_kg));
  const doChanged = doNo.trim() !== "" && doNo.trim() !== trip.do_no;
  const plateChanged = changedPlate(plate, trip);
  const unchanged = !weightChanged && !doChanged && !plateChanged;
  const save = useMutation({
    mutationFn: () =>
      correctDisposalTrip(row.id, trip.id, {
        weight_kg: weightChanged ? weight.trim() : undefined,
        do_no: doChanged ? doNo.trim() : undefined,
        vehicle_plate: plateChanged ?? undefined,
        reason,
      }),
    onSuccess: onSaved,
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("trips.correctTitle", { seq: trip.seq })}</DialogTitle>
          <DialogDescription>{t("trips.correctHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldWrapper label={t("field.actualWeight")} optional={t("optional")}>
            <Input inputMode="decimal" type="number" min="0" step="0.01" value={weight} onChange={(event) => setWeight(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.doNo")} optional={t("optional")}>
            <Input value={doNo} onChange={(event) => setDoNo(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.vehiclePlate")} optional={t("optional")} className="sm:col-span-2">
            <Input value={plate} autoCapitalize="characters" onChange={(event) => setPlate(event.target.value)} />
          </FieldWrapper>
        </div>
        <FieldWrapper label={t("trips.correctReason")} required>
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
        </FieldWrapper>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button>
          <Button
            requires={[[reason, t("trips.correctReason")]]}
            disabledReason={unchanged ? t("trips.correctUnchanged") : undefined}
            disabled={unchanged || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Pencil />}
            {t("trips.correctSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** How each corrected value is worded on the lorry's history (Q29.7, I27). */
const TRIP_HISTORY_KEY = {
  weight_kg: "trips.historyWeight",
  do_no: "trips.historyDo",
  vehicle_plate: "trips.historyPlate",
} as const;

function tripTone(status: DisposalTripStatus): "neutral" | "positive" | "warning" | "danger" | "info" {
  if (status === "ACCEPTED") return "positive";
  if (status === "SUBMITTED") return "warning";
  if (status === "CANCELLED") return "danger";
  return "neutral";
}

/**
 * The lorries of one disposal job and the office's check of each (X11, C5).
 *
 * 「批准 3 车 → 司机回传第 1 车 → 后台收到待办 → 验收 → 1/3 … 3/3 → 清运单
 * 完成」. Each sent lorry shows its photographs and one 【验收这一车】; the last
 * check completes the job on the server. 【加一车】 adds a lorry after the
 * last; ending early is armed by a switch, never a confirm dialog (spec
 * rule 8), and is only offered once a lorry has been sent - before that it is
 * a cancellation, which asks for a reason.
 *
 * Nothing on a job from before C5, which has no lorries.
 */
export function DisposalTripsPanel({
  row,
  canCheck,
  onChanged,
}: {
  row: DisposalRequest;
  canCheck: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations("siteDisposal");
  const w363 = useTranslations("jb363");
  const w382 = useTranslations("jb382");
  const df = useDateFormat();
  // 更正 is signed with the office PIN: never offered on the phone, where the
  // server always refuses it (「请在电脑后台操作」).
  const { user } = useAuth();
  const phone = Boolean(user?.is_field_staff);
  // JB286: a blank filled by 【补录数字】 has no reason - it is worded 「补录」.
  const filled = useTranslations("jb286");
  // JB287: from 确认核对 on the lorries are the settlement's - 更正 says why not.
  const settlementWords = useSettlementWords("jb287", row.clearance_kind);
  const lock = settlementLock(row);
  const [endArmed, setEndArmed] = useState(false);
  const [correcting, setCorrecting] = useState<DisposalTrip | null>(null);
  const accept = useMutation({ mutationFn: (trip: string) => acceptDisposalTrip(row.id, trip), onSuccess: onChanged });
  const add = useMutation({ mutationFn: () => addDisposalTrip(row.id), onSuccess: onChanged });
  const end = useMutation({
    mutationFn: () => endDisposalEarly(row.id),
    onSuccess: () => {
      setEndArmed(false);
      onChanged();
    },
  });
  if (!row.trips.length) return null;
  const running = RUNNING.includes(row.status) && !row.trips_closed_at;
  const sentAny = row.trips.some((trip) => trip.status === "SUBMITTED" || trip.status === "ACCEPTED");
  // JB290: the lorry the gate releases next - it says when it still waits for its sheet.
  const next = running ? nextLorry(row) : null;
  return (
    <section className="rounded-lg border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("trips.title")}</h3>
        <span className="text-sm font-semibold tabular">{t("trips.progress", { accepted: row.trips_accepted, total: row.trips_total })}</span>
      </div>
      {row.trips_closed_at && <p className="mb-2 text-xs text-muted-foreground">{t("trips.ended")}</p>}
      <ul className="space-y-2">
        {row.trips.map((trip) => (
          <li key={trip.id} className="rounded-md border px-2 py-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{t("trips.seq", { seq: trip.seq })}</span>
              <StatusBadge label={t(`tripStatus.${trip.status}`)} tone={tripTone(trip.status)} />
            </div>
            {trip.submitted_at && (
              <p className="mt-1 text-xs text-muted-foreground">
                {[trip.submitted_by_name, df.dateTime(trip.submitted_at), trip.weight_kg ? `${trip.weight_kg} kg` : "", trip.do_no, trip.vehicle_plate].filter(Boolean).join(" · ")}
              </p>
            )}
            {/* JB382: who sent this lorry from the hauler's link, and his company. */}
            {haulerSubmitters(trip, row.collector_company_name).map((who) => (
              <p key={`${who.phone}|${who.company}`} className="mt-1 text-xs font-medium" data-hauler-submitter>
                {w382("submitter", { phone: who.phone, company: who.company || "—" })}
              </p>
            ))}
            {/* JB290: 车牌, both signatures and the 门岗放行 of this lorry. */}
            <LorrySignLines trip={trip} waiting={next?.id === trip.id} />
            {trip.evidence.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {trip.evidence.map((item, index, all) => (
                  <PhotoLink
                    key={item.id}
                    href={item.watermarked || item.image}
                    image
                    label={disposalEvidenceText(t, w363, item.kind)}
                    photos={all.map((one) => ({ id: one.id, url: one.watermarked || one.image, label: disposalEvidenceText(t, w363, one.kind) }))}
                    index={index}
                    title={disposalEvidenceText(t, w363, item.kind)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- a signed, watermarked evidence URL, not a static asset */}
                    <img loading="lazy" decoding="async" src={item.watermarked || item.image} alt={disposalEvidenceText(t, w363, item.kind)} className="size-12 rounded object-cover" />
                  </PhotoLink>
                ))}
              </div>
            )}
            {trip.accepted_at && (
              <p className="mt-1 text-xs text-muted-foreground">{t("trips.checkedBy", { name: trip.accepted_by_name ?? "", at: df.dateTime(trip.accepted_at) })}</p>
            )}
            {/* Q29.7: the original and every correction, newest first; the
                line above shows the current value. */}
            {trip.corrections.length > 0 && (
              <div className="mt-2 border-l-2 border-warning/60 pl-2">
                <p className="text-xs font-medium">{t("trips.history")}</p>
                <ul className="mt-1 space-y-1">
                  {trip.corrections.map((item) => (
                    <li key={item.id} className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {t(TRIP_HISTORY_KEY[item.field], { from: item.from || t("trips.blank"), to: item.to })}
                      </span>
                      <span className="block">{t("trips.historyMeta", { name: item.by_name, at: df.dateTime(item.at), reason: item.reason || filled("historyFilled") })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {canCheck && (trip.status === "SUBMITTED" || canCorrectTrip(row, trip)) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {trip.status === "SUBMITTED" && RUNNING.includes(row.status) && (
                  <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate(trip.id)}>
                    {accept.isPending && accept.variables === trip.id ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                    {t("trips.accept")}
                  </Button>
                )}
                {canCorrectTrip(row, trip) && !phone && (
                  lock ? (
                    <Button size="sm" variant="outline" data-disposal-settlement-locked disabled disabledReason={settlementWords("locked", lock)} showReason>
                      <Pencil />
                      {t("trips.correct")}
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setCorrecting(trip)}>
                      <Pencil />
                      {t("trips.correct")}
                    </Button>
                  )
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {canCheck && running && (
        <div className="mt-3 space-y-2 border-t pt-3">
          <Button size="sm" variant="outline" disabled={add.isPending} onClick={() => add.mutate()}>
            <Plus />
            {t("trips.add")}
          </Button>
          {sentAny && (
            <div className="space-y-2 rounded-md border border-destructive/20 p-2">
              <label className="flex items-start gap-2">
                <Switch checked={endArmed} onCheckedChange={setEndArmed} aria-label={t("trips.endSwitch")} />
                <span className="text-xs text-muted-foreground">{t("trips.endHint")}</span>
              </label>
              {endArmed && (
                <Button size="sm" variant="outline-destructive" disabled={end.isPending} onClick={() => end.mutate()}>
                  {end.isPending ? <Loader2 className="animate-spin" /> : <XCircle />}
                  {t("trips.end")}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {correcting && (
        <CorrectTripDialog
          row={row}
          trip={correcting}
          onClose={() => setCorrecting(null)}
          onSaved={() => {
            setCorrecting(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

/**
 * One disposal request on the shared detail shell (T-369, C-020).
 *
 * The timeline is the right column's panel: what happened, by whom, when -
 * the thing a reader checks before deciding the next step, which is the
 * button under it.
 */
function DisposalDetailDialog({
  row,
  onClose,
  onStep,
}: {
  row: DisposalRequest;
  onClose: () => void;
  /** Opens a step's dialog; the steps themselves are `DisposalActions`. */
  onStep: (step: DisposalStep) => void;
}) {
  const t = useTranslations("siteDisposal");
  const w363 = useTranslations("jb363");
  const w391 = useTranslations("jb391");
  const df = useDateFormat();
  const { can } = useAuth();
  const qc = useQueryClient();
  const follower = followUpName(row);
  return (
    <RecordDetailDialog
      title={row.reference_no}

      description={`${row.project_name} / ${row.waste_description}`}
      exportRecord={{ kind: "DISPOSAL_REQUEST", recordId: row.id, reference: row.reference_no }}
      onClose={onClose}
    >
      <RecordDetailShell
        reference={row.reference_no}
        // 记录人 (E8): who recorded it, with a number to call.
        recorder={<RecordRecorder record={row} />}
        notices={
          row.disposal_evidence_is_overdue ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm font-medium text-destructive">
              {t(overdueHelpKey(row))}
            </p>
          ) : null
        }
        facts={[
          { label: t("field.status"), value: <StatusBadge label={disposalStatusText(t, w363, row.status)} tone={statusTone(row.status)} /> },
          { label: t("field.project"), value: row.project_name },
          { label: t("field.siteLocation"), value: siteLocationText(row.location_description, t("gpsSiteLocation")) },
          { label: t("field.preferredAt"), value: row.preferred_at ? df.dateTime(row.preferred_at) : "—" },
          { label: t("field.requestedBy"), value: row.requested_by_name || "—" },
          // JB363: 「X 于 时间 提交总部审批」, and 「现场跟进人员」 - the applicant.
          ...(row.submitted_to_head_office_at
            ? [{
                label: w363("sent.label"),
                value: [
                  w363("sent.value", { name: row.submitted_to_head_office_by_name ?? "", time: df.dateTime(row.submitted_to_head_office_at) }),
                  row.submitted_to_head_office_note ? w363("sent.note", { note: row.submitted_to_head_office_note }) : "",
                ].filter(Boolean).join(" · "),
              }]
            : []),
          ...(follower ? [{ label: w363("followUp.label"), value: follower }] : []),
          // 「执行人」 became 「供应商」, with the lorries beside it (I27).
          { label: t("field.supplier"), value: disposalSupplierText(row, { internal: t("supplier.internal"), none: t("notAssigned") }) },
          { label: t("field.vehiclePlates"), value: disposalPlatesText(row) },
          { label: t("field.actualWeight"), value: row.actual_weight_kg ? `${row.actual_weight_kg} kg` : "—" },
          // 「已验收 x / N 车」 (X11); a job from before C5 keeps its typed count.
          row.trips_total
            ? { label: t("field.tripsProgress"), value: t("trips.progress", { accepted: row.trips_accepted, total: row.trips_total }) }
            : { label: t("field.trips"), value: row.trip_count ? String(row.trip_count) : "—" },
          { label: t("field.doNo"), value: row.disposal_do_no || "—" },
          { label: t("field.ocr"), value: t(`ocr.${row.ocr_status}`) },
          // A job from before C5 ended on the final proof's submission (E04).
          ...(row.trips.length ? [] : [{ label: t("field.finalProofSubmitted"), value: row.submitted_at && ["COMPLETED", "AWAITING_CONFIRMATION"].includes(row.status) ? df.dateTime(row.submitted_at) : "—" }]),
          // Only on a job confirmed under the earlier rule; kept readable.
          ...(row.confirmed_at ? [{ label: t("field.legacyConfirmation"), value: `${row.confirmed_by_name ?? ""} · ${df.dateTime(row.confirmed_at)}${row.confirmation_note ? ` · ${row.confirmation_note}` : ""}` }] : []),
          { label: t("field.waste"), value: row.waste_description, wide: true },
          ...(row.request_note ? [{ label: t("field.note"), value: row.request_note, wide: true }] : []),
          ...(row.review_note ? [{ label: t("field.reviewNote"), value: row.review_note, wide: true }] : []),
        ]}
        photos={disposalPhotos(row).map((item) => ({
          id: item.id,
          url: item.watermarked || item.image,
          label: disposalEvidenceText(t, w363, item.kind),
          takenAt: item.captured_at,
          latitude: item.latitude,
          longitude: item.longitude,
          group: photoGroupOf(row, item),
        }))}
        // B23: request / loading and leaving site / final proof, apart - and
        // since C5 the final proof one row per lorry (X11). The office-check
        // row only appears on a job that has one (pre-E04).
        photoGroups={disposalPhotoGroups(row).map((group) => ({
          key: group,
          label: group.startsWith("TRIP-") ? t("trips.seq", { seq: Number(group.slice(5)) }) : t(`stage.${group}`),
        }))}
        emptyGroupLabel={t("stage.empty")}
        panel={
          <div className="space-y-3">
          <DisposalAnomaliesPanel row={row} />
          {/* JB287: 「清运费用与结算」 - the fee, the amount and the settlement. */}
          <DisposalFeePanel row={row} />
          <DisposalTripsPanel row={row} canCheck={can("disposal.confirm") || can("disposal.manage")} onChanged={() => void qc.invalidateQueries({ queryKey: ["site-disposals"] })} />
          <section className="rounded-lg border bg-card p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("timeline")}</h3>
            {/* The shared timeline (E2): dots on the line, one per step. */}
            <Timeline
              size="compact"
              className="max-h-64 overflow-y-auto"
              items={row.timeline.map((item) => ({
                key: item.id,
                title: t.has(`timelineEvent.${item.event}`)
                  ? t(`timelineEvent.${item.event}`)
                  : w363.has(`timelineEvent.${item.event}`)
                    ? w363(`timelineEvent.${item.event}`)
                    : w391.has(`timelineEvent.${item.event}`)
                      ? w391(`timelineEvent.${item.event}`)
                      : item.event,
                meta: `${item.actor_name || t("externalActor")} · ${df.dateTime(item.happened_at)}`,
                note: item.note || undefined,
                tone: "info",
              }))}
            />
          </section>
          </div>
        }
        actions={
          // One row, one size (JB166): 加进资料包 among the job's steps, the
          // destructive ones after it.
          <div className="flex flex-wrap items-center gap-2">
            <DisposalActions
              row={row}
              onStep={onStep}
              extra={<AddToPackageButton kind="DISPOSAL_REQUEST" recordId={row.id} projectId={row.project} reference={row.reference_no} />}
            />
          </div>
        }
        // The conversation bound to this Record ID (T-316, C-014, D-233), on
        // the screen where the work is done rather than in the archive queue.
        conversation={{ kind: "DISPOSAL_REQUEST", recordId: row.id }}
        // JB217: 出门条批准（安全经理） · 外部审批 · 门岗放行 (one release per lorry).
        exitPass={{ kind: "DISPOSAL_REQUEST", recordId: row.id }}
        // 【确认归档】 once the disposal is completed (C4).
        closure={{ kind: "DISPOSAL_REQUEST", recordId: row.id }}
      />
    </RecordDetailDialog>
  );
}

type DisposalStep = "reviewing" | "submitting" | "assigning" | "regenerating" | "revoking" | "supplier" | "numbers" | "fillNumbers" | "siteEvidence" | "lorrySheet" | "lorryExit" | "anomaly" | "cancelling";

/** Approved and not yet finished: the only time the job takes photographs. */
const RUNNING: DisposalRequestStatus[] = ["APPROVED", "ASSIGNED", "IN_PROGRESS", "RETURNED"];

/**
 * The steps one disposal request can take next, for whoever is looking.
 *
 * One component for the phone card and the office detail's right column
 * (C-020: 「那些按钮放在图 2 的圈起来的位置」), so the two never offer
 * different steps for the same state.
 */
function DisposalActions({
  row,
  onStep,
  extra,
}: {
  row: DisposalRequest;
  onStep: (step: DisposalStep) => void;
  /** The record's own buttons (加进资料包), before the destructive steps. */
  extra?: React.ReactNode;
}) {
  const t = useTranslations("siteDisposal");
  const w = useTranslations("jb282");
  const w363 = useTranslations("jb363");
  const fillWords = useTranslations("jb286");
  const settlementWords = useSettlementWords("jb287", row.clearance_kind);
  const w391 = useTranslations("jb391");
  const { can, user } = useAuth();
  const steps = disposalSteps(row, {
    manage: can("disposal.manage"),
    confirm: can("disposal.confirm"),
    phone: Boolean(user?.is_field_staff),
  });
  // JB287 (decision 8): from 确认核对 on, the supplier and the numbers are the
  // settlement's - the button stays in its place, locked, saying why.
  const lock = settlementLock(row);
  const lockedReason = lock ? settlementWords("locked", lock) : undefined;
  const supplierLabel = row.collector_supplier ? t("action.changeSupplier") : t("action.setSupplier");
  const supplierButton = !steps.supplier ? null : lock ? (
    <Button size="sm" variant="outline" data-disposal-settlement-locked disabled disabledReason={lockedReason} showReason><Truck />{supplierLabel}</Button>
  ) : (
    <Button size="sm" variant="outline" onClick={() => onStep("supplier")}><Truck />{supplierLabel}</Button>
  );
  return (
    <>
      {/* JB282/JB283 (客户 11-26 事项 23、24; Lucas: 「那个手机不应该出现审批才对」):
          the decision is the office computer's. The phone shows the status
          only; an office account without the permission sees the button
          locked, saying why, instead of nothing at all (图 34). */}
      {/* JB363 (客户 12-07 事项 19 / 26 / 27): 【批准】 and 【提交总部审批】 side by
          side. 批准 opens the approval sheet (批准 / 拒绝, 预计车次, 审批说明,
          PIN) as 【审批】 did; head office sees it on a job waiting for it. */}
      {steps.review === "open" && <Button size="sm" data-disposal-approve onClick={() => onStep("reviewing")}><ClipboardCheck />{w363("action.approve")}</Button>}
      {steps.review === "locked" && <Button size="sm" data-disposal-review-locked disabled disabledReason={steps.reviewReason ?? w("reviewLocked")} showReason><ClipboardCheck />{w363("action.approve")}</Button>}
      {steps.submitToHq && <Button size="sm" variant="outline" data-disposal-submit-hq onClick={() => onStep("submitting")}><Send />{w363("action.submitToHq")}</Button>}
      {/* 「项目后台保留「生成外部清运商链接」功能」; the 内部工作人员 choice is gone. */}
      {steps.haulerLink && <Button size="sm" data-disposal-hauler-link onClick={() => onStep("assigning")}><Link2 />{w363("link.button")}</Button>}
      {can("disposal.manage") && row.assignment_type === "EXTERNAL" && ["ASSIGNED", "IN_PROGRESS", "RETURNED"].includes(row.status) && <Button size="sm" variant="outline" onClick={() => onStep("regenerating")}><RefreshCw />{t("action.regenerateLink")}</Button>}
      {/* JB391 (客户 12-09: 「目前手机端的外部链接也无法撤除」): the hauler's link
          can be turned off; 【重新生成链接】 hands out a working one again. */}
      {revokeLinkShown(row, can("disposal.manage")) && <Button size="sm" variant="outline" data-disposal-revoke-link onClick={() => onStep("revoking")}><Link2Off />{w391("revoke.button")}</Button>}
      {/* JB286 (客户 11-26 事项 27: 「更改供应商换去以前是 补数字」): once a lorry
          is in, 【补录数字】 stands where 【更改供应商】 stood (图 40); the
          company is still changed, from after 加进资料包. */}
      {steps.fillNumbers === "open" && <Button size="sm" variant="outline" data-disposal-fill-numbers onClick={() => onStep("fillNumbers")}><Hash />{t("action.recordNumbers")}</Button>}
      {/* QA3 (audit #3): from the start of the running job the place is
          【补录数字】's - locked, saying why, until a lorry is in. */}
      {steps.fillNumbers === "locked" && <Button size="sm" variant="outline" data-disposal-fill-numbers-locked disabled disabledReason={fillWords("lockedNoLorry")} showReason><Hash />{t("action.recordNumbers")}</Button>}
      {/* I27: name the clearance company once the assign dialog is behind
          the job - a driver started it from the link, or it is being settled. */}
      {!steps.fillNumbers && supplierButton}
      {/* JB439 (客户 12-19 事项 1): C08's vehicle exit / Gate Pass and JB290's
          plate and two signatures are one button and one page, submitted at
          once; once the 出门条 is approved that lorry is read only. */}
      <LorryExitButton step={lorryExitStep(row, { submit: can("disposal.submit") })} onOpen={() => onStep("lorryExit")} />
      {/* E04: no 验收 / 退回 - the final proof's submission ended the job.
          What the office still does is fill in the numbers (D06). */}
      {/* Office only (QA3, audit #17): the phone never fills the job's numbers. */}
      {can("disposal.confirm") && !user?.is_field_staff && ["COMPLETED", "AWAITING_CONFIRMATION"].includes(row.status) && (
        lock ? (
          <Button size="sm" variant="outline" data-disposal-settlement-locked disabled disabledReason={lockedReason} showReason><Hash />{t("action.recordNumbers")}</Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => onStep("numbers")}><Hash />{t("action.recordNumbers")}</Button>
        )
      )}
      {extra}
      {steps.fillNumbers && supplierButton}
      {/* The warning and the destructive step last, drawn alike (JB166):
          outline in the destructive colour, the size of the rest. */}
      {/* JB149: 「手机端增加异常拍照功能」 - a problem on the job, with photos. */}
      {can("disposal.submit") && RUNNING.includes(row.status) && <Button size="sm" variant="outline-destructive" onClick={() => onStep("anomaly")}><AlertTriangle />{t("action.reportAnomaly")}</Button>}
      {can("disposal.manage") && !["COMPLETED", "AWAITING_CONFIRMATION", "CANCELLED", "REJECTED"].includes(row.status) && <Button size="sm" variant="outline-destructive" onClick={() => onStep("cancelling")}><XCircle />{t("action.cancelDisposal")}</Button>}
    </>
  );
}

/** The step dialogs, mounted once by whichever screen owns the request list. */
function DisposalStepDialogs({
  step,
  row,
  onClose,
  onChanged,
}: {
  step: DisposalStep | null;
  row: DisposalRequest | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  if (!step || !row) return null;
  const done = () => {
    onChanged();
    onClose();
  };
  switch (step) {
    case "reviewing":
      return <ReviewDisposalDialog row={row} onClose={onClose} onSaved={done} />;
    case "submitting":
      return <SubmitToHeadOfficeDialog reference={row.reference_no} module="disposal" submit={(note) => submitDisposalToHeadOffice(row.id, note)} onClose={onClose} onSaved={done} />;
    case "assigning":
      return <AssignExecutorDialog row={row} onClose={onClose} onSaved={onChanged} />;
    case "regenerating":
      return <RegenerateLinkDialog row={row} onClose={onClose} onSaved={onChanged} />;
    case "revoking":
      return <RevokeLinkDialog row={row} onClose={onClose} onSaved={done} />;
    case "supplier":
      return <SetSupplierDialog row={row} onClose={onClose} onSaved={done} />;
    case "cancelling":
      return <CancelDisposalDialog row={row} onClose={onClose} onSaved={done} />;
    case "numbers":
      return <RecordNumbersDialog row={row} onClose={onClose} onSaved={done} />;
    case "fillNumbers":
      return <FillTripNumbersDialog row={row} onClose={onClose} onSaved={done} />;
    case "siteEvidence":
      return <SiteEvidenceDialog row={row} onClose={onClose} onSaved={done} />;
    case "lorrySheet":
      return <LorrySignDialog row={row} onClose={onClose} onSaved={done} />;
    case "lorryExit":
      return <LorryExitDialog row={row} onClose={onClose} onSaved={done} />;
    case "anomaly":
      return <AnomalyDialog row={row} onClose={onClose} onSaved={done} />;
  }
}

/**
 * Which of the job's office steps this reader is offered (JB282, JB286).
 *
 * - `review`: 「审批」 on a new request - `"open"` for an office account that
 *   holds 审批及安排垃圾清运; `"locked"` (drawn, saying why) for an office
 *   account without it; `null` on the phone, which never decides (Lucas
 *   11-26: 「那个手机不应该出现审批才对」; the server refuses it too).
 * - `fillNumbers`: 【补录数字】 while the job runs (JB286): `"open"` once a
 *   lorry is in, `"locked"` (drawn in that place, saying why) before;
 *   `null` on the phone, on a job not running, or without the permission.
 * - `supplier`: 【填写 / 更改供应商】 (I27). Not on the phone when it would
 *   replace a company: that is a correction, signed in the office.
 * - JB363 (客户 12-07 事项 19 / 23 / 26): `review` is 【批准】 - on a new job
 *   and on one waiting for head office, as the server says
 *   (`may_approve`, `approve_blocked_reason`; an older server: JB282's rule);
 *   `submitToHq` is 【提交总部审批】 for the project's own decider
 *   (`may_submit_to_head_office`); `haulerLink` is 【生成外部清运商链接】 while
 *   the job can still take a hauler. None of them on the phone.
 */
export function disposalSteps(
  row: Pick<DisposalRequest, "status" | "assignment_type" | "collector_supplier" | "supplier_name" | "trips"> &
    Partial<Pick<DisposalRequest, "may_approve" | "approve_blocked_reason" | "may_submit_to_head_office" | "trips_closed_at">>,
  may: { manage: boolean; confirm: boolean; phone: boolean },
): {
  review: "open" | "locked" | null;
  reviewReason: string | null;
  submitToHq: boolean;
  haulerLink: boolean;
  fillNumbers: "open" | "locked" | null;
  supplier: boolean;
} {
  const deciding = row.status === "REQUESTED" || row.status === "PENDING_HQ";
  let review: "open" | "locked" | null = null;
  let reviewReason: string | null = null;
  if (deciding && !may.phone) {
    if (row.may_approve !== undefined) {
      review = row.may_approve ? "open" : "locked";
      reviewReason = row.may_approve ? null : (row.approve_blocked_reason ?? null);
    } else if (row.status === "REQUESTED") {
      review = may.manage ? "open" : "locked";
    }
  }
  const submitToHq = !may.phone && row.status === "REQUESTED" && Boolean(row.may_submit_to_head_office);
  const haulerLink =
    !may.phone &&
    may.manage &&
    (["APPROVED", "ASSIGNED", "RETURNED"].includes(row.status) ||
      (row.status === "IN_PROGRESS" && row.assignment_type === "INTERNAL" && !row.trips_closed_at));
  const lorryIn = (row.trips ?? []).some((trip) => trip.status === "SUBMITTED" || trip.status === "ACCEPTED");
  const fillNumbers =
    !may.phone && (may.manage || may.confirm) && RUNNING.includes(row.status) ? (lorryIn ? "open" : "locked") : null;
  const supplier =
    offersSupplierButton(row, { manage: may.manage, confirm: may.confirm }) &&
    !(may.phone && supplierChangeNeedsReason(row));
  return { review, reviewReason, submitToHq, haulerLink, fillNumbers, supplier };
}

/**
 * 【补录数字】 while the job runs (JB286): each lorry that is in, its weight, DO
 * number and plate. What the driver already sent is shown, not changed here -
 * that is 【更正】 on the lorry, with a reason; a blank is filled. Kept on the
 * lorry's history as 「补录」.
 */
function FillTripNumbersDialog({ row, onClose, onSaved }: { row: DisposalRequest; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("siteDisposal");
  const w = useTranslations("jb286");
  const lorries = row.trips.filter((trip) => trip.status === "SUBMITTED" || trip.status === "ACCEPTED");
  const [values, setValues] = useState<Record<string, { weight_kg: string; do_no: string; vehicle_plate: string }>>({});
  const value = (trip: DisposalTrip, field: "weight_kg" | "do_no" | "vehicle_plate") => values[trip.id]?.[field] ?? "";
  const set = (trip: DisposalTrip, field: "weight_kg" | "do_no" | "vehicle_plate", next: string) =>
    setValues((current) => ({
      ...current,
      [trip.id]: { ...(current[trip.id] ?? { weight_kg: "", do_no: "", vehicle_plate: "" }), [field]: next },
    }));
  const entries = fillEntries(lorries, values);
  const save = useMutation({ mutationFn: () => fillDisposalTripNumbers(row.id, entries), onSuccess: onSaved });
  const recorded = (text: string) => <p className="flex min-h-9 items-center rounded-md border bg-muted/30 px-3 text-sm tabular">{text}</p>;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{w("title")}</DialogTitle>
          <DialogDescription>{w("description", { reference: row.reference_no })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
          {lorries.map((trip) => (
            <section key={trip.id} className="rounded-lg border p-3" data-fill-trip={trip.seq}>
              <h3 className="mb-2 text-sm font-semibold">{t("trips.seq", { seq: trip.seq })}</h3>
              <div className="grid gap-3 sm:grid-cols-3">
                <FieldWrapper label={t("field.actualWeight")} optional={trip.weight_kg === null ? t("optional") : undefined}>
                  {trip.weight_kg !== null ? recorded(`${trip.weight_kg} kg`) : <Input inputMode="decimal" type="number" min="0" step="0.01" value={value(trip, "weight_kg")} onChange={(event) => set(trip, "weight_kg", event.target.value)} />}
                </FieldWrapper>
                <FieldWrapper label={t("field.doNo")} optional={!trip.do_no ? t("optional") : undefined}>
                  {trip.do_no ? recorded(trip.do_no) : <Input value={value(trip, "do_no")} onChange={(event) => set(trip, "do_no", event.target.value)} />}
                </FieldWrapper>
                <FieldWrapper label={t("field.vehiclePlate")} optional={!trip.vehicle_plate ? t("optional") : undefined}>
                  {trip.vehicle_plate ? recorded(trip.vehicle_plate) : <Input value={value(trip, "vehicle_plate")} autoCapitalize="characters" onChange={(event) => set(trip, "vehicle_plate", event.target.value)} />}
                </FieldWrapper>
              </div>
            </section>
          ))}
          <p className="text-xs text-muted-foreground">{w("correctHint")}</p>
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button>
          <Button
            disabled={!entries.length || save.isPending}
            disabledReason={!entries.length ? w("nothing") : undefined}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Hash />}
            {w("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What 【补录数字】 sends: per lorry, only the blanks typed into (JB286). */
export function fillEntries(
  lorries: Array<Pick<DisposalTrip, "id" | "weight_kg" | "do_no" | "vehicle_plate">>,
  values: Record<string, { weight_kg: string; do_no: string; vehicle_plate: string }>,
): Array<{ trip: string; weight_kg?: string; do_no?: string; vehicle_plate?: string }> {
  return lorries.flatMap((trip) => {
    const typed = values[trip.id];
    if (!typed) return [];
    const entry: { trip: string; weight_kg?: string; do_no?: string; vehicle_plate?: string } = { trip: trip.id };
    if (trip.weight_kg === null && typed.weight_kg.trim()) entry.weight_kg = typed.weight_kg.trim();
    if (!trip.do_no && typed.do_no.trim()) entry.do_no = typed.do_no.trim();
    if (!trip.vehicle_plate && typed.vehicle_plate.trim()) entry.vehicle_plate = normalisePlate(typed.vehicle_plate);
    return Object.keys(entry).length > 1 ? [entry] : [];
  });
}

/**
 * One disposal request opened over another page - 分类管理's 查看记录 (Lucas
 * 10-30) - so closing it leaves the reader there. The office list's own
 * popup (`DisposalDetailDialog`, its steps and their dialogs), fetched by id,
 * so the two cannot drift; a step taken here refreshes the same
 * `site-disposals` queries the list does, this record's among them.
 */
export function DisposalInPlace({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("siteDisposal");
  const qc = useQueryClient();
  const record = useQuery({ queryKey: ["site-disposals", "record", id], queryFn: () => getDisposalRequest(id) });
  const [step, setStep] = useState<DisposalStep | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["site-disposals"] });
  const row = record.data;
  if (!row) {
    return (
      <RecordDetailDialog title={t("title")} onClose={onClose}>
        <div className="grid min-h-32 place-items-center">
          {record.isError ? <p className="text-sm text-destructive">{t("error.load")}</p> : <Loader2 className="size-7 animate-spin text-primary" />}
        </div>
      </RecordDetailDialog>
    );
  }
  return (
    <>
      <DisposalDetailDialog row={row} onClose={onClose} onStep={setStep} />
      <DisposalStepDialogs step={step} row={row} onClose={() => setStep(null)} onChanged={refresh} />
    </>
  );
}

/**
 * The office list of disposal requests, in the receipt list's layout (图 4,
 * T-370); each request opens on the shared shell (T-369). The phone keeps
 * `SiteDisposalWorkspace`'s cards.
 */
/**
 * The office's list of clearance jobs. On 垃圾清运's 全部 tab both kinds, each
 * row saying which it is; on 垃圾清运 or 废料处理 only that kind (JB248) -
 * the same columns, steps, filters and files either way.
 */
export function SiteDisposalOffice({ clearanceKind }: { clearanceKind?: DisposalClearanceKind } = {}) {
  const t = useTranslations("siteDisposal");
  const kindT = useTranslations("jb248");
  const feeWords = useSettlementWords("jb287", clearanceKind);
  const w363 = useTranslations("jb363");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const qc = useQueryClient();
  // `counted=1` arrives from the head office's 原工地清运 card (F8): only the
  // jobs it counts - not rejected, not cancelled.
  // I27: a clearance company and a period - what is settled with that
  // company; held in the address like every filter, so it survives Multi
  // Engine's 「添加资料」 visit and a reload.
  // 「异常记录」 (JB149, 补充 第 1 点) is this list with `abnormal=1`, as
  // 材料管理's Reject is the receipts with `acceptance=REJECTED`.
  const list = useListQuery(["project", "status", "counted", "abnormal", ...DISPOSAL_SUPPLIER_FILTERS]);
  const abnormal = list.filters.abnormal === "1";
  // JB248: the tab's kind goes to the server, so its count, its pages and
  // its file are that kind's alone.
  const query = useMemo(
    () => (clearanceKind ? { ...list.query, clearance_kind: clearanceKind } : list.query),
    [clearanceKind, list.query],
  );
  const listTitle = abnormal
    ? t("anomaly.listTitle")
    : clearanceKind
      ? kindT(`kind.${clearanceKind}`)
      : tRoot("nav.submodule.siteDisposals");
  const rows = useQuery({
    queryKey: ["site-disposals", "office", query],
    queryFn: () => getDisposalRequests(query),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["site-disposals"] });
  // JB363 (客户 12-07 事项 19 一): 「取消项目后台「新增申请」按钮。统一由现场工作人员
  // 通过手机端按照原有流程提交申请。」 No 【新增申请】 here any more, on either
  // tab, and an old `create=1` link opens the list (the server refuses an
  // office account too: `disposal_created_on_phone_only`).
  // A task card links here with ?record=<id>.
  const [viewingId, setViewingId] = useUrlSelection("record");
  const [step, setStep] = useState<{ step: DisposalStep; row: DisposalRequest } | null>(null);
  const total = rows.data?.count ?? 0;
  const listed = viewingId ? rows.data?.results.find((row) => row.id === viewingId) : undefined;
  // A linked request may be on another page of the list, or filtered out.
  const viewingRecord = useQuery({
    queryKey: ["site-disposals", "record", viewingId],
    queryFn: () => getDisposalRequest(viewingId as string),
    enabled: Boolean(viewingId) && !listed && rows.isSuccess,
  });
  // The open request follows the list, so a step taken from the detail shows
  // its result without closing and reopening.
  const shown = listed ?? viewingRecord.data ?? null;

  const anomalyColumns = useMemo(() => abnormalViewColumns(t, tRoot, df), [t, tRoot, df]);
  const columns = useMemo<ColumnDef<DisposalRequest, unknown>[]>(
    () => [
      {
        accessorKey: "reference_no",
        // 记录编号 (I6).
        meta: { label: tRoot("recordNo.column") },
        header: sortable(tRoot("recordNo.column")),
        // Short number big, project small (2026-10 D4).
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <RecordNo value={row.original.reference_no} />
            {/* A lorry or the clearance company corrected (I30); the
                lorries panel keeps each change. */}
          </div>
        ),
      },
      // The record's photograph beside its main column (E3).
      photoColumn<DisposalRequest>({
        label: tRoot("moduleTable.photos"),
        icon: Trash2,
        reference: (row) => row.reference_no,
        photos: (row) => rowPhotos(row.evidence, row.reference_no),
      }),
      // 垃圾清运 or 废料处理 (JB248): on 全部 each row says which.
      ...(clearanceKind
        ? []
        : [
            {
              id: "clearance_kind",
              meta: { label: kindT("field") },
              header: () => <PlainHeader label={kindT("field")} />,
              cell: ({ row }: { row: { original: DisposalRequest } }) => (
                <TypeBadge label={kindT(`kind.${row.original.clearance_kind ?? "GARBAGE"}`)} />
              ),
            } satisfies ColumnDef<DisposalRequest, unknown>,
          ]),
      {
        accessorKey: "status",
        meta: { label: t("field.status") },
        header: sortable(t("field.status")),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <StatusBadge label={disposalStatusText(t, w363, row.original.status)} tone={statusTone(row.original.status)} />
            {row.original.is_abnormal && <StatusBadge label={t("overdue.badge")} tone="danger" />}
          </div>
        ),
      },
      {
        // 「已验收 x / N 车」 (X11).
        id: "trips",
        meta: { label: t("field.tripsProgress") },
        header: () => <PlainHeader label={t("field.tripsProgress")} />,
        cell: ({ row }) => (
          <span className="tabular whitespace-nowrap">
            {row.original.trips_total ? t("trips.progress", { accepted: row.original.trips_accepted, total: row.original.trips_total }) : "—"}
          </span>
        ),
      },
      {
        accessorKey: "waste_description",
        meta: { label: t("field.waste") },
        header: () => <PlainHeader label={t("field.waste")} />,
        cell: ({ row }) => (
          <span className="block max-w-55 truncate font-medium text-foreground" title={row.original.waste_description}>
            {row.original.waste_description}
          </span>
        ),
      },
      {
        accessorKey: "location_description",
        meta: { label: t("field.siteLocation") },
        header: () => <PlainHeader label={t("field.siteLocation")} />,
        cell: ({ row }) => (
          <span className="block max-w-45 truncate">{siteLocationText(row.original.location_description, t("gpsSiteLocation"))}</span>
        ),
      },
      {
        accessorKey: "preferred_at",
        meta: { label: t("field.preferredAt") },
        header: sortable(t("field.preferredAt")),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.preferred_at ? df.dateTime(row.original.preferred_at) : "—"}
          </span>
        ),
      },
      {
        accessorKey: "requested_by_name",
        meta: { label: t("field.requestedBy") },
        header: () => <PlainHeader label={t("field.requestedBy")} />,
        cell: ({ row }) => row.original.requested_by_name || "—",
      },
      {
        // 「执行人改为供应商」 (I27): the clearance company, or 「内部清运 · 负责人」.
        id: "supplier",
        meta: { label: t("field.supplier") },
        header: () => <PlainHeader label={t("field.supplier")} />,
        cell: ({ row }) => (
          <span className="block max-w-45 truncate" title={row.original.supplier_name || undefined}>
            {disposalSupplierText(row.original, { internal: t("supplier.internal"), none: t("notAssigned") })}
          </span>
        ),
      },
      {
        // 「增加清运车牌」 (I27): each lorry that took a load, once.
        id: "vehicle_plates",
        meta: { label: t("field.vehiclePlates") },
        header: () => <PlainHeader label={t("field.vehiclePlates")} />,
        cell: ({ row }) => <span className="tabular whitespace-nowrap">{disposalPlatesText(row.original)}</span>,
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => <p className="max-w-45 truncate">{row.original.project_name}</p>,
      },
      // JB287 (客户 11-27): 费用金额｜结算编号｜结算状态 on 垃圾清运 - the job's
      // side of the two-way link with 清运结算管理.
      ...(clearanceKind
        ? ([
            {
              id: "fee_amount",
              meta: { label: feeWords("col.feeAmount") },
              header: () => <PlainHeader label={feeWords("col.feeAmount")} />,
              cell: ({ row }) => <FeeAmountText row={row.original} />,
            },
            {
              id: "settlement_no",
              meta: { label: feeWords("col.settlementNo") },
              header: () => <PlainHeader label={feeWords("col.settlementNo")} />,
              cell: ({ row }) => <SettlementNoLink row={row.original} />,
            },
            {
              id: "fee_state",
              meta: { label: feeWords("col.feeState") },
              header: () => <PlainHeader label={feeWords("col.feeState")} />,
              cell: ({ row }) => <FeeStateBadge row={row.original} />,
            },
          ] satisfies ColumnDef<DisposalRequest, unknown>[])
        : []),
    ],
    [t, tRoot, df, kindT, feeWords, clearanceKind, w363],
  );

  return (
    <>
      <QueryFailedNote query={viewingRecord} what={tRoot("notifications.actionCards.linkedRecord")} />
      {list.filters.counted === "1" && (
        <DrillNote
          label={t("countedOnly")}
          clearLabel={t("showAll")}
          params={["counted"]}
        />
      )}
      <ModuleRecordsTable
        corrected={{ kind: "DISPOSAL_REQUEST" }}
        title={listTitle}
        countLabel={tRoot("moduleTable.count", { count: total })}
        headerAction={
          // JB287: 「清运费用设定」 at the top right of 垃圾清运, for the office
          // that may set it. JB363: 【新增申请】 beside it is gone - the site
          // raises clearances on the phone.
          // JB440: 「废料单价设定」 on 废料处理.
          clearanceKind ? (
            <div className="flex flex-wrap items-center gap-2">
              <SettlementKindProvider value={clearanceKind}>
                <DisposalFeeButton />
              </SettlementKindProvider>
            </div>
          ) : undefined
        }
        list={list}
        columns={abnormal ? anomalyColumns : columns}
        rows={rows.data?.results ?? []}
        totalCount={total}
        needsActionCount={rows.data?.needs_action_count}
        isLoading={rows.isLoading}
        isError={rows.isError}
        storageKey={LIST_FITS.siteDisposals.storageKey}
        phoneCard={LIST_FITS.siteDisposals.phoneCard}
        defaultHidden={LIST_FITS.siteDisposals.hidden}
        pack="DISPOSAL_REQUEST"
        // I27: by clearance company (or none on the list) and by the day it
        // was raised - one company's period, to settle (and pack) with it.
        // The company half needs the supplier list; without it, the dates.
        above={
          <SupplierDateFilter
            value={{ supplier: list.filters.supplier, date_from: list.filters.date_from, date_to: list.filters.date_to }}
            onChange={(next) => list.setFilters(next as Record<string, string | undefined>)}
            showSupplier={can("supplier.view")}
            noneLabel={t("supplier.none")}
          />
        }
        toolbar={
          <>
            <ProjectListFilter list={list} />
            <FilterSelect
              list={list}
              param="status"
              allLabel={tRoot("moduleTable.allStatuses")}
              options={DISPOSAL_STATES.map((state) => ({ value: state, label: disposalStatusText(t, w363, state) }))}
            />
            {can("report.export") || can("disposal.view") ? (
              <ExportButton
                disabled={total === 0}
                onExport={(format) =>
                  exportDisposalRequests({
                    format,
                    title: listTitle,
                    subtitle: tRoot("moduleTable.count", { count: total }),
                    emptyLabel: abnormal ? t("anomaly.empty") : t("empty"),
                    query,
                    // 「异常记录」: the view's columns, one row per report (the
                    // server splits them), and its DO as every export (C12).
                    columns: abnormal ? [...abnormalExportColumns(t, tRoot), { key: "disposal_do_no", label: t("field.doNo") }] : [
                      { key: "reference_no", label: tRoot("moduleTable.reference") },
                      // JB248: which of the two each job is.
                      {
                        key: "clearance_kind",
                        label: kindT("field"),
                        values: Object.fromEntries(DISPOSAL_CLEARANCE_KINDS.map((option) => [option, kindT(`kind.${option}`)])),
                      },
                      { key: "project_name", label: t("field.project") },
                      {
                        key: "status",
                        label: t("field.status"),
                        values: Object.fromEntries(DISPOSAL_STATES.map((state) => [state, disposalStatusText(t, w363, state)])),
                      },
                      { key: "waste_description", label: t("field.waste") },
                      {
                        key: "location_description",
                        label: t("field.siteLocation"),
                        values: { [GPS_SITE_LOCATION]: t("gpsSiteLocation") },
                      },
                      { key: "preferred_at", label: t("field.preferredAt") },
                      { key: "requested_by_name", label: t("field.requestedBy") },
                      { key: "created_at", label: t("field.createdAt") },
                      { key: "supplier_label", label: t("field.supplier") },
                      { key: "vehicle_plates_text", label: t("field.vehiclePlates") },
                      { key: "actual_weight_kg", label: t("field.actualWeight") },
                      { key: "trips_accepted", label: t("field.tripsAccepted") },
                      { key: "trips_total", label: t("field.tripsTotal") },
                      { key: "disposal_do_no", label: t("field.doNo") },
                      // JB149 (客户 11-10 事项 6 第 1 点): 「异常」 on every
                      // row that is, and what it was.
                      { key: "is_abnormal", label: t("field.isAbnormal"), values: { true: t("overdue.badge"), false: "" } },
                      { key: "anomaly_text", label: t("field.anomalyText") },
                      // JB287: 费用金额｜结算编号｜结算状态 on 垃圾清运's file too.
                      // 费用金额 is a money column: the server leaves it out
                      // for a reader without 金额查看.
                      ...(clearanceKind ? disposalFeeExportColumns(feeWords) : []),
                    ],
                  })
                }
              />
            ) : null}
          </>
        }
        // 「36 小时内仍未收到处理照片…整条记录显示红色」 (D-217): the whole
        // row, because a badge in a column is something you have to be
        // looking for - and since JB149 a reported problem too.
        rowClassName={(row) => (row.is_abnormal ? "bg-destructive/5 text-destructive" : undefined)}
        onOpen={(row) => setViewingId(row.id)}
      />
      {shown && (
        <DisposalDetailDialog
          row={shown}
          onClose={() => setViewingId(null)}
          onStep={(next) => setStep({ step: next, row: shown })}
        />
      )}
      <DisposalStepDialogs step={step?.step ?? null} row={step?.row ?? null} onClose={() => setStep(null)} onChanged={refresh} />
    </>
  );
}

/**
 * JB287: the three fee columns of 垃圾清运's own file - 费用金额 (a money
 * column, dropped by the server without 金额查看), 结算编号 and 结算状态 worded.
 */
export function disposalFeeExportColumns(
  feeWords: (key: string) => string,
): { key: string; label: string; values?: Record<string, string> }[] {
  const states = ["unchecked", "ready", "settled", "running", "no_fee", "internal", "not_archived", "no_weight"] as const;
  return [
    { key: "fee_amount", label: feeWords("col.feeAmount") },
    { key: "settlement_no", label: feeWords("col.settlementNo") },
    {
      key: "fee_state",
      label: feeWords("col.feeState"),
      values: Object.fromEntries(states.map((state) => [state, feeWords(`state.${state}`)])),
    },
  ];
}

/**
 * The 「异常记录」 view's columns (JB149, 补充 第 1 点): 单号, 项目, 清运公司,
 * 车牌, 异常类型, 第几车, 原因, 报告人, 时间, 照片. A job with several reports
 * lists each, in the same order in every column; a late job says so as its
 * own entry. The company and the plate are the report's own (补充 第 2 点).
 */
function abnormalViewColumns(
  t: ReturnType<typeof useTranslations<"siteDisposal">>,
  tRoot: ReturnType<typeof useTranslations>,
  df: ReturnType<typeof useDateFormat>,
): ColumnDef<DisposalRequest, unknown>[] {
  type Entry = ReturnType<typeof anomalyEntries>[number];
  const each = (row: DisposalRequest, show: (entry: Entry) => React.ReactNode) => (
    <div className="space-y-1">
      {anomalyEntries(row).map((entry) => (
        <div key={entry.key} className="min-h-5 break-words">{show(entry) || "—"}</div>
      ))}
    </div>
  );
  const plain = (id: string, label: string, show: (entry: Entry) => React.ReactNode, className = "max-w-45"): ColumnDef<DisposalRequest, unknown> => ({
    id,
    meta: { label },
    header: () => <PlainHeader label={label} />,
    cell: ({ row }) => <div className={className}>{each(row.original, show)}</div>,
  });
  return [
    {
      accessorKey: "reference_no",
      meta: { label: tRoot("recordNo.column") },
      header: sortable(tRoot("recordNo.column")),
      cell: ({ row }) => <RecordNo value={row.original.reference_no} />,
    },
    {
      accessorKey: "project_name",
      meta: { label: t("field.project") },
      header: () => <PlainHeader label={t("field.project")} />,
      cell: ({ row }) => <p className="max-w-45 truncate">{row.original.project_name}</p>,
    },
    plain("anomaly_supplier", t("anomaly.supplier"), (entry) => (entry.anomaly ? anomalySupplier(t, entry.anomaly) : null)),
    plain("anomaly_plate", t("anomaly.plate"), (entry) => entry.anomaly?.vehicle_plate, "tabular whitespace-nowrap"),
    plain("anomaly_kind", t("anomaly.kind"), (entry) => <StatusBadge label={anomalyKindLabel(t, entry.kind)} tone="danger" />, "whitespace-nowrap"),
    plain(
      "anomaly_trip",
      t("anomaly.trip"),
      (entry) => (entry.anomaly?.trip_seq ? t("trips.seq", { seq: entry.anomaly.trip_seq }) : null),
      "whitespace-nowrap",
    ),
    {
      id: "anomaly_reason",
      meta: { label: t("anomaly.reason") },
      header: () => <PlainHeader label={t("anomaly.reason")} />,
      cell: ({ row }) => (
        <div className="max-w-60">
          {each(row.original, (entry) => (entry.anomaly ? entry.anomaly.reason : t(overdueHelpKey(row.original))))}
        </div>
      ),
    },
    plain("anomaly_reporter", t("anomaly.reporter"), (entry) => entry.anomaly?.reported_by_name),
    plain("anomaly_at", t("anomaly.at"), (entry) => (entry.anomaly ? df.dateTime(entry.anomaly.reported_at) : null), "tabular whitespace-nowrap"),
    // The reports' photographs; a job that is only late shows its own.
    photoColumn<DisposalRequest>({
      label: tRoot("moduleTable.photos"),
      icon: AlertTriangle,
      reference: (row) => row.reference_no,
      photos: (row) => {
        const reported = (row.anomalies ?? []).flatMap((anomaly) => anomaly.evidence);
        return rowPhotos(reported.length ? reported : row.evidence, row.reference_no);
      },
      cover: anomalyPhotoStrip,
    }),
  ];
}

/**
 * The strip the 「异常记录」 photo cell draws: the reports' own photographs.
 * It drew the job's strip - all five of a job's photographs for a report of
 * two (JB159, shot a02; JB149 「异常记录保留……」). A job that is only late
 * keeps its own.
 */
export function anomalyPhotoStrip(
  row: Pick<DisposalRequest, "anomalies"> & CoveredRow,
): CoveredRow {
  const reports = row.anomalies ?? [];
  const count = reports.reduce((sum, anomaly) => sum + anomaly.evidence.length, 0);
  if (!count) return row;
  // The server's small thumbnails; from an older server, the stamped copies.
  const thumbs = reports.flatMap((anomaly) =>
    anomaly.photo_thumbs?.length
      ? anomaly.photo_thumbs
      : anomaly.evidence.map((photo) => photo.watermarked || photo.image).filter((url): url is string => Boolean(url)),
  );
  return { photo_thumbs: thumbs, cover_photo_url: thumbs[0] ?? null, photo_count: count };
}

/** The 「异常记录」 file's columns: the view's, one row per report (JB149). */
export function abnormalExportColumns(
  t: ReturnType<typeof useTranslations<"siteDisposal">>,
  tRoot: ReturnType<typeof useTranslations>,
) {
  return [
    { key: "reference_no", label: tRoot("moduleTable.reference") },
    { key: "project_name", label: t("field.project") },
    { key: "anomaly_supplier", label: t("anomaly.supplier") },
    { key: "anomaly_plate", label: t("anomaly.plate") },
    {
      key: "anomaly_kind",
      label: t("anomaly.kind"),
      // JB324: the screen's words, never the code.
      values: { VEHICLE: t("anomaly.kindVEHICLE"), OTHER: t("anomaly.kindOTHER"), OVERDUE: t("anomaly.kindOVERDUE") },
    },
    { key: "anomaly_trip", label: t("anomaly.trip") },
    { key: "anomaly_reason", label: t("anomaly.reason") },
    { key: "anomaly_reporter", label: t("anomaly.reporter") },
    { key: "anomaly_at", label: t("anomaly.at") },
  ];
}

const DISPOSAL_STATES: DisposalRequestStatus[] = [
  "REQUESTED",
  "PENDING_HQ",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "AWAITING_CONFIRMATION",
  "RETURNED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];

/** What the person carrying out the job may upload (not request / office photos). */
type ExecutionEvidenceKind = Exclude<DisposalEvidenceKind, "REQUEST" | "CONFIRMATION" | "VEHICLE_EXIT" | "GATE_PASS">;

// JB391 (客户 12-09: 「后台已经收到地磅单照片，手机端却仍然提示缺少照片」): the
// 地磅单或处理收据 (JB363's DISPOSAL_RECEIPT) is one of them, as on the server
// (`EXECUTION_EVIDENCE_KINDS`). Left out, `currentLoad` dropped every receipt,
// the slot read empty and 【提交处理结果】 stayed grey.
const EXECUTION_EVIDENCE: DisposalEvidenceKind[] = ["LOADING", "UNLOADING", "DISPOSAL_DO", "OTHER", "DISPOSAL_PROOF", "DISPOSAL_RECEIPT"];

/**
 * General waste photographs, per submission (L6 / B24).
 *
 * 「一次最多 4 张，不要求拍满，不规定每阶段几张」, and on the driver's link
 * 「取消装车 / 卸货 / DO / 其他四类强制模板」 - but 「没有最终处理证明不能算
 * 完成」, so submitting takes one. The server holds the same three numbers.
 */
const DISPOSAL_PHOTO_MAX = 4;

/**
 * The lorry the next submission fills, and its photographs (X11, C5).
 *
 * One submission is one lorry. `current` is the first lorry still planned;
 * `allSent` means every planned lorry has gone and the job waits for the
 * office's checks (or for the office to add one). A job from before C5 has
 * no lorries until its first photograph - the server plans them then - so
 * its photographs are the ones not yet filed under any lorry.
 */
export function currentLoad<E extends { kind: DisposalEvidenceKind; trip?: string | null }>(task: {
  evidence: E[];
  trips: Array<{ id: string; seq: number; status: DisposalTripStatus }>;
}): { current: { id: string; seq: number } | null; total: number; sent: number; allSent: boolean; photos: E[] } {
  const live = task.trips.filter((trip) => trip.status !== "CANCELLED");
  const current = live.find((trip) => trip.status === "PLANNED") ?? null;
  const unplanned = task.trips.length === 0;
  return {
    current: current ? { id: current.id, seq: current.seq } : null,
    total: live.length,
    sent: live.filter((trip) => trip.status !== "PLANNED").length,
    allSent: !unplanned && !current,
    photos: task.evidence.filter(
      (item) => EXECUTION_EVIDENCE.includes(item.kind) && (unplanned ? !item.trip : current !== null && item.trip === current.id),
    ),
  };
}

/** How often the link page asks again while every lorry has gone (FABLE_AUDIT_B4 #8). */
export const LINK_POLL_MS = 30_000;

/**
 * Whether the driver's page (or the field form) should ask the server again.
 *
 * Every 30 s while every planned lorry has been sent and the job still runs:
 * that is when the office's 「加一车」 or its last check changes what the
 * page should offer, and a driver waiting at the tip will not think to
 * reload. Not while a load is being filled (nothing changes under him), and
 * not once the link is gone.
 */
export function linkPollInterval(
  task: { status: DisposalRequestStatus; evidence: Array<{ kind: DisposalEvidenceKind; trip?: string | null }>; trips: Array<{ id: string; seq: number; status: DisposalTripStatus }> } | undefined,
  error?: unknown,
): number | false {
  if (!task || (error instanceof ApiError && error.isNotFound)) return false;
  if (!RUNNING.includes(task.status)) return false;
  return currentLoad(task).allSent ? LINK_POLL_MS : false;
}

/**
 * A refusal on the driver's page, in the driver's language (FABLE_AUDIT_B4 #9).
 *
 * The link has no session and its own fetch, so the app's toast never words
 * it; the server names the reason with a code - every lorry sent, the job
 * ended early, the link closed - and the catalogue's `errors.api.<code>`
 * says it. Anything else is the page's own "could not be completed".
 */
export function linkErrorText(
  reason: unknown,
  catalogue: { has: (code: string) => boolean; word: (code: string) => string },
  fallback: string,
): string {
  if (reason instanceof ApiError && reason.code && catalogue.has(reason.code)) return catalogue.word(reason.code);
  return fallback;
}

/**
 * Whether a photo failed because the phone gave no position (JB204-6, Lucas
 * 11-16 audit): location off, or not allowed for this page. The driver read
 * 「请检查网络」 and checked his signal, not his location setting.
 */
export function isLocationRefusal(reason: unknown): boolean {
  if (typeof GeolocationPositionError !== "undefined" && reason instanceof GeolocationPositionError) return true;
  return reason instanceof Error && reason.message === "location_unavailable";
}

/** The outside hauler's two labelled cameras, in the order the page shows them (JB363). */
export const HAULER_SLOTS: readonly HaulerPhotoSlot[] = ["site_photo", "receipt_photo"];

/** The kind each slot's photograph is kept as. */
export const HAULER_SLOT_KIND: Record<HaulerPhotoSlot, ExecutionEvidenceKind> = {
  site_photo: "DISPOSAL_PROOF",
  receipt_photo: "DISPOSAL_RECEIPT",
};

/**
 * This lorry's photographs by slot (JB363). The server counts a page from
 * before the same way: 卸货 for the site, Disposal DO for the receipt.
 */
export function haulerSlots<E extends { kind: DisposalEvidenceKind }>(photos: E[]): Record<HaulerPhotoSlot, E[]> {
  return {
    site_photo: photos.filter((item) => item.kind === "DISPOSAL_PROOF" || item.kind === "UNLOADING"),
    receipt_photo: photos.filter((item) => item.kind === "DISPOSAL_RECEIPT" || item.kind === "DISPOSAL_DO"),
  };
}

/** 实际重量（kg）: a number above zero, as the server takes it. */
export function haulerWeightOk(value: string): boolean {
  const number = Number(value.trim());
  return value.trim() !== "" && Number.isFinite(number) && number > 0;
}

/**
 * JB382 (客户 12-07 事项 35): 「系统必须识别并记录实际提交人的手机号码」. The
 * hauler's link asks for the sender's 手机号码 - a Malaysian mobile, the
 * server's rule.
 *
 * JB391 (客户 12-09): 「每次新的清运任务必须由司机自行填写手机号码，不自动沿用上一次
 * 填写的号码，无须验证码」. What the driver typed - the number, the plate and
 * the weight - is kept on the phone for THIS task only (`HAULER_DRAFT_PREFIX`
 * + the task's id), so reopening the link from Safari or WhatsApp does not
 * lose it, and another task starts empty. JB382's one number for every task
 * (`LEGACY_HAULER_PHONE_KEY`) is never read again and is cleared.
 */
export const HAULER_DRAFT_PREFIX = "mse.haulerLink.";
export const LEGACY_HAULER_PHONE_KEY = "mse.haulerPhone";

/**
 * What the driver typed on one task's link; the weight and the 备注 belong to
 * the lorry `trip` (客户再追加 12-09: 「司机手机号码、车牌、实际重量、备注…的数据同步」).
 */
export type HaulerDraft = { phone: string; plate: string; weight: string; note: string; trip: string };

const EMPTY_HAULER_DRAFT: HaulerDraft = { phone: "", plate: "", weight: "", note: "", trip: "" };

/** JB382's one number for every task: cleared when any task's link opens (客户再追加 图 1). */
export function clearLegacyHaulerPhone(store: DraftStore | null = phoneStore()) {
  try {
    store?.removeItem(LEGACY_HAULER_PHONE_KEY);
  } catch {
    // Nothing kept, nothing to clear.
  }
}

type DraftStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function phoneStore(): DraftStore | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readHaulerDraft(taskId: string, store: DraftStore | null = phoneStore()): HaulerDraft {
  if (!store || !taskId) return EMPTY_HAULER_DRAFT;
  try {
    const kept: unknown = JSON.parse(store.getItem(HAULER_DRAFT_PREFIX + taskId) ?? "null");
    if (!kept || typeof kept !== "object") return EMPTY_HAULER_DRAFT;
    const value = kept as Partial<Record<keyof HaulerDraft, unknown>>;
    return {
      phone: typeof value.phone === "string" ? value.phone : "",
      plate: typeof value.plate === "string" ? value.plate : "",
      weight: typeof value.weight === "string" ? value.weight : "",
      note: typeof value.note === "string" ? value.note : "",
      trip: typeof value.trip === "string" ? value.trip : "",
    };
  } catch {
    return EMPTY_HAULER_DRAFT;
  }
}

export function writeHaulerDraft(taskId: string, draft: HaulerDraft, store: DraftStore | null = phoneStore()) {
  if (!store || !taskId) return;
  try {
    store.setItem(HAULER_DRAFT_PREFIX + taskId, JSON.stringify(draft));
    store.removeItem(LEGACY_HAULER_PHONE_KEY);
  } catch {
    // A private window keeps nothing: the driver types it again after a reload.
  }
}

/**
 * Whether the driver may delete this photo from the link (JB391, Lucas 12-09
 * chose B): one he took through a link (it carries a 手机号码) on the lorry not
 * yet sent. The server decides again; this only draws the ✕.
 */
export function haulerMayRemove(
  item: { trip?: string | null; submitter_phone?: string | null },
  currentTripId: string | null | undefined,
): boolean {
  return Boolean(currentTripId && item.trip === currentTripId && item.submitter_phone);
}

/** 当次清运任务的供应商名称 (JB391): the name the server stamps every photo with. */
export function haulerSupplier(task: Pick<ExternalDisposalTask, "collector_company_name"> & { supplier_name?: string | null }): string {
  return (task.supplier_name ?? task.collector_company_name ?? "").trim();
}

export function haulerPhoneOk(value: string): boolean {
  // As the server's rule: 01 and 8-9 more digits, or +601 and 8-9 more.
  const typed = value.replace(/[\s-]/g, "");
  const local = typed.startsWith("+60") ? `0${typed.slice(3)}` : typed;
  return /^01\d+$/.test(local) && (local.length === 10 || local.length === 11);
}

/**
 * 「提交人：<手机号码>（<清运公司>）」 for one lorry (JB382: 「确保每张照片都能够
 * 追溯到实际提交人及所属公司」) - from its photographs, else the lorry's own
 * phone with the link's company. Empty for a lorry sent in the app.
 */
export function haulerSubmitters(
  trip: Pick<DisposalTrip, "submitter_phone"> & { evidence: Array<Pick<DisposalEvidence, "submitter_phone" | "submitter_company">> },
  company: string,
): Array<{ phone: string; company: string }> {
  const seen = new Map<string, { phone: string; company: string }>();
  // JB391 (客户 12-09: 「提交人显示的是最初填写的手机号码，后来修改的手机号码…没有
  // 更新」): the number the lorry was sent with comes first - the 提交人 -
  // then any other number its photographs were taken with.
  if (trip.submitter_phone) {
    const shot = trip.evidence.find((item) => item.submitter_phone === trip.submitter_phone && item.submitter_company);
    seen.set(`${trip.submitter_phone}|${shot?.submitter_company ?? company}`, { phone: trip.submitter_phone, company: shot?.submitter_company || company });
  }
  for (const item of trip.evidence) {
    if (item.submitter_phone && !(item.submitter_phone === trip.submitter_phone)) {
      seen.set(`${item.submitter_phone}|${item.submitter_company ?? ""}`, { phone: item.submitter_phone, company: item.submitter_company || company });
    }
  }
  return [...seen.values()];
}

function useLinkErrorText() {
  const tApi = useTranslations("errors.api");
  return (reason: unknown, fallback: string) =>
    linkErrorText(reason, { has: (code) => tApi.has(code as never), word: (code) => tApi(code as never) }, fallback);
}

export function ExternalDisposalWorkspace({ token }: { token: string }) {
  const t = useTranslations("siteDisposal.external");
  const site = useTranslations("siteDisposal");
  const tTrips = useTranslations("siteDisposal.trips");
  const w363 = useTranslations("jb363");
  const w382 = useTranslations("jb382");
  const w391 = useTranslations("jb391");
  const reasonText = useLinkErrorText();
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState<DisposalEvidenceKind | null>(null);
  // 客户再追加 (12-09, 图 1: another company's job showed the number typed
  // for the last one): the old shared number goes as soon as a link opens.
  useEffect(() => clearLegacyHaulerPhone(), []);
  // JB382: the sender's 手机号码; JB363: 车牌号码 and 实际重量（kg）, both
  // required. JB391: kept on this phone for this task only (`readHaulerDraft`)
  // - read once the task is known, written on every change.
  const [draft, setDraft] = useState<(HaulerDraft & { id: string }) | null>(null);
  // Which lorry was just sent, so the driver sees it went (X11).
  const [justSent, setJustSent] = useState<number | null>(null);
  // One source of truth (FABLE_AUDIT_B4 #8): every answer goes into this
  // query's cache, and the page reads only the query - so a poll can show
  // the office's 「加一车」 without the driver reloading.
  const taskKey = ["external-disposal", token];
  const taskQuery = useQuery({
    queryKey: taskKey,
    queryFn: () => getExternalDisposalTask(token),
    retry: false,
    refetchInterval: (query) => linkPollInterval(query.state.data, query.state.error),
  });
  const current = taskQuery.data ?? null;
  const taskId = current?.id ?? "";
  const kept = draft && draft.id === taskId ? draft : { ...readHaulerDraft(taskId), id: taskId };
  const phone = kept.phone;
  const phoneOk = haulerPhoneOk(phone);
  // The plate is kept after a load is sent - the phone on this link is one
  // driver's, and his next load is usually the same lorry; the weight is not.
  const plate = kept.plate;
  const loadId = current?.current_trip?.id ?? "";
  const weight = kept.trip === loadId ? kept.weight : "";
  const note = kept.trip === loadId ? kept.note : "";
  const keep = (patch: Partial<HaulerDraft>) => {
    if (!taskId) return;
    const next = { phone, plate, weight, note, trip: loadId, ...patch };
    setDraft({ ...next, id: taskId });
    writeHaulerDraft(taskId, next);
  };
  const remember = (saved: ExternalDisposalTask) => qc.setQueryData(taskKey, saved);
  const start = useMutation({ mutationFn: () => startExternalDisposalTask(token), onSuccess: remember, onError: (reason) => setError(reasonText(reason, t("error.action"))) });
  const submit = useMutation({
    mutationFn: () =>
      submitExternalDisposalTask(token, { plate_no: normalisePlate(plate), actual_weight_kg: weight.trim(), note, submitter_phone: phone.trim() }),
    onSuccess: (saved) => {
      setJustSent(load.current?.seq ?? null);
      keep({ weight: "", note: "" });
      remember(saved);
    },
    onError: (reason) => {
      setError(reasonText(reason, t("error.action")));
      // JB391: whatever the answer, the page shows what the server holds.
      void taskQuery.refetch();
    },
  });
  const upload = async (slot: HaulerPhotoSlot, image?: File) => {
    if (!image || !current) return;
    const kind = HAULER_SLOT_KIND[slot];
    setError("");
    setJustSent(null);
    setUploading(kind);
    try {
      const location = await getCoordinates();
      await addExternalDisposalEvidence(token, { kind, slot, image, submitter_phone: phone.trim(), ...location, client_event_id: crypto.randomUUID() });
    } catch (reason) {
      setError(isLocationRefusal(reason) ? t("error.location") : reasonText(reason, t("error.action")));
    } finally {
      // JB391 (客户 12-09: 「照片上传成功后，手机端没有正确识别上传结果」): read the
      // task again after every photo, refused or lost on the way too, so the
      // slots show what the server holds - never a photo missing that is there.
      await taskQuery.refetch();
      setUploading(null);
    }
  };

  // JB391 (Lucas 12-09: B): the driver deletes a photo of the lorry not yet
  // sent, after one question; the page then reads the task again.
  const [removing, setRemoving] = useState<DisposalEvidence | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const removePhoto = async (item: DisposalEvidence) => {
    setError("");
    setRemoveBusy(true);
    try {
      remember(await removeExternalDisposalEvidence(token, { evidence: item.id, submitter_phone: phone.trim() }));
    } catch (reason) {
      setError(reasonText(reason, t("error.action")));
    } finally {
      await taskQuery.refetch();
      setRemoveBusy(false);
      setRemoving(null);
    }
  };

  // JB285: 车辆出场 / Gate Pass from the outside company's phone.
  const [exitBusy, setExitBusy] = useState(false);
  const uploadExit = async (kind: DisposalSiteEvidenceKind, image: File) => {
    setError("");
    setJustSent(null);
    setExitBusy(true);
    try {
      const location = await getCoordinates();
      await addExternalDisposalSiteEvidence(token, { kind, image, submitter_phone: phone.trim(), ...location, client_event_id: crypto.randomUUID() });
    } catch (reason) {
      setError(isLocationRefusal(reason) ? t("error.location") : reasonText(reason, t("error.action")));
    } finally {
      await taskQuery.refetch();
      setExitBusy(false);
    }
  };

  const load = currentLoad(current ?? { evidence: [], trips: [] });
  // The link is gone (ended early, finished, replaced): say why, in words.
  const gone = taskQuery.error instanceof ApiError && taskQuery.error.isNotFound;
  if (taskQuery.isLoading) return <main className="grid min-h-dvh place-items-center"><Loader2 className="size-8 animate-spin text-primary" /></main>;
  if (gone || (taskQuery.isError && !current) || !current) return <main className="mx-auto max-w-xl px-5 py-16"><h1 className="text-xl font-semibold">{t("invalid")}</h1><p className="mt-2 text-sm text-muted-foreground">{reasonText(taskQuery.error, t("invalidBody"))}</p></main>;
  // APPROVED too (D05 / D10): the link is handed out at approval and the
  // driver can start from it before anybody is assigned.
  const editable = ["APPROVED", "ASSIGNED", "IN_PROGRESS", "RETURNED"].includes(current.status);
  const startable = current.status === "APPROVED" || current.status === "ASSIGNED";
  const finished = current.status === "COMPLETED" || current.status === "AWAITING_CONFIRMATION";
  // The server's rule, restated so the button can say no before the request:
  // a photo of the disposal site and one of the 地磅单 / 处理收据 (JB363),
  // four at most - per lorry.
  const sent = load.photos;
  const slots = haulerSlots(sent);
  const full = sent.length >= DISPOSAL_PHOTO_MAX;
  // JB363's two labelled cameras; none before the 手机号码 (JB382).
  const slotCamera = (slot: HaulerPhotoSlot, label: string) => {
    const taken = slots[slot];
    const last = taken[taken.length - 1];
    return (
      <FieldCamera
        label={label}
        fileCount={taken.length}
        previewUrl={last ? (last.watermarked || last.image || undefined) : undefined}
        fallbackUrl={last?.image || undefined}
        disabled={uploading !== null || full || !phoneOk}
        onCapture={(file) => void upload(slot, file)}
        onClear={last && haulerMayRemove(last, load.current?.id) && phoneOk && !removeBusy ? () => setRemoving(last) : undefined}
      />
    );
  };

  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-background px-4 py-5 pb-28">
      <header className="border-b border-panel-border pb-4">
        <p className="text-xs font-semibold text-primary">{current.company_name}</p>
        <h1 className="mt-1 text-2xl font-semibold">{t("title")}</h1>
        <p className="mt-1 font-mono text-sm text-muted-foreground">{current.reference_no}</p>
      </header>

      <section className="surface-panel mt-4 rounded-xl p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Truck /></span>
          <div className="min-w-0">
            <h2 className="break-words font-semibold">{current.waste_description}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{current.project_name}</p>
            <p className="text-sm text-muted-foreground">{siteLocationText(current.location_description, site("gpsSiteLocation"))}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <StatusBadge label={disposalStatusText(t, w363, current.status)} tone={statusTone(current.status)} />
          {load.total > 0 && <span className="text-sm text-muted-foreground">{tTrips("sentProgress", { sent: load.sent, total: load.total })}</span>}
        </div>
      </section>

      {error && <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
      {justSent !== null && <div className="mt-4 rounded-lg border border-success/30 bg-success/5 p-3 text-sm font-medium">{tTrips("justSent", { seq: justSent })}</div>}

      {startable && (
        <Button size="lg" className="mt-5 h-14 w-full text-base" disabled={start.isPending} onClick={() => start.mutate()}>
          {start.isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />}
          {t("action.start")}
        </Button>
      )}

      {editable && !startable && !load.allSent && (
        <>
          {/* JB382 (客户 12-07 事项 35): who is sending - on every photo's
              watermark and on the lorry, with the hauler company. */}
          <section className="surface-panel mt-4 space-y-2 rounded-xl p-4" data-hauler-phone>
            <FieldWrapper label={w382("phone.label")} required>
              <Input type="tel" inputMode="tel" autoComplete="off" value={phone} placeholder="012-345 6789" onChange={(e) => keep({ phone: e.target.value })} />
            </FieldWrapper>
            {/* JB391: 当次清运任务的供应商名称 - never the builder's own name. */}
            <p className="text-xs text-muted-foreground" data-hauler-phone-hint>{haulerSupplier(current) ? w391("phone.hint", { company: haulerSupplier(current) }) : w391("phone.hintNoCompany")}</p>
            {!phoneOk && <p className="text-sm font-medium text-warning">{phone.trim() ? w382("phone.invalid") : w382("phone.first")}</p>}
          </section>
          {/* JB439: the 出门条 is approved and this lorry's exit data is in - read only. */}
          <SiteExitCapture shots={siteExitShots(current.evidence, load.current?.id)}
            busy={exitBusy || uploading !== null || !phoneOk}
            locked={Boolean(current.exit_locked)}
            onCapture={(kind, file) => void uploadExit(kind, file)}
            onRemove={phoneOk && !removeBusy && !current.exit_locked ? (item) => { if (haulerMayRemove(item, load.current?.id)) setRemoving(item); } : undefined}
            mayRemove={(item) => haulerMayRemove(item, load.current?.id)}
          />
          {removing && (
            <Dialog open onOpenChange={(open) => !open && !removeBusy && setRemoving(null)}>
              <DialogContent className="sm:max-w-md" data-hauler-remove-dialog>
                <DialogHeader>
                  <DialogTitle>{w391("remove.title")}</DialogTitle>
                  <DialogDescription>{w391("remove.body")}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline" disabled={removeBusy} disabledReason={removeBusy ? w391("remove.busy") : undefined} onClick={() => setRemoving(null)}>{site("action.cancel")}</Button>
                  <Button variant="destructive" data-hauler-remove-confirm disabled={removeBusy} disabledReason={removeBusy ? w391("remove.busy") : undefined} onClick={() => void removePhoto(removing)}>
                    {removeBusy ? <Loader2 className="animate-spin" /> : <Trash2 />}
                    {w391("remove.confirm")}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
          <section className="mt-6">
            {/* JB363 (客户 12-07 事项 19 三): 「必须至少拍摄两张照片，分别作为处理场地
                及处理凭证的证据」 - two labelled cameras, each required, both
                stamped with the time and place like every link photo. */}
            {load.current && <h2 className="mb-2 text-lg font-semibold">{tTrips("loadTitle", { seq: load.current.seq, total: load.total })}</h2>}
            <p className="text-sm text-muted-foreground">{w363("hauler.photosHelp")}</p>
            <div className="mt-2 grid gap-3" data-hauler-photo-slots>
              {/* One wrapper per slot, each with its own label key, so the
                  required-star check sees both fields the button demands. */}
              <FieldWrapper label={w363("hauler.sitePhoto")} required>
                {slotCamera("site_photo", w363("hauler.sitePhoto"))}
              </FieldWrapper>
              <FieldWrapper label={w363("hauler.receiptPhoto")} required>
                {slotCamera("receipt_photo", w363("hauler.receiptPhoto"))}
              </FieldWrapper>
            </div>
          </section>
          <section className="surface-panel mt-6 space-y-4 rounded-xl p-4">
            <h2 className="panel-title">{t("submitTitle")}</h2>
            <FieldWrapper label={w363("hauler.plate")} required><Input value={plate} autoCapitalize="characters" autoComplete="off" onChange={(e) => keep({ plate: e.target.value })} /></FieldWrapper>
            <FieldWrapper label={w363("hauler.weight")} required><Input inputMode="decimal" type="number" min="0" step="0.01" value={weight} onChange={(e) => keep({ weight: e.target.value })} /></FieldWrapper>
            <FieldWrapper label={t("field.note")}><Textarea value={note} onChange={(e) => keep({ note: e.target.value })} /></FieldWrapper>
            <Button
              size="lg"
              className="h-14 w-full text-base"
              data-hauler-submit
              requires={[
                [phoneOk, w382("phone.label")],
                [slots.site_photo.length > 0, w363("hauler.sitePhoto")],
                [slots.receipt_photo.length > 0, w363("hauler.receiptPhoto")],
                [normalisePlate(plate), w363("hauler.plate")],
                [haulerWeightOk(weight), w363("hauler.weight")],
              ]}
              disabled={submit.isPending}
              onClick={() => submit.mutate()}
            >
              {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}
              {w363("hauler.submit")}
            </Button>
          </section>
        </>
      )}

      {editable && !startable && load.allSent && (
        <section className="surface-panel mt-8 rounded-xl p-6 text-center">
          <CheckCircle2 className="mx-auto size-12 text-success" />
          <h2 className="mt-3 text-lg font-semibold">{tTrips("allSentTitle")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{tTrips("allSentBody")}</p>
        </section>
      )}

      {finished && (
        <section className="mt-8 rounded-xl border border-success/30 bg-success/5 p-6 text-center">
          <CheckCircle2 className="mx-auto size-12 text-success" />
          <h2 className="mt-3 text-lg font-semibold">{t("waitingTitle")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("waitingBody")}</p>
        </section>
      )}
    </main>
  );
}

/** The 车辆出场 / Gate Pass photographs already taken for this lorry (JB285). */
export function siteExitShots<E extends { kind: DisposalEvidenceKind; trip?: string | null }>(
  evidence: E[],
  tripId: string | null | undefined,
): E[] {
  return evidence.filter(
    (item) => (item.kind === "VEHICLE_EXIT" || item.kind === "GATE_PASS") && (!tripId || !item.trip || item.trip === tripId),
  );
}

/**
 * 「装车与工地出场证据」 on the executor's phone (JB285, 客户 11-26 事项 26:
 * 「手机端也没有拍照正式出厂证据」): 车辆出场 and Gate Pass, one tap each, sent
 * at once. The safety manager signs the 出门条 only after one is in.
 */
function SiteExitCapture<E extends { kind: DisposalEvidenceKind; watermarked?: string | null; image?: string | null }>({
  shots,
  busy,
  locked = false,
  onCapture,
  onRemove,
  mayRemove,
}: {
  shots: E[];
  busy: boolean;
  /** JB439: the 出门条 is approved and this lorry's exit data is in - no more photos. */
  locked?: boolean;
  onCapture: (kind: DisposalSiteEvidenceKind, file: File) => void;
  /** JB391: the hauler's link deletes its own photo of the unsent lorry. */
  onRemove?: (item: E) => void;
  mayRemove?: (item: E) => boolean;
}) {
  const t = useTranslations("siteDisposal");
  const w = useTranslations("jb285");
  const w439 = useTranslations("jb439");
  return (
    <section className="surface-panel mt-4 space-y-3 rounded-xl p-4" data-site-exit-capture>
      <div>
        <h2 className="text-base font-semibold">{w("capture.title")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{shots.length ? w("capture.done", { count: shots.length }) : w("capture.body")}</p>
        {locked ? <p className="mt-1 text-sm font-medium text-success" data-site-exit-locked>{w439("linkLocked")}</p> : null}
      </div>
      <div className="grid gap-3">
        {SITE_EVIDENCE_KINDS.map((kind) => {
          const taken = shots.filter((shot) => shot.kind === kind);
          const last = taken[taken.length - 1];
          return (
            <FieldCamera
              key={kind}
              label={t(kind === "VEHICLE_EXIT" ? "siteEvidence.vehicleExit" : "siteEvidence.gatePass")}
              fileCount={taken.length}
              previewUrl={last ? (last.watermarked || last.image || undefined) : undefined}
              fallbackUrl={last?.image || undefined}
              disabled={busy || locked || shots.length >= DISPOSAL_PHOTO_MAX}
              onCapture={(file) => onCapture(kind, file)}
              onClear={last && onRemove && !locked && mayRemove?.(last) ? () => onRemove(last) : undefined}
            />
          );
        })}
      </div>
    </section>
  );
}

/** 「装车与工地出场证据」 on the executor's page (JB439): one button, one page. */
function LorryExitPanel({ row, onSaved }: { row: DisposalRequest; onSaved: () => void }) {
  const w = useTranslations("jb285");
  const [open, setOpen] = useState(false);
  const shots = siteExitShots(row.evidence, null);
  return (
    <section className="surface-panel space-y-3 rounded-xl p-4" data-lorry-exit-panel>
      <div>
        <h3 className="text-base font-semibold">{w("capture.title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{shots.length ? w("capture.done", { count: shots.length }) : w("capture.body")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <LorryExitButton step={lorryExitStep(row, { submit: true })} onOpen={() => setOpen(true)} />
      </div>
      {open ? (
        <LorryExitDialog
          row={row}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            onSaved();
          }}
        />
      ) : null}
    </section>
  );
}

export function InternalDisposalWorkspace({ disposalId, onSubmitted }: { disposalId: string; onSubmitted: () => void }) {
  const t = useTranslations("siteDisposal.internal");
  const w363 = useTranslations("jb363");
  const site = useTranslations("siteDisposal");
  const tTrips = useTranslations("siteDisposal.trips");
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState<DisposalEvidenceKind | null>(null);
  // Per lorry (X11): its weight and DO; the trip count is no longer typed.
  // The DO number is typed when the worker has it (JB152, 客户 11-10 第二批
  // 事项 1: 「不填也能上传…因为后台可以改正」): the office fills it in with the
  // lorry's correction, as for the outside link.
  const [weight, setWeight] = useState("");
  const [doNo, setDoNo] = useState("");
  // 「清运车牌」 (I27): optional, no star; cleared with the weight and DO,
  // because the site's next lorry is often another one.
  const [plate, setPlate] = useState("");
  const [note, setNote] = useState("");
  const [justSent, setJustSent] = useState<number | null>(null);
  // As on the driver's link (FABLE_AUDIT_B4 #8): answers go into the query's
  // cache, the page reads only the query, and it asks again while every
  // lorry has gone, so the office's 「加一车」 shows up by itself.
  const taskKey = ["internal-disposal", disposalId];
  const taskQuery = useQuery({
    queryKey: taskKey,
    queryFn: () => getInternalDisposalTask(disposalId),
    retry: false,
    refetchInterval: (query) => linkPollInterval(query.state.data, query.state.error),
  });
  const current = taskQuery.data ?? null;
  const remember = (saved: DisposalRequest) => qc.setQueryData(taskKey, saved);
  const load = currentLoad(current ?? { evidence: [], trips: [] });
  const start = useMutation({
    mutationFn: async () => {
      const location = await getCoordinates();
      return startInternalDisposalTask(disposalId, {
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy_m: location.accuracy,
      });
    },
    onSuccess: remember,
    onError: (reason) => setError(reason instanceof Error ? reason.message : t("error.action")),
  });
  const submit = useMutation({
    mutationFn: () => submitInternalDisposalTask(disposalId, { actual_weight_kg: weight, disposal_do_no: doNo, vehicle_plate: normalisePlate(plate), note }),
    onSuccess: (saved) => {
      setJustSent(load.current?.seq ?? null);
      setWeight("");
      setDoNo("");
      setPlate("");
      setNote("");
      remember(saved);
      void qc.invalidateQueries({ queryKey: ["field-staff", "tasks"] });
      onSubmitted();
    },
    onError: (reason) => setError(reason instanceof Error ? reason.message : t("error.action")),
  });
  const upload = async (kind: ExecutionEvidenceKind, image?: File) => {
    if (!image || !current) return;
    setError("");
    setJustSent(null);
    setUploading(kind);
    try {
      const location = await getCoordinates();
      await addInternalDisposalEvidence(disposalId, {
        kind,
        image,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy_m: location.accuracy,
        client_event_id: crypto.randomUUID(),
      });
      await taskQuery.refetch();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("error.action"));
    } finally {
      setUploading(null);
    }
  };


  if (taskQuery.isLoading) return <div className="grid min-h-64 place-items-center"><Loader2 className="size-8 animate-spin text-primary" /></div>;
  // A failed poll keeps what is on screen; only a page with nothing to show says so.
  if ((taskQuery.isError && !current) || !current) return <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">{t("invalid")}</div>;
  const editable = ["ASSIGNED", "IN_PROGRESS", "RETURNED"].includes(current.status);
  // At least one, at most four, of whichever kinds - per lorry (L6 / B24, X11).
  const sent = load.photos;
  const evidenceComplete = sent.length > 0;
  const full = sent.length >= DISPOSAL_PHOTO_MAX;

  return <div className="flex flex-col gap-4">
    <section className="surface-panel rounded-xl p-4">
      <div className="flex items-start gap-3"><span className="grid size-12 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Truck /></span><div className="min-w-0"><p className="font-mono text-xs text-muted-foreground">{current.reference_no}</p><h2 className="mt-1 text-lg font-semibold">{current.waste_description}</h2><p className="mt-1 text-sm text-muted-foreground">{current.project_name} / {siteLocationText(current.location_description, site("gpsSiteLocation"))}</p></div></div>
      <div className="mt-4 flex flex-wrap items-center gap-2"><StatusBadge label={disposalStatusText(t, w363, current.status)} tone={statusTone(current.status)} />{load.total > 0 && <span className="text-sm text-muted-foreground">{tTrips("sentProgress", { sent: load.sent, total: load.total })}</span>}</div>
    </section>
    {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
    {justSent !== null && <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm font-medium">{tTrips("justSent", { seq: justSent })}</div>}
    {current.status === "ASSIGNED" && <Button size="lg" className="h-14 w-full text-base" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />}{t("action.start")}</Button>}
    {editable && current.status !== "ASSIGNED" && !load.allSent && <>
      {/* JB439 (客户 12-19 事项 1): the executor's 车辆出场 / Gate Pass, the
          plate and both signatures - one page, one submission (as on the
          record); read only once the 出门条 is approved. */}
      <LorryExitPanel row={current} onSaved={() => void taskQuery.refetch()} />
      {/* One camera, like the driver's link (DEV_BRIEF Q2): this lorry's
          proof, up to four, any kind. Vehicle exit / Gate Pass are the
          site's own photographs, taken from the job itself (C08). */}
      <section><h3 className="text-base font-semibold">{load.current ? tTrips("loadTitle", { seq: load.current.seq, total: load.total }) : t("photosTitle")}</h3><p className="mt-1 text-sm text-muted-foreground">{t("photosBody")}</p><div className="mt-3 grid gap-3"><FieldCamera label={t("photosTitle")} fileCount={sent.length} previewUrl={sent.length ? (sent[sent.length - 1].watermarked || sent[sent.length - 1].image || undefined) : undefined} disabled={uploading !== null || full} onCapture={(file) => void upload("DISPOSAL_PROOF", file)} /></div></section>
      <section className="surface-panel space-y-4 rounded-xl p-4"><h3 className="panel-title">{t("submitTitle")}</h3><FieldWrapper label={t("field.weight")} required><Input inputMode="decimal" type="number" min="0" step="0.01" value={weight} onChange={(event) => setWeight(event.target.value)} /></FieldWrapper><FieldWrapper label={t("field.doNo")} hint={t("field.doNoHint")}><Input value={doNo} onChange={(event) => setDoNo(event.target.value)} /></FieldWrapper><FieldWrapper label={t("field.vehiclePlate")} hint={t("field.vehiclePlateHint")}><Input value={plate} autoCapitalize="characters" autoComplete="off" onChange={(event) => setPlate(event.target.value)} /></FieldWrapper><FieldWrapper label={t("field.note")}><Textarea value={note} onChange={(event) => setNote(event.target.value)} /></FieldWrapper><Button size="lg" className="h-14 w-full text-base" disabledReason={!evidenceComplete ? t("action.photosRequired") : undefined} requires={[[weight, t("field.weight")]]} disabled={!evidenceComplete || submit.isPending} onClick={() => submit.mutate()}>{submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}{evidenceComplete ? t("action.submit") : t("action.photosRequired")}</Button></section>
    </>}
    {editable && current.status !== "ASSIGNED" && load.allSent && <section className="surface-panel rounded-xl p-6 text-center"><CheckCircle2 className="mx-auto size-12 text-success" /><h3 className="mt-3 text-lg font-semibold">{tTrips("allSentTitle")}</h3><p className="mt-2 text-sm text-muted-foreground">{tTrips("allSentBody")}</p></section>}
    {(current.status === "COMPLETED" || current.status === "AWAITING_CONFIRMATION") && <section className="rounded-xl border border-success/30 bg-success/5 p-6 text-center"><CheckCircle2 className="mx-auto size-12 text-success" /><h3 className="mt-3 text-lg font-semibold">{t("waitingTitle")}</h3><p className="mt-2 text-sm text-muted-foreground">{t("waitingBody")}</p></section>}
  </div>;
}

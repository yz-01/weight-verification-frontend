"use client";

/**
 * 材料领用 (JB168, 客户 11-11 「材料出场功能优化 — 支持材料领用」).
 *
 * 「手机端「材料出场」沿用现有页面，提供「材料出场」及「材料领用」两个操作选项。
 * 选择「材料领用」后：供应商栏改为扫描现有设备二维码，自动显示设备编号及所属公司。
 * 领用人姓名直接手动填写。材料名称、规格、单位、数量沿用现有填写方式。数量栏显示为
 * 「领用数量」。……一张申请可包含多种材料，每项分别记录实际领用数量。」
 *
 * An issue is a material-outgoing record of kind ISSUE: the same list, the
 * same approval, the same handover dialog and detail - this file holds only
 * what an issue does differently:
 *
 * - `OutgoingKindChooser`: the two big choices on the phone's 材料出场;
 * - `IssueDialog`: 「申请材料领用」 - the machine scanned (or its number typed,
 *   as the equipment flows allow), the 领用人 typed, several materials chosen
 *   the way a return's material is;
 * - `IssueHandoverForm`: 「正式领用」 - each material's actual quantity,
 *   photographs, GPS or 「没有定位」, 发料负责人 and 领用人 sign;
 * - `IssueLinesPanel`: every material on the detail, with its 单价 and 金额
 *   for the office (JB171) and 「填写单价」 where there is none;
 * - `OutgoingKindSwitch` and `MaterialIssueList`: the office's 「材料领用」
 *   view of 材料出场, with exactly the client's filters and columns, its
 *   自动汇总 and 「批量预览 / 打印」 (`issue-statement.tsx`).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eye, Loader2, PencilLine, Plus, Save, Trash2, Undo2, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { MachineNumberField, MachineScanButton } from "@/components/contractor-ops/equipment-exit";
import { IssueStatementButton, IssueTotalsPanel, MoneyText, useMoney } from "@/components/contractor-ops/issue-statement";
import { usePackList } from "@/components/contractor-ops/pack-collect";
import { useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import {
  createEmptyFieldEvidence,
  FIELD_EVIDENCE_PHOTO_COUNT,
  FieldEvidenceGrid,
  hasRequiredFieldEvidence,
} from "@/components/field-staff/field-evidence-grid";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import { LocationField } from "@/components/field-staff/location-field";
import { RequestLinkPicker, refreshLinkOptionsAfter, useRequestsOff } from "@/components/material-requests/request-links";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldWrapper, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { ProjectListFilter } from "@/components/shared/module-records-table";
import { RecordCorrectionDialog, useCanCorrect } from "@/components/shared/record-correction";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useMaterialUnits, useUnitName } from "@/hooks/use-material-units";
import { useListQuery } from "@/hooks/use-list-query";
import { ApiError, type ListQuery } from "@/interfaces/api";
import type {
  MaterialIssueLine,
  MaterialIssueListRow,
  MaterialOutgoing,
  ProjectCategory,
  SiteEquipment,
} from "@/interfaces/contractor-ops";
import { useDateFormat } from "@/lib/dates";
import { issueMoney, seesIssueMoney, type MoneyCell } from "@/lib/issue-money";
import type { LocationValue } from "@/lib/field-location";
import { columnAutofill } from "@/lib/material-autofill";
import { isOtherMaterial, offeredSpecs, specChoice } from "@/lib/material-catalogue";
import {
  getMaterialIssueLines,
  getMaterialIssueOptions,
  getMaterialIssueTotals,
  getProjectCategories,
  getSiteEquipment,
} from "@/services/contractor-ops.service";
import {
  newClientEventId,
  submitMaterialOutgoingExitOfflineAware,
  submitMaterialOutgoingOfflineAware,
} from "@/services/offline-sync.service";

/** Whether a record is a 材料领用 (a cached row from before JB168 is a return). */
export function isIssue(row: Pick<MaterialOutgoing, "kind"> | null | undefined): boolean {
  return row?.kind === "ISSUE";
}

/** A status in an issue's own words (「已批准 / 等待领用」, not 「等待退场」). */
export function issueStatusKey(status: MaterialOutgoing["status"]): string {
  return `issue.status.${status}`;
}

/* ------------------------------------------------------------------ */
/* The phone: the two choices                                           */
/* ------------------------------------------------------------------ */

/**
 * 「提供「材料出场」及「材料领用」两个操作选项」: two big plain buttons, the
 * first thing on the phone's 材料出场 - site staff use phones outdoors.
 */
export function OutgoingKindChooser({
  onReturn,
  onIssue,
}: {
  onReturn: () => void;
  onIssue: () => void;
}) {
  const t = useTranslations("contractorOps");
  return (
    <section aria-label={t("issue.choose")} className="grid gap-3 sm:grid-cols-2">
      <Button
        variant="outline"
        className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal px-4 py-3 text-left"
        onClick={onReturn}
        data-testid="outgoing-choose-return"
      >
        <span className="flex items-center gap-2 text-lg font-semibold">
          <Undo2 className="size-5" />
          {t("issue.chooseReturn")}
        </span>
        <span className="text-sm text-muted-foreground">{t("issue.chooseReturnHint")}</span>
      </Button>
      <Button
        className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal px-4 py-3 text-left"
        onClick={onIssue}
        data-testid="outgoing-choose-issue"
      >
        <span className="flex items-center gap-2 text-lg font-semibold">
          <Wrench className="size-5" />
          {t("issue.chooseIssue")}
        </span>
        <span className="text-sm opacity-90">{t("issue.chooseIssueHint")}</span>
      </Button>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* The phone: 申请材料领用                                               */
/* ------------------------------------------------------------------ */

/** One material as the form holds it, before it is sent. */
export interface IssueLineDraft {
  key: string;
  category: string;
  spec_category: string;
  material_specification: string;
  material_name: string;
  unit: string;
  quantity: string;
}

export function emptyIssueLine(): IssueLineDraft {
  return {
    key: Math.random().toString(36).slice(2),
    category: "",
    spec_category: "",
    material_specification: "",
    material_name: "",
    unit: "",
    quantity: "",
  };
}

/** What the unit of a line is, as the return's form decides it. */
function lineUnit(line: IssueLineDraft, material: ProjectCategory | undefined): {
  unit: string;
  locked: boolean;
} {
  const pick = specChoice(material, line.spec_category);
  const fill = columnAutofill(material, { unit: line.unit, supplier: "", manufacturer: "" });
  if (pick.unitLocked) return { unit: pick.unit, locked: true };
  if (fill.unitLocked && !pick.typed) return { unit: fill.unit, locked: true };
  return { unit: line.unit, locked: false };
}

/**
 * The payload line the server checks with a return's own rules: the
 * material, a specification or 「其他」 typed, the unit and the quantity.
 */
export function issueLinePayload(line: IssueLineDraft, material: ProjectCategory | undefined) {
  const pick = specChoice(material, line.spec_category);
  return {
    category: line.category,
    spec_category: line.spec_category || undefined,
    material_specification: pick.typed ? line.material_specification.trim() : undefined,
    material_name: isOtherMaterial(material) ? line.material_name.trim() : undefined,
    unit: lineUnit(line, material).unit,
    quantity: line.quantity,
  };
}

/** Whether a line can be sent: a material, its unit and a quantity above zero. */
export function issueLineReady(line: IssueLineDraft, material: ProjectCategory | undefined): boolean {
  return Boolean(line.category && lineUnit(line, material).unit && Number(line.quantity) > 0);
}

function IssueLineEditor({
  index,
  line,
  materials,
  onChange,
  onRemove,
}: {
  index: number;
  line: IssueLineDraft;
  materials: ProjectCategory[];
  onChange: (next: IssueLineDraft) => void;
  onRemove?: () => void;
}) {
  const t = useTranslations("contractorOps");
  const units = useMaterialUnits();
  const unitName = useUnitName();
  const material = materials.find((row) => row.id === line.category);
  const specs = offeredSpecs(material, line.spec_category);
  const pick = specChoice(material, line.spec_category);
  const unit = lineUnit(line, material);
  const set = (patch: Partial<IssueLineDraft>) => onChange({ ...line, ...patch });
  return (
    <fieldset className="space-y-3 rounded-xl border p-3" data-testid="issue-line">
      <legend className="flex w-full items-center justify-between gap-2 px-1 text-sm font-semibold">
        {t("issue.lineTitle", { n: index + 1 })}
      </legend>
      <FieldWrapper label={t("issue.material")} required>
        <Select
          value={line.category || undefined}
          onValueChange={(category) => {
            const chosen = materials.find((row) => row.id === category);
            onChange({
              ...line,
              category,
              spec_category: "",
              material_specification: "",
              unit: columnAutofill(chosen, { unit: "", supplier: "", manufacturer: "" }).unit,
            });
          }}
        >
          <SelectTrigger className="h-12 w-full text-base" aria-label={t("issue.material")}>
            <SelectValue placeholder={t("outgoing.chooseMaterial")} />
          </SelectTrigger>
          <SelectContent>
            {materials.map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FieldWrapper>
      {isOtherMaterial(material) && (
        <FieldWrapper label={t("outgoing.materialName")} hint={t("outgoing.materialNameHint")}>
          <Input
            className="h-12 text-base"
            value={line.material_name}
            maxLength={200}
            onChange={(event) => set({ material_name: event.target.value })}
          />
        </FieldWrapper>
      )}
      {material && specs.length > 0 && (
        <FieldWrapper label={t("issue.spec")} hint={t("outgoing.specOptionalHint")}>
          <Select
            value={line.spec_category || undefined}
            onValueChange={(next) => set({ spec_category: next, material_specification: "" })}
          >
            <SelectTrigger className="h-12 w-full text-base" aria-label={t("issue.spec")}>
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
      {pick.typed && (
        <FieldWrapper label={t("outgoing.specName")}>
          <Input
            className="h-12 text-base"
            value={line.material_specification}
            maxLength={200}
            onChange={(event) => set({ material_specification: event.target.value })}
          />
        </FieldWrapper>
      )}
      <div className="grid grid-cols-2 gap-3">
        <FieldWrapper label={t("issue.quantity")} required>
          <Input
            className="h-12 text-base"
            type="number"
            min="0.001"
            step="0.001"
            inputMode="decimal"
            value={line.quantity}
            aria-label={t("issue.quantity")}
            onChange={(event) => set({ quantity: event.target.value })}
          />
        </FieldWrapper>
        <FieldWrapper label={t("issue.unit")} required>
          {unit.locked ? (
            <div className="flex h-12 items-center rounded-lg border bg-muted/40 px-3 text-base font-medium">
              {unitName(unit.unit)}
            </div>
          ) : (
            <Select value={line.unit || undefined} onValueChange={(next) => set({ unit: next })}>
              <SelectTrigger className="h-12 w-full text-base" aria-label={t("issue.unit")}>
                <SelectValue placeholder={t("issue.unit")} />
              </SelectTrigger>
              <SelectContent>
                {(units.data ?? []).map((row) => (
                  <SelectItem key={row.code} value={row.code}>
                    {unitName(row.code, row.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <QueryFailedNote query={units} what={t("issue.unit")} />
        </FieldWrapper>
      </div>
      {onRemove && (
        <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={onRemove}>
          <Trash2 />
          {t("issue.removeMaterial")}
        </Button>
      )}
    </fieldset>
  );
}

/** The machine as the register says it now: 设备编号 and 所属公司. */
export function machineNumber(machine: Pick<SiteEquipment, "site_no" | "code">): string {
  return (machine.site_no || machine.code || "").trim();
}

/**
 * 「申请材料领用」 on the phone (JB168). Queued like a return when there is no
 * signal; the 领用编号 comes back from the server and is said at once.
 */
export function IssueDialog({
  project: initialProject,
  onClose,
  onSaved,
}: {
  project: string;
  onClose: () => void;
  /**
   * ``eventId`` is the application's own id: once uploaded, the record (and
   * its 领用编号) is found by it; ``queued`` when it waits on the phone.
   */
  onSaved: (outcome: { eventId: string; queued: boolean }) => void;
}) {
  const t = useTranslations("contractorOps");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const [project, setProject] = useDraftState("issue:project", initialProject);
  const [machineId, setMachineId] = useDraftState("issue:machine", "");
  const [recipient, setRecipient] = useDraftState("issue:recipient", "");
  const [lines, setLines] = useDraftState<IssueLineDraft[]>("issue:lines", () => [emptyIssueLine()]);
  const [photos, setPhotos] = useDraftState("issue:photos", createEmptyFieldEvidence);
  const [note, setNote] = useDraftState("issue:note", "");
  // JB279 (客户 11-26 事项 20): the MR / 其他申请 this issue belongs to.
  const tLink = useTranslations("jb279.link");
  // JB406: MR／其他申请 off - no picker, and a kept draft's ticks are not sent.
  const requestsOff = useRequestsOff();
  const [linkedRequests, setLinkedRequests] = useDraftState<string[]>("issue:materialRequests", []);
  const [clientEventId, setClientEventId] = useDraftState("issue:clientEventId", "");
  const clearDraft = useClearDraft();
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [error, setError] = useState("");
  const machines = useQuery({
    queryKey: ["site-equipment", "field", project],
    queryFn: () => getSiteEquipment({ project: project || undefined, page_size: 200 }),
    enabled: Boolean(project),
  });
  const materials = useQuery({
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
  const materialRows: ProjectCategory[] = materials.data?.results ?? [];
  // Any working machine of this project: material goes to what is there.
  const machineRows = (machines.data?.results ?? []).filter((row) => row.is_active);
  const machine = machineRows.find((row) => row.id === machineId) ?? null;
  const photoPrompts = [
    t("outgoing.evidence.overview"),
    t("outgoing.evidence.quantity"),
    t("outgoing.evidence.vehicle"),
    t("outgoing.evidence.loading"),
  ];
  const taken = photos.filter((file): file is File => Boolean(file));
  const materialOf = (line: IssueLineDraft) => materialRows.find((row) => row.id === line.category);
  const allReady = lines.length > 0 && lines.every((line) => issueLineReady(line, materialOf(line)));
  const linkQueries = useQueryClient();
  const save = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Authentication required.");
      const eventId = clientEventId || newClientEventId("material-issue");
      if (!clientEventId) setClientEventId(eventId);
      const outcome = await submitMaterialOutgoingOfflineAware(user.id, {
        project,
        kind: "ISSUE",
        equipment: machineId,
        recipient_name: recipient.trim(),
        lines: JSON.stringify(lines.map((line) => issueLinePayload(line, materialOf(line)))),
        quantity: lines[0]?.quantity ?? "",
        executor_name: user.full_name,
        reason: note.trim(),
        latitude: location?.latitude,
        longitude: location?.longitude,
        client_event_id: eventId,
        material_requests: !requestsOff && linkedRequests.length ? linkedRequests.join(",") : undefined,
        photos: taken,
        photo_captions: taken.map((_, index) =>
          index < photoPrompts.length ? photoPrompts[index] : t("outgoing.evidence.other"),
        ),
      });
      return { outcome, eventId };
    },
    onSuccess: ({ outcome, eventId }) => {
      clearDraft();
      onSaved({ eventId, queued: outcome === "queued" });
    },
    onError: (failure) => {
      // JB313: an MR that became 已完成 meanwhile - offered no more; the form stays.
      refreshLinkOptionsAfter(linkQueries, failure);
      setError(
        failure instanceof ApiError
          ? Object.values(failure.errors).flat().join("; ") || failure.message
          : t("issue.handoverFailed"),
      );
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("issue.createTitle")}</DialogTitle>
          <DialogDescription>{t("issue.createHelp")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FieldWrapper label={t("field.project")} required>
            <ProjectPicker
              value={project}
              onValueChange={(next) => {
                setProject(next);
                setMachineId("");
                setLines([emptyIssueLine()]);
                // A request belongs to one project too (JB279).
                setLinkedRequests([]);
              }}
              placeholder={t("field.selectProject")}
              disabled={Boolean(initialProject) && isFieldStaff}
            />
          </FieldWrapper>
          <FieldWrapper label={t("issue.equipment")} required>
            {machine ? (
              <div className="space-y-2 rounded-xl border bg-muted/30 p-3" data-testid="issue-machine">
                <p className="text-base font-semibold">{machine.name}</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-base">
                  <dt className="text-muted-foreground">{t("issue.equipmentNo")}</dt>
                  <dd className="font-semibold">{machineNumber(machine)}</dd>
                  <dt className="text-muted-foreground">{t("issue.equipmentCompany")}</dt>
                  <dd className="font-semibold">{machine.supplier_name || t("issue.noCompany")}</dd>
                </dl>
                <Button variant="outline" size="sm" onClick={() => setMachineId("")}>
                  {t("issue.rescan")}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <MachineScanButton
                  project={project}
                  machines={machineRows}
                  offered={machineRows}
                  going
                  disabled={!project}
                  onChosen={(chosen) => setMachineId(chosen.id)}
                />
                {/* The same fallback the equipment flows offer: the number on the machine. */}
                <MachineNumberField
                  project={project}
                  machines={machineRows}
                  offered={machineRows}
                  disabled={!project}
                  onChosen={(chosen) => setMachineId(chosen.id)}
                />
                <QueryFailedNote query={machines} what={t("issue.equipment")} />
              </div>
            )}
          </FieldWrapper>
          <FieldWrapper label={t("issue.recipient")} required>
            <Input
              className="h-12 text-base"
              value={recipient}
              maxLength={150}
              autoComplete="off"
              onChange={(event) => setRecipient(event.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("issue.materials")} required>
            <div className="space-y-3">
            <QueryFailedNote query={materials} what={t("what.materials")} />
            {project && materials.isSuccess && !materialRows.length ? (
              <p className="text-sm text-muted-foreground">{t("outgoing.noMaterials")}</p>
            ) : null}
            {lines.map((line, index) => (
              <IssueLineEditor
                key={line.key}
                index={index}
                line={line}
                materials={materialRows}
                onChange={(next) => setLines((old) => old.map((row) => (row.key === line.key ? next : row)))}
                onRemove={
                  lines.length > 1
                    ? () => setLines((old) => old.filter((row) => row.key !== line.key))
                    : undefined
                }
              />
            ))}
            <Button
              variant="outline"
              className="h-12 w-full text-base"
              disabled={!project}
              disabledReason={!project ? t("field.chooseProjectFirst") : undefined}
              onClick={() => setLines((old) => [...old, emptyIssueLine()])}
            >
              <Plus />
              {t("issue.addMaterial")}
            </Button>
            </div>
          </FieldWrapper>
          {isFieldStaff ? (
            <FieldWrapper label={t("outgoing.evidence.title")} required>
              <FieldEvidenceGrid
                labels={photoPrompts}
                files={photos}
                progressLabel={t("outgoing.evidence.progress", {
                  current: taken.length,
                  required: FIELD_EVIDENCE_PHOTO_COUNT,
                })}
                onChange={setPhotos}
              />
            </FieldWrapper>
          ) : null}
          <LocationField
            label={t("field.location")}
            readyLabel={t("action.locationReady")}
            value={location}
            onChange={setLocation}
            required={isFieldStaff}
            allowMissing
          />
          <FieldWrapper label={t("issue.note")}>
            <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
          </FieldWrapper>
          {/* JB279: 「必须能够选择并关联本项目对应的 MR／其他申请记录」 - optional
              here; the office links it before 确认归档 when the site did not. */}
          {!requestsOff && (
            <FieldWrapper label={tLink("phoneLabel")} hint={tLink("phoneHelp")}>
              <RequestLinkPicker project={project} value={linkedRequests} onChange={setLinkedRequests} kind="MATERIAL_OUTGOING" />
            </FieldWrapper>
          )}
          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="h-12" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            className="h-12 text-base"
            requires={[
              [project, t("field.project")],
              [machine, t("issue.equipment")],
              [recipient.trim(), t("issue.recipient")],
              [allReady, t("issue.materials")],
              [!isFieldStaff || hasRequiredFieldEvidence(photos), t("outgoing.evidence.title")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {t("issue.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 「领用编号」 said right after submitting (客户 11-11 「Material Issue Note系统
 * 自动生成领用编号」). Offline, the number comes when the application uploads.
 */
export function IssueSubmittedNote({ row, onClose }: { row: MaterialOutgoing; onClose: () => void }) {
  const t = useTranslations("contractorOps");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("issue.docTitle")}</DialogTitle>
          <DialogDescription>{t(issueStatusKey(row.status))}</DialogDescription>
        </DialogHeader>
        <div className="rounded-xl border bg-muted/30 p-4 text-center">
          <p className="text-sm text-muted-foreground">{t("issue.issueNo")}</p>
          <p className="mt-1 text-2xl font-bold tabular" data-testid="issue-number">
            {row.reference_no}
          </p>
        </div>
        <DialogFooter>
          <Button className="h-12 w-full text-base" onClick={onClose}>
            <Check />
            {t("action.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ */
/* The phone: 正式领用                                                   */
/* ------------------------------------------------------------------ */

/**
 * 「手机端正式领用 → 双方签名 → 拍照归档」: every material's actual quantity
 * (0 when it was not taken), the photographs a return's exit needs, the
 * position or 「没有定位」 (JB142), and 发料负责人 / 领用人 sign.
 */
export function IssueHandoverForm({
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
  const draft = (name: string) => `issue-out:${record.id}:${name}`;
  const lines = record.lines ?? [];
  const [issued, setIssued] = useDraftState<Record<string, string>>(draft("issued"), () =>
    Object.fromEntries(lines.map((line) => [line.id, String(Number(line.quantity) || "")])),
  );
  const [photos, setPhotos] = useDraftState(draft("photos"), createEmptyFieldEvidence);
  const [note, setNote] = useDraftState(draft("note"), "");
  const [issuerSignature, setIssuerSignature] = useDraftState<File | undefined>(draft("issuerSignature"));
  const [recipientSignature, setRecipientSignature] = useDraftState<File | undefined>(draft("recipientSignature"));
  const [clientEventId, setClientEventId] = useDraftState(draft("clientEventId"), "");
  const clearDraft = useClearDraft();
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [error, setError] = useState("");
  const taken = photos.filter((file): file is File => Boolean(file));
  const values = lines.map((line) => issued[line.id] ?? "");
  const allFilled = values.every((value) => value !== "" && Number(value) >= 0);
  const someIssued = values.some((value) => Number(value) > 0);
  const save = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("Authentication required.");
      const eventId = clientEventId || newClientEventId("material-issue-out");
      if (!clientEventId) setClientEventId(eventId);
      return submitMaterialOutgoingExitOfflineAware(user.id, {
        outgoing: record.id,
        reference_no: record.reference_no,
        photos: taken,
        note: note.trim() || undefined,
        latitude: location?.latitude,
        longitude: location?.longitude,
        returned_quantity: "",
        issued: JSON.stringify(
          lines.map((line) => ({ line: line.id, issued_quantity: issued[line.id] ?? "" })),
        ),
        site_signature: issuerSignature as File,
        supplier_signature: recipientSignature as File,
        client_event_id: eventId,
      });
    },
    onSuccess: () => {
      clearDraft();
      onSaved();
    },
    onError: (failure) =>
      setError(
        failure instanceof ApiError
          ? Object.values(failure.errors).flat().join("; ") || failure.message
          : t("issue.handoverFailed"),
      ),
  });
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl border bg-muted/30 p-3 text-base">
        <dt className="text-muted-foreground">{t("issue.issueNo")}</dt>
        <dd className="font-semibold">{record.reference_no}</dd>
        <dt className="text-muted-foreground">{t("issue.equipmentNo")}</dt>
        <dd className="font-semibold">{record.equipment_no || "—"}</dd>
        <dt className="text-muted-foreground">{t("issue.equipmentCompany")}</dt>
        <dd className="font-semibold">{record.equipment_company || t("issue.noCompany")}</dd>
        <dt className="text-muted-foreground">{t("issue.recipientShort")}</dt>
        <dd className="font-semibold">{record.recipient_name || "—"}</dd>
      </dl>
      <FieldWrapper label={t("issue.materials")} hint={t("issue.atLeastOne")} required>
        <div className="space-y-2">
        {lines.map((line) => (
          <div key={line.id} className="rounded-xl border p-3" data-testid="issue-handover-line">
            <p className="text-base font-semibold">
              {[line.material_name, line.material_specification].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm text-muted-foreground">
              {t("issue.requestedShort", { quantity: `${line.quantity} ${unitName(line.unit)}` })}
            </p>
            <FieldWrapper
              label={`${t("issue.issued")} (${unitName(line.unit)})`}
              hint={t("issue.notIssuedHint")}
              required
            >
              <Input
                className="h-12 text-base"
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={issued[line.id] ?? ""}
                aria-label={t("issue.issued")}
                onChange={(event) => setIssued((old) => ({ ...old, [line.id]: event.target.value }))}
              />
            </FieldWrapper>
          </div>
        ))}
        </div>
      </FieldWrapper>
      <FieldWrapper label={t("issue.handoverPhotos")} required>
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
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSignaturePad
          label={t("issue.issuerSignature")}
          clearLabel={field("action.clearSignature")}
          required
          value={issuerSignature}
          onChange={setIssuerSignature}
        />
        <FieldSignaturePad
          label={t("issue.recipientSignature")}
          clearLabel={field("action.clearSignature")}
          required
          value={recipientSignature}
          onChange={setRecipientSignature}
        />
      </div>
      <FieldWrapper label={t("issue.note")} optional={common("optional")}>
        <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      <LocationField
        label={t("issue.handoverLocation")}
        readyLabel={t("issue.handoverLocationReady")}
        value={location}
        onChange={setLocation}
        allowMissing
      />
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <DialogFooter className="gap-2 sm:gap-2">
        <Button variant="outline" className="h-12" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button
          className="h-12 text-base"
          requires={[
            [isFieldStaff ? hasRequiredFieldEvidence(photos) : taken.length > 0, t("issue.handoverPhotos")],
            [allFilled && someIssued, t("issue.materials")],
            [issuerSignature, t("issue.issuerSignature")],
            [recipientSignature, t("issue.recipientSignature")],
          ]}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
          {t("issue.sendHandover")}
        </Button>
      </DialogFooter>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The detail: every material                                           */
/* ------------------------------------------------------------------ */

/** The receipts list narrowed to one material and specification on the project. */
export function receiptsHref(row: Pick<MaterialOutgoing, "project">, line: { category: string | null; spec_category: string | null; material_name: string }) {
  const params = new URLSearchParams({ project: row.project });
  if (line.category) params.set("category", line.category);
  if (line.spec_category) params.set("spec_category", line.spec_category);
  if (!line.category) params.set("search", line.material_name);
  return `/receipts?${params.toString()}`;
}

/**
 * 「点击「查看」，显示完整领用资料」: each material with what was applied for
 * and what was actually taken, the deliveries one press away (「材料进场：对应
 * 同项目、同材料名称及规格的进场记录」) - and, for the office with 金额查看,
 * its 单价 and 金额 at every status (JB171, 客户 11-11 晚上: 「申请页面、批准后
 * 的页面……都无法自动显示单价」). No 累计进场 / 累计领用 / 结余: 「各自独立记录
 * 和统计，不进行相互扣减」.
 */
export function IssueLinesPanel({ row }: { row: MaterialOutgoing }) {
  const t = useTranslations("contractorOps");
  const unitName = useUnitName();
  const money = useMoney();
  const canCorrect = useCanCorrect("MATERIAL_OUTGOING");
  const queryClient = useQueryClient();
  const [filling, setFilling] = useState<MaterialIssueLine | null>(null);
  const lines = row.lines ?? [];
  // 已驳回 has no 单价 to fill (the server offers none).
  const fillable = canCorrect && row.status !== "REJECTED";
  return (
    <section className="rounded-lg border bg-card p-3" data-testid="issue-lines">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("issue.materials")}
      </h3>
      <ul className="space-y-2">
        {lines.map((line) => {
          const price = issueMoney(line.unit_price, line.priced);
          const amount = issueMoney(line.amount ?? line.issue_amount, line.priced);
          return (
            <li key={line.id} className="rounded-md border p-2 text-sm" data-issue-line={line.id}>
              <p className="font-semibold">
                {[line.material_name, line.material_specification].filter(Boolean).join(" · ")}
              </p>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                <dt className="text-muted-foreground">{t("issue.requested")}</dt>
                <dd className="tabular">{line.quantity} {unitName(line.unit)}</dd>
                <dt className="text-muted-foreground">{t("issue.issued")}</dt>
                <dd className="tabular font-medium">
                  {line.issued_quantity === null ? "—" : `${line.issued_quantity} ${unitName(line.unit)}`}
                </dd>
                {line.priced !== null && (
                  <>
                    <dt className="text-muted-foreground">{t("issue.unitPrice")}</dt>
                    <dd className="tabular" data-issue-line-price>
                      {price.kind === "money" ? (
                        <>
                          {money(price.value)}
                          {line.unit_price_source && (
                            <span className="ml-1.5 text-muted-foreground">
                              {line.unit_price_source === "MANUAL" ? t("issue.priceManual") : t("issue.priceAuto")}
                            </span>
                          )}
                        </>
                      ) : price.kind === "unpriced" ? (
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <span className="font-medium text-warning">{t("issue.unpriced")}</span>
                          {fillable && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7"
                              data-fill-issue-price={line.id}
                              onClick={() => setFilling(line)}
                            >
                              <PencilLine />
                              {t("issue.fillPrice")}
                            </Button>
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </dd>
                    <dt className="text-muted-foreground">{t("issue.amount")}</dt>
                    <dd className="tabular">
                      {amount.kind === "money" ? (
                        <>
                          {money(amount.value)}
                          {line.amount_basis === "REQUESTED" && (
                            <span className="ml-1.5 text-muted-foreground">{t("issue.amountByRequested")}</span>
                          )}
                        </>
                      ) : amount.kind === "unpriced" ? (
                        <span className="text-warning">{t("issue.unpriced")}</span>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </>
                )}
              </dl>
              <Link
                href={receiptsHref(row, line)}
                className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline"
              >
                {t("issue.openReceipts")}
              </Link>
            </li>
          );
        })}
      </ul>
      {/* 「填写单价」 is the record's own 改正 on this line's 单价 alone: the PIN,
          and the operation log (a blank filled in is no correction). */}
      {filling && (
        <RecordCorrectionDialog
          kind="MATERIAL_OUTGOING"
          recordId={row.id}
          only={[linePriceField(filling.id)]}
          title={t("issue.fillPrice")}
          onClose={() => setFilling(null)}
          onCorrected={() => void queryClient.invalidateQueries({ queryKey: ["material-outgoing"] })}
        />
      )}
    </section>
  );
}

/** The 改正 window's field for one issue line's 单价 (JB171 B8). */
export function linePriceField(lineId: string): string {
  return `line_price:${lineId}`;
}

/** The facts an issue's detail shows in place of a return's supplier, DO and lorry. */
export function useIssueFacts() {
  const t = useTranslations("contractorOps");
  const df = useDateFormat();
  return (row: MaterialOutgoing) => [
    { label: t("issue.issueNo"), value: row.reference_no },
    { label: t("issue.equipmentNo"), value: row.equipment_no || "—" },
    { label: t("issue.equipmentCompany"), value: row.equipment_company || t("issue.noCompany") },
    { label: t("issue.recipientShort"), value: row.recipient_name || "—" },
    { label: t("issue.issuer"), value: row.issuer_name || "—" },
    { label: t("outgoing.capturedAt"), value: df.dateTime(row.captured_at) },
    ...(row.processed_at
      ? [
          {
            label: t("issue.gps"),
            value: row.handover_without_gps
              ? t("issue.noGps")
              : `${row.processed_latitude}, ${row.processed_longitude}`,
          },
        ]
      : []),
  ];
}

/* ------------------------------------------------------------------ */
/* The office: 供应商退货 | 材料领用                                      */
/* ------------------------------------------------------------------ */

/** 「通过「材料领用」按钮查看对应记录」: the switch at the top of 材料出场. */
export function OutgoingKindSwitch({
  value,
  onChange,
  kinds = ["RETURN", "ISSUE"],
}: {
  value: "RETURN" | "ISSUE";
  onChange: (next: "RETURN" | "ISSUE") => void;
  /** The sides shown (JB225); one side alone shows no switch. */
  kinds?: readonly ("RETURN" | "ISSUE")[];
}) {
  const t = useTranslations("contractorOps");
  if (kinds.length < 2) return null;
  return (
    <div role="tablist" className="inline-flex rounded-lg border bg-muted/40 p-1" data-testid="outgoing-kind-switch">
      {kinds.map((kind) => (
        <Button
          key={kind}
          role="tab"
          aria-selected={value === kind}
          variant={value === kind ? "default" : "ghost"}
          className="h-10 px-5 text-base"
          onClick={() => onChange(kind)}
        >
          {kind === "RETURN" ? <Undo2 /> : <Wrench />}
          {kind === "RETURN" ? t("issue.tabReturns") : t("issue.tabIssues")}
        </Button>
      ))}
    </div>
  );
}

const ISSUE_FILTERS = ["project", "date_from", "date_to", "material", "company", "equipment_no", "recipient"];

function OptionFilter({
  list,
  param,
  allLabel,
  options,
}: {
  list: ReturnType<typeof useListQuery>;
  param: string;
  allLabel: string;
  options: string[];
}) {
  return (
    <Select
      value={list.filters[param] ?? "__all"}
      onValueChange={(value) => list.setFilter(param, value === "__all" ? undefined : value)}
    >
      <SelectTrigger className="w-full sm:w-40" aria-label={allLabel}>
        <SelectValue placeholder={allLabel} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all">{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {option}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * 「材料领用」 in the office's 材料出场 (JB168 G, JB171 C). Filters, in the
 * client's order: 项目｜日期｜材料名称｜所属公司｜设备编号｜领用人. Columns,
 * exactly his (11-11 晚上): 日期｜领用编号｜材料名称｜规格｜所属公司｜设备编号｜
 * 领用人｜领用数量｜单位｜单价｜金额, then 查看. One row per material, newest
 * first; the row opens the record, where 发料负责人, both signatures and the
 * photographs are (「原始照片、双方签名及其他证据继续保留在单笔记录中」). Under
 * it the 自动汇总 of every line the filters select; above it 「批量预览 / 打印」.
 */
export function MaterialIssueList({
  onOpen,
  unchecked = false,
}: {
  onOpen: (recordId: string) => void;
  /** 「待核对」 (JB278): the issues not in a 核对 yet - list, totals and statement alike. */
  unchecked?: boolean;
}) {
  const t = useTranslations("contractorOps");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const unitName = useUnitName();
  const { user } = useAuth();
  const list = useListQuery(ISSUE_FILTERS);
  const project = list.filters.project;
  const pending = unchecked ? { unchecked: "1" } : {};
  const rows = useQuery({
    queryKey: ["material-outgoing", "issues", list.query, ...(unchecked ? ["unchecked"] : [])],
    queryFn: () => getMaterialIssueLines({ ...list.query, ...pending, page_size: list.pageSize }),
  });
  // query-failure: the filters fall back to typing nothing - the list itself says when it failed.
  const options = useQuery({
    queryKey: ["material-outgoing", "issue-options", project ?? ""],
    queryFn: () => getMaterialIssueOptions(project || undefined),
  });
  // The whole selection the filters make, not the page shown (JB171 C4).
  const selection = { ...issueSelection(list.filters, list.search), ...pending };
  const totals = useQuery({
    queryKey: ["material-outgoing", "issue-totals", selection],
    queryFn: () => getMaterialIssueTotals(selection),
  });
  const results: MaterialIssueListRow[] = rows.data?.results ?? [];
  const total = rows.data?.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / list.pageSize));
  const money = seesIssueMoney(user?.is_field_staff, totals.data, results);
  // Multi Engine picks MINs here (JB193 一 1: 「一张领用单是一笔资料」): every
  // line names its MIN, so ticking one ticks the MIN's other lines with it and
  // the MIN is added - and counted - once. The 「资料包」 badge is on each line.
  const pack = usePackList({ kind: "MATERIAL_OUTGOING", rowId: (row: MaterialIssueListRow) => row.record }, results);
  const tPack = useTranslations("multiEngine.collect");
  return (
    <section className="space-y-3" data-testid="material-issue-list">
      <div className="flex flex-wrap items-end gap-2">
        <ProjectListFilter list={list} />
        <Input
          type="date"
          className="w-full sm:w-40"
          aria-label={tRoot("supplierDateFilter.from")}
          title={tRoot("supplierDateFilter.from")}
          value={list.filters.date_from ?? ""}
          onChange={(event) => list.setFilter("date_from", event.target.value || undefined)}
        />
        <Input
          type="date"
          className="w-full sm:w-40"
          aria-label={tRoot("supplierDateFilter.toLabel")}
          title={tRoot("supplierDateFilter.toLabel")}
          value={list.filters.date_to ?? ""}
          onChange={(event) => list.setFilter("date_to", event.target.value || undefined)}
        />
        <OptionFilter list={list} param="material" allLabel={t("issue.allMaterials")} options={options.data?.materials ?? []} />
        <OptionFilter list={list} param="company" allLabel={t("issue.allCompanies")} options={options.data?.companies ?? []} />
        <OptionFilter list={list} param="equipment_no" allLabel={t("issue.allEquipment")} options={options.data?.equipment_nos ?? []} />
        <OptionFilter list={list} param="recipient" allLabel={t("issue.allRecipients")} options={options.data?.recipients ?? []} />
      </div>
      {/* 「批量预览 / 打印」: money, so only for 金额查看 (JB171 D5). */}
      {money && totals.data && <IssueStatementButton filters={selection} totals={totals.data} />}
      <QueryFailedNote query={rows} what={t("issue.tabIssues")} />
      {rows.isLoading ? (
        <div className="grid min-h-32 place-items-center">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : !results.length ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("issue.empty")}</p>
      ) : (
        <div className="rounded-lg border">
          {pack.bar}
          <Table>
            <TableHeader>
              <TableRow>
                {/* Multi Engine's tick box first, as on every packable list. */}
                {pack.picking && <TableHead className="w-10">{pack.checkAll}</TableHead>}
                {/* Exactly the client's header, in his order (11-11 晚上): 日期｜
                    领用编号｜材料名称｜规格｜所属公司｜设备编号｜领用人｜领用数量｜
                    单位｜单价｜金额, then 查看. The status rides under the date. */}
                <TableHead>{t("issue.colDate")}</TableHead>
                {pack.showColumn && <TableHead>{tPack("column")}</TableHead>}
                <TableHead>{t("issue.issueNo")}</TableHead>
                <TableHead>{t("issue.material")}</TableHead>
                <TableHead>{t("issue.spec")}</TableHead>
                <TableHead>{t("issue.equipmentCompany")}</TableHead>
                <TableHead>{t("issue.equipmentNo")}</TableHead>
                <TableHead>{t("issue.recipientShort")}</TableHead>
                <TableHead className="text-right">{t("issue.quantity")}</TableHead>
                <TableHead>{t("issue.unit")}</TableHead>
                <TableHead className="text-right">{t("issue.unitPrice")}</TableHead>
                <TableHead className="text-right">{t("issue.colAmount")}</TableHead>
                <TableHead>{t("issue.colView")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={() => onOpen(row.record)}
                  data-testid="material-issue-row"
                >
                  {pack.picking && (
                    // The box ticks; it does not open the row (the cell itself
                    // still does, JB42).
                    <TableCell>
                      <div data-own-click className="flex items-center" onClick={(event) => event.stopPropagation()}>
                        {pack.check(row.record)}
                      </div>
                    </TableCell>
                  )}
                  <TableCell className="tabular">
                    <div className="whitespace-nowrap">{df.date(row.at)}</div>
                    <div className="text-xs text-muted-foreground">{df.time(row.at)}</div>
                    <StatusBadge label={t(issueStatusKey(row.status))} tone={row.status === "REJECTED" ? "danger" : row.status === "COMPLETED" ? "positive" : "info"} />
                  </TableCell>
                  {pack.showColumn && <TableCell>{pack.badge(row.record)}</TableCell>}
                  <TableCell className="tabular whitespace-nowrap font-medium">{row.reference_no}</TableCell>
                  <TableCell className="font-medium">{row.material_name}</TableCell>
                  <TableCell>{row.material_specification || "—"}</TableCell>
                  <TableCell>{row.equipment_company || "—"}</TableCell>
                  <TableCell className="tabular">{row.equipment_no || "—"}</TableCell>
                  <TableCell>{row.recipient_name || "—"}</TableCell>
                  <TableCell className="text-right tabular">
                    {row.issued_quantity ?? (
                      <span className="text-muted-foreground">{t("issue.requestedShort", { quantity: row.quantity })}</span>
                    )}
                  </TableCell>
                  <TableCell>{unitName(row.unit)}</TableCell>
                  <TableCell className="text-right tabular whitespace-nowrap">
                    <MoneyText cell={money ? issueMoney(row.unit_price, row.priced) : HIDDEN} />
                  </TableCell>
                  <TableCell className="text-right tabular whitespace-nowrap">
                    {/* Before the handover it is by the quantity applied for: greyed, like that quantity. */}
                    <MoneyText
                      cell={money ? issueMoney(row.amount, row.priced) : HIDDEN}
                      muted={row.handed_over === false}
                    />
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(event) => {
                        event.stopPropagation();
                        onOpen(row.record);
                      }}
                    >
                      <Eye />
                      {t("issue.view")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {pack.overlay}
      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          {list.page > 1 && (
            <Button size="sm" variant="outline" onClick={() => list.setPage(list.page - 1)}>
              {tRoot("table.previous")}
            </Button>
          )}
          <span className="tabular text-muted-foreground">{`${list.page} / ${pages}`}</span>
          {list.page < pages && (
            <Button size="sm" variant="outline" onClick={() => list.setPage(list.page + 1)}>
              {tRoot("table.next")}
            </Button>
          )}
        </div>
      )}
      <QueryFailedNote query={totals} what={t("issue.totalsWhat")} />
      {totals.data && <IssueTotalsPanel totals={totals.data} seesMoney={money} />}
    </section>
  );
}

const HIDDEN: MoneyCell = { kind: "hidden" };

/**
 * What the 汇总 and the 结账单 are made of: the list's filters and search,
 * without its page - every line they select (JB171 C4, D1).
 */
export function issueSelection(filters: Record<string, string>, search: string): ListQuery {
  const selection: ListQuery = {};
  for (const key of ISSUE_FILTERS) {
    if (filters[key]) selection[key] = filters[key];
  }
  if (search) selection.search = search;
  return selection;
}

"use client";

/**
 * + New Request: one form for every request type the project keeps (I16).
 *
 * The type comes first after the project: the project's own list (材料申请,
 * 设备申请, 分包队申请, 现场基础设施申请, 其他申请 and whatever it adds,
 * ID36), and the type decides which of the two forms follows - never a form
 * per type (「不需要为每种分类单独开发表格」):
 *
 * - **材料明细** (I19, ID46): the material and its specification from the
 *   project's material data, the unit comes with the specification and cannot
 *   be changed (「其他」 is typed, with its unit chosen), and the quantity
 *   with up to three decimals. A material that is not set up says so -
 *   「该材料尚未建立，请先到分类管理设置。」 - with 「前往分类管理」 for whoever
 *   may add it, in a new tab; the lists read again when this tab is back, and
 *   everything typed here stays (it lives in the draft).
 * - **简单申请表** (ID48): 申请事项, 申请内容, 备注 and files; the subject
 *   always, and the content or a file.
 *
 * Every type takes photos, PDF and other files of the listed kinds (ID49).
 * 「提交给」 (D2, Q15) names the one person who approves it. Same form, same
 * words on the phone and in the office.
 *
 * A refusal (JB367-2, 客户 12-07 事项20 第 2 点, 图29: 「所有标有红色星号的必填
 * 资料均已填写，系统仍然提示「Complete the request before submitting」」): each
 * field the server names shows its reason under that field in the
 * reader's language, the form scrolls to the first one, and one toast
 * names them all. A field fixed loses its message.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FilePlus2, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import { OptionCombobox } from "@/components/material-requests/option-combobox";
import { chosenReviewer } from "@/components/material-requests/review-gate";
import { useAuth } from "@/components/providers/auth-provider";
import { AttachmentPicker } from "@/components/shared/attachment-picker";
import { ManufacturerPicker } from "@/components/shared/manufacturer-picker";
import { FieldWrapper, LoadFailed } from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useUnitName } from "@/hooks/use-material-units";
import { ApiError } from "@/interfaces/api";
import {
  REQUEST_ATTACHMENT_ACCEPT,
  isValidRequestQuantity,
  type MaterialRequest,
  type MaterialRequestLine,
  type MaterialRequestType,
} from "@/interfaces/material-request";
import {
  categoryManagementLink,
  isOtherMaterial,
  materialOption,
  offeredSpecs,
  specChoice,
} from "@/lib/material-catalogue";
import { MaterialLinesEditor } from "@/components/shared/material-lines";
import {
  emptyLine,
  lineProblems,
  newLineKey,
  requestLinesPayload,
  type MaterialLineDraft,
} from "@/lib/material-lines";
import {
  joinFieldNames,
  requestErrorLabels,
  requestErrorTargets,
  requestFieldError,
  requestLineErrors,
  withoutRequestErrors,
  type RequestFormField,
  type RequestLineField,
} from "@/lib/material-request-errors";
import {
  createMaterialRequest,
  getMaterialCatalogue,
  getMaterialRequestReviewerOptions,
  getRequestTypes,
} from "@/services/material-request.service";

/** The server's own ceilings (`MAX_ATTACHMENTS`, `MAX_ATTACHMENT_BYTES`). */
const MAX_ATTACHMENTS = 20;
const MAX_ATTACHMENT_MB = 25;

/**
 * A unit in the reader's words: a built-in code is translated (ID47 - the
 * same 「包（Bag）」 on MR and on deliveries), a company's own unit is its name.
 */
export function useUnitLabel() {
  const unitName = useUnitName();
  return useCallback((code: string) => unitName(code), [unitName]);
}

/** What a returned request is re-raised with (C05): same words, new number. */
export interface MaterialRequestPrefill {
  project: string;
  request_type: MaterialRequestType;
  request_kind?: string | null;
  category?: string | null;
  spec_category?: string | null;
  material_name: string;
  specification: string;
  quantity: string;
  unit: string;
  remark: string;
  subject?: string;
  content?: string;
  /** Every material of the returned request (J35), when it had several. */
  lines?: MaterialRequestLine[];
}

/** The editor's lines for a re-raised request (J35), or one empty line. */
function linesFromPrefill(prefill: MaterialRequestPrefill | null | undefined): MaterialLineDraft[] {
  const source = prefill?.lines?.length
    ? prefill.lines
    : prefill?.category
      ? [
          {
            category: prefill.category ?? null,
            spec_category: prefill.spec_category ?? null,
            material_name: prefill.material_name,
            specification: prefill.specification,
            quantity: prefill.quantity,
            unit: prefill.unit,
          },
        ]
      : [];
  if (!source.length) return [emptyLine()];
  return source.map((line) => ({
    ...emptyLine(),
    key: newLineKey(),
    category: line.category ?? "",
    spec_category: line.spec_category ?? "",
    material_name: line.material_name ?? "",
    specification: line.specification ?? "",
    quantity: line.quantity ?? "",
    unit: line.unit ?? "",
  }));
}

export function MaterialRequestForm({
  initialProject = "",
  prefill,
  onSaved,
  onCancel,
  multiLine = false,
}: {
  initialProject?: string;
  prefill?: MaterialRequestPrefill | null;
  onSaved: (row: MaterialRequest) => void;
  onCancel?: () => void;
  /**
   * 「+ 增加材料」 (J35): several materials on one request - the office's
   * form. The phone keeps one material.
   */
  multiLine?: boolean;
}) {
  const t = useTranslations("materialRequest");
  // 「项目经理可以直接批准，或提交总部审批」 (JB367, 客户 12-07 事项26; walk W2-06).
  const tHq = useTranslations("jb369");
  const linesText = useTranslations("materialLines");
  const jb = useTranslations("jb367b");
  const common = useTranslations("common");
  const locale = useLocale();
  const unitName = useUnitName();
  const { user } = useAuth();
  const qc = useQueryClient();
  const clearDraft = useClearDraft();
  const [project, setProject] = useDraftState("project", prefill?.project || initialProject);
  const [requestKind, setRequestKind] = useDraftState("requestKind", prefill?.request_kind ?? "");
  const [category, setCategory] = useDraftState("category", prefill?.category ?? "");
  const [spec, setSpec] = useDraftState("spec", prefill?.spec_category ?? "");
  const [typedSpec, setTypedSpec] = useDraftState("typedSpec", prefill?.specification ?? "");
  // 「其他材料」 (J14-3): the one material whose name is typed.
  const [typedMaterial, setTypedMaterial] = useDraftState("typedMaterial", "");
  const [quantity, setQuantity] = useDraftState("quantity", prefill?.quantity ?? "");
  const [typedUnit, setTypedUnit] = useDraftState("typedUnit", prefill?.unit ?? "");
  const [subject, setSubject] = useDraftState("subject", prefill?.subject ?? "");
  const [content, setContent] = useDraftState("content", prefill?.content ?? "");
  const [remark, setRemark] = useDraftState("remark", prefill?.remark ?? "");
  const [attachments, setAttachments] = useDraftState<File[]>("attachments", []);
  const [assignedReviewer, setAssignedReviewer] = useDraftState("assignedReviewer", "");
  // Whose make (2026-10 D1): optional on the form - approving settles it.
  const [manufacturer, setManufacturer] = useDraftState("manufacturer", "");
  // The materials of a request of several (J35), kept in the draft.
  const [lineDrafts, setLineDrafts] = useDraftState<MaterialLineDraft[]>("lines", () => linesFromPrefill(prefill));
  const [clientId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  // What the server refused, by its keys (JB367-2): shown beside each field.
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLDivElement>(null);
  const refused = useMemo(() => requestErrorTargets(fieldErrors), [fieldErrors]);
  const lineErrors = useMemo(() => requestLineErrors(refused), [refused]);
  const said = (...fields: RequestFormField[]) => requestFieldError(refused, ...fields);
  // A field changed: its message goes (the others stay until they are fixed).
  const fixed = (...fields: RequestFormField[]) =>
    setFieldErrors((old) => (Object.keys(old).length ? withoutRequestErrors(old, fields) : old));

  // The project's types (ID36). Read again when the page comes back into view:
  // a type added in another tab is offered without reopening the form.
  const types = useQuery({
    queryKey: ["material-request-types", project],
    queryFn: () => getRequestTypes(project),
    enabled: Boolean(project),
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const typeRows = useMemo(() => types.data ?? [], [types.data]);
  const chosenType = typeRows.find((row) => row.id === requestKind) ?? null;
  // The first type (材料申请) until somebody picks another; a type that is not
  // this project's (the project changed, or a stale draft) is not kept.
  useEffect(() => {
    if (!types.isSuccess || !typeRows.length) return;
    if (!typeRows.some((row) => row.id === requestKind)) setRequestKind(typeRows[0].id);
  }, [types.isSuccess, typeRows, requestKind, setRequestKind]);
  const isMaterial = chosenType?.form_style === "MATERIAL";

  // The material data (I19): read again when this tab is back, so what was
  // just set up in 分类管理 can be chosen at once (I19-12).
  const catalogue = useQuery({
    queryKey: ["material-catalogue", project],
    queryFn: () => getMaterialCatalogue(project),
    enabled: Boolean(project) && isMaterial,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const materials = useMemo(() => catalogue.data?.materials ?? [], [catalogue.data]);
  const material = materials.find((row) => row.id === category) ?? null;
  const specs = offeredSpecs(material, spec);
  const choice = specChoice(material, spec);
  const unit = choice.unitLocked ? choice.unit : typedUnit;
  const canSetUp = Boolean(catalogue.data?.can_manage_categories);
  const quantityOk = isValidRequestQuantity(quantity);
  // The typed name / specification are asked, never required (JB152; JB367-2).
  const linesComplete =
    lineDrafts.length > 0 &&
    lineDrafts.every((line) => lineProblems(line, materials, { typedWordsOptional: true }).length === 0);

  // 「提交给」: who may approve on this project (the server's own list).
  const reviewers = useQuery({
    queryKey: ["material-request-reviewers", project],
    queryFn: () => getMaterialRequestReviewerOptions(project),
    enabled: Boolean(project),
    staleTime: 60_000,
  });
  const reviewerRows = useMemo(() => reviewers.data ?? [], [reviewers.data]);
  // Only one: chosen for them (Q15).
  const reviewer = chosenReviewer(reviewerRows, assignedReviewer);

  const save = useMutation({
    mutationFn: () =>
      createMaterialRequest({
        project,
        request_type: isMaterial ? "MATERIAL" : "OTHER",
        request_kind: requestKind,
        ...(isMaterial && multiLine
          ? {
              lines: JSON.stringify(requestLinesPayload(lineDrafts, materials)),
              manufacturer: manufacturer || undefined,
            }
          : isMaterial
          ? {
              category,
              spec_category: spec,
              ...(isOtherMaterial(material) ? { material_name: typedMaterial.trim() } : {}),
              quantity,
              ...(choice.typed ? { specification: typedSpec.trim(), unit } : {}),
              manufacturer: manufacturer || undefined,
            }
          : { subject: subject.trim(), content: content.trim() }),
        remark: remark.trim(),
        assigned_reviewer: reviewer,
        client_event_id: `${user?.id ?? "user"}:${clientId}`,
        attachments,
      }, { silent: true }),
    onSuccess: (row) => {
      clearDraft();
      setError("");
      setFieldErrors({});
      void qc.invalidateQueries({ queryKey: ["material-requests"] });
      void qc.invalidateQueries({ queryKey: ["my-submissions"] });
      onSaved(row);
    },
    onError: (reason) => {
      const targets = reason instanceof ApiError ? requestErrorTargets(reason.errors) : [];
      if (reason instanceof ApiError && targets.length) {
        // Each field the server named, beside the field; one toast naming
        // them; the first one scrolled into view (JB367-2).
        const names = requestErrorLabels(targets, {
          field: (field) => fieldLabel(field),
          line: (place) => linesText("line", { n: place }),
          lineField: (field) => lineFieldLabel(field),
          joinLine: (line, field) => jb("lineField", { line, field }),
        });
        const sentence = jb("fixFields", { fields: joinFieldNames(names, locale) });
        setFieldErrors(reason.errors);
        setError(sentence);
        toast.error(sentence);
        window.requestAnimationFrame(() =>
          formRef.current?.querySelector("[data-field-error]")?.scrollIntoView({ block: "center", behavior: "smooth" }),
        );
        return;
      }
      const message = reason instanceof ApiError && reason.message ? reason.message : t("failed");
      setFieldErrors({});
      setError(message);
      toast.error(message);
    },
  });

  // The names the toast uses: the labels on the form itself.
  function fieldLabel(field: RequestFormField): string {
    const labels: Record<RequestFormField, string> = {
      project: t("field.project"),
      requestType: t("field.requestType"),
      assignedReviewer: t("field.assignedReviewer"),
      lines: linesText("title"),
      material: t("field.material"),
      specification: t("field.specification"),
      materialName: t("field.materialName"),
      specificationName: t("field.specificationName"),
      quantity: t("field.quantity"),
      unit: t("field.unit"),
      manufacturer: t("field.manufacturer"),
      supplier: t("field.supplier"),
      subject: t("field.subject"),
      content: t("field.content"),
      remark: t("field.remark"),
      attachments: t("field.attachments"),
    };
    return labels[field];
  }
  function lineFieldLabel(field: RequestLineField): string {
    return linesText(field);
  }

  const requirements: [unknown, string][] = isMaterial && multiLine
    ? [
        [project, t("field.project")],
        [requestKind, t("field.requestType")],
        [linesComplete, linesText("title")],
        [reviewer, t("field.assignedReviewer")],
      ]
    : isMaterial
    ? [
        [project, t("field.project")],
        [requestKind, t("field.requestType")],
        [category, t("field.material")],
        [spec, t("field.specification")],
        [quantityOk, t("field.quantity")],
        [unit, t("field.unit")],
        [reviewer, t("field.assignedReviewer")],
      ]
    : [
        [project, t("field.project")],
        [requestKind, t("field.requestType")],
        [attachments.length > 0 || content.trim(), t("field.content")],
        [reviewer, t("field.assignedReviewer")],
      ];

  const openCategoryManagement = () => {
    window.open(categoryManagementLink(project), "_blank", "noopener");
  };
  // 「该材料尚未建立」 and what to do about it (I19-11, I19-12): the button for
  // whoever may set it up, the sentence for everyone else.
  const notSetUp = canSetUp ? (
    <Button type="button" size="sm" variant="outline" onClick={openCategoryManagement}>
      <ExternalLink className="size-4" />
      {t("form.goToCategories")}
    </Button>
  ) : (
    <span>{t("form.askToSetUp")}</span>
  );

  return (
    <div ref={formRef} className="space-y-4">
      <FieldWrapper label={t("field.project")} required hint={t("form.projectHint")} error={said("project")}>
        <ProjectPicker
          value={project}
          onValueChange={(next) => {
            setProject(next);
            // Another project: every refusal was about the old one.
            setFieldErrors({});
          }}
          placeholder={t("form.chooseProject")}
        />
      </FieldWrapper>

      <FieldWrapper label={t("field.requestType")} required error={said("requestType")}>
        <Select
          value={requestKind || undefined}
          onValueChange={(next) => {
            setRequestKind(next);
            fixed("requestType");
          }}
        >
          <SelectTrigger
            className="w-full"
            aria-label={t("field.requestType")}
            disabled={!project || types.isLoading || types.isError || typeRows.length === 0}
          >
            <SelectValue placeholder={project ? t("form.chooseType") : t("form.projectFirst")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {typeRows.map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.display_name || row.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {types.isError && <LoadFailed what={t("field.requestType")} onRetry={() => void types.refetch()} />}
      </FieldWrapper>

      <FieldWrapper
        label={t("field.assignedReviewer")}
        required
        error={said("assignedReviewer")}
        // A site staff's request goes to the project manager first, who
        // sends it on to head office (I12, ID29) - said, so nobody looks
        // for head office in the list.
        hint={
          reviewerRows[0]?.stage === "MANAGER"
            ? tHq("mr.siteHint")
            : t("form.assignedReviewerHint")
        }
      >
        <Select
          value={reviewer || undefined}
          onValueChange={(next) => {
            setAssignedReviewer(next);
            fixed("assignedReviewer");
          }}
        >
          <SelectTrigger
            className="w-full"
            aria-label={t("field.assignedReviewer")}
            disabled={!project || reviewers.isLoading || reviewers.isError || reviewerRows.length === 0}
          >
            <SelectValue placeholder={project ? t("form.chooseReviewer") : t("form.projectFirst")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {reviewerRows.map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {reviewers.isError && (
          <LoadFailed what={t("field.assignedReviewer")} onRetry={() => void reviewers.refetch()} />
        )}
        {project && reviewers.isSuccess && reviewerRows.length === 0 && (
          <p role="alert" className="mt-1.5 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs">
            {t("form.noReviewers")}
          </p>
        )}
      </FieldWrapper>

      {chosenType && isMaterial && multiLine && (
        <>
          <FieldWrapper label={linesText("title")} required hint={linesText("requestHint")} error={said("lines")}>
            <MaterialLinesEditor
              project={project}
              lines={lineDrafts}
              onChange={(next) => {
                setLineDrafts(next);
                fixed("lines");
              }}
              serverErrors={lineErrors}
              typedWordsOptional
            />
          </FieldWrapper>
          {catalogue.isSuccess && materials.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs">
              <span>{t("form.notSetUp")}</span>
              {notSetUp}
            </div>
          )}
          <FieldWrapper
            label={t("field.manufacturer")}
            optional={common("optional")}
            hint={t("form.suggestHint")}
            error={said("manufacturer")}
          >
            <ManufacturerPicker
              value={manufacturer}
              onChange={(next) => {
                setManufacturer(next);
                fixed("manufacturer");
              }}
            />
          </FieldWrapper>
        </>
      )}

      {chosenType && isMaterial && !multiLine && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldWrapper
              label={t("field.material")}
              required
              error={said("material") ?? (isOtherMaterial(material) ? undefined : said("materialName"))}
            >
              <OptionCombobox
                ariaLabel={t("field.material")}
                value={category}
                onChange={(next) => {
                  setCategory(next);
                  fixed("material", "materialName", "specification", "specificationName", "unit");
                  // The specification belongs to the material.
                  if (next !== category) {
                    setSpec("");
                    setTypedSpec("");
                    setTypedMaterial("");
                  }
                }}
                options={materials.map(materialOption)}
                placeholder={t("form.chooseMaterial")}
                searchPlaceholder={t("form.search")}
                emptyLabel={t("form.notSetUp")}
                emptyAction={notSetUp}
                disabled={!project}
              />
              {/* 材料编号 (I19-15): read-only, from Category Management. */}
              {material && (
                <p className="mt-1.5 text-xs text-muted-foreground" data-testid="mr-material-code">
                  {t("field.materialCode")} <span className="font-medium text-foreground">{material.code || "—"}</span>
                </p>
              )}
            </FieldWrapper>
            <FieldWrapper
              label={t("field.specification")}
              required
              error={said("specification") ?? (choice.typed ? undefined : said("specificationName"))}
            >
              <OptionCombobox
                ariaLabel={t("field.specification")}
                value={spec}
                onChange={(next) => {
                  setSpec(next);
                  setTypedSpec("");
                  fixed("specification", "specificationName", "unit");
                }}
                options={specs.map((row) => ({ value: row.id, label: row.name }))}
                placeholder={category ? t("form.chooseSpecification") : t("form.materialFirst")}
                searchPlaceholder={t("form.search")}
                emptyLabel={t("form.notSetUp")}
                emptyAction={notSetUp}
                disabled={!category}
              />
            </FieldWrapper>
          </div>
          {catalogue.isError && (
            <LoadFailed what={t("form.materialData")} onRetry={() => void catalogue.refetch()} />
          )}
          {catalogue.isSuccess && materials.length === 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs">
              <span>{t("form.notSetUp")}</span>
              {notSetUp}
            </div>
          )}
          {/* The typed words beside a chosen 「其他材料」 / 「其他」 are asked, not
              required (JB152, 客户 11-10 第二批事项 1: 「下拉材料名称已有了，还要
              填写才能上传不合里，不填也能上传」; J39 for the specification): left
              blank, the request carries what was chosen, and the office edits
              it. The unit of 「其他」 is still asked - a quantity needs one. */}
          {isOtherMaterial(material) && (
            <FieldWrapper label={t("field.materialName")} hint={t("form.otherMaterialHint")} error={said("materialName")}>
              <Input
                value={typedMaterial}
                maxLength={150}
                onChange={(event) => {
                  setTypedMaterial(event.target.value);
                  fixed("materialName");
                }}
              />
            </FieldWrapper>
          )}
          {choice.typed && (
            <FieldWrapper
              label={t("field.specificationName")}
              hint={t("form.otherSpecHint")}
              error={said("specificationName")}
            >
              <Input
                value={typedSpec}
                maxLength={150}
                onChange={(event) => {
                  setTypedSpec(event.target.value);
                  fixed("specificationName");
                }}
              />
            </FieldWrapper>
          )}
          <div className="grid grid-cols-[1fr_auto] gap-3 sm:grid-cols-2">
            <FieldWrapper
              label={t("field.quantity")}
              required
              error={said("quantity") ?? (quantity && !quantityOk ? t("form.quantityRule") : undefined)}
              hint={t("form.quantityRule")}
            >
              <Input
                inputMode="decimal"
                type="number"
                min="0.001"
                step="0.001"
                value={quantity}
                onChange={(event) => {
                  setQuantity(event.target.value);
                  fixed("quantity");
                }}
              />
            </FieldWrapper>
            <FieldWrapper
              label={t("field.unit")}
              required
              hint={choice.unitLocked ? t("form.unitFromSpec") : undefined}
              error={said("unit")}
            >
              {choice.typed ? (
                <Select
                  value={typedUnit || undefined}
                  onValueChange={(next) => {
                    setTypedUnit(next);
                    fixed("unit");
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={t("field.unit")}>
                    <SelectValue placeholder={t("form.chooseUnit")} />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {(catalogue.data?.units ?? []).map((row) => (
                      <SelectItem key={row.code} value={row.code}>
                        {unitName(row.code, row.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                // The unit comes with the specification and cannot be changed (ID46).
                <Input
                  aria-label={t("field.unit")}
                  value={choice.unitLocked ? unitName(choice.unit, choice.spec?.default_unit_label) : ""}
                  placeholder={t("form.unitAfterSpec")}
                  readOnly
                  disabled
                />
              )}
            </FieldWrapper>
          </div>
          <FieldWrapper
            label={t("field.manufacturer")}
            optional={common("optional")}
            hint={t("form.suggestHint")}
            error={said("manufacturer")}
          >
            <ManufacturerPicker
              value={manufacturer}
              onChange={(next) => {
                setManufacturer(next);
                fixed("manufacturer");
              }}
            />
          </FieldWrapper>
        </>
      )}

      {chosenType && !isMaterial && (
        <>
          {/* 申请事项 when the site has a word for it (JB152): left blank, the
              request is titled with the type chosen, which the office can
              change. 申请内容 or a file is what the request is. */}
          <FieldWrapper label={t("field.subject")} hint={t("form.subjectHint")} error={said("subject")}>
            <Input
              value={subject}
              maxLength={200}
              onChange={(event) => {
                setSubject(event.target.value);
                fixed("subject");
              }}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.content")}
            required={attachments.length === 0}
            hint={t("form.contentOrFile")}
            error={said("content")}
          >
            <Textarea
              rows={5}
              maxLength={10000}
              value={content}
              onChange={(event) => {
                setContent(event.target.value);
                fixed("content");
              }}
              placeholder={t("form.contentPlaceholder")}
            />
          </FieldWrapper>
        </>
      )}

      <FieldWrapper label={t("field.remark")} optional={common("optional")} error={said("remark")}>
        <Textarea
          rows={3}
          maxLength={10000}
          value={remark}
          onChange={(event) => {
            setRemark(event.target.value);
            fixed("remark");
          }}
          placeholder={t("form.remarkPlaceholder")}
        />
      </FieldWrapper>

      <FieldWrapper
        label={t("field.attachments")}
        optional={common("optional")}
        hint={t("form.attachmentKindsHint", { count: MAX_ATTACHMENTS, limit: MAX_ATTACHMENT_MB })}
        error={said("attachments")}
      >
        <AttachmentPicker
          files={attachments}
          showLimits={false}
          onChange={(next) => {
            setError("");
            setAttachments(next);
            // A file is what an other request's 申请内容 may be instead of words.
            fixed("attachments", "content");
          }}
          rule={{
            accept: REQUEST_ATTACHMENT_ACCEPT,
            maxFiles: MAX_ATTACHMENTS,
            maxBytes: MAX_ATTACHMENT_MB * 1024 * 1024,
            multiple: true,
          }}
          // The listed kinds only (ID49), said before sending, as the server says it.
          refusalText={(item) =>
            item.kind === "type"
              ? t("form.fileKindRefused", { name: item.name })
              : item.kind === "size"
                ? t("form.fileTooBig", { name: item.name, limit: MAX_ATTACHMENT_MB })
                : undefined
          }
        />
      </FieldWrapper>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {common("cancel")}
          </Button>
        )}
        <Button type="button" requires={requirements} disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <FilePlus2 className="size-4" />}
          {t("form.submit")}
        </Button>
      </div>
    </div>
  );
}

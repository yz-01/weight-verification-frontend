"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Layers, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRef, useState } from "react";

import { useFinishForm } from "@/components/shared/dialog-navigation";
import {
  SelectField,
  TextAreaField,
  TextField,
  type BoundField,
} from "@/components/shared/form-fields";
import {
  FormSection,
  FormShell,
  FormSkeleton,
  LoadErrorCard,
  applyServerErrors,
  required,
} from "@/components/shared/form-shell";
import { FieldWrapper, ReadField } from "@/components/shared/page-primitives";
import { ProjectColumnPicker } from "@/components/site-operations/project-column-picker";
import { MaterialSpecPicker } from "@/components/receipts/material-spec-picker";
import { ReceiptLinesDialog } from "@/components/receipts/receipt-lines-dialog";
import { lineCost, useMaterialCatalogue, usePriceHint } from "@/components/shared/material-lines";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/interfaces/api";
import {
  type MaterialReceiptDetail,
  type MaterialReceiptPayload,
  type MaterialUnit,
} from "@/interfaces/contractor";
import { ManufacturerPicker } from "@/components/shared/manufacturer-picker";
import { SupplierPicker } from "@/components/shared/supplier-picker";
import { useMaterialUnits, useUnitName } from "@/hooks/use-material-units";
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import { unchangedRefusal } from "@/lib/correction-refusal";
import { correctReceipt, getReceipt } from "@/services/contractor.service";
import { useRecordArchived } from "@/components/shared/record-closure";
import { getProjectCategories } from "@/services/contractor-ops.service";
import { typedWords } from "@/lib/material-catalogue";
import { listPriceFor } from "@/lib/material-lines";

/**
 * The delivery correction form.
 *
 * Correcting only (2026-10 A1, X9): 「后台不需要新增材料进场」. A delivery is
 * recorded on the phone at the gate; the office's own 「记录材料进场」 form and
 * its `/receipts/create` address are gone, and the backend refuses an office
 * account's `create_receipt`. What the office still does is put a filed
 * delivery right, here.
 *
 * On a correction the project and the docket are shown but not editable. The
 * backend refuses to change them, and for the same reason: they are what the
 * receipt is evidence of. Only the figures a clerk can honestly have got wrong
 * stay open - and since 2026-10-15 the supplier is one of them (I23, ID58,
 * IB14): a worker who did not know whose lorry it was left it 「未填供应商」
 * or picked any one, and the office puts it right here. Opened from
 * 「补供应商」 (`fillSupplier`), the reason is filled in and the supplier
 * must be chosen before saving.
 *
 * A correction files a *new* receipt that points back at the original, so both
 * figures survive. This screen used to send the edit to `update_receipt`, an
 * endpoint that exists only to refuse - the form filled in, the button pressed,
 * and a 409 every single time (F-129).
 */
function CorrectReceiptForm({
  receipt,
  fillSupplier = false,
}: {
  receipt: MaterialReceiptDetail;
  fillSupplier?: boolean;
}) {
  const t = useTranslations();
  const finish = useFinishForm();
  const queryClient = useQueryClient();
  // A refusal about the whole form, said beside 「保存」 (JB170).
  const [formError, setFormError] = useState<string | null>(null);
  // 金额查看 off (J17): 单价 and 送货单金额 are not drawn - the server ignores
  // them for this reader, so typing one would only end in 「没有改动」 (JB170).
  const seesAmounts = useSeesAmounts();
  // 「+ 增加材料」 (J35): the delivery's other materials, saved on their own.
  const [editingLines, setEditingLines] = useState(false);

  // One id for the whole attempt, so a retry after a dropped connection
  // returns the correction already filed instead of filing a second one.
  const correctionEvent = useRef<string | null>(null);

  const mutation = useMutation({
    mutationFn: (values: MaterialReceiptPayload & { reason?: string }) => {
      correctionEvent.current ??= crypto.randomUUID();
      return correctReceipt(receipt.id, {
        ...values,
        reason: values.reason ?? "",
        client_event_id: correctionEvent.current,
      });
    },
    // Corrected on the delivery itself, its number kept (J6, Q6): back to it,
    // with the figure that was actually filed and its history up to date.
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["record-corrections"] });
      finish(`/receipts/${saved.id}`);
    },
  });

  // The company's unit list (2026-10 A4), plus the receipt's own unit when
  // it has since been switched off - a correction must not lose it.
  // query-failure: the receipt's own unit is always offered below, so the correction still saves
  const units = useMaterialUnits();
  const unitName = useUnitName();
  const unitOptions = [
    ...(units.data ?? []).map((row) => ({ value: row.code, label: unitName(row.code, row.label) })),
    ...((units.data ?? []).some((row) => row.code === receipt.unit) || !receipt.unit
      ? []
      : [{ value: receipt.unit, label: unitName(receipt.unit, receipt.unit_label) }]),
  ];
  // The project's materials, as the material picker reads them (same query):
  // a material from the list names the record (J14-3, 只能从分类管理下拉选).
  // query-failure: the same query as the material picker above, which says when it fails.
  const materials = useQuery({
    queryKey: ["project-categories", "capture", receipt.project ?? "", "MATERIAL"],
    queryFn: () =>
      getProjectCategories({ project: receipt.project ?? "", kind: "MATERIAL", is_active: true, page_size: 200 }),
    enabled: Boolean(receipt.project),
  });
  const materialRows = materials.data?.results ?? [];
  // 单价 (JB275, 客户 11-26 事项 16): the project's material data with each
  // price on this delivery's day - choosing another material or specification
  // shows its price at once, or empties the box; never the old one's.
  // query-failure: without it the box is emptied on a change and the server fills it in on save.
  const priced = useMaterialCatalogue(receipt.project ?? "", receipt.id);
  const priceHint = usePriceHint();
  // The price the form put in the box at the last change of material (null:
  // none yet). Anything else in the box at save was typed by the person.
  const autoPrice = useRef<string | null>(null);
  const priceFor = (category: string, spec: string, unit: string) =>
    listPriceFor(
      (priced.data?.materials ?? []).find((row) => row.id === category),
      spec,
      unit,
    );
  const form = useForm({
    defaultValues: {
      project: receipt.project ?? "",
      category: receipt.category ?? "",
      // The specification from the material data (I19, ID46).
      spec_category: receipt.spec_category ?? "",
      material_name: receipt.material_name ?? "",
      material_specification: receipt.material_specification ?? "",
      quantity: receipt.quantity ?? "",
      unit: (receipt.unit ?? "TONNE") as MaterialUnit,
      // Whose make (2026-10 D1): a wrong factory is put right like the rest.
      manufacturer: receipt.manufacturer ?? "",
      total_weight_kg: receipt.total_weight_kg ?? "",
      unit_price: receipt.unit_price ?? "",
      // The DO's money, which the material budget counts (2026-10 A6): OCR
      // misreads it and a worker may mistype it, so a correction can fix it.
      document_amount: receipt.document_amount ?? "",
      vehicle_plate: receipt.vehicle_plate ?? "",
      delivery_note_no: receipt.delivery_note_no ?? "",
      notes: receipt.notes ?? "",
      received_by_name: receipt.received_by_name ?? "",
      // A delivery filed as the wrong type is put right here (B10): a new
      // linked record, never the original rewritten.
      movement_type: (receipt.movement_type ?? "ENTRY") as "ENTRY" | "RETURN",
      return_reason: receipt.return_reason ?? "",
      // 「补供应商」 (I23): "" is 「未填供应商」, which the server keeps as none.
      supplier: receipt.supplier ?? "",
      reason: fillSupplier ? t("receipts.fillSupplier.reason") : "",
    },
    onSubmit: async ({ value }) => {
      setFormError(null);

      // A price left blank means "not recorded", which is a null rather than
      // an empty string the API would read as a malformed decimal.
      // Typed words only where typing is allowed (J14-3); else the list's.
      const material = materialRows.find((row) => row.id === value.category);
      const words = typedWords(material, value.spec_category);
      const spec = material?.specs?.find((row) => row.id === value.spec_category);
      // The material left as it was keeps the record's own name: an old
      // delivery under a general column is not renamed after the column.
      const sameMaterial = value.category === (receipt.category ?? "");
      const common = {
        material_name:
          words.name || sameMaterial ? value.material_name : (material?.name ?? value.material_name),
        material_specification: words.spec || !spec ? value.material_specification : spec.name,
        quantity: value.quantity,
        unit: value.unit,
        total_weight_kg: value.total_weight_kg || null,
        // Not sent by a reader who cannot see money: there was no input.
        ...(seesAmounts
          ? {
              unit_price: value.unit_price || null,
              document_amount: value.document_amount || null,
              // Typed after choosing another material (JB275): the person's.
              ...(autoPrice.current !== null && value.unit_price !== autoPrice.current
                ? { unit_price_typed: true }
                : {}),
            }
          : {}),
        vehicle_plate: value.vehicle_plate,
        delivery_note_no: value.delivery_note_no,
        notes: value.notes,
        received_by_name: value.received_by_name,
        category: value.category,
        spec_category: value.spec_category || null,
        manufacturer: value.manufacturer || null,
        supplier: value.supplier,
      };

      try {
        await mutation.mutateAsync({
          ...common,
          movement_type: value.movement_type,
          return_reason: value.movement_type === "RETURN" ? value.return_reason.trim() : "",
          reason: value.reason,
        } as MaterialReceiptPayload & { reason: string });
      } catch (error) {
        if (error instanceof ApiError && error.isValidation) {
          // Nothing changed (JB170, MI-PRJ-0003-008): said beside 「保存」,
          // and no field is marked - the reason the person typed is fine.
          const unchanged = unchangedRefusal(error);
          if (unchanged) {
            setFormError(unchanged);
            return;
          }
          const leftover = applyServerErrors(
            error.errors,
            form as unknown as Parameters<typeof applyServerErrors>[1],
          );
          if (leftover.length > 0) setFormError(leftover[0]);
        }
      }
    },
  });

  // Another material, specification or unit: its price from 材料分类, or an
  // empty box to type in (事项 16 第 1–3 点).
  const fillPrice = () => {
    if (!seesAmounts) return;
    const { category, spec_category, unit } = form.state.values;
    const found = priceFor(category, spec_category, unit);
    const next = found.known && found.price ? found.price : "";
    autoPrice.current = next;
    form.setFieldValue("unit_price", next);
  };

  return (
    <FormShell
      backHref="/receipts"
      backLabel={t("receipts.title")}
      title={t("receipts.editTitle")}
      description={t("receipts.editNote")}
      isSubmitting={mutation.isPending}
      submitLabel={t("common.save")}
      submitIcon={Save}
      onSubmit={() => void form.handleSubmit()}
      footerError={formError}
    >
      <FormSection title={t("receipts.section.delivery")}>
        <ReadField
          label={t("receipts.field.project")}
          value={receipt.project_name}
        />
        <form.Field
          name="supplier"
          validators={fillSupplier ? { onSubmit: required(t("validation.required")) } : undefined}
        >
          {(field) => (
            <FieldWrapper
              label={t("receipts.field.supplier")}
              required={fillSupplier}
              hint={fillSupplier ? t("receipts.fillSupplier.formHint") : undefined}
              error={shownError(field.state.meta.errors)}
            >
              <SupplierPicker
                value={field.state.value}
                onChange={field.handleChange}
                knownName={receipt.supplier_name || null}
                placeholder={t("receipts.supplierUnfilled")}
                // Kept unfilled while the office corrects something else; once
                // a supplier is known it can be changed, not taken away.
                allowNone={!receipt.supplier}
                noneLabel={t("receipts.supplierUnfilled")}
              />
            </FieldWrapper>
          )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.project}>
          {(project) => (
            <form.Field name="category" validators={{ onSubmit: required(t("validation.required")) }}>
              {(field) => (
                <ProjectColumnPicker
                  project={project}
                  kind="MATERIAL"
                  value={field.state.value}
                  onChange={(next) => {
                    // Another material: the old one's specification is not its.
                    const moved = next !== field.state.value;
                    if (moved) form.setFieldValue("spec_category", "");
                    field.handleChange(next);
                    if (moved) fillPrice();
                  }}
                />
              )}
            </form.Field>
          )}
        </form.Subscribe>
        <form.Subscribe selector={(state) => [state.values.project, state.values.category] as const}>
          {([project, category]) => (
            <form.Field name="spec_category">
              {(field) => (
                <MaterialSpecPicker
                  project={project}
                  category={category}
                  value={field.state.value}
                  onChange={(spec) => {
                    field.handleChange(spec?.id ?? "");
                    // A named specification brings its words and its unit;
                    // 「其他」 keeps what is typed below.
                    if (spec && !spec.is_other) {
                      form.setFieldValue("material_specification", spec.name);
                      if (spec.default_unit) form.setFieldValue("unit", spec.default_unit as MaterialUnit);
                    }
                    fillPrice();
                  }}
                />
              )}
            </form.Field>
          )}
        </form.Subscribe>
        <form.Field name="manufacturer">
          {(field) => (
            <FieldWrapper label={t("manufacturers.column")}>
              <ManufacturerPicker value={field.state.value} onChange={field.handleChange} />
            </FieldWrapper>
          )}
        </form.Field>
      </FormSection>

      <FormSection title={t("receipts.correction.title")}>
          <form.Field
            name="reason"
            validators={{ onSubmit: required(t("validation.required")) }}
          >
            {(field) => (
              <TextAreaField
                field={field as unknown as BoundField}
                label={t("receipts.correction.reason")}
                required
                className="md:col-span-2"
              />
            )}
          </form.Field>
          <p className="flex items-start gap-2 text-xs text-muted-foreground md:col-span-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t("receipts.correction.note")}
          </p>
        </FormSection>

      <FormSection title={t("receipts.section.material")}>
        {/* One DO, several materials (J35): this form puts line 1 - the
            delivery's own material - right; the others are in 材料明细. */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-panel-border px-3 py-2 text-sm md:col-span-2">
          <span className="text-muted-foreground">
            {(receipt.line_count ?? 1) > 1
              ? t("materialLines.correctionNote", { count: receipt.line_count ?? 1 })
              : t("materialLines.correctionNoteOne")}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditingLines(true)}>
            <Layers className="h-4 w-4" />
            {t("materialLines.add")}
          </Button>
        </div>
        {editingLines && (
          <ReceiptLinesDialog receipt={receipt} addOne readOnlyFirst onClose={() => setEditingLines(false)} />
        )}
        {/* 只能从分类管理下拉选 (J14-3, Q14-2): the material and specification
            chosen above name the record; words are typed only under
            「其他材料」 / 「其他」 (or a material with no specifications). */}
        <form.Subscribe
          selector={(state) =>
            [
              state.values.category,
              state.values.spec_category,
              state.values.material_name,
              state.values.material_specification,
            ] as const
          }
        >
          {([category, specCategory, typedName, typedSpec]) => {
            const material = materialRows.find((row) => row.id === category);
            const words = typedWords(material, specCategory);
            const spec = material?.specs?.find((row) => row.id === specCategory);
            const shownName = category === (receipt.category ?? "") ? typedName : (material?.name ?? "");
            return (
              <>
                {words.name ? (
                  <form.Field
                    name="material_name"
                    validators={{ onSubmit: required(t("validation.required")) }}
                  >
                    {(field) => (
                      <TextField
                        field={field as unknown as BoundField}
                        label={t("receipts.field.materialName")}
                        required
                        className="md:col-span-2"
                      />
                    )}
                  </form.Field>
                ) : (
                  <ReadField
                    label={t("receipts.field.materialName")}
                    value={shownName}
                    className="md:col-span-2"
                  />
                )}
                {words.spec ? (
                  <form.Field name="material_specification">
                    {(field) => (
                      <TextField
                        field={field as unknown as BoundField}
                        label={t("receipts.field.materialSpecification")}
                        optional
                        className="md:col-span-2"
                      />
                    )}
                  </form.Field>
                ) : (
                  <ReadField
                    label={t("receipts.field.materialSpecification")}
                    value={spec?.name ?? typedSpec}
                    className="md:col-span-2"
                  />
                )}
              </>
            );
          }}
        </form.Subscribe>

        <form.Field
          name="quantity"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("receipts.field.quantity")}
              type="number"
              required
            />
          )}
        </form.Field>

        <form.Field name="unit" listeners={{ onChange: () => fillPrice() }}>
          {(field) => (
            <SelectField
              field={field as unknown as BoundField}
              label={t("receipts.field.unit")}
              size="xs"
              options={unitOptions}
              required
            />
          )}
        </form.Field>

        <form.Field name="movement_type">
            {(field) => (
              <SelectField
                field={field as unknown as BoundField}
                label={t("receipts.field.movementType")}
                size="md"
                options={(["ENTRY", "RETURN"] as const).map((value) => ({
                  value,
                  label: t(`receipts.movement.${value}`),
                }))}
                required
              />
            )}
        </form.Field>
        <form.Subscribe selector={(state) => state.values.movement_type}>
            {(movementType) =>
              movementType === "RETURN" ? (
                <form.Field name="return_reason" validators={{ onSubmit: required(t("validation.required")) }}>
                  {(field) => (
                    <TextField
                      field={field as unknown as BoundField}
                      label={t("receipts.field.returnReason")}
                      required
                    />
                  )}
                </form.Field>
              ) : null
            }
        </form.Subscribe>

        <form.Field name="total_weight_kg">
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("receipts.field.totalWeightKg")}
              type="number"
              optional
            />
          )}
        </form.Field>

        {seesAmounts && (
          <form.Subscribe
            selector={(state) =>
              [state.values.category, state.values.spec_category, state.values.unit, state.values.quantity] as const
            }
          >
            {([category, specCategory, unit, quantity]) => (
              <form.Field name="unit_price">
                {(field) => {
                  // Where the price came from, or why 材料分类 gave none
                  // (JB275); still editable - a price typed here is kept and
                  // the list never replaces it while the material stays.
                  const found = priceFor(category, specCategory, unit);
                  const typed = autoPrice.current !== null && field.state.value !== autoPrice.current;
                  const hint = found.known
                    ? priceHint(found, field.state.value, typed)
                    : receipt.unit_price_source === "PRICE_LIST" && field.state.value === (receipt.unit_price ?? "")
                      ? t("receipts.field.unitPriceFromList")
                      : t("receipts.field.unitPriceAuto");
                  // 成本 = 数量 × 单价 (事项 2 第 2 点), live as either changes.
                  const cost = lineCost(quantity, field.state.value);
                  return (
                    <TextField
                      field={field as unknown as BoundField}
                      label={t("receipts.field.unitPrice")}
                      type="number"
                      optional
                      hint={cost ? `${hint} · ${t("materialLines.cost")}: ${cost}` : hint}
                    />
                  );
                }}
              </form.Field>
            )}
          </form.Subscribe>
        )}

        {seesAmounts && (
          <form.Field name="document_amount">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("receipts.field.documentAmount")}
                type="number"
                optional
              />
            )}
          </form.Field>
        )}
      </FormSection>

      <FormSection title={t("receipts.section.vehicle")}>
        <form.Field name="vehicle_plate">
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("receipts.field.vehiclePlate")}
              size="sm"
              optional
            />
          )}
        </form.Field>
        <form.Field name="delivery_note_no">
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("receipts.field.deliveryNoteNo")}
              size="md"
              optional
            />
          )}
        </form.Field>
        <form.Field name="notes">
          {(field) => (
            <TextAreaField
              field={field as unknown as BoundField}
              label={t("receipts.field.notes")}
              optional
              className="md:col-span-2"
            />
          )}
        </form.Field>
      </FormSection>

      <FormSection title={t("receipts.section.received")}>
        <form.Field
          name="received_by_name"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("receipts.field.receivedBy")}
              size="md"
              required
            />
          )}
        </form.Field>
      </FormSection>
    </FormShell>
  );
}

/** The first of a field's errors, as the shared fields show it. */
function shownError(errors: readonly unknown[]): string | undefined {
  const first = errors.find(Boolean);
  return first ? String(first) : undefined;
}

/** Fetches the record, then hands it to the correction form. */
export function EditReceipt({
  id,
  fillSupplier = false,
}: {
  id: string;
  /** Opened from 「补供应商」 beside 验收 (I23): the supplier is the point. */
  fillSupplier?: boolean;
}) {
  const t = useTranslations();
  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: ["receipts", "detail", id],
    queryFn: () => getReceipt(id),
  });
  // JB276 (客户 11-26 事项 17): an archived 材料进场 is not corrected by anybody.
  const archived = useRecordArchived("MATERIAL_RECEIPT", id);

  if (isLoading) return <FormSkeleton sections={4} />;
  if (isLoadingError || !data) {
    return <LoadErrorCard backHref="/receipts" backLabel={t("receipts.title")} />;
  }
  if (archived) {
    return (
      <LoadErrorCard
        backHref={`/receipts/${data.id}`}
        backLabel={data.receipt_no}
        title={t("jb276.lockedTitle")}
        // Walk 12-04: an archived 材料进场 is corrected with 【授权更正】.
        body={t((data.movement_type ?? "ENTRY") === "ENTRY" ? "jbfix.archivedCorrectable" : "jb276.lockedNote")}
      />
    );
  }
  if (data.superseded_by) {
    // Already corrected (JB1-2): a second correction here would fork the
    // delivery and count it twice. Send the reader to the copy that counts.
    const latest = data.superseded_by.latest ?? data.superseded_by;
    return (
      <LoadErrorCard
        backHref={`/receipts/${data.id}`}
        backLabel={data.receipt_no}
        title={t("receipts.correction.alreadyCorrectedTitle")}
        body={t("receipts.correction.alreadyCorrectedBody", { name: latest.receipt_no })}
        action={
          <Link
            href={`/receipts/${latest.id}/edit${fillSupplier ? "?fill=supplier" : ""}`}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            {t("receipts.correction.alreadyCorrectedLink", { name: latest.receipt_no })}
          </Link>
        }
      />
    );
  }
  return <CorrectReceiptForm receipt={data} fillSupplier={fillSupplier} />;
}

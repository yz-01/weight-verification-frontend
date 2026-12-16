"use client";

/**
 * The shared 【改正】 and 「改正记录」 for every site record (I30, ID70, ID71).
 *
 * The client, 2026-10-15: 「现场人员如果写错没有更改系统里面就不会对了，就全部错了，
 * 比如设备名称或者供应商都会错信息，请检查一下所有事项，必须要有改正的按钮。」
 *
 * One button and one dialog for every module, drawn from what the server
 * says this record may have corrected: only the module's own list of fields
 * (ID71), each filled with what the record holds now, and a reason that is
 * always required. The evidence - photographs, GPS, times, signatures, what
 * was scanned, who submitted it - is never in the dialog, because the server
 * never offers it. Under the facts, 「改正记录」 lists every change: what it
 * was, what it became, who changed it, when and why.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PencilLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { FormFooterError } from "@/components/shared/form-shell";
import { FieldWrapper, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { useRecordArchived } from "@/components/shared/record-closure";
import { ShellPanel } from "@/components/shared/record-detail-shell";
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
import { Textarea } from "@/components/ui/textarea";
import { useUnitName } from "@/hooks/use-material-units";
import { ApiError } from "@/interfaces/api";
import type { ArchiveRecordKind } from "@/interfaces/contractor-ops";
import type {
  CorrectableKind,
  CorrectionField,
  CorrectionHistoryKind,
  CorrectionLine,
  CorrectionSource,
} from "@/interfaces/record-correction";
import { unchangedRefusal } from "@/lib/correction-refusal";
import { useDateFormat } from "@/lib/dates";
import { isLinePrice, isLineQuantity, lineAmount, lineName, linesTotal } from "@/lib/issue-money";
import { cn } from "@/lib/utils";
import {
  badNumber,
  changeDraft,
  isCorrecting,
  isShown,
  lockedValue,
  offeredOptions,
  CORRECTION_PERMISSION,
  correctionChanges,
  groupCorrections,
  initialDraft,
  missingRequired,
  NO_CHOICE,
  overPlaces,
} from "@/lib/record-correction";
import {
  correctRecord,
  getCorrectionForm,
  listRecordCorrections,
} from "@/services/record-corrections.service";

/** The one query key a record's correction history is cached under. */
export function recordCorrectionsKey(kind: CorrectionHistoryKind, recordId: string) {
  return ["record-corrections", kind, recordId] as const;
}

/** Whether this account may correct this kind of record. */
export function useCanCorrect(kind: CorrectableKind): boolean {
  const { can, user } = useAuth();
  // 「改正」 is the office's (ID77): the server refuses a phone, so the phone
  // is not offered it (Lucas 11-05, 图2).
  if (user?.is_field_staff) return false;
  return can(CORRECTION_PERMISSION[kind]);
}

/** A field's name in the reader's language; its code if none is catalogued. */
function useFieldLabel(kind?: string) {
  const t = useTranslations("recordCorrection.field");
  // A field some kind of record calls otherwise: a 日报告's `name` is its
  // 日报天气 line (JB428).
  const own = useTranslations("recordCorrection.fieldOfKind");
  return (name: string) => {
    const key = `${kind}.${name}`;
    if (kind && own.has(key)) return own(key as never);
    return t.has(name) ? t(name as never) : name;
  };
}

/**
 * A field as the window names it: an issue line's 单价 as
 * 「1. Diesel 单价（RM / Liter）」 (JB171), its 数量 as 「1. Diesel 领用数量
 * （Liter）」 - 「申请数量」 before the handover (JB182) - anything else by its name.
 */
function useCorrectionLabel() {
  const t = useTranslations("recordCorrection");
  const fieldLabel = useFieldLabel();
  const unitName = useUnitName();
  return (field: CorrectionField) => {
    if (!field.line) return fieldLabel(field.name);
    const words = { name: lineName(field.line), unit: unitName(field.line.unit) };
    if (!isLineQuantity(field)) return t("linePrice", words);
    return field.line.issued_quantity === null
      ? t("lineQuantityRequested", words)
      : t("lineQuantityIssued", words);
  };
}

/**
 * 数量 × 单价 = 金额 under an issue line's 单价, worked out as it is typed
 * (JB171) - from the 数量 typed above it when the window offers one (JB182).
 */
function LineAmountNote({
  line,
  typed,
  typedQuantity,
}: {
  line: CorrectionLine;
  typed: string;
  typedQuantity?: string;
}) {
  const t = useTranslations("recordCorrection");
  const unitName = useUnitName();
  const worked = lineAmount(line, typed, typedQuantity);
  if (!worked) return <p className="text-xs text-muted-foreground">{t("lineAmountEmpty")}</p>;
  return (
    <p className="tabular text-xs" data-line-amount={line.id}>
      {t("lineAmount", { quantity: `${worked.quantity} ${unitName(line.unit)}`, price: worked.price, amount: worked.amount })}
      {worked.requested && <span className="ml-1 text-muted-foreground">{t("lineAmountRequested")}</span>}
    </p>
  );
}

/**
 * 「总金额：RM …」 under the last material when an issue has more than one
 * (JB182 第 3 点), from the quantities and prices as typed; a material with no
 * 单价 is left out and said. Only with the 单价 fields - so never without
 * 金额查看.
 */
function LinesTotalNote({
  lines,
}: {
  lines: readonly { priced: boolean; amount: string | null }[];
}) {
  const t = useTranslations("recordCorrection");
  const total = linesTotal(lines);
  return (
    <p className="tabular text-sm font-medium" data-lines-total>
      {total.amount === null ? t("lineTotalNone") : t("lineTotal", { amount: total.amount })}
      {total.amount !== null && total.unpriced > 0 && (
        <span className="ml-1 text-xs font-normal text-muted-foreground">
          {t("lineTotalUnpriced", { count: total.unpriced })}
        </span>
      )}
    </p>
  );
}

const GOLD_TAG =
  "inline-flex shrink-0 items-center gap-1 rounded-md border border-gold/60 bg-gold/15 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-gold-fg";

/**
 * The gold 「已修改」 (J1-3, J1-4, J20): the same mark on every list a record
 * can be corrected in, at the front of its row, and for ever (Q1-5). Given
 * the record, a press opens its whole modification history.
 */
export function CorrectedTag({
  kind,
  recordId,
}: {
  kind?: CorrectionHistoryKind;
  recordId?: string;
} = {}) {
  const t = useTranslations("recordCorrection");
  const [open, setOpen] = useState(false);
  if (!kind || !recordId) {
    return (
      <span className={GOLD_TAG} data-corrected-tag>
        <PencilLine className="size-3" />
        {t("tag")}
      </span>
    );
  }
  return (
    <>
      <button
        type="button"
        className={cn(GOLD_TAG, "cursor-pointer hover:bg-gold/25")}
        data-corrected-tag
        aria-label={t("openHistory")}
        onClick={(event) => {
          // The row opens the record; the tag opens its history.
          event.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <PencilLine className="size-3" />
        {t("tag")}
      </button>
      {open && (
        <Dialog open onOpenChange={(next) => !next && setOpen(false)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" onClick={(event) => event.stopPropagation()}>
            <DialogHeader>
              <DialogTitle>{t("historyTitle")}</DialogTitle>
              <DialogDescription>{t("historyHelp")}</DialogDescription>
            </DialogHeader>
            <RecordCorrectionHistory kind={kind} recordId={recordId} />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

/** 「补填」 (JB316): grey, never gold - a blank filled in is no correction. */
const FILLED_TAG =
  "inline-flex shrink-0 items-center rounded-md border border-border bg-muted px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-muted-foreground";
/** 「更正」 on one row of the history (JB316). */
const ROW_CORRECTED_TAG =
  "inline-flex shrink-0 items-center rounded-md border border-gold/60 bg-gold/15 px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-gold-fg";

/** The gold frame round a corrected row (J1-3, Q1-2). */
export const CORRECTED_ROW_CLASS = "outline outline-2 -outline-offset-2 outline-gold/70";

/**
 * The kinds 【确认归档】 closes. 现场任务 and 门禁事件 are never archived; a
 * 整改 is, by its own 【确认归档】 since JB90.
 */
const ARCHIVED_AS: Partial<Record<CorrectableKind, ArchiveRecordKind>> = {
  HAZARD: "HAZARD",
  EQUIPMENT_MOVEMENT: "EQUIPMENT_MOVEMENT",
  MATERIAL_OUTGOING: "MATERIAL_OUTGOING",
  WASTE_OUTGOING: "WASTE_OUTGOING",
  PROGRESS: "PROGRESS",
  SUNDRY_CLAIM: "SUNDRY_CLAIM",
};

/**
 * 【改正】 for one record: shown only to whoever holds the module's 「管理」
 * permission. `onCorrected` refreshes the module's own detail and list.
 *
 * Archived records are corrected like any other (Lucas 10-30 evening:
 * 「全部事项归档后都可以修改……只是不能聊天而已」). Should the server's archive
 * lock come back (`archived` on the form), it reads 【补充】 and offers only
 * the blank fields, and is gone with nothing blank left.
 */
export function RecordCorrectionButton({
  kind,
  recordId,
  onCorrected,
}: {
  kind: CorrectableKind;
  recordId: string;
  onCorrected?: () => void;
}) {
  const t = useTranslations("recordCorrection");
  const allowed = useCanCorrect(kind);
  const archiveKind = ARCHIVED_AS[kind];
  const closed = useRecordArchived(
    archiveKind ?? "PROGRESS",
    allowed && archiveKind ? recordId : undefined,
  );
  // query-failure: decides only whether the button shows; the dialog says why.
  const fillable = useQuery({
    queryKey: ["record-correction-fillable", kind, recordId],
    queryFn: () => getCorrectionForm(kind, recordId, { silent: true }),
    enabled: allowed && closed,
  });
  // The server says whether the archive locks anything (Lucas 10-30 evening:
  // 「归档后的事项都可以修改，只是不能聊天而已」 - it does not, so an archived
  // record reads 【改正】 like any other).
  const archived = Boolean(fillable.data?.archived);
  const [open, setOpen] = useState(false);
  if (!allowed) return null;
  if (archived && (!fillable.data || fillable.data.blocked)) return null;
  // JB276: an archived 材料进场 / 材料退场 takes no change at all
  // (`archived_final`) - no 【改正】 beside 「任何人都不能再修改」 (QA1 walk).
  if (fillable.data?.blocked?.reason === "archived_final") return null;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-record-correct={kind}
        onClick={() => setOpen(true)}
      >
        <PencilLine />
        {archived ? t("fillButton") : t("button")}
      </Button>
      {open && (
        <RecordCorrectionDialog
          kind={kind}
          recordId={recordId}
          onClose={() => setOpen(false)}
          onCorrected={() => {
            void fillable.refetch();
            onCorrected?.();
          }}
        />
      )}
    </>
  );
}

function CorrectionInput({
  field,
  value,
  onChange,
  options: offered,
  locked = false,
}: {
  field: CorrectionField;
  value: string;
  onChange: (value: string) => void;
  /** What a choice offers now (a specification only under its material). */
  options?: CorrectionField["options"];
  /** The unit a chosen specification brings (ID46), or a field the archive
   * keeps (Lucas 10-30): shown, not changed. */
  locked?: boolean;
}) {
  const t = useTranslations("recordCorrection");
  if (field.type === "textarea") {
    return (
      <Textarea
        rows={2}
        value={value}
        disabled={locked}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.type === "choice") {
    const options = offered ?? field.options ?? [];
    return (
      <Select
        disabled={locked}
        value={value || (field.required ? "" : NO_CHOICE)}
        onValueChange={(next) => onChange(next === NO_CHOICE ? "" : next)}
      >
        <SelectTrigger className="w-full">
          <SelectValue placeholder={t("choose")} />
        </SelectTrigger>
        <SelectContent>
          {!field.required && <SelectItem value={NO_CHOICE}>{t("none")}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  if (field.type === "decimal") {
    return (
      <Input
        type="number"
        inputMode="decimal"
        min="0"
        step={field.places !== undefined ? 1 / 10 ** field.places : "any"}
        value={value}
        disabled={locked}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.type === "datetime") {
    return (
      <Input
        type="datetime-local"
        value={value}
        disabled={locked}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <Input
      value={value}
      maxLength={field.max_length ?? undefined}
      disabled={locked}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** The dialog: the module's fields, filled with what the record holds, and a reason. */
export function RecordCorrectionDialog({
  kind,
  recordId,
  onClose,
  onCorrected,
  only,
  title,
}: {
  kind: CorrectableKind;
  recordId: string;
  onClose: () => void;
  onCorrected?: () => void;
  /**
   * Only these fields, for a one-field action beside a button - 「补供应商」
   * beside a return's 确认 (JB169). The rest of the record is left as it is.
   */
  only?: readonly string[];
  /** The dialog's heading in place of 「改正记录内容」 (「补供应商」). */
  title?: string;
}) {
  const t = useTranslations("recordCorrection");
  const labelOf = useCorrectionLabel();
  const queryClient = useQueryClient();
  const form = useQuery({
    queryKey: ["record-correction-form", kind, recordId],
    queryFn: () => getCorrectionForm(kind, recordId),
    // Always what the record holds now, never a value from an earlier open.
    staleTime: 0,
    gcTime: 0,
  });
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [reason, setReason] = useState("");
  const fields = (form.data?.fields ?? []).filter(
    (field) => !only || only.includes(field.name),
  );
  // The draft starts from the record once its form has arrived.
  const values = draft ?? initialDraft(fields);
  const { changes, expected } = correctionChanges(fields, values);
  const unchanged = Object.keys(changes).length === 0;
  const missing = missingRequired(fields, values);
  const number = badNumber(fields, values);
  const places = overPlaces(fields, values);
  // An issue line's 单价 changes (JB171): money, so the PIN is asked on 保存.
  const pricing = fields.some((field) => isLinePrice(field) && field.name in changes);
  // An issue line's 数量 as typed (JB182), for its 金额 and the 总金额;
  // undefined when the window does not offer it (「填写单价」 on one line).
  const typedQuantity = (line: CorrectionLine) => {
    const quantity = fields.find((field) => isLineQuantity(field) && field.line?.id === line.id);
    return quantity ? (values[quantity.name] ?? "") : undefined;
  };
  const priceFields = fields.filter(isLinePrice);
  const lineAmounts = priceFields.map((field) => {
    const typed = values[field.name] ?? "";
    return {
      priced: typed.trim() !== "",
      amount: field.line ? (lineAmount(field.line, typed, typedQuantity(field.line))?.amount ?? null) : null,
    };
  });
  // An archived return (JB169, 客户 11-11: 「已归档的退货记录如需更正，必须通过
  // 六位数密码验证，同时保留完整修改历史」): every change is a correction - a
  // reason, the PIN (the server asks for it), and a line in 修改记录.
  const signedAlways = Boolean(form.data?.every_change_signed);
  // Filling a blank is no correction and asks no reason (Lucas 10-30:
  // 「后台需要补进去的东西都不算改正」); changing what was there does.
  const correcting = isCorrecting(fields, changes, signedAlways);
  const archived = Boolean(form.data?.archived);

  const save = useMutation({
    mutationFn: () => correctRecord(kind, recordId, changes, expected, reason.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: recordCorrectionsKey(kind, recordId) });
      onCorrected?.();
      onClose();
    },
    onError: (error) => {
      // Somebody else corrected it meanwhile: start again from what it holds now.
      if (error instanceof ApiError && error.code === "correction_stale") {
        setDraft(null);
        void form.refetch();
      }
    },
  });
  const failure = save.error instanceof ApiError ? save.error : null;

  const disabledReason = unchanged
    ? t("unchanged")
    : missing
      ? t("missing", { field: labelOf(missing) })
      : number
        ? t("badNumber", { field: labelOf(number) })
        : places
          ? t("tooManyPlaces", { field: labelOf(places), places: places.places ?? 0 })
          : undefined;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title ?? (archived ? t("fillTitle") : t("title"))}</DialogTitle>
          <DialogDescription>
            {form.data?.reference ? `${form.data.reference} · ` : ""}
            {archived ? t("archivedHint") : t("hint")}
          </DialogDescription>
        </DialogHeader>
        {form.isLoading ? (
          <div className="grid min-h-24 place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : form.isError ? (
          <QueryFailedNote query={form} what={t("what")} />
        ) : form.data?.blocked ? (
          <p
            role="alert"
            data-record-correction-blocked={form.data.blocked.reason}
            className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm"
          >
            {t.has(`blocked.${form.data.blocked.reason}`)
              ? t(`blocked.${form.data.blocked.reason}` as never)
              : form.data.blocked.message}
          </p>
        ) : (
          <div className="grid gap-3" data-record-correction-form={kind}>
            {fields
              .filter((field) => isShown(fields, field, values))
              .map((field) => {
                const follows = lockedValue(fields, field, values) !== null;
                const locked = follows || Boolean(field.locked);
                return (
                  <FieldWrapper
                    key={field.name}
                    label={labelOf(field)}
                    required={field.required && !field.line && !field.locked}
                    hint={[
                      field.locked
                        ? t("archivedField")
                        : field.display
                          ? t("was", { value: field.display })
                          : t("wasEmpty"),
                      follows ? t("followsSpec") : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    error={failure?.fieldError(field.name) ?? undefined}
                  >
                    <CorrectionInput
                      field={field}
                      value={values[field.name] ?? ""}
                      options={field.depends_on ? offeredOptions(field, values) : undefined}
                      locked={locked}
                      onChange={(next) => setDraft(changeDraft(fields, values, field.name, next))}
                    />
                    {field.line && isLinePrice(field) && (
                      <LineAmountNote
                        line={field.line}
                        typed={values[field.name] ?? ""}
                        typedQuantity={typedQuantity(field.line)}
                      />
                    )}
                  </FieldWrapper>
                );
              })}
            {priceFields.length > 1 && <LinesTotalNote lines={lineAmounts} />}
            {(correcting || signedAlways) && (
              <FieldWrapper
                label={t("reason")}
                required
                error={failure?.fieldError("reason") ?? undefined}
              >
                <Textarea
                  rows={2}
                  value={reason}
                  placeholder={t("reasonPlaceholder")}
                  onChange={(event) => setReason(event.target.value)}
                />
              </FieldWrapper>
            )}
            <p className="text-xs text-muted-foreground">
              {signedAlways
                ? t("signedNote")
                : correcting || unchanged
                  ? t("evidenceNote")
                  : t("fillNote")}
            </p>
            {pricing && <p className="text-xs font-medium">{t("priceNeedsPin")}</p>}
            {/* Why 保存改正 will not press, written out: a tooltip on a grey
                button is never seen (客户 11-11, 图4: a return with no 规格
                chosen would not save and nothing said why). */}
            {!unchanged && disabledReason && (
              <p role="status" data-record-correction-why className="text-sm font-medium text-destructive">
                {disabledReason}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
            {t("cancel")}
          </Button>
          {form.data && !form.data.blocked && (
            <Button
              type="button"
              requires={correcting ? [[reason.trim(), t("reason")]] : []}
              disabledReason={disabledReason}
              disabled={save.isPending || Boolean(disabledReason)}
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Loader2 className="animate-spin" /> : <PencilLine />}
              {correcting || signedAlways ? t("save") : t("fillSave")}
            </Button>
          )}
          {/* The server found nothing changed (JB170): said here, beside the
              button, not as 「请检查标红的字段」 with nothing red. */}
          <FormFooterError message={unchangedRefusal(save.error)} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SOURCE_KEY: Record<CorrectionSource, string> = {
  CORRECTION: "source.CORRECTION",
  MODULE: "source.CORRECTION",
  RETURN_NOTE: "source.RETURN_NOTE",
  EDIT: "source.EDIT",
};

/**
 * 「改正记录」: every change to this record, newest first - field, what it
 * was → what it became, who, when, why. Nothing when it was never corrected.
 */
export function RecordCorrectionHistory({
  kind,
  recordId,
}: {
  kind: CorrectionHistoryKind;
  recordId: string;
}) {
  const t = useTranslations("recordCorrection");
  const fieldLabel = useFieldLabel(kind);
  const df = useDateFormat();
  const history = useQuery({
    queryKey: recordCorrectionsKey(kind, recordId),
    queryFn: () => listRecordCorrections(kind, recordId),
  });
  if (history.isError) {
    return (
      <ShellPanel title={t("historyTitle")}>
        <QueryFailedNote query={history} what={t("historyWhat")} />
      </ShellPanel>
    );
  }
  const rows = history.data?.corrections ?? [];
  if (rows.length === 0) return null;
  // JB316 (客户 11-30 事项 6): 「金色标记仅用于更正原有资料」 - a history of
  // blanks filled in only (补填) wears a plain tag, not the gold one.
  const gold = history.data?.was_corrected ?? rows.some((row) => !row.filled);
  return (
    <ShellPanel
      title={t("historyTitle")}
      aside={
        gold ? (
          <CorrectedTag />
        ) : (
          <span className={FILLED_TAG} data-filled-tag>
            {t("filledTag")}
          </span>
        )
      }
    >
      <ol className="space-y-2" data-record-corrections={kind}>
        {groupCorrections(rows).map((group) => {
          const first = group[0];
          return (
            <li key={first.batch} className="rounded-lg border p-3 text-sm">
              <ul className="space-y-0.5">
                {group.map((row) => (
                  <li key={row.id} className="break-words" data-correction-row={row.filled ? "filled" : "corrected"}>
                    {/* 补填 (grey) or 更正 (gold) - JB316. */}
                    <span className={cn("mr-1.5 align-middle", row.filled ? FILLED_TAG : ROW_CORRECTED_TAG)}>
                      {row.filled ? t("rowFilled") : t("rowCorrected")}
                    </span>
                    <span className="font-medium">
                      {fieldLabel(row.field)}
                      {row.item_label ? ` ${row.item_label}` : ""}
                    </span>
                    {": "}
                    <span className="text-muted-foreground line-through decoration-muted-foreground/60">
                      {row.value_from || t("empty")}
                    </span>
                    {" → "}
                    <span className="font-medium">{row.value_to || t("empty")}</span>
                  </li>
                ))}
              </ul>
              {first.reason && (
                <p className="mt-1 whitespace-pre-wrap">{t("reasonLine", { reason: first.reason })}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {t(SOURCE_KEY[first.source] as never)} ·{" "}
                {first.corrected_by_name || t("someone")} · {df.dateTime(first.created_at)}
              </p>
            </li>
          );
        })}
      </ol>
    </ShellPanel>
  );
}

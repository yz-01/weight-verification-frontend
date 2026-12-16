"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileCheck2, Info, Loader2, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { useFinishForm } from "@/components/shared/dialog-navigation";
import { Button } from "@/components/ui/button";
import {
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/shared/form-fields";
import { FormSection, FormShell } from "@/components/shared/form-shell";
import { FieldWrapper, LoadFailed, QueryFailedNote } from "@/components/shared/page-primitives";
import { TraceLink } from "@/components/shared/trace-link";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/interfaces/api";
import type { Settlement, SettlementLorry } from "@/interfaces/recycler";
import { lorryLabel } from "@/lib/lorry-label";
import {
  getIncoming,
  getSettlementQuote,
  issueSettlement,
} from "@/services/recycler.service";

/**
 * Turning a finished weighing into an amount owed.
 *
 * The working is on screen before anything is committed: net weight from the
 * bridge, less the deductions both sides agreed, times the price per tonne.
 * This is the number the two companies will argue about afterwards, so showing
 * only the total would be inviting exactly that argument.
 *
 * The load list is the yard's own order book narrowed to what has actually
 * been weighed. Offering everything and refusing on submit teaches people to
 * guess.
 *
 * Written from plain state rather than TanStack Form: there are two inputs and
 * the interesting behaviour is the quote that re-reads as the price is typed.
 */
export function CreateSettlement() {
  const t = useTranslations();
  const finish = useFinishForm();
  const queryClient = useQueryClient();

  // JB409 (客户 12-12b 事项 7 「无需重复填写资料」): opened from a 地磅单 or an
  // order (`?dispatch=<id>`), the load is already chosen.
  const presetDispatch = useSearchParams().get("dispatch") ?? "";
  const [dispatch, setDispatch] = useState(presetDispatch);
  const [unitPrice, setUnitPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const loads = useQuery({
    queryKey: ["incoming", "weighed"],
    queryFn: () => getIncoming({ page_size: 100, state: "WEIGHED" }),
  });

  // The endpoint writes nothing, and both sides are entitled to see the figure
  // before anyone commits to it.
  const quoteQuery = useQuery({
    queryKey: ["settlements", "quote", dispatch, unitPrice],
    queryFn: () => getSettlementQuote(dispatch, unitPrice || undefined),
    enabled: Boolean(dispatch),
  });

  // The one just issued (JB207W, walk 11-17). The walk saw this page stay on
  // the form after 【开单】 instead of opening the settlement, which invites
  // issuing it again. Until the page moves on it says so, with a link, and
  // the form is cleared - the issued load is no longer in the picker.
  const [issued, setIssued] = useState<Pick<Settlement, "id" | "settlement_no"> | null>(null);

  const issue = useMutation({
    mutationFn: () =>
      issueSettlement({ dispatch, unit_price: unitPrice, notes: notes.trim() }),
    onSuccess: (settlement) => {
      setIssued({ id: settlement.id, settlement_no: settlement.settlement_no });
      setDispatch("");
      setUnitPrice("");
      setNotes("");
      void queryClient.invalidateQueries({ queryKey: ["settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["incoming"] });
      finish(`/settlements/${settlement.id}`);
    },
  });

  const quote = quoteQuery.data;
  const openDeductions = quote?.open_deductions ?? 0;
  const hasWeighing = quote?.net_weight_kg !== null;
  // JB432 (客户 12-17 事项 9 「每辆车独立生成地磅单及账单，关联原有订单编号即可」):
  // an order with several lorries is settled one lorry at a time, below.
  const lorries = (dispatch && quote?.lorries) || null;

  const submit = () => {
    setFormError(null);
    if (!dispatch) {
      setFormError(t("settlements.issue.pickLoad"));
      return;
    }
    if (!(Number(unitPrice) > 0)) {
      setFormError(t("validation.required"));
      return;
    }
    issue.mutate(undefined, {
      onError: (error) => {
        if (error instanceof ApiError) {
          const message = error.errors.unit_price ?? error.message;
          setFormError(message);
          toast.error(message);
        }
      },
    });
  };

  return (
    <FormShell
      backHref="/settlements"
      backLabel={t("settlements.title")}
      title={t("settlements.new")}
      isSubmitting={issue.isPending}
      submitLabel={t("settlements.issue.confirm")}
      submitIcon={FileCheck2}
      onSubmit={lorries ? () => undefined : submit}
      hideSubmit={Boolean(lorries)}
    >
      <FormSection title={t("settlements.section.load")}>
        {issued && (
          <div
            role="status"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-success/25 bg-success/8 px-3 py-2 text-sm md:col-span-2"
          >
            <CheckCircle2 className="size-4 shrink-0 text-success" />
            <span className="font-medium">
              {t("settlements.issue.done", { no: issued.settlement_no })}
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={`/settlements/${issued.id}`}>
                {t("settlements.issue.open")}
              </Link>
            </Button>
          </div>
        )}
        <div className="space-y-1">
          <SelectField
            field={{
              name: "dispatch",
              state: { value: dispatch, meta: { errors: [] } },
              handleChange: setDispatch,
              handleBlur: () => undefined,
            }}
            label={t("settlements.field.dispatchNo")}
            required
            hint={t("settlements.issue.loadHint")}
            options={(loads.data?.results ?? []).map((load) => ({
              value: load.id,
              label: `${load.dispatch_no} — ${load.project_name}`,
            }))}
          />
          <QueryFailedNote query={loads} what={t("settlements.what.weighedLoads")} />
        </div>

        {!lorries && (
          <>
            <TextField
              field={{
                name: "unit_price",
                state: { value: unitPrice, meta: { errors: [] } },
                handleChange: setUnitPrice,
                handleBlur: () => undefined,
              }}
              label={t("settlements.field.unitPrice")}
              type="number"
              required
              placeholder="150.00"
            />

            <TextAreaField
              field={{
                name: "notes",
                state: { value: notes, meta: { errors: [] } },
                handleChange: setNotes,
                handleBlur: () => undefined,
              }}
              label={t("settlements.field.notes")}
              optional
              className="md:col-span-2"
            />
          </>
        )}
      </FormSection>

      {lorries ? (
        <FormSection title={t("jb432.settlement.lorriesTitle")}>
          <p className="text-sm text-muted-foreground md:col-span-2">
            {t("jb432.settlement.lorriesHint", { count: lorries.length })}
          </p>
          <div className="space-y-3 md:col-span-2" data-lorry-settlements="">
            {lorries.map((lorry) => (
              <LorrySettlement key={lorry.task ?? lorry.session_id ?? ""} dispatch={dispatch} lorry={lorry} />
            ))}
          </div>
          {lorries.every((lorry) => lorry.settlement) && (
            <p className="text-sm font-medium text-success md:col-span-2">
              {t("jb432.settlement.allIssued")}
            </p>
          )}
        </FormSection>
      ) : (
        <FormSection title={t("settlements.quote.title")}>
          {!dispatch ? (
            <p className="flex items-start gap-2 text-sm text-muted-foreground md:col-span-2">
              <Info className="mt-0.5 size-4 shrink-0" />
              {t("settlements.issue.pickLoad")}
            </p>
          ) : quoteQuery.isError ? (
            <LoadFailed
              className="md:col-span-2"
              what={t("settlements.what.quote")}
              onRetry={() => quoteQuery.refetch()}
            />
          ) : (
            <div className="space-y-1 rounded-lg border bg-muted/30 p-3 sm:p-4 md:col-span-2">
              <WorkingRow
                label={t("settlements.field.netWeight")}
                value={quote?.net_weight_kg}
                hint={quote?.session_no ?? undefined}
              />
              <WorkingRow
                label={t("settlements.field.deductionWeight")}
                value={
                  quote?.deduction_weight_kg
                    ? `−${quote.deduction_weight_kg}`
                    : undefined
                }
              />
              <div className="border-t pt-2">
                <WorkingRow
                  label={t("settlements.field.settledWeight")}
                  value={quote?.settled_weight_kg}
                  strong
                />
              </div>
              <div className="border-t pt-2">
                <WorkingRow
                  label={t("settlements.field.totalAmount")}
                  value={quote?.total_amount}
                  strong
                />
              </div>
            </div>
          )}

          {/*
            An unanswered claim means the producer has been asked to agree to
            something and has not. Settling over the top of it would make the
            approval step decorative — the server refuses, and so does the button.
          */}
          {dispatch && openDeductions > 0 && (
            <Warning
              text={t("settlements.issue.blockedByDeductions", {
                count: openDeductions,
              })}
            />
          )}

          {dispatch && !hasWeighing && (
            <Warning text={t("settlements.issue.blockedByWeighing")} />
          )}

          <p className="text-xs text-muted-foreground md:col-span-2">
            {t("settlements.issue.description")}
          </p>

          {formError && (
            <p className="text-sm font-medium text-destructive md:col-span-2">
              {formError}
            </p>
          )}
        </FormSection>
      )}
    </FormShell>
  );
}

/**
 * One lorry of the order (JB432): its ticket's weights, its own unit price and
 * its own 【开结算单】. It waits only for its own two weighings.
 */
export function LorrySettlement({ dispatch, lorry }: { dispatch: string; lorry: SettlementLorry }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [unitPrice, setUnitPrice] = useState("");
  const weighed = lorry.net_weight_kg !== null;
  const open = weighed && !lorry.settlement;
  const quote = useQuery({
    queryKey: ["settlements", "quote", dispatch, lorry.task ?? "", unitPrice],
    queryFn: () => getSettlementQuote(dispatch, unitPrice || undefined, lorry.task ?? undefined),
    // The weights are on the row already; this is the amount for the price typed.
    enabled: open && Boolean(lorry.task) && Number(unitPrice) > 0,
  });
  const issue = useMutation({
    mutationFn: () => issueSettlement({ dispatch, ...(lorry.task ? { task: lorry.task } : {}), unit_price: unitPrice }),
    onSuccess: () => {
      // Stays on the page: the order's other lorries are settled here too.
      void queryClient.invalidateQueries({ queryKey: ["settlements"] });
      void queryClient.invalidateQueries({ queryKey: ["incoming"] });
      void queryClient.invalidateQueries({ queryKey: ["dispatches"] });
      void queryClient.invalidateQueries({ queryKey: ["weigh-sessions"] });
    },
  });
  const openDeductions = quote.data?.open_deductions ?? lorry.open_deductions ?? 0;
  // get_quote answers plain numbers: written the way the other pages write them.
  const format = useFormatter();
  const kg = (value: string | number | null | undefined) =>
    value === null || value === undefined ? null : `${format.number(Number(value), { maximumFractionDigits: 3 })} kg`;
  const rm = (value: string | number | null | undefined) =>
    value === null || value === undefined
      ? null
      : `RM ${format.number(Number(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-2 rounded-lg border p-3 sm:p-4" data-lorry={lorry.trip_no ?? ""}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-foreground">
        {lorry.trip_no ? lorryLabel(t, lorry) : lorry.vehicle_plate}
        {lorry.driver_name ? (
          <span className="text-sm font-normal text-muted-foreground">{lorry.driver_name}</span>
        ) : null}
      </p>
      {!weighed ? (
        <p className="text-sm text-muted-foreground">{t("jb432.settlement.notWeighed")}</p>
      ) : (
        <div>
          <WorkingRow label={t("settlements.field.netWeight")} value={kg(lorry.net_weight_kg)} hint={lorry.session_no ?? undefined} />
          <WorkingRow
            label={t("settlements.field.deductionWeight")}
            value={Number(lorry.deduction_weight_kg) > 0 ? `−${kg(lorry.deduction_weight_kg)}` : kg(0)}
          />
          <WorkingRow label={t("settlements.field.settledWeight")} value={kg(lorry.settled_weight_kg)} strong />
        </div>
      )}
      {lorry.settlement ? (
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-4 shrink-0" />
          {t("settlements.issue.done", { no: lorry.settlement.settlement_no })}
          {lorry.settlement.total_amount ? <span className="tabular">{rm(lorry.settlement.total_amount)}</span> : null}
          <TraceLink href={`/settlements/${lorry.settlement.id}`}>{t("settlements.issue.open")}</TraceLink>
        </p>
      ) : open ? (
        <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-end">
          <FieldWrapper label={t("settlements.field.unitPrice")} required>
            <Input
              type="number"
              min="0"
              inputMode="decimal"
              value={unitPrice}
              placeholder="150.00"
              onChange={(event) => setUnitPrice(event.target.value)}
              onKeyDown={(event) => {
                // Enter here must not submit the page's form.
                if (event.key === "Enter") event.preventDefault();
              }}
            />
          </FieldWrapper>
          <div className="min-w-0 flex-1">
            <WorkingRow label={t("settlements.field.totalAmount")} value={rm(quote.data?.total_amount)} strong />
          </div>
          <Button
            type="button"
            requires={[[Number(unitPrice) > 0, t("settlements.field.unitPrice")]]}
            disabled={issue.isPending || openDeductions > 0}
            disabledReason={
              openDeductions > 0
                ? t("settlements.issue.blockedByDeductions", { count: openDeductions })
                : undefined
            }
            onClick={() => issue.mutate()}
          >
            {issue.isPending ? <Loader2 className="animate-spin" /> : <FileCheck2 />}
            {t("settlements.new")}
          </Button>
        </div>
      ) : null}
      {open && openDeductions > 0 && (
        <Warning text={t("settlements.issue.blockedByDeductions", { count: openDeductions })} />
      )}
      <QueryFailedNote query={quote} what={t("settlements.what.quote")} />
      {issue.error instanceof ApiError && (
        <p className="text-sm font-medium text-destructive">
          {issue.error.errors.unit_price ?? issue.error.message}
        </p>
      )}
    </div>
  );
}

function Warning({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-tone-amber/40 bg-tone-amber/10 px-3 py-2 text-sm font-medium text-tone-amber-fg md:col-span-2">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      {text}
    </p>
  );
}

function WorkingRow({
  label,
  value,
  hint,
  strong,
}: {
  label: string;
  value?: string | null;
  hint?: string;
  strong?: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="flex items-baseline justify-between gap-4 py-1">
      <span className="text-sm text-muted-foreground">
        {label}
        {hint && <span className="tabular ml-2 text-xs">{hint}</span>}
      </span>
      <span
        className={
          strong
            ? "tabular text-base font-semibold text-foreground"
            : "tabular text-sm text-foreground"
        }
      >
        {value ?? t("common.emptyValue")}
      </span>
    </div>
  );
}

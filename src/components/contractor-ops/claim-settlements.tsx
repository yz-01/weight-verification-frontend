"use client";

/**
 * Multi Engine › Progress Claim 核对与结算 (JB298, 客户 11-28d 事项 1).
 *
 * 「开发团队需要完善应该在 Multi Engine → Progress Claim 页面完善核对与结算流程，
 * 而不是在报表中心操作。参考现有设备租赁月结单的设计：待核对 / 已核对 / 已结算 /
 * 全部 Claim。资料包审批完成并归档后，进入待核对，核对金额及上传凭证后再进行结算。」
 *
 * The four tabs over the Progress Claim list (`ClaimSettleTabs`), the list of
 * the first three (`ClaimSettleTable`: 资料包｜分包商｜申请日期｜审核归档｜批准金额｜
 * 核对金额｜核对编号｜结算编号｜结算状态), and the 结算状态 cell 全部 Claim adds to
 * today's list (`ClaimSettleCell`). 【核对与结算】 is the shared button of the
 * equipment rental statements (`ReconcileSettleButton`, kind `CLAIM`); a
 * number opens its 核对 / 结算 window.
 *
 * JB315 (客户 11-30 事项 5): the same over the Sundry Claim list (`kind
 * "SUNDRY"`): 收款对象 is the 报销人; a package whose 杂费报销 were paid in 杂费报销
 * itself is 「已结算（在杂费报销付款）」 with those payments listed
 * (`SundryPaidBlock`); a package holding a 杂费报销 another package keeps shows a
 * red 「异常」 (`SundryAnomalyTag`, `SundryAnomalyBanner`).
 *
 * JB317 (客户 11-30 事项 7): a Progress Claim is paid to its 分包商 or its
 * 收款对象（Payee）; one with neither says why it is 不需要结算, and an archived
 * one takes its 收款对象 afterwards (`FillPayeeButton`, PIN-signed).
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertTriangle, ExternalLink, Inbox, UserPen } from "lucide-react";
import { useState } from "react";

import { ReturnCheckWindow, SettlementWindow } from "@/components/contractor-ops/return-checks";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import { EmptyState, FieldWrapper, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import type {
  ClaimSettleState,
  EvidencePackageRow,
  SundryAnomaly,
  SundryPaidRow,
} from "@/interfaces/contractor-ops";
import { useDateFormat } from "@/lib/dates";
import { setClaimPayee } from "@/services/return-check.service";

/** 「待核对｜已核对｜已结算｜全部 Claim」, kept in the address as `?settle=…`. */
export type ClaimSettleTab = "pending" | "checked" | "settled" | "all";

/** Which 核对与结算 a list is: Progress Claim (JB298) or Sundry Claim (JB315). */
export type SettleKind = "CLAIM" | "SUNDRY";

export const CLAIM_SETTLE_TABS: readonly ClaimSettleTab[] = ["pending", "checked", "settled", "all"];

/** Today's list (全部 Claim) unless the address names another tab. */
export function claimSettleTabOf(value: string | null): ClaimSettleTab {
  return value === "pending" || value === "checked" || value === "settled" ? value : "all";
}

export const CLAIM_TAB_STATE: Record<Exclude<ClaimSettleTab, "all">, "PENDING" | "CHECKED" | "SETTLED"> = {
  pending: "PENDING",
  checked: "CHECKED",
  settled: "SETTLED",
};

/** Who does 核对 / 结算: the people who review and archive the claims. */
export const CLAIM_SETTLE_PERMISSION = "package.manage";

/** The words of a kind: JB298's for Progress Claim, JB315's for Sundry Claim. */
const WORDS: Record<SettleKind, "jb298" | "jb315"> = { CLAIM: "jb298", SUNDRY: "jb315" };

const STATE_TONE: Record<ClaimSettleState, "warning" | "info" | "positive" | "neutral" | "danger"> = {
  PENDING: "warning",
  CHECKED: "info",
  SETTLED: "positive",
  PAID_IN_SUNDRY: "positive",
  // 「异常」: another package keeps one of its 杂费报销 - never 待核对.
  ANOMALY: "danger",
  WAITING: "neutral",
  NOT_NEEDED: "neutral",
};

export function ClaimSettleTabs({
  tab,
  onChange,
  kind = "CLAIM",
}: {
  tab: ClaimSettleTab;
  onChange: (next: ClaimSettleTab) => void;
  kind?: SettleKind;
}) {
  const t = useTranslations(WORDS[kind]);
  return (
    <div className="flex flex-col gap-1">
      <div
        role="tablist"
        aria-label={t("tabsLabel")}
        className="inline-flex flex-wrap self-start rounded-lg border bg-muted/40 p-1"
        data-testid="claim-settle-tabs"
      >
        {CLAIM_SETTLE_TABS.map((each) => (
          <Button
            key={each}
            role="tab"
            aria-selected={tab === each}
            variant={tab === each ? "default" : "ghost"}
            className="h-10 px-5 text-base"
            data-slot={`claim-tab-${each}`}
            onClick={() => onChange(each)}
          >
            {t(`tab.${each}`)}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t(`tabHelp.${tab}`)}</p>
    </div>
  );
}

/** The kind of a row: a Sundry Claim package's words are JB315's. */
function kindOf(row: EvidencePackageRow): SettleKind {
  return row.package_type === "SUNDRY_CLAIM" ? "SUNDRY" : "CLAIM";
}

/** 结算状态 and its numbers - the cell 全部 Claim adds (P2). */
export function ClaimSettleCell({
  row,
  onOpenCheck,
  onOpenSettlement,
}: {
  row: EvidencePackageRow;
  onOpenCheck: (id: string) => void;
  onOpenSettlement: (id: string) => void;
}) {
  const t = useTranslations(WORDS[kindOf(row)]);
  const t317 = useTranslations("jb317");
  const info = row.claim_settlement;
  if (!info) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusBadge label={t(`state.${info.state}`)} tone={STATE_TONE[info.state]} />
      {/* JB317: 「不需要结算」 says why - and how to make it payable. */}
      {info.state === "NOT_NEEDED" && info.not_needed_reason ? (
        <span className="max-w-60 text-xs text-muted-foreground" data-slot="claim-not-needed-reason">
          {t317(`notNeeded.${info.not_needed_reason}`)}
        </span>
      ) : null}
      {info.can_fill_payee ? <FillPayeeButton row={row} /> : null}
      {info.check_no && info.check_id ? (
        <button
          type="button"
          className="text-xs text-primary underline-offset-2 hover:underline"
          onClick={() => onOpenCheck(info.check_id as string)}
        >
          {info.check_no}
        </button>
      ) : null}
      {info.settlement_no && info.settlement_id ? (
        <button
          type="button"
          className="text-xs text-primary underline-offset-2 hover:underline"
          onClick={() => onOpenSettlement(info.settlement_id as string)}
        >
          {info.settlement_no}
        </button>
      ) : null}
    </div>
  );
}

/**
 * JB317 【填写收款对象】 on an archived Progress Claim with no 分包商 and no
 * 收款对象: the 收款对象 and the six-digit PIN (the API client asks for it);
 * nothing else of the package changes, and it moves to 待核对.
 */
export function FillPayeeButton({ row }: { row: EvidencePackageRow }) {
  const t = useTranslations("jb317");
  const t298 = useTranslations("jb298");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const info = row.claim_settlement;
  // Audit B8: the payee is filled or corrected (none with a 分包商), and a
  // missing 批准金额 filled once - in the one window.
  const payeeEditable = info?.payee_editable ?? true;
  const amountMissing = Boolean(info?.amount_missing);
  const current = info?.payee ?? row.claim_info?.payee ?? "";
  const [open, setOpen] = useState(false);
  const [payee, setPayee] = useState(current);
  const [amount, setAmount] = useState("");
  const label = !payeeEditable ? t("fillAmount") : current ? t("correct") : t("fill");
  const changed = (payeeEditable && payee.trim() && payee.trim() !== current) || (amountMissing && amount.trim());
  const save = useMutation({
    mutationFn: () => setClaimPayee(row.id, payeeEditable ? payee : "", amountMissing ? amount : ""),
    onSuccess: () => {
      setOpen(false);
      setAmount("");
      for (const key of [["evidence-packages"], ["contractor-reports"], ["site-cost-overview"]]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
  return (
    <>
      <Button size="sm" variant="outline" data-slot="claim-fill-payee" onClick={() => setOpen(true)}>
        <UserPen className="size-4" />
        {label}
      </Button>
      {open ? (
        <Dialog open onOpenChange={(next) => !next && setOpen(false)}>
          <DialogContent data-slot="claim-fill-payee-dialog" className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("fillTitle", { reference: row.package_no ?? row.name })}</DialogTitle>
              <DialogDescription>{t("fillHelp")}</DialogDescription>
            </DialogHeader>
            {payeeEditable ? (
              <FieldWrapper label={t("payee")} required hint={t("fillPayeeHint")}>
                <Input
                  value={payee}
                  maxLength={120}
                  placeholder={t("payeePlaceholder")}
                  onChange={(event) => setPayee(event.target.value)}
                  data-slot="claim-fill-payee-input"
                />
              </FieldWrapper>
            ) : (
              <p className="text-sm text-muted-foreground">{t("payeeLocked")}</p>
            )}
            {amountMissing ? (
              <FieldWrapper label={t("approvedAmount")} hint={t("approvedAmountHint")}>
                <Input
                  inputMode="decimal"
                  value={amount}
                  className="w-48 tabular"
                  placeholder={t298("col.approved")}
                  onChange={(event) => setAmount(event.target.value)}
                  data-slot="claim-fill-amount-input"
                />
              </FieldWrapper>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                {common("cancel")}
              </Button>
              <Button
                requires={[
                  [!payeeEditable || payee.trim(), t("payee")],
                  [changed, label],
                ]}
                disabled={save.isPending}
                disabledReason={common("saving")}
                onClick={() => save.mutate()}
              >
                {t("fillSave")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}

/** The windows a 核对 / 结算 number opens, shared by both lists. */
export function useClaimWindows(kind: SettleKind = "CLAIM") {
  const [check, setCheck] = useState<string | null>(null);
  const [settlement, setSettlement] = useState<string | null>(null);
  const windows = (
    <>
      {check ? <ReturnCheckWindow id={check} kind={kind} onClose={() => setCheck(null)} /> : null}
      {settlement ? <SettlementWindow id={settlement} kind={kind} onClose={() => setSettlement(null)} /> : null}
    </>
  );
  return { openCheck: setCheck, openSettlement: setSettlement, windows };
}

/**
 * JB315 第 3 点: the red 「异常」 on the outside list - hover (or focus) says which
 * 杂费报销 and which package.
 */
export function SundryAnomalyTag({ anomaly }: { anomaly: SundryAnomaly | null | undefined }) {
  const t = useTranslations("jb315");
  if (!anomaly) return null;
  // Audit B11: an archived package is kept as the record - nothing to do there.
  const why = t(anomaly.archived ? "anomalyArchived" : "anomalyDuplicate", {
    records: anomaly.records,
    packages: anomaly.packages,
  });
  return (
    <span
      className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-semibold text-destructive"
      title={why}
      aria-label={`${t("anomaly")}: ${why}`}
      tabIndex={0}
      data-slot="sundry-anomaly-tag"
    >
      <AlertTriangle className="size-3.5" />
      {t("anomaly")}
    </span>
  );
}

/** JB315: the same, at the top of the package's window, in full. */
export function SundryAnomalyBanner({ anomaly }: { anomaly: SundryAnomaly | null | undefined }) {
  const t = useTranslations("jb315");
  if (!anomaly) return null;
  return (
    <div
      role="alert"
      className="flex gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
      data-slot="sundry-anomaly-banner"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div>
        <p className="font-semibold">
          {t("anomaly")} · {t("anomalyTitle")}
        </p>
        <p>
          {t(anomaly.archived ? "anomalyArchived" : "anomalyDuplicate", {
            records: anomaly.records,
            packages: anomaly.packages,
          })}
        </p>
      </div>
    </div>
  );
}

/**
 * JB315: a Sundry Claim package's 杂费报销 already paid in 杂费报销 itself - who
 * paid, when, how many 付款凭证 (opened on the claim) - so it is plain why
 * Multi Engine does not pay them again.
 */
export function SundryPaidBlock({ rows, projectId }: { rows: readonly SundryPaidRow[] | undefined; projectId?: string }) {
  const t = useTranslations("jb315");
  const df = useDateFormat();
  const money = useSeesAmounts();
  if (!rows?.length) return null;
  return (
    <section className="space-y-2 rounded-xl border p-4" data-slot="sundry-paid-in-sundry">
      <div>
        <h3 className="text-base font-semibold">{t("paidInSundryTitle")}</h3>
        <p className="text-sm text-muted-foreground">{t("paidInSundryHelp")}</p>
      </div>
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {t("paidInSundryRow", {
                claim: row.claim_no,
                amount: money ? (row.amount ?? "—") : "—",
                who: row.paid_by_name || "—",
                when: row.paid_at ? df.dateTime(row.paid_at) : "—",
                count: row.proof_count,
              })}
            </span>
            <Button asChild size="sm" variant="outline">
              <Link href={`/sundry-claims?record=${row.id}${projectId ? `&project=${projectId}` : ""}`}>
                <ExternalLink className="size-4" />
                {t("openClaim")}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * 待核对 / 已核对 / 已结算: the claims in that state, newest first, a row
 * opens the package. An empty tab says plainly why it is empty.
 */
export function ClaimSettleTable({
  tab,
  rows,
  onOpen,
  onOpenCheck,
  onOpenSettlement,
  kind = "CLAIM",
}: {
  tab: Exclude<ClaimSettleTab, "all">;
  rows: readonly EvidencePackageRow[];
  onOpen: (id: string) => void;
  onOpenCheck: (id: string) => void;
  onOpenSettlement: (id: string) => void;
  kind?: SettleKind;
}) {
  const t = useTranslations("jb298");
  const t315 = useTranslations("jb315");
  const t317 = useTranslations("jb317");
  const df = useDateFormat();
  const money = useSeesAmounts();
  const sundry = kind === "SUNDRY";
  if (!rows.length) {
    return (
      <div data-slot="claim-settle-empty">
        <EmptyState icon={Inbox} title={sundry ? t315(`empty.${tab}`) : t(`empty.${tab}`)} />
      </div>
    );
  }
  return (
    <div className="surface-panel overflow-x-auto rounded-xl" data-slot="claim-settle-table">
      <Table className="min-w-[56rem]">
        <TableHeader>
          <TableRow>
            <TableHead>{t("col.package")}</TableHead>
            <TableHead>{sundry ? t315("col.payee") : t317("party")}</TableHead>
            {sundry ? null : <TableHead>{t("col.period")}</TableHead>}
            <TableHead>{t("col.appliedAt")}</TableHead>
            <TableHead>{t("col.archivedAt")}</TableHead>
            {money ? <TableHead className="text-right">{t("col.approved")}</TableHead> : null}
            {money && tab !== "pending" ? <TableHead className="text-right">{t("col.checked")}</TableHead> : null}
            <TableHead>{t("col.state")}</TableHead>
            <TableHead className="text-right">{t("col.open")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const info = row.claim_settlement;
            const changed =
              info?.checked_amount != null && Number(info.checked_amount) !== Number(row.approved_amount ?? 0);
            const due =
              info?.due_amount != null && Number(info.due_amount) !== Number(row.approved_amount ?? 0)
                ? info.due_amount
                : null;
            return (
              <TableRow
                key={row.id}
                className="cursor-pointer"
                data-slot="claim-settle-row"
                onClick={(event) => {
                  if (clickOpensRow(event)) onOpen(row.id);
                }}
              >
                <TableCell className="font-medium">
                  <span className="block text-xs font-normal text-muted-foreground tabular">{row.package_no}</span>
                  {row.name}
                  {sundry ? <SundryAnomalyTag anomaly={row.sundry_anomaly} /> : null}
                </TableCell>
                <TableCell>
                  {sundry
                    ? info?.payee_name || "—"
                    : row.claim_info?.subcontractor_name || row.claim_info?.payee || "—"}
                  {/* Audit B16: a 收款对象 beside a 分包商 shows too. */}
                  {!sundry && row.claim_info?.subcontractor_name && row.claim_info?.payee ? (
                    <span className="block text-xs text-muted-foreground" data-slot="claim-payee-beside">
                      {t317("payee")}：{row.claim_info.payee}
                    </span>
                  ) : null}
                </TableCell>
                {sundry ? null : (
                  <TableCell className="tabular whitespace-nowrap">
                    {row.claim_info?.period ? row.claim_info.period.slice(0, 7) : "—"}
                  </TableCell>
                )}
                <TableCell className="tabular whitespace-nowrap">{df.date(row.created_at)}</TableCell>
                <TableCell className="tabular whitespace-nowrap">
                  {row.completed_at ? df.date(row.completed_at) : "—"}
                </TableCell>
                {money ? (
                  <TableCell className="tabular text-right font-semibold">
                    {row.approved_amount ?? "—"}
                    {due ? (
                      <span className="block text-xs font-normal text-warning">{t315("dueLine", { due })}</span>
                    ) : null}
                  </TableCell>
                ) : null}
                {money && tab !== "pending" ? (
                  <TableCell className="text-right">
                    <span className="tabular font-semibold">{info?.checked_amount ?? "—"}</span>
                    {changed ? (
                      <span className="block text-xs text-warning">
                        {t("bothAmounts", { approved: row.approved_amount ?? "—", checked: info?.checked_amount ?? "—" })}
                        {info?.checked_reason ? ` · ${info.checked_reason}` : ""}
                      </span>
                    ) : null}
                  </TableCell>
                ) : null}
                <TableCell>
                  <ClaimSettleCell row={row} onOpenCheck={onOpenCheck} onOpenSettlement={onOpenSettlement} />
                </TableCell>
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={() => onOpen(row.id)}>
                    {t("open")}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

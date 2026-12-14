"use client";

/**
 * 操作人员工时结算 (JB356, 客户 12-07 事项 9) - its own page under 设备管理,
 * beside 设备租赁月结单 and apart from it.
 *
 * The client: 「保留现有设备租赁结算，完善独立的操作人员工时结算，两者均支持按日、按月
 * 及指定日期范围结算。设备租赁与操作人员工时分别核对、结算及归档，互不影响。已结算记录
 * 自动退出对应的待结算页面，归入「已结算」档案，未结算记录继续保留。历史档案按公司归类，
 * 点击公司详情后，再选择日期、设备编号或操作人员姓名查询，不默认展开全部历史记录。」
 *
 * The page, the 人工月结单's way of working (「可参考现有人工费用统计页面的操作方式」):
 * 「待结算工时｜待核对｜已核对｜已结算｜全部结算单」.
 * - 待结算工时: the 设备操作员工时 rows in no 工时结算单 yet, with their money and
 *   the totals; a row in a statement leaves it at once.
 * - 【生成工时结算单】: project, company, one operator or all, 按日 / 按月 /
 *   指定日期范围; 【先看一下】 says what goes in and what is left out and why.
 * - 待核对 / 已核对: the statements; 【核对与结算】 is the shared dialog (kind
 *   `OPERATOR`), apart from the rental statements' (kind `RENTAL`).
 * - 已结算: the companies first (counts and totals); a company opens its
 *   history, searched by dates / machine / operator - nothing listed until
 *   searched.
 *
 * JB401 (客户 12-12 事项 4): 「只需在现有页面增加一个【内部操作人员工资结算】按钮。点击
 * 该按钮后，必须输入六位数签核密码，系统才解除设备租赁结算的关联拦截，允许结算本公司
 * 所有操作人员的工资」 - the button asks the PIN first (`operator_wages.open`),
 * then the same generate window in wages mode (`kind=WAGES`, the PIN sent
 * again with 生成). The statement tabs answer one kind at a time
 * (「工时结算单｜内部工资结算单」, `?kind=WAGES`; 工时结算单 when not set - the
 * existing tabs unchanged).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Ban, Building2, Eye, FileSpreadsheet, Loader2, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ReconciliationVouchers } from "@/components/contractor-ops/reconciliation-vouchers";
import {
  officeMay,
  ReconcileSettleButton,
  ReturnCheckWindow,
  SettlementWindow,
  type RowSelection,
} from "@/components/contractor-ops/return-checks";
import {
  companyLabel,
  DaySettledNote,
  ohMoney,
  OPERATOR_HOURS_PERMISSION,
  OperatorHoursTotalsPanel,
  OperatorRatesButton,
  RowAmount,
  STATUS_TONE,
} from "@/components/equipment-hours/operator-hours-shared";
import { useAuth } from "@/components/providers/auth-provider";
import { useCurrentProject } from "@/components/providers/current-project-provider";
import { FileActionButtons } from "@/components/shared/file-actions";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import { FieldWrapper, FilterBar, FilterField, ListHeader, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { RecordWindowFailure } from "@/components/shared/record-window-failure";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import { useUrlSelection } from "@/hooks/use-url-selection";
import type { OperatorStatementStatus } from "@/interfaces/equipment-hours";
import { useDateFormat, type DateFormatter } from "@/lib/dates";
import { getEquipmentHoursDays } from "@/services/equipment-hours.service";
import { signOffBeforeEditing } from "@/services/sign-off.service";
import {
  ALL_COMPANIES,
  cancelOperatorStatement,
  createOperatorStatement,
  getOperatorArchiveCompanies,
  getOperatorStatement,
  getOperatorStatementOptions,
  getOperatorStatements,
  operatorStatementPdfFile,
  previewOperatorStatement,
  type OperatorArchiveCompany,
  type OperatorPeriodKind,
  type OperatorStatementChoices,
  type OperatorStatementKind,
  type OperatorStatementLine,
  type OperatorStatementSummary,
} from "@/services/operator-hours.service";

const ALL = "__all";

/** A number that opens its window, wrapping inside its own cell (as the 月结单's). */
const WRAPPING_LINK = "h-auto max-w-full whitespace-normal break-words p-0 text-left text-base font-semibold";

/** 「待结算工时｜待核对｜已核对｜已结算｜全部结算单」, kept in the address as `?tab=…`. */
export type OperatorTab = "pending" | "checking" | "checked" | "settled" | "all";
export const OPERATOR_TABS: readonly OperatorTab[] = ["pending", "checking", "checked", "settled", "all"];

/** JB401: the PIN 【内部操作人员工资结算】 asks before it opens. */
export const OPERATOR_WAGES_OPEN_PIN = "operator_wages.open";

/** JB401: which statements the tabs list - `?kind=WAGES`, else 工时结算单. */
export function statementKindOf(value: string | null): OperatorStatementKind {
  return value === "WAGES" ? "WAGES" : "HOURS";
}

export function operatorTabOf(value: string | null): OperatorTab {
  return value === "checking" || value === "checked" || value === "settled" || value === "all" ? value : "pending";
}

const TAB_STATUS: Record<Exclude<OperatorTab, "pending">, OperatorStatementStatus | ""> = {
  checking: "CHECKING",
  checked: "CHECKED",
  settled: "SETTLED",
  all: "",
};

/** `YYYY-MM-DD` of a date in the browser's own day. */
function isoDay(value: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function firstOfMonth(): string {
  const now = new Date();
  return isoDay(new Date(now.getFullYear(), now.getMonth(), 1));
}

/** 按日 one day; 按月 the month; 指定日期范围 from – to. */
export function periodText(
  t: (key: string) => string,
  df: DateFormatter,
  kind: OperatorPeriodKind,
  from: string,
  to: string,
): string {
  const dates = kind === "MONTH" ? from.slice(0, 7) : from === to ? df.date(from) : `${df.date(from)} – ${df.date(to)}`;
  return `${t(`period.${kind}`)} · ${dates}`;
}

/** The hours page on one machine and its days: a line's 设备原始记录. */
export function hoursHref(project: string, equipment: string, from: string, to = from): string {
  const query = new URLSearchParams({ project, equipment, date_from: from, date_to: to });
  return `/equipment-operator-hours?${query.toString()}`;
}

export function OperatorHoursStatementsPage() {
  const t = useTranslations("jb356");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const current = useCurrentProject();
  const tab = operatorTabOf(searchParams.get("tab"));
  const kind = statementKindOf(searchParams.get("kind"));
  const [viewing, setViewing] = useUrlSelection("statement");
  const [project, setProject] = useState(searchParams.get("project") ?? "");
  const shownProject = current.active ? current.projectId : project;
  const switchTab = (next: OperatorTab, nextKind: OperatorStatementKind = kind) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page");
    if (next === "pending") params.delete("tab");
    else params.set("tab", next);
    // JB401: 「工时结算单｜内部工资结算单」.
    if (nextKind === "WAGES") params.set("kind", "WAGES");
    else params.delete("kind");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };
  const { can, user } = useAuth();
  const seesAmounts = useSeesAmounts();
  const refused = !officeMay(user, can, OPERATOR_HOURS_PERMISSION) ? "noManage" : !seesAmounts ? "noAmounts" : null;
  // The tab badges: each status's count for the project.
  // query-failure: badges only - each tab's own list says when it fails.
  const counts = useQuery({
    queryKey: ["operator-hours", "statements", "counts", shownProject, kind],
    queryFn: () =>
      getOperatorStatements({ ...(shownProject ? { project: shownProject } : {}), ...(kind === "WAGES" ? { kind } : {}) }),
    enabled: !refused,
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["operator-hours"] });
    void qc.invalidateQueries({ queryKey: ["equipment-hours"] });
  };
  const [generating, setGenerating] = useState<Partial<OperatorStatementChoices> | null>(null);
  // JB401: the PIN typed when 【内部操作人员工资结算】 opened - sent again with 生成.
  const [wagesPin, setWagesPin] = useState("");
  const [opening, setOpening] = useState(false);
  const tWages = useTranslations("jb401");
  const openWages = async () => {
    setOpening(true);
    try {
      // 「点击该按钮后，必须输入六位数签核密码」: nothing opens without it.
      const pin = await signOffBeforeEditing(OPERATOR_WAGES_OPEN_PIN);
      if (pin === null) return;
      setWagesPin(pin);
      setGenerating({ kind: "WAGES" });
    } finally {
      setOpening(false);
    }
  };
  const title = t("menu");
  if (refused) {
    return (
      <div className="flex flex-col gap-4" data-slot="operator-statements">
        <ListHeader title={title} subtitle="" />
        <p role="status" className="rounded-lg border bg-muted/30 px-4 py-3 text-base" data-slot="operator-statements-refused">
          {t(`page.${refused}`)}
        </p>
      </div>
    );
  }
  const tabCount = (each: OperatorTab): number | null => {
    const data = counts.data;
    if (!data || each === "pending") return null;
    return each === "all" ? data.all : data.counts[TAB_STATUS[each] as OperatorStatementStatus] ?? 0;
  };
  return (
    <div className="flex flex-col gap-4" data-slot="operator-statements">
      <ListHeader
        title={title}
        subtitle={t("page.subtitle")}
        action={
          <div className="flex flex-wrap gap-2">
            <OperatorRatesButton />
            <Button size="lg" variant="outline" data-slot="operator-generate-button" onClick={() => setGenerating({})}>
              <FileSpreadsheet />
              {t("statement.generate")}
            </Button>
            <Button
              size="lg"
              variant="outline"
              data-slot="operator-wages-button"
              disabled={opening}
              disabledReason={opening ? tWages("opening") : undefined}
              onClick={() => void openWages()}
            >
              {opening ? <Loader2 className="animate-spin" /> : <Wallet />}
              {tWages("button")}
            </Button>
            <ReconcileSettleButton
              kind="OPERATOR"
              step={tab === "checked" ? "settle" : "check"}
              permission={OPERATOR_HOURS_PERMISSION}
              onChecked={() => {
                refresh();
                switchTab("checked");
              }}
              onSettled={() => {
                refresh();
                switchTab("settled");
              }}
            />
          </div>
        }
      />
      <div className="flex flex-col gap-2">
        <div
          role="tablist"
          aria-label={t("page.tabsLabel")}
          className="inline-flex flex-wrap self-start rounded-lg border bg-muted/40 p-1"
          data-testid="operator-statement-tabs"
        >
          {OPERATOR_TABS.map((each) => {
            const count = tabCount(each);
            return (
              <Button
                key={each}
                role="tab"
                aria-selected={tab === each}
                variant={tab === each ? "default" : "ghost"}
                className="h-11 px-5 text-base"
                data-slot={`operator-tab-${each}`}
                onClick={() => switchTab(each)}
              >
                {t(`tab.${each}`)}
                {count !== null ? <span className="tabular ml-1 opacity-80">({count})</span> : null}
              </Button>
            );
          })}
        </div>
        <p className="text-sm text-muted-foreground">{t(`tabHelp.${tab}`)}</p>
        {tab !== "pending" ? (
          <div
            role="radiogroup"
            aria-label={tWages("kindLabel")}
            className="inline-flex flex-wrap self-start rounded-lg border bg-muted/40 p-1"
            data-slot="operator-statement-kind"
          >
            {(["HOURS", "WAGES"] as const).map((each) => (
              <Button
                key={each}
                role="radio"
                aria-checked={kind === each}
                variant={kind === each ? "default" : "ghost"}
                className="h-10 px-4 text-base"
                data-slot={`operator-kind-${each}`}
                onClick={() => switchTab(tab, each)}
              >
                {tWages(`kind${each}`)}
              </Button>
            ))}
          </div>
        ) : null}
      </div>
      {!current.active ? (
        <FilterBar>
          <FilterField label={t("filter.project")} className="sm:w-56">
            <ProjectPicker
              value={project || "all"}
              onValueChange={(value) => setProject(value === "all" ? "" : value)}
              placeholder={t("filter.project")}
              allowAll
              allLabel={t("filter.allProjects")}
              className="w-full"
            />
          </FilterField>
        </FilterBar>
      ) : null}
      {tab === "pending" ? (
        <PendingHours project={shownProject} onGenerate={(choices) => setGenerating(choices)} />
      ) : tab === "settled" ? (
        <SettledArchive key={kind} project={shownProject} kind={kind} onOpen={setViewing} />
      ) : (
        <StatementList key={kind} project={shownProject} status={TAB_STATUS[tab]} tab={tab} kind={kind} onOpen={setViewing} />
      )}
      {generating ? (
        <GenerateStatementDialog
          initial={{ project: shownProject, ...generating }}
          pin={generating.kind === "WAGES" ? wagesPin : undefined}
          onClose={() => setGenerating(null)}
          onSaved={(id) => {
            const made = generating.kind === "WAGES" ? "WAGES" : "HOURS";
            setGenerating(null);
            setWagesPin("");
            refresh();
            switchTab("checking", made);
            setViewing(id);
          }}
        />
      ) : null}
      {viewing ? <OperatorStatementWindow id={viewing} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

/**
 * 待结算工时: the hours rows in no live 工时结算单 (「未结算记录继续保留」), each
 * with its money, and the totals; a row opens the machine's day on the hours
 * page. 【用这些条件生成】 starts a statement on the same choices.
 */
function PendingHours({
  project,
  onGenerate,
}: {
  project: string;
  onGenerate: (choices: Partial<OperatorStatementChoices>) => void;
}) {
  const t = useTranslations("jb356");
  const tRented = useTranslations("jb393");
  const df = useDateFormat();
  const router = useRouter();
  const [company, setCompany] = useState(ALL);
  const [operator, setOperator] = useState(ALL);
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(isoDay(new Date()));
  const options = useQuery({
    queryKey: ["operator-hours", "options", project, company, from, to],
    queryFn: () =>
      getOperatorStatementOptions({ project, company: company === ALL ? "" : company, from, to }),
    enabled: Boolean(project),
  });
  const query = {
    project,
    // Addendum 12-07 (B): the operator's employer, as the statements.
    company: company === ALL ? "" : company,
    operator: operator === ALL ? "" : operator,
    date_from: from,
    date_to: to,
    pending: "1",
  };
  const rows = useQuery({
    queryKey: ["equipment-hours", "pending", query],
    queryFn: () => getEquipmentHoursDays(query),
    enabled: Boolean(project),
  });
  if (!project) {
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground" data-slot="operator-pending-no-project">
        {t("pending.chooseProject")}
      </p>
    );
  }
  const list = rows.data?.rows ?? [];
  const hidden = rows.data?.amounts_hidden ?? false;
  return (
    <section className="space-y-3" data-slot="operator-pending">
      <p className="text-base text-muted-foreground" data-slot="operator-own-machines-only">
        {tRented("ownOnly")}
      </p>
      <FilterBar>
        <FilterField label={t("col.company")} className="sm:w-56">
          <Select
            value={company}
            onValueChange={(value) => {
              setCompany(value);
              setOperator(ALL);
            }}
          >
            <SelectTrigger aria-label={t("col.company")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filter.allCompanies")}</SelectItem>
              {(options.data?.companies ?? []).map((row) => (
                <SelectItem key={row.key} value={row.key}>
                  {companyLabel(t, row.key, row.name)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <QueryFailedNote query={options} what={t("col.company")} />
        </FilterField>
        <FilterField label={t("col.operator")} className="sm:w-48">
          <Select value={operator} onValueChange={setOperator} disabled={company === ALL}>
            <SelectTrigger aria-label={t("col.operator")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filter.allOperators")}</SelectItem>
              {(options.data?.operators ?? []).map((row) => (
                <SelectItem key={row.key} value={row.key}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={t("filter.from")} className="sm:w-40">
          <Input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value || from)} />
        </FilterField>
        <FilterField label={t("filter.to")} className="sm:w-40">
          <Input type="date" value={to} min={from} onChange={(event) => setTo(event.target.value || to)} />
        </FilterField>
        <Button
          variant="outline"
          className="self-end"
          data-slot="operator-pending-generate"
          disabled={!list.length}
          disabledReason={t("pending.none")}
          onClick={() =>
            onGenerate({
              project,
              company: company === ALL ? "" : company,
              operator: operator === ALL ? "" : operator,
              period_kind: "RANGE",
              date_from: rows.data?.date_from ?? from,
              date_to: rows.data?.date_to ?? to,
            })
          }
        >
          <FileSpreadsheet />
          {t("pending.generateWith")}
        </Button>
      </FilterBar>
      {rows.data && (rows.data.date_from !== from || rows.data.date_to !== to) ? (
        <p className="text-xs text-muted-foreground" role="status">
          {t("pending.shown", { from: df.date(rows.data.date_from), to: df.date(rows.data.date_to) })}
        </p>
      ) : null}
      <OperatorHoursTotalsPanel
        totals={rows.data?.totals}
        operators={rows.data?.operator_totals}
        amountsHidden={hidden}
        onPickOperator={company === ALL ? undefined : setOperator}
      />
      <QueryFailedNote query={rows} what={t("pending.what")} />
      {rows.isLoading ? (
        <div className="grid min-h-24 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : null}
      {rows.isSuccess && !list.length ? (
        <p className="rounded-xl border px-4 py-6 text-center text-base text-muted-foreground" data-slot="operator-pending-empty">
          {t("pending.empty")}
        </p>
      ) : null}
      {list.length ? (
        <div className="overflow-x-auto rounded-xl border">
          <Table className="text-base">
            <TableHeader>
              <TableRow>
                <TableHead>{t("col.date")}</TableHead>
                <TableHead>{t("col.equipment")}</TableHead>
                <TableHead>{t("col.company")}</TableHead>
                <TableHead>{t("col.operator")}</TableHead>
                <TableHead>{t("col.start")}</TableHead>
                <TableHead>{t("col.end")}</TableHead>
                <TableHead className="text-right">{t("col.normalHours")}</TableHead>
                <TableHead className="text-right">{t("col.overtimeHours")}</TableHead>
                {!hidden ? <TableHead className="text-right">{t("col.amount")}</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((row) => (
                <TableRow
                  key={row.key}
                  className="cursor-pointer"
                  data-slot="operator-pending-row"
                  onClick={(event) => {
                    if (clickOpensRow(event)) router.push(hoursHref(row.project, row.equipment, row.work_date));
                  }}
                >
                  <TableCell className="tabular whitespace-nowrap">{df.date(row.work_date)}</TableCell>
                  <TableCell>
                    <span className="font-medium">{row.site_no || row.equipment_code}</span> {row.equipment_name}
                  </TableCell>
                  <TableCell>{companyLabel(t, row.company_key ?? "self", row.company_name ?? "")}</TableCell>
                  <TableCell>{row.operator_name || <span className="text-warning">{t("filter.noOperator")}</span>}</TableCell>
                  <TableCell className="tabular whitespace-nowrap">
                    {row.missing_start ? <StatusBadge label={t("pending.missingStart")} tone="warning" /> : df.dateTime(row.start_at)}
                  </TableCell>
                  <TableCell className="tabular whitespace-nowrap">
                    {row.missing_end ? <StatusBadge label={t("pending.missingEnd")} tone="warning" /> : df.dateTime(row.end_at)}
                  </TableCell>
                  <TableCell className="tabular text-right">{row.normal_hours ?? ""}</TableCell>
                  <TableCell className="tabular text-right">{row.overtime_hours ?? ""}</TableCell>
                  {!hidden ? (
                    <TableCell className="tabular text-right">
                      <RowAmount
                        amount={row.amount}
                        normalRate={row.normal_rate}
                        overtimeRate={row.overtime_rate}
                        rateMissing={row.rate_missing}
                        hoursKnown={row.hours !== null}
                      />
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  );
}

/** 待核对 / 已核对 / 全部结算单: the statements, newest first; a row opens one. */
function StatementList({
  project,
  status,
  tab,
  kind = "HOURS",
  onOpen,
}: {
  project: string;
  status: OperatorStatementStatus | "";
  tab: OperatorTab;
  kind?: OperatorStatementKind;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("jb356");
  const [company, setCompany] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = {
    status,
    ...(kind === "WAGES" ? { kind } : {}),
    ...(project ? { project } : {}),
    ...(company !== ALL ? { company } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const rows = useQuery({
    queryKey: ["operator-hours", "statements", "list", query],
    queryFn: () => getOperatorStatements(query),
  });
  // The companies a statement here names, for the filter.
  const companies = new Map<string, string>();
  for (const row of rows.data?.rows ?? []) companies.set(row.company_key, companyLabel(t, row.company_key, row.company_name));
  const list = rows.data?.rows ?? [];
  return (
    <section className="space-y-3" data-slot={`operator-statements-${tab}`}>
      <FilterBar>
        <FilterField label={t("col.company")} className="sm:w-56">
          <Select value={company} onValueChange={setCompany}>
            <SelectTrigger aria-label={t("col.company")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{t("filter.allCompanies")}</SelectItem>
              {[...companies.entries()].map(([key, name]) => (
                <SelectItem key={key} value={key}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={t("filter.from")} className="sm:w-40">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </FilterField>
        <FilterField label={t("filter.to")} className="sm:w-40">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </FilterField>
        {company !== ALL || from || to ? (
          <Button
            variant="ghost"
            onClick={() => {
              setCompany(ALL);
              setFrom("");
              setTo("");
            }}
          >
            {t("filter.clear")}
          </Button>
        ) : null}
      </FilterBar>
      <QueryFailedNote query={rows} what={t("statement.what")} />
      {rows.isLoading ? (
        <div className="grid min-h-24 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : null}
      {rows.isSuccess && !list.length ? (
        <p className="rounded-xl border px-4 py-6 text-center text-base text-muted-foreground" data-slot="operator-statements-empty">
          {t(`statement.empty.${tab}`)}
        </p>
      ) : null}
      {list.length ? <StatementTable rows={list} onOpen={onOpen} /> : null}
    </section>
  );
}

function StatementTable({ rows, onOpen }: { rows: readonly OperatorStatementSummary[]; onOpen: (id: string) => void }) {
  const t = useTranslations("jb356");
  const tRented = useTranslations("jb393");
  const tWages = useTranslations("jb401");
  const df = useDateFormat();
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table className="text-base">
        <TableHeader>
          <TableRow>
            <TableHead>{t("col.statementNo")}</TableHead>
            <TableHead>{t("col.project")}</TableHead>
            <TableHead>{t("col.company")}</TableHead>
            <TableHead>{t("col.operator")}</TableHead>
            <TableHead>{t("col.period")}</TableHead>
            <TableHead className="text-right">{t("col.rows")}</TableHead>
            <TableHead className="text-right">{t("col.normalHours")}</TableHead>
            <TableHead className="text-right">{t("col.overtimeHours")}</TableHead>
            <TableHead className="text-right">{t("col.amount")}</TableHead>
            <TableHead>{t("col.status")}</TableHead>
            <TableHead>{t("col.checkNo")}</TableHead>
            <TableHead>{t("col.settlementNo")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              className="cursor-pointer"
              data-slot="operator-statement-row"
              onClick={(event) => {
                if (clickOpensRow(event)) onOpen(row.id);
              }}
            >
              <TableCell className="font-semibold">
                {row.statement_no}
                {row.kind === "WAGES" ? (
                  <span className="mt-1 block" data-slot="operator-statement-wages-tag">
                    <StatusBadge label={tWages("tag")} tone="info" />
                  </span>
                ) : null}
              </TableCell>
              <TableCell>{row.project_name}</TableCell>
              <TableCell>{companyLabel(t, row.company_key, row.company_name)}</TableCell>
              <TableCell>{row.operator_name || t("filter.allOperators")}</TableCell>
              <TableCell className="whitespace-nowrap">{periodText(t, df, row.period_kind, row.date_from, row.date_to)}</TableCell>
              <TableCell className="tabular text-right">{row.row_count}</TableCell>
              <TableCell className="tabular text-right">{row.normal_hours_total}</TableCell>
              <TableCell className="tabular text-right">{row.overtime_hours_total}</TableCell>
              <TableCell className="tabular text-right font-semibold">{ohMoney(row.amount_total)}</TableCell>
              <TableCell>
                <StatusBadge label={t(`status.${row.status}`)} tone={STATUS_TONE[row.status]} />
                {row.rented_count ? (
                  <span className="mt-1 block" data-slot="operator-statement-rented-tag">
                    <StatusBadge label={tRented("rentedTag")} tone="danger" />
                  </span>
                ) : null}
              </TableCell>
              <TableCell>{row.check_no || "—"}</TableCell>
              <TableCell>{row.settlement_no || "—"}</TableCell>
              <TableCell>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpen(row.id);
                  }}
                >
                  <Eye />
                  {t("statement.view")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * 已结算: 「历史档案按公司归类，点击公司详情后，再选择日期、设备编号或操作人员姓名
 * 查询，不默认展开全部历史记录」 - the companies with their counts and totals; a
 * company opens its search, and nothing is listed until 【查询】.
 */
function SettledArchive({
  project,
  kind = "HOURS",
  onOpen,
}: {
  project: string;
  kind?: OperatorStatementKind;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("jb356");
  const companies = useQuery({
    queryKey: ["operator-hours", "archive", project, kind],
    queryFn: () => getOperatorArchiveCompanies(project || undefined, kind === "WAGES" ? kind : undefined),
  });
  const [company, setCompany] = useState<OperatorArchiveCompany | null>(null);
  if (company) {
    return <CompanyHistory project={project} kind={kind} company={company} onBack={() => setCompany(null)} onOpen={onOpen} />;
  }
  const rows = companies.data?.rows ?? [];
  return (
    <section className="space-y-3" data-slot="operator-archive">
      <QueryFailedNote query={companies} what={t("archive.what")} />
      {companies.isLoading ? (
        <div className="grid min-h-24 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : null}
      {companies.isSuccess && !rows.length ? (
        <p className="rounded-xl border px-4 py-6 text-center text-base text-muted-foreground" data-slot="operator-archive-empty">
          {t("archive.empty")}
        </p>
      ) : null}
      {rows.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((row) => (
            <button
              key={row.company}
              type="button"
              className="surface-panel flex min-h-24 flex-col items-start gap-1 rounded-xl border p-4 text-left hover:border-primary"
              data-slot="operator-archive-company"
              onClick={() => setCompany(row)}
            >
              <span className="inline-flex items-center gap-2 text-lg font-semibold">
                <Building2 className="size-5 text-primary" />
                {companyLabel(t, row.company, row.company_name)}
              </span>
              <span className="text-sm text-muted-foreground">{t("archive.count", { count: row.statements })}</span>
              <span className="tabular text-base font-semibold">{t("archive.total", { amount: ohMoney(row.total) })}</span>
              <span className="text-sm text-primary">{t("archive.open")}</span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function CompanyHistory({
  project,
  kind = "HOURS",
  company,
  onBack,
  onOpen,
}: {
  project: string;
  kind?: OperatorStatementKind;
  company: OperatorArchiveCompany;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const t = useTranslations("jb356");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [equipment, setEquipment] = useState("");
  const [operator, setOperator] = useState("");
  // Nothing until 【查询】 (「不默认展开全部历史记录」).
  const [asked, setAsked] = useState<Record<string, string> | null>(null);
  const rows = useQuery({
    queryKey: ["operator-hours", "statements", "archive", company.company, asked],
    queryFn: () => getOperatorStatements({ ...(asked ?? {}) }),
    enabled: asked !== null,
  });
  const name = companyLabel(t, company.company, company.company_name);
  const search = () =>
    setAsked({
      status: "SETTLED",
      company: company.company,
      ...(kind === "WAGES" ? { kind } : {}),
      ...(project ? { project } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(equipment.trim() ? { equipment: equipment.trim() } : {}),
      ...(operator.trim() ? { operator: operator.trim() } : {}),
    });
  const chosen = Boolean(from || to || equipment.trim() || operator.trim());
  const list = rows.data?.rows ?? [];
  return (
    <section className="space-y-3" data-slot="operator-archive-history">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={onBack} data-slot="operator-archive-back">
          <ArrowLeft />
          {t("archive.back")}
        </Button>
        <h3 className="text-lg font-semibold">{t("archive.historyTitle", { name })}</h3>
        <span className="text-sm text-muted-foreground">
          {t("archive.count", { count: company.statements })} · {t("archive.total", { amount: ohMoney(company.total) })}
        </span>
      </div>
      <FilterBar>
        <FilterField label={t("filter.from")} className="sm:w-40">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </FilterField>
        <FilterField label={t("filter.to")} className="sm:w-40">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </FilterField>
        <FilterField label={t("archive.equipment")} className="sm:w-48">
          <Input
            value={equipment}
            placeholder={t("archive.equipmentPlaceholder")}
            onChange={(event) => setEquipment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && chosen) search();
            }}
          />
        </FilterField>
        <FilterField label={t("archive.operator")} className="sm:w-48">
          <Input
            value={operator}
            placeholder={t("archive.operatorPlaceholder")}
            onChange={(event) => setOperator(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && chosen) search();
            }}
          />
        </FilterField>
        <Button
          className="self-end"
          size="lg"
          data-slot="operator-archive-search"
          disabled={!chosen}
          disabledReason={t("archive.chooseFirst")}
          onClick={search}
        >
          <Search />
          {t("archive.search")}
        </Button>
      </FilterBar>
      {asked === null ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-base text-muted-foreground" data-slot="operator-archive-ask">
          {t("archive.ask")}
        </p>
      ) : null}
      <QueryFailedNote query={rows} what={t("archive.what")} />
      {rows.isFetching && asked !== null ? (
        <div className="grid min-h-24 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : null}
      {asked !== null && rows.isSuccess && !list.length ? (
        <p className="rounded-xl border px-4 py-6 text-center text-base text-muted-foreground" data-slot="operator-archive-none">
          {t("archive.none")}
        </p>
      ) : null}
      {asked !== null && list.length ? <StatementTable rows={list} onOpen={onOpen} /> : null}
    </section>
  );
}

/** 【生成工时结算单】: the choices, 【先看一下】, then the PIN. */
export function GenerateStatementDialog({
  initial,
  pin,
  onClose,
  onSaved,
}: {
  initial: Partial<OperatorStatementChoices>;
  /** JB401: the PIN typed when 【内部操作人员工资结算】 opened, sent with 生成. */
  pin?: string;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const t = useTranslations("jb356");
  const tWages = useTranslations("jb401");
  const t417 = useTranslations("jb417");
  const tCommon = useTranslations("common");
  const df = useDateFormat();
  const today = isoDay(new Date());
  // JB401: 【内部操作人员工资结算】. JB417 (客户 12-14 事项 2: 「请将手指位置的公司栏
  // 开放为「全部公司」，右边的操作人员下拉菜单必须关联当前项目所有已绑定公司的操作
  // 人员，供用户自行选择。其他结算流程保持不变」): the company is a choice -
  // 「全部公司」 first, 本公司 (JB401's result) or one bound company.
  const wages = initial.kind === "WAGES";
  const [project, setProject] = useState(initial.project ?? "");
  const [company, setCompany] = useState(wages ? (initial.company ?? ALL_COMPANIES) : (initial.company ?? ""));
  const [operator, setOperator] = useState(initial.operator ?? "");
  const [kind, setKind] = useState<OperatorPeriodKind>(initial.period_kind ?? "MONTH");
  const [day, setDay] = useState(initial.date ?? today);
  const [month, setMonth] = useState(initial.month ?? today.slice(0, 7));
  const [from, setFrom] = useState(initial.date_from ?? firstOfMonth());
  const [to, setTo] = useState(initial.date_to ?? today);
  const period =
    kind === "DAY"
      ? { from: day, to: day }
      : kind === "MONTH"
        ? { from: month ? `${month}-01` : "", to: month ? monthEnd(month) : "" }
        : { from, to };
  const options = useQuery({
    queryKey: ["operator-hours", "options", project, company, period.from, period.to, wages],
    queryFn: () =>
      getOperatorStatementOptions({
        project,
        company,
        from: period.from,
        to: period.to,
        ...(wages ? { kind: "WAGES" as const } : {}),
      }),
    enabled: Boolean(project && period.from && period.to),
  });
  const choices: OperatorStatementChoices = {
    project,
    company,
    operator,
    period_kind: kind,
    ...(kind === "DAY" ? { date: day } : kind === "MONTH" ? { month } : { date_from: from, date_to: to }),
    ...(wages ? { kind: "WAGES" as const } : {}),
  };
  const key = JSON.stringify(choices);
  const preview = useMutation({ mutationFn: () => previewOperatorStatement(choices) });
  const [asked, setAsked] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => (wages ? createOperatorStatement(choices, pin) : createOperatorStatement(choices)),
    onSuccess: (statement) => onSaved(statement.id),
  });
  const shown = preview.data && asked === key ? preview.data : undefined;
  const requirements: [unknown, string][] = [
    [project, t("filter.project")],
    [company, t("col.company")],
    ...(kind === "DAY"
      ? ([[day, t("period.DAY")]] as [unknown, string][])
      : kind === "MONTH"
        ? ([[month, t("period.MONTH")]] as [unknown, string][])
        : ([
            [from, t("filter.from")],
            [to && to >= from ? to : "", t("filter.to")],
          ] as [unknown, string][])),
  ];
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent data-slot="operator-generate-dialog" className="max-h-[92dvh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{wages ? tWages("title") : t("statement.generate")}</DialogTitle>
          <DialogDescription>{wages ? t417("help") : t("statement.generateHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <FieldWrapper label={t("filter.project")} required>
            <ProjectPicker
              value={project}
              placeholder={t("filter.chooseProject")}
              onValueChange={(next) => {
                setProject(next);
                setCompany(wages ? ALL_COMPANIES : "");
                setOperator("");
              }}
            />
          </FieldWrapper>
          {wages ? (
            <FieldWrapper label={t("col.company")} required>
              <div data-slot="operator-wages-company">
                <Select
                  value={company}
                  onValueChange={(value) => {
                    setCompany(value);
                    setOperator("");
                  }}
                  disabled={!project}
                >
                  <SelectTrigger aria-label={t("col.company")} className="h-11 text-base">
                    <SelectValue placeholder={t("statement.chooseCompany")}>
                      {wagesCompanyLabel(t, tWages, company, options.data?.companies ?? [])}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {(options.data?.companies ?? []).map((row) => (
                      <SelectItem key={row.key} value={row.key}>
                        {wagesCompanyLabel(t, tWages, row.key, options.data?.companies ?? [])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {options.isError ? <QueryFailedNote query={options} what={t("col.company")} /> : null}
            </FieldWrapper>
          ) : (
          <FieldWrapper label={t("col.company")} required>
            <Select
              value={company || undefined}
              onValueChange={(value) => {
                setCompany(value);
                setOperator("");
              }}
              disabled={!project}
            >
              <SelectTrigger aria-label={t("col.company")} className="h-11 text-base">
                <SelectValue placeholder={t("statement.chooseCompany")} />
              </SelectTrigger>
              <SelectContent>
                {(options.data?.companies ?? []).map((row) => (
                  <SelectItem key={row.key} value={row.key}>
                    {companyLabel(t, row.key, row.name)} {t("statement.waiting", { count: row.pending_count })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {options.isError ? <QueryFailedNote query={options} what={t("col.company")} /> : null}
          </FieldWrapper>
          )}
          <FieldWrapper label={t("col.operator")} optional={tCommon("optional")}>
            <Select value={operator || ALL} onValueChange={(value) => setOperator(value === ALL ? "" : value)} disabled={!company}>
              <SelectTrigger aria-label={t("col.operator")} className="h-11 text-base">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("filter.allOperators")}</SelectItem>
                {(options.data?.operators ?? []).map((row) => (
                  <SelectItem key={row.key} value={row.key}>
                    {row.name} {t("statement.waiting", { count: row.pending_count })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
        </div>
        <div className="space-y-3 rounded-xl border p-4">
          <p className="text-sm font-medium">{t("period.label")}</p>
          <div role="radiogroup" aria-label={t("period.label")} className="inline-flex flex-wrap rounded-lg border bg-muted/40 p-1">
            {(["DAY", "MONTH", "RANGE"] as const).map((each) => (
              <Button
                key={each}
                role="radio"
                aria-checked={kind === each}
                variant={kind === each ? "default" : "ghost"}
                className="h-10 px-5 text-base"
                data-slot={`operator-period-${each}`}
                onClick={() => setKind(each)}
              >
                {t(`period.${each}`)}
              </Button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {kind === "DAY" ? (
              <FieldWrapper label={t("period.day")} required>
                <Input type="date" className="h-11 text-base" value={day} onChange={(event) => setDay(event.target.value)} />
              </FieldWrapper>
            ) : kind === "MONTH" ? (
              <FieldWrapper label={t("period.month")} required>
                <Input type="month" className="h-11 text-base" value={month} onChange={(event) => setMonth(event.target.value)} />
              </FieldWrapper>
            ) : (
              <>
                <FieldWrapper label={t("filter.from")} required>
                  <Input type="date" className="h-11 text-base" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />
                </FieldWrapper>
                <FieldWrapper label={t("filter.to")} required>
                  <Input type="date" className="h-11 text-base" value={to} min={from} onChange={(event) => setTo(event.target.value)} />
                </FieldWrapper>
              </>
            )}
          </div>
        </div>
        <div className="flex justify-end">
          <Button
            size="lg"
            variant="outline"
            data-slot="operator-preview-button"
            requires={requirements}
            disabled={preview.isPending}
            onClick={() => {
              setAsked(key);
              preview.mutate();
            }}
          >
            {preview.isPending ? <Loader2 className="animate-spin" /> : <Eye />}
            {t("statement.preview")}
          </Button>
        </div>
        {shown ? (
          <section className="space-y-3" data-slot="operator-statement-preview">
            <p className="text-base font-medium">
              {companyLabel(t, shown.company_key, shown.company_name)} · {shown.operator_name || t("filter.allOperators")} ·{" "}
              {periodText(t, df, shown.period_kind, shown.date_from, shown.date_to)}
            </p>
            <StatementLines
              lines={shown.lines}
              totals={shown}
              project={shown.project}
              showCompany={shown.company_key === ALL_COMPANIES}
            />
            {shown.unpriced.count ? (
              // 「未设单价」: a warning, never a refusal (they count 0).
              <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-base" data-slot="operator-preview-unpriced">
                {t("statement.unpriced", { count: shown.unpriced.count, names: shown.unpriced.names.join("、") })}
              </p>
            ) : null}
            <SkippedNote skipped={shown.skipped} company={wages ? shown.company_key : undefined} />
            <DaySettledNote settled={shown.day_settled} />
            <p className="text-sm text-muted-foreground">{wages ? tWages("generatePin") : t("statement.generatePin")}</p>
            <div className="flex justify-end">
              <Button
                size="lg"
                data-slot="operator-create-button"
                requires={requirements}
                disabled={save.isPending}
                onClick={() => save.mutate()}
              >
                {save.isPending ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />}
                {wages ? tWages("generate") : t("statement.generate")}
              </Button>
            </div>
          </section>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** The last day of a `YYYY-MM` month. */
function monthEnd(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return isoDay(new Date(year, number, 0));
}

/**
 * JB417: a company in the internal wages window - 「全部公司」, 「本公司的操作人员」
 * (JB401's words) or the company's name - with how many hours still wait.
 */
function wagesCompanyLabel(
  t: (key: string, values?: Record<string, string | number>) => string,
  tWages: (key: string) => string,
  key: string,
  rows: readonly { key: string; name: string; pending_count: number }[],
): string {
  const row = rows.find((each) => each.key === key);
  const name = key === "self" ? tWages("company") : companyLabel(t, key, row?.name ?? "");
  return row ? `${name} ${t("statement.waiting", { count: row.pending_count })}` : name;
}

/** What was left out and why (「防止遗漏结算、重复结算」). */
function SkippedNote({
  skipped,
  company,
}: {
  skipped: {
    in_statement: number;
    in_statement_numbers: string[];
    no_operator: number;
    incomplete: number;
    rented?: number;
    in_hours_statement?: number;
    in_hours_statement_numbers?: string[];
    not_own?: number;
    in_wages_statement?: number;
    in_wages_statement_numbers?: string[];
  };
  /** JB417: the internal wages statement's company - not 本公司: another word for `not_own`. */
  company?: string;
}) {
  const t = useTranslations("jb356");
  const tRented = useTranslations("jb393");
  const tWages = useTranslations("jb401");
  const t417 = useTranslations("jb417");
  const lines = [
    // JB393: rented machines' hours are the 设备租赁月结单's.
    skipped.rented ? tRented("skippedRented", { count: skipped.rented }) : "",
    // JB401 (internal wages): paid in a 工时结算单 of 本公司 already; not 本公司's own.
    skipped.in_hours_statement
      ? tWages("skippedInHours", {
          count: skipped.in_hours_statement,
          numbers: (skipped.in_hours_statement_numbers ?? []).join("、"),
        })
      : "",
    skipped.not_own
      ? company && company !== "self"
        ? t417("skippedUnknown", { count: skipped.not_own })
        : tWages("skippedNotOwn", { count: skipped.not_own })
      : "",
    // JB401 (Lucas 12-12: B): a 工时结算单 of 本公司 leaves out hours paid as internal wages.
    skipped.in_wages_statement
      ? tWages("skippedInWages", {
          count: skipped.in_wages_statement,
          numbers: (skipped.in_wages_statement_numbers ?? []).join("、"),
        })
      : "",
    skipped.in_statement
      ? t("statement.skippedIn", { count: skipped.in_statement, numbers: skipped.in_statement_numbers.join("、") })
      : "",
    skipped.incomplete ? t("statement.skippedIncomplete", { count: skipped.incomplete }) : "",
    skipped.no_operator ? t("statement.skippedNoOperator", { count: skipped.no_operator }) : "",
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <div className="rounded-lg border border-info/30 bg-info/10 p-3 text-base" data-slot="operator-preview-skipped">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/**
 * The sessions of a statement: 日期｜设备｜操作人员｜开工｜收工｜正常工时｜超时工时｜
 * 单价｜金额, the 合计 row; each line opens that machine's day on 设备操作员工时
 * (「数据关联」).
 */
export function StatementLines({
  lines,
  totals,
  project,
  showCompany = false,
}: {
  lines: readonly OperatorStatementLine[];
  totals: { normal_hours_total: string; overtime_hours_total: string; amount_total: string | null; normal_amount: string | null; overtime_amount: string | null };
  project: string;
  /** JB417: a 「全部公司」 statement names each operator's company. */
  showCompany?: boolean;
}) {
  const t = useTranslations("jb356");
  const df = useDateFormat();
  return (
    <div className="overflow-x-auto rounded-lg border" data-slot="operator-statement-lines">
      <Table className="text-base">
        <TableHeader>
          <TableRow>
            <TableHead>{t("col.date")}</TableHead>
            <TableHead>{t("col.equipment")}</TableHead>
            <TableHead>{t("col.operator")}</TableHead>
            <TableHead>{t("col.start")}</TableHead>
            <TableHead>{t("col.end")}</TableHead>
            <TableHead className="text-right">{t("col.normalHours")}</TableHead>
            <TableHead className="text-right">{t("col.overtimeHours")}</TableHead>
            <TableHead className="text-right">{t("col.amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.key} data-slot="operator-statement-line">
              <TableCell className="tabular whitespace-nowrap">{df.date(line.work_date)}</TableCell>
              <TableCell>
                <Link
                  href={hoursHref(project, line.equipment, line.work_date)}
                  className="font-medium text-primary underline-offset-2 hover:underline"
                >
                  {[line.equipment_no, line.equipment_name].filter(Boolean).join(" ")}
                </Link>
              </TableCell>
              <TableCell>
                {line.operator_name}
                {showCompany && line.company_key ? (
                  <span className="block text-sm text-muted-foreground" data-slot="operator-line-company">
                    {companyLabel(t, line.company_key, line.company_name ?? "")}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="tabular whitespace-nowrap">{line.start_at ? df.dateTime(line.start_at) : "—"}</TableCell>
              <TableCell className="tabular whitespace-nowrap">{line.end_at ? df.dateTime(line.end_at) : "—"}</TableCell>
              <TableCell className="tabular text-right">{line.normal_hours}</TableCell>
              <TableCell className="tabular text-right">{line.overtime_hours}</TableCell>
              <TableCell className="tabular text-right">
                <RowAmount
                  amount={line.amount}
                  normalRate={line.normal_rate}
                  overtimeRate={line.overtime_rate}
                  rateMissing={line.rate_missing}
                  hoursKnown
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow data-slot="operator-statement-total">
            <TableCell colSpan={5} className="font-semibold">
              {t("statement.total")}
            </TableCell>
            <TableCell className="tabular text-right font-semibold">{totals.normal_hours_total}</TableCell>
            <TableCell className="tabular text-right font-semibold">{totals.overtime_hours_total}</TableCell>
            <TableCell className="tabular text-right font-semibold" data-slot="operator-statement-total-amount">
              {ohMoney(totals.amount_total)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

/** One 工时结算单: facts, sessions, 合计, 核对 / 结算, the A4 PDF, 【作废】. */
export function OperatorStatementWindow({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("jb356");
  const tRented = useTranslations("jb393");
  const tCheck = useTranslations("jb278");
  const locale = useLocale();
  const df = useDateFormat();
  const { can, user } = useAuth();
  const statement = useQuery({ queryKey: ["operator-hours", "statement", id], queryFn: () => getOperatorStatement(id) });
  const data = statement.data;
  const tWages = useTranslations("jb401");
  // JB401: 「内部操作人员工资结算单 OPW-…」.
  const windowTitle = (number: string) =>
    data?.kind === "WAGES" ? tWages("windowTitle", { number }) : t("statement.windowTitle", { number });
  const [open, setOpen] = useState<"check" | "settlement" | "cancel" | null>(null);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent data-slot="operator-statement-window" className="max-h-[92dvh] overflow-y-auto sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>{data ? windowTitle(data.statement_no) : t("statement.what")}</DialogTitle>
          <DialogDescription>
            {data
              ? `${data.project_name} · ${companyLabel(t, data.company_key, data.company_name)} · ${periodText(t, df, data.period_kind, data.date_from, data.date_to)}`
              : t("statement.resultOnly")}
          </DialogDescription>
        </DialogHeader>
        {statement.isError ? <RecordWindowFailure query={statement} what={t("statement.what")} /> : null}
        {statement.isLoading ? (
          <div className="grid min-h-24 place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : null}
        {data ? (
          <div className="space-y-5">
            {/* 预览 is free; 打印 · 导出 · 发送 ask the six-digit PIN (like the 月结单). */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <FileActionButtons
                label={t("statement.pdf")}
                source={{
                  load: () => operatorStatementPdfFile(data.id, locale, data.statement_no),
                  title: windowTitle(data.statement_no),
                  exportedOnServer: true,
                  recordKind: "OPERATOR_HOURS_STATEMENT",
                  recordId: data.id,
                  project: data.project,
                }}
              />
            </div>
            <dl className="grid gap-3 rounded-xl border p-4 text-base sm:grid-cols-3" data-slot="operator-statement-facts">
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.statementNo")}</dt>
                <dd className="font-semibold">{data.statement_no}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.company")}</dt>
                <dd className="font-semibold">{companyLabel(t, data.company_key, data.company_name)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.operator")}</dt>
                <dd className="font-semibold">{data.operator_name || t("filter.allOperators")}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.period")}</dt>
                <dd className="font-semibold">{periodText(t, df, data.period_kind, data.date_from, data.date_to)}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.status")}</dt>
                <dd>
                  <StatusBadge label={t(`status.${data.status}`)} tone={STATUS_TONE[data.status]} />
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.generated")}</dt>
                <dd>
                  {data.generated_by_name} · {df.dateTime(data.generated_at)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">{t("col.amount")}</dt>
                <dd className="tabular text-lg font-semibold">{ohMoney(data.amount_total)}</dd>
              </div>
              <div className="min-w-0" data-slot="operator-statement-check">
                <dt className="text-sm text-muted-foreground">{t("col.checkNo")}</dt>
                <dd>
                  {data.check ? (
                    <Button variant="link" className={WRAPPING_LINK} onClick={() => setOpen("check")}>
                      {[data.check.check_no, data.check_voucher_no].filter(Boolean).join(" · ")}
                    </Button>
                  ) : (
                    tCheck("statePending")
                  )}
                </dd>
              </div>
              <div className="min-w-0" data-slot="operator-statement-settlement">
                <dt className="text-sm text-muted-foreground">{t("col.settlementNo")}</dt>
                <dd>
                  {data.settlement ? (
                    <Button variant="link" className={WRAPPING_LINK} onClick={() => setOpen("settlement")}>
                      {[data.settlement.settlement_no, data.settlement_voucher_no].filter(Boolean).join(" · ")}
                    </Button>
                  ) : (
                    tCheck("stateNotSettled")
                  )}
                </dd>
              </div>
              {data.cancelled_at ? (
                <div className="sm:col-span-3">
                  <dt className="text-sm text-muted-foreground">{t("status.CANCELLED")}</dt>
                  <dd>
                    {data.cancelled_by_name} · {df.dateTime(data.cancelled_at)} · {data.cancel_reason}
                  </dd>
                </div>
              ) : null}
            </dl>
            {data.links ? <ReconciliationVouchers links={data.links} /> : null}
            {data.rented_count && (data.status === "CHECKING" || data.status === "CHECKED") ? (
              <p
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-base font-medium"
                data-slot="operator-statement-rented"
              >
                {tRented(data.status === "CHECKING" ? "rentedCancel" : "rentedChecked", { count: data.rented_count })}
              </p>
            ) : null}
            <section className="space-y-2">
              <div>
                <h3 className="text-lg font-semibold">{t("statement.linesTitle", { count: data.row_count })}</h3>
                <p className="text-sm text-muted-foreground">{t("statement.linesHelp")}</p>
              </div>
              <StatementLines
                lines={data.lines ?? []}
                totals={data}
                project={data.project}
                showCompany={data.company_key === ALL_COMPANIES}
              />
              {data.unpriced_count ? (
                <p className="text-sm font-medium text-warning">{t("totals.unpriced", { count: data.unpriced_count })}</p>
              ) : null}
            </section>
            <p className="text-sm text-muted-foreground">{t("statement.resultOnly")}</p>
            {data.status === "CHECKING" && officeMay(user, can, OPERATOR_HOURS_PERMISSION) ? (
              <div className="flex justify-end border-t pt-3">
                <Button variant="outline" size="lg" data-slot="operator-cancel-button" onClick={() => setOpen("cancel")}>
                  <Ban />
                  {t("statement.cancel")}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
        {open === "check" && data?.check ? (
          <ReturnCheckWindow id={data.check.id} kind="OPERATOR" onClose={() => setOpen(null)} />
        ) : null}
        {open === "settlement" && data?.settlement ? (
          <SettlementWindow id={data.settlement.id} kind="OPERATOR" onClose={() => setOpen(null)} />
        ) : null}
        {open === "cancel" && data ? (
          <CancelStatementDialog id={data.id} number={data.statement_no} onClose={() => setOpen(null)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** 【作废】: only while 待核对; kept, never deleted; its sessions are free again. */
function CancelStatementDialog({ id, number, onClose }: { id: string; number: string; onClose: () => void }) {
  const t = useTranslations("jb356");
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () => cancelOperatorStatement(id, reason.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["operator-hours"] });
      void qc.invalidateQueries({ queryKey: ["equipment-hours"] });
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent data-slot="operator-cancel-dialog" className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("statement.cancelTitle", { number })}</DialogTitle>
          <DialogDescription>{t("statement.cancelHelp")}</DialogDescription>
        </DialogHeader>
        <FieldWrapper label={t("statement.cancelReason")} required>
          <Textarea value={reason} maxLength={500} rows={3} onChange={(event) => setReason(event.target.value)} />
        </FieldWrapper>
        <div className="flex justify-end">
          <Button
            size="lg"
            variant="destructive"
            requires={[[reason.trim(), t("statement.cancelReason")]]}
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {cancel.isPending ? <Loader2 className="animate-spin" /> : <Ban />}
            {t("statement.confirmCancel")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 工时结算单 in a 核对 or its pick list (kind `OPERATOR`): 结算单编号｜项目｜公司｜
 * 操作人员｜结算期间｜笔数｜金额. A row opens the statement.
 */
export function OperatorStatementRowsTable({
  rows,
  selection,
}: {
  rows: readonly OperatorStatementSummary[];
  selection?: RowSelection;
}) {
  const t = useTranslations("jb356");
  const df = useDateFormat();
  const [opened, setOpened] = useState<string | null>(null);
  const all = selection ? rows.length > 0 && rows.every((row) => selection.chosen.has(row.id)) : false;
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table className="text-base">
        <TableHeader>
          <TableRow>
            {selection ? (
              <TableHead className="w-12">
                <Checkbox aria-label={t("statement.tickAll")} checked={all} onCheckedChange={() => selection.onToggleAll()} />
              </TableHead>
            ) : null}
            <TableHead>{t("col.statementNo")}</TableHead>
            <TableHead>{t("col.project")}</TableHead>
            <TableHead>{t("col.company")}</TableHead>
            <TableHead>{t("col.operator")}</TableHead>
            <TableHead>{t("col.period")}</TableHead>
            <TableHead className="text-right">{t("col.rows")}</TableHead>
            <TableHead className="text-right">{t("col.amount")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              data-slot="operator-check-row"
              className="cursor-pointer"
              onClick={(event) => {
                if (clickOpensRow(event)) setOpened(row.id);
              }}
            >
              {selection ? (
                <TableCell>
                  <Checkbox
                    aria-label={row.statement_no}
                    checked={selection.chosen.has(row.id)}
                    onCheckedChange={() => selection.onToggle(row.id)}
                  />
                </TableCell>
              ) : null}
              <TableCell className="font-medium text-primary">{row.statement_no}</TableCell>
              <TableCell>{row.project_name}</TableCell>
              <TableCell>{companyLabel(t, row.company_key, row.company_name)}</TableCell>
              <TableCell>{row.operator_name || t("filter.allOperators")}</TableCell>
              <TableCell className="whitespace-nowrap">{periodText(t, df, row.period_kind, row.date_from, row.date_to)}</TableCell>
              <TableCell className="tabular text-right">{row.row_count}</TableCell>
              <TableCell className="tabular text-right font-semibold">{ohMoney(row.amount_total)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {opened ? <OperatorStatementWindow id={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  );
}

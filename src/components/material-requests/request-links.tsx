"use client";

/**
 * 材料进场 / 材料退场 / 材料领用 linked to their MR / 其他申请 (JB279, 客户 11-26 事项 20).
 *
 * 「材料进场、材料退场及材料领用，必须能够选择并关联本项目对应的 MR／其他申请记录。」
 * 「同一申请允许关联多笔材料记录。」
 * 「在 MR／其他申请页面，可以查看所有已关联的材料进场、退场及领用记录，并点击查看原始资料。」
 * 「未完成关联，不允许确认归档。」
 * 「数量统计方面，材料进场数量与 MR 申请数量进行对比，材料退场及材料领用数量保持独立统计，
 * 不互相扣减。」
 *
 * Three pieces, one per place the client named:
 *
 * * `RequestLinkPicker` - the project's requests to tick, on the phone forms
 *   that file a record and in the office's 「关联申请」 window;
 * * `RecordRequestLinksPanel` - a record's linked requests on its office
 *   page, with the window that changes them before it is archived;
 * * `RequestLinkedRecordsPanel` - on the request's page, every linked record
 *   (click one to open it) and the quantities, each kind apart.
 *
 * The server holds every rule (same project only, archived records keep
 * their links, archive refused while none); these only show it.
 */

import { type QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Link2, Loader2, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { useExecutionDifference } from "@/components/material-requests/execution-difference";
import { useAuth } from "@/components/providers/auth-provider";
import { useUnitLabel } from "@/components/material-requests/request-form";
import { LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { recordClosureKey } from "@/components/shared/record-closure";
import { ShellPanel } from "@/components/shared/record-detail-shell";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiError } from "@/interfaces/api";
import type {
  LinkableRequest,
  LinkedRecord,
  RecordRequestLinks,
  RequestFitMaterial,
  RequestLinkRecordKind,
  SpecMatch,
  SpecMatchOption,
} from "@/interfaces/material-request-link";
import { companyModulesOff } from "@/lib/company-modules";
import { useDateFormat } from "@/lib/dates";
import {
  getLinkableRequests,
  getRecordRequestLinks,
  getRequestLinkedRecords,
  recordRequestLinksKey,
  requestLinkedRecordsKey,
  setRecordRequestLinks,
  setRecordSpecMatch,
} from "@/services/material-request-link.service";

const NO_PINNED: LinkableRequest[] = [];
const NO_MATERIALS: RequestFitMaterial[] = [];

const STATUS_TONE = { SUBMITTED: "warning", APPROVED: "positive", RETURNED: "neutral" } as const;

/** Where one linked record opens: its own module's page. */
export function linkedRecordHref(row: Pick<LinkedRecord, "kind" | "id">): string {
  const id = encodeURIComponent(row.id);
  if (row.kind === "RECEIPT") return `/receipts/${id}`;
  if (row.kind === "ISSUE") return `/material-outgoing?record=${id}&kind=ISSUE`;
  return `/material-outgoing?record=${id}`;
}

/** 「钢筋 Y12 10 吨、水泥 20 包」 for a material request, the subject for an other one. */
export function requestSummary(
  row: Pick<LinkableRequest, "request_type" | "subject" | "lines" | "material_name" | "specification" | "quantity" | "unit">,
  unitLabel: (unit: string) => string,
): string {
  if (row.request_type !== "MATERIAL") return row.subject || "—";
  const lines = row.lines.length
    ? row.lines
    : [{ material_name: row.material_name, specification: row.specification, quantity: row.quantity, unit: row.unit }];
  return lines
    .map((line) =>
      [line.material_name, line.specification, line.quantity ? `${line.quantity} ${unitLabel(line.unit)}` : ""]
        .filter(Boolean)
        .join(" "),
    )
    .join("、");
}

const EXECUTION_TONE = { PENDING: "warning", IN_PROGRESS: "info", COMPLETED: "positive" } as const;

/**
 * JB313 (客户 11-30 事项 3): beside 已批准, the request's 执行状态 (待执行 /
 * 处理中 / 已完成) and, for a material request, 「已收 x / 批准 y」 per line -
 * the site sees how much is still to come.
 */
function RequestLine({ row }: { row: LinkableRequest }) {
  const t = useTranslations("materialRequest");
  const unitLabel = useUnitLabel();
  // JB349: 不足 / 超量 / 还差 against each line's 允许偏差, as on the office's detail.
  const difference = useExecutionDifference();
  const execution = row.status === "APPROVED" ? row.execution_status : "";
  const received = row.execution_lines ?? [];
  return (
    <span className="min-w-0 flex-1 space-y-0.5">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{row.request_no}</span>
        <span className="text-xs text-muted-foreground">{row.request_kind_name || t(`type.${row.request_type}`)}</span>
        <StatusBadge label={t(`status.${row.status}`)} tone={STATUS_TONE[row.status]} />
        {execution ? (
          <span data-execution-status={execution}>
            <StatusBadge label={t(`execution.${execution}`)} tone={EXECUTION_TONE[execution]} />
          </span>
        ) : null}
      </span>
      <span className="block text-sm text-muted-foreground">{requestSummary(row, unitLabel)}</span>
      {received.length > 0 ? (
        <span className="block text-xs text-muted-foreground" data-slot="request-link-received">
          {received
            .map((line) =>
              [
                received.length > 1 ? [line.material_name, line.specification].filter(Boolean).join(" ") : "",
                t("jb253.receivedOf", {
                  received: line.received_quantity,
                  approved: line.approved_quantity,
                  unit: unitLabel(line.unit),
                }),
                difference(line) ? `· ${difference(line)?.text}` : "",
              ]
                .filter(Boolean)
                .join(" "),
            )
            .join("；")}
        </span>
      ) : null}
    </span>
  );
}

/**
 * After the server refused a request that became 已完成 while the form was
 * open (JB313, `material_request_completed`): the pickers read the list
 * again, so it is no longer offered - the rest of the form stays as it was.
 */
export function refreshLinkOptionsAfter(qc: QueryClient, reason: unknown) {
  if (reason instanceof ApiError && reason.code === "material_request_completed") {
    void qc.invalidateQueries({ queryKey: ["material-request-links", "options"] });
  }
}

/**
 * JB406 (客户 12-12 事项11 「确保每家公司可以分别开启或关闭这些模块」): MR／其他申请
 * switched off for the company - no 关联 MR picker, no linked-request panel;
 * the server offers none, takes none and archives without one.
 */
export function useRequestsOff(): boolean {
  const { user } = useAuth();
  return companyModulesOff(user).has(REQUESTS_MODULE);
}

/** The module key of MR／其他申请 (`accounts.portal_features`). */
export const REQUESTS_MODULE = "material_requests";

/**
 * The project's MR / 其他申请 to tick (any number). `value` is the chosen ids.
 * Nothing is chosen for the worker: the record files without one and the
 * office links it before 确认归档. Nothing at all with MR／其他申请 off (JB406).
 */
export function RequestLinkPicker(props: Parameters<typeof LinkPicker>[0]) {
  return useRequestsOff() ? null : <LinkPicker {...props} />;
}

function LinkPicker({
  project,
  value,
  onChange,
  disabled = false,
  pinned = NO_PINNED,
  kind = "MATERIAL_RECEIPT",
  record,
  materials = NO_MATERIALS,
}: {
  project: string;
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  /**
   * The record's links already made (the office's window): kept in the list
   * even once their request is 已完成 (JB313), so they can still be untaken.
   */
  pinned?: LinkableRequest[];
  /**
   * The record the list is for: a 材料进场 is not offered a 已完成 request
   * (JB313); a 材料退场 / 领用 is, marked 已完成 (audit A1).
   */
  kind?: RequestLinkRecordKind;
  /**
   * JB337 (客户 12-03 事项 15 「根据项目、材料名称、规格及单位，自动推荐符合条件的
   * MR，由工作人员确认关联」): the 材料进场 the list is for - its id on the
   * office's page, or the materials on the phone's form. The server marks
   * each MR 「推荐」 (listed first) or holding none of them (greyed, refused).
   * Nothing is ticked for the person: they confirm.
   */
  record?: string;
  materials?: RequestFitMaterial[];
}) {
  const t = useTranslations("jb279.link");
  const tFit = useTranslations("jb337.fit");
  const unitLabel = useUnitLabel();
  const [search, setSearch] = useState("");
  // What the list is judged against: nothing known yet keeps the plain key.
  const fitKey =
    kind === "MATERIAL_RECEIPT" ? (record ?? (materials.length ? JSON.stringify(materials) : "")) : "";
  const options = useQuery({
    // The 材料进场 lists keep their old key first, so a refusal's refresh
    // (`refreshLinkOptionsAfter`) still reaches every one of them.
    queryKey:
      kind === "MATERIAL_RECEIPT"
        ? fitKey
          ? ["material-request-links", "options", project, fitKey]
          : ["material-request-links", "options", project]
        : ["material-request-links", "options", project, kind],
    queryFn: () => getLinkableRequests(project, kind, kind === "MATERIAL_RECEIPT" ? { record, materials } : {}),
    enabled: Boolean(project),
    staleTime: 30_000,
  });
  const rows = useMemo(() => {
    const offered = options.data?.results ?? [];
    const known = new Set(offered.map((row) => row.id));
    // 「推荐」 first (the server's order); an MR holding none of the
    // delivery's materials last, greyed.
    return [...pinned.filter((row) => !known.has(row.id)), ...offered].sort(
      (a, b) => Number(a.fit === "none") - Number(b.fit === "none"),
    );
  }, [options.data, pinned]);
  const anyRecommended = rows.some((row) => row.fit === "recommended");
  // JB313: a request ticked on a form left open (a draft kept) that is
  // 已完成 now is no longer offered - said so, with one press to untick it;
  // sent anyway, the server refuses it by name.
  const known = new Set(rows.map((row) => row.id));
  const gone = options.isSuccess ? value.filter((id) => !known.has(id)) : [];
  const term = search.trim().toLowerCase();
  const shown = term
    ? rows.filter((row) =>
        `${row.request_no} ${row.request_kind_name} ${requestSummary(row, unitLabel)}`.toLowerCase().includes(term),
      )
    : rows;
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...value.filter((item) => item !== id), id] : value.filter((item) => item !== id));

  if (!project) return <p className="text-sm text-muted-foreground">{t("chooseProjectFirst")}</p>;
  if (options.isLoading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t("loading")}
      </p>
    );
  }
  if (options.isError) return <LoadFailed what={t("what")} onRetry={() => void options.refetch()} className="p-3" />;
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("none")}</p>;
  return (
    <div className="space-y-2" data-slot="request-link-picker">
      {rows.length > 6 ? (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="h-11 pl-9"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("search")}
          />
        </div>
      ) : null}
      {anyRecommended ? (
        <p className="text-xs text-muted-foreground" data-slot="request-link-recommended-help">
          {tFit("recommendedHelp")}
        </p>
      ) : null}
      <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
        {shown.map((row) => {
          const checked = value.includes(row.id);
          // JB337: 「完全不匹配的MR，禁止关联」 - greyed with the reason; one
          // already ticked can still be unticked.
          const refused = row.fit === "none";
          return (
            <li key={row.id} data-request-fit={row.fit ?? ""}>
              <label
                className={`flex min-h-12 items-start gap-3 px-3 py-2.5 ${
                  refused && !checked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/40"
                }`}
              >
                <Checkbox
                  className="mt-1"
                  checked={checked}
                  disabled={disabled || (refused && !checked)}
                  onCheckedChange={(next) => toggle(row.id, next === true)}
                  aria-label={row.request_no}
                />
                <span className="min-w-0 flex-1 space-y-1">
                  {row.fit === "recommended" ? (
                    <span className="flex flex-wrap items-center gap-2" data-slot="request-link-recommended">
                      <StatusBadge label={tFit("recommended")} tone="positive" />
                      {row.matched_lines && row.matched_lines.length > 0 ? (
                        <span className="text-xs text-muted-foreground">
                          {tFit("matched", {
                            lines: row.matched_lines
                              .map((line) =>
                                [
                                  line.material_name,
                                  line.specification,
                                  line.quantity ? `${line.quantity} ${unitLabel(line.unit)}` : "",
                                ]
                                  .filter(Boolean)
                                  .join(" "),
                              )
                              .join("、"),
                          })}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  <RequestLine row={row} />
                  {refused ? (
                    <span className="block text-xs font-medium text-destructive" data-slot="request-link-refused">
                      {tFit("none")}
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {value.length > 0 ? <p className="text-xs text-muted-foreground">{t("chosen", { count: value.length })}</p> : null}
      {gone.length > 0 ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-warning/10 px-2 py-1.5" data-slot="request-link-dropped">
          <span className="text-xs font-medium text-warning">{t("completedDropped", { count: gone.length })}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={() => onChange(value.filter((id) => known.has(id)))}
          >
            {t("completedUntick")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A 进场 / 退场 / 领用 record's linked requests on its office page, and the
 * 「关联申请」 window. Says plainly when none is linked: it cannot be archived.
 */
export function RecordRequestLinksPanel(props: { kind: RequestLinkRecordKind; recordId: string }) {
  // JB406: none with MR／其他申请 off.
  return useRequestsOff() ? null : <RecordLinksPanel {...props} />;
}

function RecordLinksPanel({ kind, recordId }: { kind: RequestLinkRecordKind; recordId: string }) {
  const t = useTranslations("jb279.link");
  const tLink337 = useTranslations("jb337.link");
  const df = useDateFormat();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState("");
  const state = useQuery({
    queryKey: recordRequestLinksKey(kind, recordId),
    queryFn: () => getRecordRequestLinks(kind, recordId),
  });
  const save = useMutation({
    mutationFn: () => setRecordRequestLinks(kind, recordId, chosen),
    onSuccess: (data) => {
      qc.setQueryData(recordRequestLinksKey(kind, recordId), data);
      // The 确认归档 button reads whether a link is missing.
      void qc.invalidateQueries({ queryKey: recordClosureKey(kind, recordId) });
      void qc.invalidateQueries({ queryKey: ["material-request-links", "request"] });
      setEditing(false);
      setError("");
    },
    onError: (reason) => {
      refreshLinkOptionsAfter(qc, reason);
      setError(reason instanceof ApiError ? reason.message : t("failed"));
    },
  });
  const data = state.data;
  return (
    <ShellPanel
      title={t("title")}
      data-record-request-links={kind}
      aside={
        data?.may_change ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setChosen(data.links.map((link) => link.id));
              setError("");
              setEditing(true);
            }}
          >
            <Link2 />
            {data.links.length ? t("change") : t("edit")}
          </Button>
        ) : null
      }
    >
      {state.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : state.isError || !data ? (
        <LoadFailed what={t("what")} onRetry={() => void state.refetch()} className="p-3" />
      ) : (
        <div className="space-y-2">
          {data.missing && !data.archived ? (
            <p role="status" className="rounded-md bg-warning/10 px-2 py-1.5 text-sm font-medium text-warning">
              {/* JB337: a 材料进场 with no MR may be archived on its own. */}
              {kind === "MATERIAL_RECEIPT" ? tLink337("missingReceipt") : t("missing")}
            </p>
          ) : null}
          {data.links.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {data.links.map((link) => (
                <li key={link.id}>
                  <Link
                    href={`/material-requests?record=${encodeURIComponent(link.id)}`}
                    className="flex items-start gap-3 px-3 py-2.5 hover:bg-muted/40"
                  >
                    <RequestLine row={link} />
                    {link.linked_by_name ? (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {t("linkedBy", { name: link.linked_by_name, when: df.dateTime(link.linked_at) })}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data.archived && data.links.length > 0 ? (
            <p className="text-xs text-muted-foreground">{t("lockedArchived")}</p>
          ) : null}
          {data.matches && data.matches.length > 0 ? <SpecCheck kind={kind} recordId={recordId} data={data} /> : null}
        </div>
      )}
      {editing && data ? (
        <Dialog open onOpenChange={(open) => !open && setEditing(false)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>{t("dialogTitle", { reference: data.reference })}</DialogTitle>
              <DialogDescription>{t("help")}</DialogDescription>
            </DialogHeader>
            <RequestLinkPicker
              project={data.project}
              value={chosen}
              onChange={setChosen}
              disabled={save.isPending}
              pinned={data.links}
              kind={kind}
              record={kind === "MATERIAL_RECEIPT" ? recordId : undefined}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditing(false)} disabled={save.isPending}>
                {t("cancel")}
              </Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Link2 />}
                {t("save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </ShellPanel>
  );
}

/** 「钢筋 Y12 300 吨」 for one MR line; 「没有规格」 where it has none. */
function optionLabel(option: SpecMatchOption, unitLabel: (unit: string) => string, noSpec: string): string {
  return [
    option.request_no,
    "·",
    option.material_name,
    option.specification || noSpec,
    option.quantity ? `${option.quantity} ${unitLabel(option.unit)}` : unitLabel(option.unit),
  ].join(" ");
}

const STATE_TONE = {
  exact: "positive",
  auto: "positive",
  chosen: "positive",
  pick: "warning",
  unit: "warning",
  none: "neutral",
} as const;

/**
 * JB302 (客户 11-28e): 「材料退场记录既然已经关联指定的 MR，系统就必须按照该 MR 对应的
 * 材料名称、规格及单位进行归类统计」「请完善关联逻辑及归档前的规格核对」.
 *
 * Under the record's linked requests: each material, what the record says and
 * the MR line 申请累计 counts it under. Where the system cannot tell (another
 * 规格, or several to choose from) the office chooses here, before 确认归档;
 * the record's own words never change.
 */
function SpecCheck({ kind, recordId, data }: { kind: RequestLinkRecordKind; recordId: string; data: RecordRequestLinks }) {
  const t = useTranslations("jb302");
  const unitLabel = useUnitLabel();
  const matches = data.matches ?? [];
  const editable = data.may_change && !data.archived;
  return (
    <div className="space-y-2 rounded-lg border p-3" data-slot="spec-check">
      <div className="space-y-0.5">
        <p className="text-sm font-semibold">{t("title")}</p>
        <p className="text-xs leading-5 text-muted-foreground">{t("help")}</p>
      </div>
      {data.spec_unmatched && !data.archived ? (
        <p role="status" className="rounded-md bg-warning/10 px-2 py-1.5 text-sm font-medium text-warning">
          {editable ? t("unsettled") : t("unsettledReadOnly")}
        </p>
      ) : null}
      <ul className="divide-y rounded-md border">
        {matches.map((row) => (
          <SpecCheckRow
            key={`${row.target}-${row.id}`}
            kind={kind}
            recordId={recordId}
            row={row}
            editable={editable}
            unitLabel={unitLabel}
          />
        ))}
      </ul>
    </div>
  );
}

function SpecCheckRow({
  kind,
  recordId,
  row,
  editable,
  unitLabel,
}: {
  kind: RequestLinkRecordKind;
  recordId: string;
  row: SpecMatch;
  editable: boolean;
  unitLabel: (unit: string) => string;
}) {
  const t = useTranslations("jb302");
  const qc = useQueryClient();
  const current = row.state === "chosen" ? (row.request_line?.id ?? "") : "";
  const [choice, setChoice] = useState(current);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: (line: string) => setRecordSpecMatch(kind, recordId, row.target, row.id, line),
    onSuccess: (next) => {
      qc.setQueryData(recordRequestLinksKey(kind, recordId), next);
      // 确认归档 reads whether a material still waits (`mr_spec`).
      void qc.invalidateQueries({ queryKey: recordClosureKey(kind, recordId) });
      void qc.invalidateQueries({ queryKey: ["material-request-links", "request"] });
      setChanging(false);
      setError("");
    },
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : t("failed")),
  });
  const noSpec = t("noSpec");
  const recorded = [
    row.material_name,
    row.specification || noSpec,
    row.quantity ? `${row.quantity} ${unitLabel(row.unit)}` : unitLabel(row.unit),
  ].join(" · ");
  const canChoose = editable && row.options.length > 0 && (row.state === "pick" || row.state === "chosen" || row.state === "auto");
  const asking = editable && row.options.length > 0 && (row.state === "pick" || changing);
  return (
    <li className="space-y-1.5 px-3 py-2.5" data-spec-match={row.state}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs text-muted-foreground">{t("position", { position: row.position })}</span>
        <span className="text-sm">
          <span className="text-muted-foreground">{t("recorded")}</span> {recorded}
        </span>
        <StatusBadge label={t(`state.${row.state}`)} tone={STATE_TONE[row.state]} />
      </div>
      {row.request_line ? (
        <p className="text-sm font-medium">
          {t("countedUnder")} {optionLabel(row.request_line, unitLabel, noSpec)}
        </p>
      ) : null}
      <p className="text-xs leading-5 text-muted-foreground">{t(`explain.${row.state}`)}</p>
      {asking ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={choice || undefined} onValueChange={setChoice} disabled={save.isPending}>
            <SelectTrigger className="h-11 w-full sm:max-w-md" aria-label={t("choose")}>
              <SelectValue placeholder={t("choose")} />
            </SelectTrigger>
            <SelectContent>
              {row.options.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {optionLabel(option, unitLabel, noSpec)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2">
            <Button
              className="h-11"
              onClick={() => save.mutate(choice)}
              disabled={!choice || choice === current || save.isPending}
              disabledReason={!choice ? t("chooseFirst") : choice === current ? t("sameChoice") : undefined}
            >
              {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
              {t("save")}
            </Button>
            {changing ? (
              <Button className="h-11" variant="outline" onClick={() => setChanging(false)} disabled={save.isPending}>
                {t("cancel")}
              </Button>
            ) : null}
          </div>
        </div>
      ) : canChoose ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setChoice(current);
            setError("");
            setChanging(true);
          }}
        >
          {t("change")}
        </Button>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </li>
  );
}

function recordStatusKey(row: LinkedRecord): string {
  if (row.kind === "RECEIPT") return `receipts.acceptance.status.${row.status}`;
  if (row.kind === "ISSUE") return `contractorOps.issue.status.${row.status}`;
  return `contractorOps.outgoingStatus.${row.status}`;
}

/**
 * On an MR / 其他申请's page: every linked 进场 / 退场 / 领用 (newest first, a
 * click opens the original) and, for a material request, each material's
 * 申请 against what its linked records add up to - 进场 compared with 申请,
 * 退场 and 领用 each on their own, nothing taken off anything.
 */
export function RequestLinkedRecordsPanel({ requestId }: { requestId: string }) {
  const t = useTranslations("jb279.records");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const unitLabel = useUnitLabel();
  const router = useRouter();
  const state = useQuery({
    queryKey: requestLinkedRecordsKey(requestId),
    queryFn: () => getRequestLinkedRecords(requestId),
  });
  if (state.isLoading) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (state.isError || !state.data) {
    return <LoadFailed what={t("what")} onRetry={() => void state.refetch()} className="p-3" />;
  }
  const { records, totals } = state.data;
  const quantity = (value: string | null, unit: string) => (value === null ? "—" : `${value} ${unitLabel(unit)}`);
  const status = (row: LinkedRecord) => {
    const key = recordStatusKey(row);
    return tRoot.has(key) ? tRoot(key) : row.status;
  };
  return (
    <div className="space-y-4" data-slot="request-linked-records">
      <p className="text-xs leading-5 text-muted-foreground">{t("help")}</p>
      {totals.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-sm font-semibold">{t("totalsTitle")}</p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("totals.material")}</TableHead>
                  <TableHead className="text-right">{t("totals.applied")}</TableHead>
                  <TableHead className="text-right">{t("totals.received")}</TableHead>
                  <TableHead className="text-right">{t("totals.outstanding")}</TableHead>
                  <TableHead className="text-right">{t("totals.returned")}</TableHead>
                  <TableHead className="text-right">{t("totals.issued")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {totals.map((row) => (
                  <TableRow key={`${row.material_name}|${row.specification}|${row.unit}`}>
                    <TableCell className="whitespace-normal">
                      {row.material_name}
                      {row.specification ? <span className="text-muted-foreground"> · {row.specification}</span> : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{quantity(row.applied_quantity, row.unit)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {quantity(row.received_quantity, row.unit)}
                      {Number(row.legacy_quantity ?? 0) > 0 ? (
                        <span className="block text-xs text-muted-foreground" data-slot="totals-legacy">
                          {tRoot("materialRequest.jb316.legacy", { quantity: row.legacy_quantity ?? "", unit: unitLabel(row.unit) })}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.over_quantity && Number(row.over_quantity) > 0
                        ? t("totals.overBy", { quantity: quantity(row.over_quantity, row.unit) })
                        : quantity(row.outstanding_quantity, row.unit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{quantity(row.returned_quantity, row.unit)}</TableCell>
                    <TableCell className="text-right tabular-nums">{quantity(row.issued_quantity, row.unit)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">{t("totalsHelp")}</p>
        </div>
      ) : null}
      {records.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("column.kind")}</TableHead>
                <TableHead>{t("column.reference")}</TableHead>
                <TableHead>{t("column.date")}</TableHead>
                <TableHead>{t("column.material")}</TableHead>
                <TableHead className="text-right">{t("column.quantity")}</TableHead>
                <TableHead>{t("column.status")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((row) => {
                const href = linkedRecordHref(row);
                return (
                  <TableRow
                    key={`${row.kind}-${row.id}`}
                    className="cursor-pointer align-top"
                    onClick={() => router.push(href)}
                    data-linked-record={row.kind}
                  >
                    <TableCell>{t(`kind.${row.kind}`)}</TableCell>
                    <TableCell>
                      <Link href={href} className="font-medium text-primary hover:underline" onClick={(event) => event.stopPropagation()}>
                        {row.reference}
                      </Link>
                    </TableCell>
                    <TableCell>{df.date(row.date)}</TableCell>
                    <TableCell className="whitespace-normal">
                      <ul className="space-y-0.5">
                        {row.materials.map((item, index) => (
                          <li key={index}>
                            {item.material_name}
                            {item.specification ? <span className="text-muted-foreground"> · {item.specification}</span> : null}
                            {!item.in_request ? (
                              <span className="ml-1.5 rounded bg-warning/10 px-1.5 py-0.5 text-xs text-warning">{t("notInRequest")}</span>
                            ) : null}
                            {item.counted_as ? (
                              <span className="block text-xs text-muted-foreground">
                                {tRoot("jb302.countedAs", {
                                  specification: item.counted_as.specification || tRoot("jb302.noSpec"),
                                  unit: unitLabel(item.counted_as.unit),
                                })}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <ul className="space-y-0.5">
                        {row.materials.map((item, index) => (
                          <li key={index}>
                            {quantity(item.quantity, item.unit)}
                            {item.applied_quantity !== null ? <span className="text-xs text-muted-foreground"> {t("appliedOnly")}</span> : null}
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                    <TableCell>
                      {status(row)}
                      {/* JB338 (客户 12-03 事项 19): not yet accepted - not counted above. */}
                      {row.kind === "RECEIPT" && row.status === "PENDING" ? (
                        <span className="block text-xs text-muted-foreground" data-slot="linked-record-not-counted">
                          {tRoot("jb337.totals.notCounted")}
                        </span>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

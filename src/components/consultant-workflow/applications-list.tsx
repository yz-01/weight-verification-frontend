"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ClipboardCheck,
  FileCheck2,
  FilePlus2,
  FileText,
  Images,
  KeyRound,
  Loader2,
  Search,
  Settings2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import {
  APPLICATION_FILTER_KEYS,
  ApplicationFilterFields,
  filterQuery,
  filtersFrom,
  tabHref,
  type ApplicationFilterKey,
} from "@/components/consultant-workflow/application-filters";

import { usePackList } from "@/components/contractor-ops/pack-collect";
import { PhotoThumb } from "@/components/shared/photo-thumb";
import { useAuth } from "@/components/providers/auth-provider";
import { ConsultantHowTo } from "@/components/consultant-workflow/consultant-how-to";
import { ConsultantFieldInbox } from "@/components/consultant-workflow/field-inbox";
import { ConsultantProjectPicker } from "@/components/consultant-workflow/project-scope-picker";
import { usePageProject } from "@/components/providers/current-project-provider";
import {
  NeedsActionChip,
  NeedsActionMarker,
  useNeedsActionParam,
} from "@/components/shared/needs-action";
import { FilterBar, ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { RecordNo } from "@/components/shared/record-no";
import { ExportButton } from "@/components/shared/export-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConsultantApplicationStatus } from "@/interfaces/consultant-workflow";
import { CONSULTANT_ASK_TYPES } from "@/lib/consultant-task-title";
import { useDateFormat } from "@/lib/dates";
import { useKeptFilters, useWriteSearchParams } from "@/lib/kept-filters";
import { exportConsultantApplications, getConsultantApplications } from "@/services/consultant-workflow.service";
import { exportFieldTasks, getFieldTasks } from "@/services/contractor-ops.service";

/**
 * `inbox` is 「待整理现场资料」 (2026-10 C1, Q2): what the site sent in for
 * the consultant and nobody has made into an application yet. It was its own
 * menu entry (「现场资料收件箱」); it is the first step of an application,
 * so it is a tab here - for the office that prepares applications.
 */
// JB236: "remedial_review" is the dashboard's 「整改待复核」; its tab shows only
// while it is the one open (a to-do, not a stage every application passes).
const STAGES = ["inbox", "all", "draft", "approval", "final", "archive", "remedial_review"] as const;
type ApplicationStage = (typeof STAGES)[number];

/** One status colour everywhere an application is listed (JB346: the
 * dashboard used to paint 「批准并要求整改」 green while the list said amber). */
export const tones: Record<
  ConsultantApplicationStatus,
  "neutral" | "positive" | "warning" | "danger" | "info"
> = {
  DRAFT: "neutral",
  SUBMITTED: "warning",
  APPROVED: "positive",
  APPROVED_WITH_REMEDIAL: "warning",
  REMEDIAL_ACCEPTED: "positive",
  WITHDRAWN: "neutral",
  REJECTED: "danger",
  REVISE_RESUBMIT: "warning",
  ARCHIVED: "info",
};

export function ConsultantApplicationsList() {
  const t = useTranslations("consultantWorkflow");
  const tRoot = useTranslations();
  const searchParams = useSearchParams();
  const { user, can } = useAuth();
  const df = useDateFormat();
  // 「待处理 N」 (2026-10-09): only the applications waiting for this
  // reader's review - the sidebar's number for 顾问申请.
  const [waitingOnly, setWaitingOnly] = useNeedsActionParam();
  // The 「待整理现场资料」 notice names the submission's project, so the
  // inbox opens on that site (C1, B4 audit #12).
  // For the contractor's office, the top bar's 「当前项目」 (B13), which the
  // notice's `?project=` moves.
  const [project, setProject] = usePageProject(searchParams.get("project") ?? "");
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const stageParam = searchParams.get("stage");
  const canOrganize =
    can("consultant.submit") &&
    !user?.is_field_staff &&
    user?.account_type !== "CONSULTANT";
  // JB203-11 (Lucas 11-16 audit): drafts are the contractor's, never a
  // consultant's, so a consultant gets no 「草稿」 tab that is always empty.
  const stages = STAGES.filter(
    (value) =>
      (value !== "inbox" || canOrganize) &&
      (value !== "draft" || user?.account_type !== "CONSULTANT") &&
      (value !== "remedial_review" || stageParam === value),
  );
  const stage: ApplicationStage = stages.includes(stageParam as ApplicationStage)
    ? (stageParam as ApplicationStage)
    : "all";
  const onProjectChange = useCallback((id: string) => setProject(id), [setProject]);
  const needsProject = user?.account_type === "CONSULTANT";
  // JB311: 申请类型 / 申请编号 / 材料名称及规格 / 顾问名称 / 日期, in the address
  // (a tab, a page, a refresh keep them) and kept for this person (JB300).
  const filters = filtersFrom(searchParams);
  const kept = useKeptFilters("consultant-applications", APPLICATION_FILTER_KEYS);
  const writeParams = useWriteSearchParams();
  const pageInAddress = Math.max(1, Number(searchParams.get("page")) || 1);
  const setFilter = useCallback(
    (key: ApplicationFilterKey, value: string) => writeParams({ [key]: value || undefined, page: undefined }),
    [writeParams],
  );
  const clearFilters = () =>
    writeParams({
      ...Object.fromEntries(APPLICATION_FILTER_KEYS.map((key) => [key, undefined])),
      page: undefined,
    });
  const serverFilters = filterQuery(stage, filters);
  // Audit A4: the page belongs to what was listed when it was chosen. The
  // top search box, the project (here or the top bar), the tab, 待处理 or a
  // filter changed since - page 1 of the new list, never page 3 of a list
  // that has one page now (the server 404'd 「Invalid page」).
  const scope = listScope({ project, search, stage, waitingOnly, filters: serverFilters });
  const [pageScope, setPageScope] = useState(scope);
  const page = pageFor(scope, pageScope, pageInAddress);
  // query-failure: only the tab's number; the tab itself says when it fails.
  const toOrganize = useQuery({
    queryKey: ["field-tasks", "to-organize", "count", project],
    queryFn: () =>
      getFieldTasks({ to_organize: "1", project: project || undefined, page_size: 1 }),
    enabled: canOrganize,
  });
  const rows = useQuery({
    queryKey: ["consultant-applications", project, search, stage, waitingOnly, serverFilters, page],
    queryFn: () =>
      getConsultantApplications({
        project: project || undefined,
        search: search || undefined,
        stage: stage === "all" ? undefined : stage,
        needs_action: waitingOnly ? "1" : undefined,
        ...serverFilters,
        page,
        page_size: PAGE_SIZE,
      }),
    enabled: kept.ready && stage !== "inbox" && (!needsProject || Boolean(project)),
  });
  // Multi Engine picks applications here too (2026-10-10, 补充 1): 「✅ 已打包
  // X 次」 on a row, and tick boxes while a package is being put together.
  const pack = usePackList({ kind: "CONSULTANT_APPLICATION" }, rows.data?.results ?? []);

  return (
    <div className="space-y-4">
      <ListHeader
        title={t("applications.title")}
        subtitle={t("applications.subtitle", { count: rows.data?.count ?? 0 })}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <NeedsActionChip
              count={rows.data?.needs_action_count}
              active={waitingOnly}
              onToggle={setWaitingOnly}
            />
            {stage !== "inbox" && (
              // The applications listed, as a file (H16, HD13).
              <ExportButton
                // His own 顾问申请 / 资料包 work: as before, 「导出」 or not (JB210).
                ownWork
                disabled={!rows.data?.count}
                disabledReason={t("applications.subtitle", { count: 0 })}
                title={t("applications.title")}
                onExport={(format) =>
                  exportConsultantApplications({
                    format,
                    title: t("applications.title"),
                    subtitle: t("applications.subtitle", { count: rows.data?.count ?? 0 }),
                    query: {
                      project: project || undefined,
                      search: search || undefined,
                      stage: stage === "all" ? undefined : stage,
                      needs_action: waitingOnly ? "1" : undefined,
                      ...serverFilters,
                    },
                    columns: [
                      { key: "application_no", label: tRoot("mySubmissions.field.application_no") },
                      { key: "project_name", label: t("field.project") },
                      { key: "application_type_label", label: t("field.applicationType") },
                      { key: "consultant_organization_name", label: t("field.consultantCompany") },
                      { key: "consultant_name", label: t("field.consultant") },
                      { key: "application_date", label: tRoot("mySubmissions.field.applied_at") },
                      {
                        key: "status",
                        label: tRoot("mySubmissions.field.approval_status"),
                        values: Object.fromEntries(
                          (["DRAFT", "SUBMITTED", "APPROVED", "APPROVED_WITH_REMEDIAL", "REMEDIAL_ACCEPTED", "REVISE_RESUBMIT", "REJECTED", "ARCHIVED"] as const).map(
                            (code) => [code, t(`status.${code}`)],
                          ),
                        ),
                      },
                      { key: "location", label: t("field.location") },
                    ],
                  })
                }
              />
            )}
            {stage === "inbox" && (
              // 待整理现场资料 as a file: the submissions waiting here (H16).
              <ExportButton
                // His own 顾问申请 / 资料包 work: as before, 「导出」 or not (JB210).
                ownWork
                disabled={!toOrganize.data?.count}
                disabledReason={t("inbox.empty")}
                title={t("inbox.what")}
                onExport={(format) =>
                  exportFieldTasks({
                    format,
                    title: t("inbox.what"),
                    query: { to_organize: "1", project: project || undefined },
                    columns: [
                      { key: "title", label: tRoot("contractorOps.field.title") },
                      // The phone's answer in words, not its code (JB215B, walk
                      // 11-17); an older 「MATERIAL」 is 材料申请, as the server files it.
                      {
                        key: "submission_category",
                        label: t("field.applicationType"),
                        values: {
                          ...Object.fromEntries(CONSULTANT_ASK_TYPES.map((code) => [code, tRoot(`fieldStaffPwa.consultantCapture.askOption.${code}`)])),
                          MATERIAL: tRoot("fieldStaffPwa.consultantCapture.askOption.MATERIAL_APPROVAL"),
                        },
                      },
                      { key: "project_name", label: t("field.project") },
                      { key: "created_by_name", label: tRoot("mySubmissions.field.requested_by") },
                      { key: "submitted_at", label: tRoot("contractorReports.column.submitted_at") },
                      { key: "work_location", label: t("field.location") },
                      { key: "instructions", label: tRoot("contractorOps.field.instructions") },
                      { key: "photo_count", label: tRoot("contractorOps.field.photos") },
                    ],
                  })
                }
              />
            )}
            {can("approval.review") && (
              <Button asChild variant="outline">
                <Link href="/approval-credential">
                  <KeyRound />
                  {t("credential.shortTitle")}
                </Link>
              </Button>
            )}
            {can("consultant.config") && (
              <Button asChild variant="outline">
                <Link href="/consultant-settings">
                  <Settings2 />
                  {t("settingsHub.title")}
                </Link>
              </Button>
            )}
            {can("consultant.submit") && (
              <Button asChild>
                <Link href="/consultant-applications/create">
                  <FilePlus2 />
                  {t("applications.create")}
                </Link>
              </Button>
            )}
          </div>
        }
      />

      <ConsultantHowTo
        // Open until the first application exists, so a first-time user
        // meets the three steps; folded after that, one click away.
        defaultOpen={!rows.isLoading && (rows.data?.count ?? 0) === 0}
        canConfigure={can("consultant.config")}
      />

      <FilterBar>
        <ConsultantProjectPicker
          value={project}
          onChange={onProjectChange}
          allowAll
        />
        <div className="relative min-w-0 flex-1 sm:min-w-60">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("applications.search")}
            className="pl-9"
          />
        </div>
        {stage !== "inbox" && (
          <ApplicationFilterFields
            stage={stage}
            project={project}
            filters={filters}
            onChange={setFilter}
            onClear={clearFilters}
          />
        )}
      </FilterBar>

      <nav
        aria-label={t("applications.stageLabel")}
        className={`surface-panel grid grid-cols-2 gap-2 rounded-xl p-2 ${
          stages.length === 6
            ? "sm:grid-cols-3 lg:grid-cols-6"
            : stages.length === 5
              ? "sm:grid-cols-5"
              : "sm:grid-cols-4"
        }`}
      >
        {stages.map((value) => {
          const Icon =
            value === "inbox"
              ? Images
              : value === "draft"
              ? FileText
              : value === "approval" || value === "remedial_review"
                ? ClipboardCheck
                : value === "final"
                  ? FileCheck2
                  : value === "archive"
                    ? Archive
                    : Search;
          // JB311: a tab keeps the filters chosen.
          const href = tabHref(value, filters);
          return (
            <Link
              key={value}
              href={href}
              aria-current={stage === value ? "page" : undefined}
              className={`flex min-h-14 min-w-0 items-center justify-center gap-2 rounded-lg px-3 text-center text-base font-semibold transition-colors ${
                stage === value
                  ? "bg-primary/12 text-tone-cyan-fg ring-1 ring-primary/35"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span>{t(`applications.stage.${value}`)}</span>
              {value === "inbox" && toOrganize.data?.count ? (
                <span className="rounded-full bg-primary px-1.5 text-xs tabular-nums text-primary-foreground">
                  {toOrganize.data.count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      {stage === "inbox" ? (
        <ConsultantFieldInbox project={project} focusedTaskId={searchParams.get("task")} />
      ) : needsProject && !project ? (
        <EmptyState text={t("state.chooseProject")} />
      ) : rows.isLoading ? (
        <div className="grid min-h-52 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : rows.isError ? (
        <EmptyState text={t("state.loadError")} danger />
      ) : !rows.data?.count ? (
        <EmptyState text={t("state.noApplications")} />
      ) : (
        <div className="overflow-hidden surface-panel rounded-xl">
          {pack.bar}
          <div className="divide-y">
            {rows.data.results.map((application) => (
              <div key={application.id} className="flex flex-wrap items-center sm:flex-nowrap">
                {pack.picking && <div className="flex items-center self-stretch pl-4">{pack.check(application.id)}</div>}
                <Link
                  href={`/consultant-applications/${application.id}`}
                  className="grid min-w-0 flex-1 gap-3 p-4 transition-colors hover:bg-muted/35 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_21rem] sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    {/* The linked site photograph (E3); the row is a link to
                        the application, so the picture is not a second one. */}
                    <PhotoThumb
                      coverUrl={application.cover_photo_url}
                      count={application.photo_count}
                      icon={ClipboardCheck}
                      reference={application.application_no}
                      openable={false}
                    />
                    <div className="min-w-0">
                      {/* Short number big, project small (2026-10 D4). The row is a link, so no copy button
                          inside it; the whole number is on hover. */}
                      <RecordNo
                        value={application.application_no}
                        projectCode={application.project_code}
                        copyable={false}
                      />
                      <p className="truncate text-sm text-muted-foreground">
                        {application.application_type_custom ||
                          application.application_type_label}
                        {/* Optional since 2026-10 (C1). */}
                        {application.discipline_custom || application.discipline_label
                          ? ` / ${application.discipline_custom || application.discipline_label}`
                          : null}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{application.project_name}</p>
                    <p className="truncate text-muted-foreground">
                      {application.consultant_organization_name} - {application.consultant_name}
                    </p>
                  </div>
                  {/* Fixed slots on a desk screen (2026-10-17): every row's
                      marker, date and status sit at the same x, whether or not
                      the row has a 待处理 marker. A phone keeps the plain line.
                      The status slot is 9rem (11-16): the longest status,
                      「已批准，需完成整改」, was cut off in the old 6rem. */}
                  <div className="flex items-center gap-3 sm:grid sm:grid-cols-[5.5rem_5.5rem_minmax(0,1fr)] sm:justify-items-start sm:gap-2">
                    <span className="contents sm:flex sm:min-w-0">
                      <NeedsActionMarker show={application.needs_action} />
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {df.date(application.application_date)}
                    </span>
                    <StatusBadge
                      label={t(`status.${application.status}`)}
                      tone={tones[application.status]}
                    />
                  </div>
                </Link>
                {pack.showColumn && (
                  <div className="flex w-full items-center px-4 pb-3 empty:hidden sm:w-40 sm:shrink-0 sm:pb-0 sm:empty:flex">
                    {pack.badge(application.id)}
                  </div>
                )}
              </div>
            ))}
          </div>
          {rows.data.count > PAGE_SIZE && (
            <ApplicationsPager
              page={page}
              count={rows.data.count}
              onPage={(next) => {
                setPageScope(scope);
                writeParams({ page: next > 1 ? String(next) : undefined });
              }}
            />
          )}
        </div>
      )}
      {pack.overlay}
    </div>
  );
}

/** What the list shows, as one text: a page is only kept while it is the same (audit A4). */
export function listScope(parts: {
  project: string;
  search: string;
  stage: string;
  waitingOnly: boolean;
  filters: Record<string, string | undefined>;
}): string {
  return JSON.stringify([
    parts.project,
    parts.search.trim(),
    parts.stage,
    parts.waitingOnly,
    Object.entries(parts.filters)
      .filter(([, value]) => value)
      .sort(([a], [b]) => a.localeCompare(b)),
  ]);
}

/** The page to ask for: the address's page while the list is the one it was chosen on, else 1. */
export function pageFor(scope: string, pageScope: string, pageInAddress: number): number {
  return scope === pageScope ? pageInAddress : 1;
}

/** The list's page size: the server pages a large archive (JB311). */
const PAGE_SIZE = 50;

function ApplicationsPager({
  page,
  count,
  onPage,
}: {
  page: number;
  count: number;
  onPage: (page: number) => void;
}) {
  const t = useTranslations("table");
  const common = useTranslations("common");
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(count, page * PAGE_SIZE);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3" data-applications-pager="">
      <span className="text-xs text-muted-foreground tabular-nums">
        {t("showing", { from, to, total: count })}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          disabledReason={page <= 1 ? common("alreadyFirstPage") : undefined}
          onClick={() => onPage(page - 1)}>
          {t("previous")}
        </Button>
        <span className="text-xs tabular-nums">
          {page} / {pages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= pages}
          disabledReason={page >= pages ? common("alreadyLastPage") : undefined}
          onClick={() => onPage(page + 1)}>
          {t("next")}
        </Button>
      </div>
    </div>
  );
}

function EmptyState({ text, danger = false }: { text: string; danger?: boolean }) {
  return (
    <div
      className={
        danger
          ? "rounded-xl border border-destructive/30 bg-destructive/5 p-10 text-center text-sm text-destructive"
          : "rounded-xl border border-dashed border-panel-border p-10 text-center text-sm text-muted-foreground"
      }
    >
      {text}
    </div>
  );
}

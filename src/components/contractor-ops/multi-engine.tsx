"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Eye,
  ExternalLink,
  FileText,
  FolderCog,
  Inbox,
  Loader2,
  Paperclip,
  Plus,
  Share2,
  Trash2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useSubcontractors } from "@/components/contractor-ops/claim-engine";
import {
  CLAIM_SETTLE_PERMISSION,
  CLAIM_TAB_STATE,
  ClaimSettleCell,
  ClaimSettleTable,
  ClaimSettleTabs,
  SundryAnomalyBanner,
  SundryAnomalyTag,
  SundryPaidBlock,
  SundryPayeeBlock,
  type SettleKind,
  claimSettleTabOf,
  useClaimWindows,
} from "@/components/contractor-ops/claim-settlements";
import { ReconciliationVouchers } from "@/components/contractor-ops/reconciliation-vouchers";
import { ReconcileSettleButton } from "@/components/contractor-ops/return-checks";
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import { useKeptFilters, useWriteSearchParams } from "@/lib/kept-filters";
import { useMoneyStep } from "@/lib/money-steps";
import {
  ClaimCategoriesDialog,
  ClaimInfoBlock,
  ClaimInfoFields,
  EMPTY_CLAIM_INFO,
  SendLog,
  usePackageSend,
  packageRecord,
  claimInfoPayload,
  periodLabel,
  sendStatusKeys,
  useClaimInfoReason,
  useClaimIsApplication,
  type ClaimInfoValue,
} from "@/components/contractor-ops/package-claim-parts";
import { usePackageRecordOpener } from "@/components/contractor-ops/package-record-opener";
import { ProjectFilter } from "@/components/contractor-ops/operations-workspaces";
import {
  AnswerLines,
  ExchangePanel,
  PackageTalkButton,
} from "@/components/contractor-ops/package-exchange";
import { ClaimFacetBlock } from "@/components/contractor-ops/package-claim-facet";
import { ClaimedByLine, ClaimScopeToggle } from "@/components/contractor-ops/package-claim-ledger";
import { PackTargetChooser } from "@/components/contractor-ops/pack-collect";
import {
  MoneyBlock,
  isMoneyType,
  packageStateLabel,
  progressLabel,
  progressTone,
} from "@/components/contractor-ops/package-review-loop";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import { useAuth } from "@/components/providers/auth-provider";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { useOnProjectChange, usePageProject } from "@/components/providers/current-project-provider";
import { ExportButton } from "@/components/shared/export-button";
import { FileActionButtons, useFileActions } from "@/components/shared/file-actions";
import { RecordAttachmentsPanel, recordAttachmentsKey } from "@/components/shared/record-attachments";
import { EmptyState, FieldWrapper, FilterBar, ListHeader, LoadFailed, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CategoryOptionItems } from "@/components/shared/category-options";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Shell } from "@/components/contractor-ops/package-shell";
import { PackageItemPictures } from "@/components/contractor-ops/package-item-pictures";
import { RemoveNextRoundFile } from "@/components/contractor-ops/package-sent-files";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { useClearSearchParam } from "@/hooks/use-url-selection";
import { useDateFormat } from "@/lib/dates";
import { packageKindName, withFixedFiles } from "@/lib/package-items";
import {
  PACKAGE_PROGRESS,
  PACKAGE_TYPES,
  packagePdfPending,
  type ArchiveRecordKind,
  type EvidencePackageDetail,
  type EvidencePackageRow,
  type PackageClaimInfo,
  type PackageItem,
  type PackageLayoutRow,
  type PackagePart,
  type PackageSelection,
  type PackageType,
} from "@/interfaces/contractor-ops";
import {
  addPackageItems,
  confirmEvidencePackage,
  createEvidencePackage,
  deleteEvidencePackage,
  evidencePackageFile,
  exportEvidencePackages,
  previewDraftPackage,
  previewEvidencePackage,
  rebuildPackagePdf,
  downloadPackageItem,
  getEvidencePackage,
  getEvidencePackages,
  getPackageCandidates,
  getPackageRecordParts,
  getProjectCategories,
  removePackageFile,
  removePackageItem,
  reorderPackageContents,
  updateEvidencePackage,
  updatePackageItem,
} from "@/services/contractor-ops.service";
import { clickOpensRow } from "@/components/shared/inside-row-control";

/**
 * Multi Engine - gather evidence from several columns into one PDF (T-235).
 *
 * Lucas 转述客户：「用来 export pdf 的，就是可以把文件整合在一起然后打包成 PDF」.
 *
 * ## This is not the archive queue
 *
 * 总栏目 (`archive-queue.tsx`) answers "what has nobody looked at yet", and
 * every record is in it whether anyone wants it or not. A package exists
 * because somebody deliberately chose these records - the choosing is the
 * content. Both list records; they mean completely different things, and
 * putting them on one screen would be the D-125 mistake again.
 *
 * ## A draft and a confirmed package are different objects
 *
 * A draft can be edited and deleted. A confirmed one cannot: it is the record
 * of why these documents were put together (D-138, D-142). So the screen never
 * draws an edit or delete control on a confirmed package and then refuses it -
 * it draws what is true for that package. `can_delete` and `can_return` come
 * from the server for exactly this reason.
 */

/**
 * Columns a package can draw from. Since JB193 (五 3) a day of 人员进场 is one
 * too: the project's day, as its own export prints it.
 */
const KINDS: ArchiveRecordKind[] = [
  "MATERIAL_RECEIPT",
  "MATERIAL_OUTGOING",
  "EQUIPMENT_MOVEMENT",
  "HAZARD",
  "WASTE_OUTGOING",
  "DISPOSAL_REQUEST",
  "PROGRESS",
  // JB193: 工程进度's 日报告.
  "DAILY_REPORT",
  "CONSULTANT_APPLICATION",
  // HD17: 杂费报销 records, packed as a Sundry Claim's sources.
  "SUNDRY_CLAIM",
  // J30-2: MR / 其他申请, once decided.
  "MATERIAL_REQUEST",
  // JB193: 文件档案 (archived ones) and 人员进场 by day.
  "DOCUMENT",
  "ATTENDANCE_DAY",
];

const PAGE_SIZE = 20;

/**
 * HD17 / H10: 「一套 Multi Engine，多种打包用途。Progress Claim 只是其中一种业务
 * 类型」. The six types are tabs over one list; Progress Claim's tab is the
 * claim screen it always was (period, 已进本期, 已 Claim, 收款), so /claims
 * lands here. Head office reads claims without reading packages, so it sees
 * that one tab only.
 */
/**
 * What the page keeps for the reader when it is left and opened again (JB300,
 * 客户 11-28d 事项 3: 「请保留用户已选择的期数，除非用户主动修改或清除筛选」): the
 * type tab, the Progress Claim filters and its 核对与结算 tab, in the address
 * and per person in this browser (`useKeptFilters`).
 */
export const MULTI_ENGINE_KEPT = ["type", "period", "claim_category", "subcontractor", "settle"] as const;

export function MultiEngineWorkspace() {
  const t = useTranslations("multiEngine");
  const { can } = useAuth();
  const asked = useSearchParams().get("type") as PackageType | null;
  const packages = can("package.view");
  const claims = can("claim.view");
  const kept = useKeptFilters("multi-engine", MULTI_ENGINE_KEPT);
  const write = useWriteSearchParams();
  const setType = (value: PackageType | "") => write({ type: value || undefined });
  // JB52 (客户 10-28 事项 5、13): the Progress Claim tab is a filter of the one
  // list. Who reads claims without packages reads only those packages.
  const type: PackageType | "" =
    !packages ? "PROGRESS_CLAIM" : asked && PACKAGE_TYPES.includes(asked) ? asked : "";

  return (
    <div className="flex flex-col gap-4">
      {packages && (
        <nav aria-label={t("type.label")} className="flex flex-wrap gap-1.5">
          {(["", ...PACKAGE_TYPES] as const)
            .filter((value) => value !== "PROGRESS_CLAIM" || claims || packages)
            .map((value) => (
              <button
                key={value || "all"}
                type="button"
                onClick={() => setType(value)}
                aria-current={type === value ? "true" : undefined}
                className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors pointer-coarse:h-10 ${
                  type === value
                    ? "border-primary/40 bg-primary/12 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {value ? t(`type.${value}`) : t("type.all")}
              </button>
            ))}
        </nav>
      )}
      <PackageList type={type} ready={kept.ready} />
    </div>
  );
}

function PackageList({ type, ready }: { type: PackageType | ""; ready: boolean }) {
  const t = useTranslations("multiEngine");
  const settleWords = useTranslations("jb298");
  const jb307 = useTranslations("jb307b");
  const loop = useTranslations("jb252");
  const formatter = useDateFormat();
  const { can } = useAuth();
  // The top bar's 「当前项目」 (B13): 「Multi Engine 又要选一次项目」 was the
  // client's complaint, so the list is on it and has no project box.
  const [project, setProject] = usePageProject();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  // `?package=` opens one: 「返回 Multi Engine」 from a module's list comes
  // back to the package it was collecting into (2026-10-10, 二 7), and a
  // record's 「已打包」 links here too. Closing takes it out of the address.
  const linked = useSearchParams().get("package");
  const clearLinked = useClearSearchParam("package");
  // An old CLM- claim's link (`?claim=`, notices, a category's records)
  // opens the package it raised (JB52 第 4 点).
  const linkedClaim = useSearchParams().get("claim");
  const clearClaim = useClearSearchParam("claim");
  // query-failure: a link that finds nothing leaves the list as it is; the api toasts the refusal.
  const claimPackage = useQuery({
    queryKey: ["claim-package-link", linkedClaim],
    queryFn: () => getEvidencePackages({ claim: linkedClaim ?? undefined, page_size: 1 }),
    enabled: Boolean(linkedClaim),
  });
  const [chosenId, setOpenId] = useState<string | null>(null);
  const openId = chosenId ?? linked ?? (linkedClaim ? (claimPackage.data?.results[0]?.id ?? null) : null);
  // Progress Claim filters (JB52 第 3 点): 期数, 分类, 分包商 - in the address
  // and kept (JB300), so leaving the page no longer empties them.
  const isClaimTab = type === "PROGRESS_CLAIM";
  // JB315 (客户 11-30 事项 5): Sundry Claim has the same 核对与结算 tabs.
  const isSundryTab = type === "SUNDRY_CLAIM";
  const isSettleTab = isClaimTab || isSundryTab;
  const settleKind: SettleKind = isSundryTab ? "SUNDRY" : "CLAIM";
  const params = useSearchParams();
  const writeParams = useWriteSearchParams();
  const period = params.get("period") ?? "";
  const claimCategory = params.get("claim_category") ?? "";
  const subcontractor = params.get("subcontractor") ?? "";
  // JB298: 待核对｜已核对｜已结算｜全部 Claim (全部 Claim = today's list).
  const settleTab = claimSettleTabOf(params.get("settle"));
  const settleState = isSettleTab && settleTab !== "all" ? CLAIM_TAB_STATE[settleTab] : undefined;
  const seesAmounts = useSeesAmounts();
  const claimWindows = useClaimWindows(settleKind);
  // JB307-5 (客户 11-28j: 「目前「全部类型」页面没有显示「核对与结算」按钮，进入
  // Progress Claim 分类后才出现」): 【核对与结算】 on 全部类型 too (it opens the
  // Progress Claim one). Who may: 「制作及发送资料包」 + 「金额查看」 + 「费用核对」
  // or 「结算确认」 (JB306) - anybody else sees it greyed with the reason.
  const settleWhere = isSettleTab || type === "";
  const checkStep = useMoneyStep("check");
  const settleStep = useMoneyStep("settle");
  const settleLocked = !can(CLAIM_SETTLE_PERMISSION)
    ? jb307("settleNoManage")
    : !seesAmounts
      ? jb307("settleNoAmounts")
      : checkStep.off && settleStep.off
        ? jb307("settleBothOff")
        : undefined;
  const settleFirstStep =
    isSettleTab && settleTab === "checked" ? "settle" : checkStep.off ? "settle" : "check";
  const [managingCategories, setManagingCategories] = useState(false);
  const claimFilters = isClaimTab
    ? {
        period: period || undefined,
        claim_category: claimCategory || undefined,
        subcontractor: subcontractor || undefined,
        settle_state: settleState,
      }
    : isSundryTab
      ? { settle_state: settleState }
      : {};
  // Page 1 of the next project, and the one open on the last project closes
  // (B13 audit #8).
  useOnProjectChange(project, () => {
    setPage(1);
    setOpenId(null);
  });
  // Another project's Claim 分类 is not this one's - cleared when the reader
  // moves to another project, never when the page opens.
  const seenProject = useRef(project);
  useEffect(() => {
    if (seenProject.current !== project) {
      const before = seenProject.current;
      seenProject.current = project;
      if (before && claimCategory) writeParams({ claim_category: undefined });
    }
  }, [project, claimCategory, writeParams]);
  const [creating, setCreating] = useState(false);
  // 收到的资料包 (J30-1): what the sites sent to head office in the system.
  // The notice opens the list with `?received=1`.
  const headOffice = can("project.view_all");
  const [received, setReceived] = useState(useSearchParams().get("received") === "1");
  const receivedOnly = headOffice && received;

  const query = useQuery({
    queryKey: ["evidence-packages", project, search, page, type, receivedOnly, ...(isSettleTab ? [claimFilters] : [])],
    // JB300: not before a kept choice is back in the address.
    enabled: ready,
    queryFn: () =>
      getEvidencePackages({
        project: project || undefined,
        search: search || undefined,
        type: type || undefined,
        received: receivedOnly ? 1 : undefined,
        ...claimFilters,
        page,
        page_size: PAGE_SIZE,
      }),
  });

  const rows = query.data?.results ?? [];
  const total = query.data?.count ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <ListHeader
        title={t("title")}
        subtitle={t("subtitle")}
        action={
          can("package.manage") || settleWhere || (isClaimTab && can("category.manage")) ? (
            <div className="flex flex-wrap gap-2">
              {/* JB298: 【核对与结算】, the equipment rental statements' button; JB307-5:
                  on 全部类型 too, and greyed with the reason for who may not. After
                  a step the Progress Claim tab shows where the claims went. */}
              {settleWhere && (
                <ReconcileSettleButton
                  kind={settleKind}
                  step={settleFirstStep}
                  permission={CLAIM_SETTLE_PERMISSION}
                  locked={settleLocked}
                  onChecked={() => {
                    writeParams({ type: isSundryTab ? "SUNDRY_CLAIM" : "PROGRESS_CLAIM", settle: "checked" });
                    setPage(1);
                  }}
                  onSettled={() => {
                    writeParams({ type: isSundryTab ? "SUNDRY_CLAIM" : "PROGRESS_CLAIM", settle: "settled" });
                    setPage(1);
                  }}
                />
              )}
              {/* 客户 10-28: 「这个应该是新增claim 分类，不是新增claim」 - where
                  「开一期 Claim」 was, the Claim categories. */}
              {isClaimTab && can("category.manage") && (
                <Button variant="outline" onClick={() => setManagingCategories(true)} data-claim-categories-button>
                  <FolderCog className="size-4" />
                  {t("claimCategories.button")}
                </Button>
              )}
              {can("package.manage") && (
                <Button onClick={() => setCreating(true)}>
                  <Plus className="size-4" />
                  {t("new")}
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      <FilterBar>
        <ProjectFilter
          value={project}
          onChange={(next) => {
            setProject(next);
            setPage(1);
          }}
        />
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder={t("searchPlaceholder")}
          className="w-full sm:w-72"
        />
        {isClaimTab && (
          <ClaimTabFilters
            project={project}
            period={period}
            category={claimCategory}
            subcontractor={subcontractor}
            onChange={(next) => {
              writeParams({
                period: next.period || undefined,
                claim_category: next.category || undefined,
                subcontractor: next.subcontractor || undefined,
              });
              setPage(1);
            }}
          />
        )}
        {headOffice ? (
          <Button
            type="button"
            variant={receivedOnly ? "default" : "outline"}
            aria-pressed={receivedOnly}
            data-received-packages
            onClick={() => {
              setReceived((current) => !current);
              setPage(1);
            }}
          >
            <Inbox className="size-4" />
            {t("received")}
          </Button>
        ) : null}
        {/* The packages listed, as a file (H16, HD13). */}
        <ExportButton
          disabled={total === 0}
          disabledReason={t("empty")}
          title={t("title")}
          onExport={(format) =>
            exportEvidencePackages({
              format,
              title: t("title"),
              query: {
                project: project || undefined,
                search: search || undefined,
                type: type || undefined,
                ...claimFilters,
              },
              columns: [
                { key: "package_no", label: t("export.number") },
                { key: "name", label: t("column.name") },
                {
                  key: "package_type",
                  label: t("column.type"),
                  values: Object.fromEntries(PACKAGE_TYPES.map((value) => [value, t(`type.${value}`)])),
                },
                { key: "project_name", label: t("column.project") },
                {
                  key: "state",
                  label: t("column.state"),
                  values: { DRAFT: t("state.DRAFT"), CONFIRMED: t("state.CONFIRMED") },
                },
                {
                  // JB252: 「审阅」 in the client's words, as the screen shows it.
                  key: "review_progress",
                  label: t("column.review"),
                  values: Object.fromEntries(
                    PACKAGE_PROGRESS.map((value) => [value, loop(`progress.${value}`)]),
                  ),
                },
                { key: "created_by_name", label: t("column.packedBy") },
                { key: "confirmed_by_name", label: t("export.confirmedBy") },
                { key: "created_at", label: t("column.when") },
                { key: "confirmed_at", label: t("export.confirmedAt") },
                { key: "recipient_count", label: t("export.recipients") },
                { key: "current_round", label: t("export.round") },
              ],
            })
          }
        />
      </FilterBar>

      {isSettleTab && (
        <ClaimSettleTabs
          kind={settleKind}
          tab={settleTab}
          onChange={(next) => {
            writeParams({ settle: next === "all" ? undefined : next });
            setPage(1);
          }}
        />
      )}

      {query.isLoading || (!ready && !query.data) ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("failed")}
        </p>
      ) : isSettleTab && settleTab !== "all" ? (
        <ClaimSettleTable
          kind={settleKind}
          tab={settleTab}
          rows={rows}
          onOpen={(id) => setOpenId(id)}
          onOpenCheck={claimWindows.openCheck}
          onOpenSettlement={claimWindows.openSettlement}
        />
      ) : rows.length === 0 ? (
        <EmptyState icon={Inbox} title={t("empty")} />
      ) : (
        <div className="surface-panel overflow-hidden rounded-xl">
          <Table className="min-w-[52rem]">
            <TableHeader>
              <TableRow>
                <TableHead>{t("column.name")}</TableHead>
                <TableHead>{t("column.type")}</TableHead>
                <TableHead>{t("column.project")}</TableHead>
                <TableHead className="text-right tabular">{t("column.items")}</TableHead>
                <TableHead>{t("column.state")}</TableHead>
                <TableHead>{t("column.review")}</TableHead>
                {isSettleTab && <TableHead>{settleWords("col.state")}</TableHead>}
                <TableHead>{t("column.packedBy")}</TableHead>
                <TableHead>{t("column.when")}</TableHead>
                <TableHead className="text-right">{t("column.action")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer"
                  onClick={(event) => {
                    if (clickOpensRow(event)) setOpenId(row.id);
                  }}
                >
                  <TableCell className="font-medium">
                    {row.package_no && (
                      <span className="block text-xs font-normal text-muted-foreground tabular">
                        {row.package_no}
                      </span>
                    )}
                    {row.name}
                    {/* JB315: a duplicate 杂费报销 - red 「异常」, the reason on hover. */}
                    <SundryAnomalyTag anomaly={row.sundry_anomaly} />
                    <ClaimLine info={row.claim_info} />
                    {row.remarks && (
                      <span className="block max-w-88 truncate text-xs font-normal text-muted-foreground">
                        {row.remarks}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {t(`type.${row.package_type ?? "OTHER"}`)}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.project_name}
                  </TableCell>
                  <TableCell className="text-right tabular">
                    {row.item_count}
                    {row.returned_count > 0 && (
                      <span className="ml-1.5 text-xs text-destructive">
                        {t("returnedCount", { count: row.returned_count })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    {/* JB252: 「已确认（已锁定）」 only means locked;
                        「已完成（已归档）」 once the loop is closed. */}
                    <StatusBadge
                      label={packageStateLabel(row, t, loop)}
                      tone={row.state === "CONFIRMED" ? "positive" : "neutral"}
                    />
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <SendStatusWords row={row} />
                    {(row.recipient_count ?? 0) > 0 && (
                      <span className="block text-xs">
                        {t("recipientCount", { count: row.recipient_count ?? 0 })}
                      </span>
                    )}
                  </TableCell>
                  {/* JB298: 全部 Claim's 结算状态 and its numbers. */}
                  {isSettleTab && (
                    <TableCell>
                      <ClaimSettleCell
                        row={row}
                        onOpenCheck={claimWindows.openCheck}
                        onOpenSettlement={claimWindows.openSettlement}
                      />
                    </TableCell>
                  )}
                  {/* H3 / HD20: 「是谁打包」 - who made it, who confirmed it. */}
                  <TableCell className="text-muted-foreground">
                    <span className="block">{row.created_by_name || "—"}</span>
                    {row.confirmed_by_name && (
                      <span className="block text-xs">
                        {t("confirmedByShort", { name: row.confirmed_by_name })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatter.dateTime(row.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setOpenId(row.id)}
                    >
                      {t("open")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {lastPage > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-muted-foreground">
            {t("pageOf", { page, pages: lastPage })}
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              disabledReason={t("firstPage")}
              onClick={() => setPage((current) => current - 1)}
            >
              {t("previous")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= lastPage}
              disabledReason={t("lastPage")}
              onClick={() => setPage((current) => current + 1)}
            >
              {t("next")}
            </Button>
          </div>
        </div>
      )}

      {creating && (
        <NewPackageDialog
          initialType={type || "OTHER"}
          initialProject={project}
          onClose={() => setCreating(false)}
          onCreated={(row) => {
            setCreating(false);
            setOpenId(row.id);
          }}
        />
      )}
      {openId && (
        <PackageSheet
          id={openId}
          onClose={() => {
            setOpenId(null);
            clearLinked();
            clearClaim();
          }}
        />
      )}
      {managingCategories && (
        <ClaimCategoriesDialog project={project} onClose={() => setManagingCategories(false)} />
      )}
      {claimWindows.windows}
    </div>
  );
}

function NewPackageDialog({
  initialType,
  initialProject,
  onClose,
  onCreated,
}: {
  initialType: PackageType;
  initialProject: string;
  onClose: () => void;
  onCreated: (row: EvidencePackageDetail) => void;
}) {
  const t = useTranslations("multiEngine");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [project, setProject] = useState(initialProject);
  const [name, setName] = useState("");
  const [packageType, setPackageType] = useState<PackageType>(initialType);
  // JB52 第 1 点: a Progress Claim's 期数 / 类型 / 分类 / 分包商; JB307-3: 类型 and
  // 分类 required, the 分包商 of a subcontractor's claim too.
  const [claimInfo, setClaimInfo] = useState<ClaimInfoValue>(EMPTY_CLAIM_INFO);
  const isClaim = packageType === "PROGRESS_CLAIM";
  const loop = useTranslations("jb252");
  // JB254: 申请金额（Claim Amount RM）on the two money types; the PIN is asked when filled.
  const [claimAmount, setClaimAmount] = useState("");
  const money = isMoneyType({ package_type: packageType });
  // JB340: a Sundry Claim's 付款对象（Payee）, optional (empty = the 报销人).
  const [sundryPayee, setSundryPayeeText] = useState("");
  const isSundry = packageType === "SUNDRY_CLAIM";
  const t340 = useTranslations("jb340");
  // JB309-1: a subcontractor's claim also names 施工分类 / 日期范围 / 期数 /
  // Claim No. and must carry its 申请金额.
  const application = useClaimIsApplication(project, claimInfo);
  const claimMissing = useClaimInfoReason(project, claimInfo, claimAmount);

  const create = useMutation({
    mutationFn: () =>
      createEvidencePackage({
        project,
        name,
        package_type: packageType,
        ...(isClaim ? claimInfoPayload(claimInfo, application) : {}),
        ...(isSundry && sundryPayee.trim() ? { claim_payee: sundryPayee.trim() } : {}),
        ...(money && claimAmount.trim() ? { claim_amount: claimAmount.trim() } : {}),
      }),
    onSuccess: (row) => {
      queryClient.invalidateQueries({ queryKey: ["evidence-packages"] });
      onCreated(row);
    },
  });

  return (
    <Shell title={t("newTitle")} onClose={onClose}>
      <div className="space-y-4 p-4">
        {/* The project is chosen once and cannot move afterwards, because the
            records inside come from this project's columns (D-143). Said here
            rather than discovered when adding a record is refused. */}
        <p className="rounded-lg border border-dashed border-panel-border bg-muted/30 p-3 text-xs text-muted-foreground">
          {t("oneProjectHelp")}
        </p>
        <FieldWrapper label={t("type.label")} required hint={t("type.help")}>
          <TypePicker value={packageType} onChange={setPackageType} />
        </FieldWrapper>
        <FieldWrapper label={t("field.project")} required>
          <ProjectPicker
            value={project}
            onValueChange={(next) => {
              setProject(next);
              // A category belongs to its project.
              setClaimInfo((current) => ({ ...current, fields: { ...current.fields, category: "", otherName: "" } }));
            }}
            placeholder={t("field.selectProject")}
          />
        </FieldWrapper>
        <FieldWrapper label={t("field.name")} required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t("field.namePlaceholder")}
          />
        </FieldWrapper>
        {isClaim && <ClaimInfoFields project={project} value={claimInfo} onChange={setClaimInfo} />}
        {isSundry && (
          <FieldWrapper label={t340("payee")} hint={t340("payeeHint")}>
            <Input
              value={sundryPayee}
              maxLength={120}
              placeholder={t340("payeePlaceholder")}
              onChange={(event) => setSundryPayeeText(event.target.value)}
              data-slot="new-sundry-payee"
            />
          </FieldWrapper>
        )}
        {money && (
          <FieldWrapper label={loop("money.claim")} required={isClaim && application} hint={loop("money.pinHint")}>
            <Input
              inputMode="decimal"
              className="w-48"
              placeholder={loop("money.placeholder")}
              value={claimAmount}
              onChange={(event) => setClaimAmount(event.target.value)}
              data-new-claim-amount
            />
          </FieldWrapper>
        )}
      </div>
      <footer className="flex flex-col-reverse gap-2 border-t border-panel-border bg-muted p-4 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="outline" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button
          requires={[
            [project, t("field.project")],
            [name.trim(), t("field.name")],
          ]}
          disabled={create.isPending || (isClaim && Boolean(claimMissing))}
          disabledReason={project && name.trim() ? (isClaim && claimMissing ? claimMissing : common("saving")) : undefined}
          onClick={() => create.mutate()}
        >
          {common("create")}
        </Button>
      </footer>
    </Shell>
  );
}

/** The six types as buttons; Progress Claim is one of them (JB52). */
function TypePicker({
  value,
  onChange,
}: {
  value: PackageType;
  onChange: (next: PackageType) => void;
}) {
  const t = useTranslations("multiEngine");
  const words = useTranslations("jb331");
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {PACKAGE_TYPES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={`min-h-10 rounded-lg border px-3 py-1.5 text-left text-sm font-medium transition-colors ${
              value === option
                ? "border-primary/40 bg-primary/12 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {t(`type.${option}`)}
          </button>
        ))}
      </div>
      {/* JB327 (客户 12-03 事项 5): 「安全管理资料」 covers these three. */}
      {value === "SAFETY_INCIDENT" && (
        <p className="text-xs text-muted-foreground" data-safety-type-hint>
          {words("safetyTypeHint")}
        </p>
      )}
    </div>
  );
}

/**
 * One package, opened: its records, and what can still be done to it.
 *
 * Everything on this panel is decided by the package's own state rather than
 * by the person's role, because the state is what actually governs: a
 * confirmed package refuses edits from everyone, including the person who made
 * it.
 */
export function PackageSheet({ id, onClose }: { id: string; onClose: () => void }) {
  // 【重新发送】 (JB189): 「重新发送自 PKG-…」 and 「已重新发送：PKG-…」 open the
  // other package in this same window; the window it was opened as comes
  // back when the page opens another.
  const [jump, setJump] = useState<{ from: string; to: string } | null>(null);
  const shown = jump && jump.from === id ? jump.to : id;
  return (
    <PackageWindowContent
      key={shown}
      id={shown}
      onClose={onClose}
      onOpenPackage={(next) => setJump({ from: id, to: next })}
    />
  );
}

function PackageWindowContent({
  id,
  onClose,
  onOpenPackage,
}: {
  id: string;
  onClose: () => void;
  onOpenPackage: (id: string) => void;
}) {
  const t = useTranslations("multiEngine");
  const loop = useTranslations("jb252");
  const jb331 = useTranslations("jb331");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const formatter = useDateFormat();
  const { can } = useAuth();
  // 「添加资料」 first asks which column, and goes to that module's own list
  // (2026-10-10, 二 1-2); the simple list in this dialog stays one press away.
  const [choosing, setChoosing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ticking, setTicking] = useState<PackageItem | null>(null);
  // 「上传资料」 (JB30): the upload form under the two buttons.
  const [uploading, setUploading] = useState(false);
  // JB49: each record opens in full over the package.
  const opener = usePackageRecordOpener();
  const [remarks, setRemarks] = useState("");
  /*
   * `null` rather than `""` until somebody types: the box shows the package's
   * own name until then, and an empty string here would read as "the name was
   * cleared" and grey out Save on a box that visibly has text in it.
   */
  const [name, setName] = useState<string | null>(null);

  const detail = useQuery({
    queryKey: ["evidence-packages", "detail", id],
    queryFn: () => getEvidencePackage(id),
    // JB331-7: while its PDF is made in the background the page asks again,
    // so it updates by itself when the PDF is ready (the bell says so too).
    refetchInterval: (query) => (query.state.data?.pdf_state === "BUILDING" ? 4000 : false),
  });
  const data = detail.data;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["evidence-packages"] });
  };
  // 【重新生成】 (JB331-7): the PDF that failed, made again.
  const rebuild = useMutation({
    mutationFn: () => rebuildPackagePdf(id),
    onSuccess: refresh,
  });
  // 「PDF 生成中…好了会通知你」 / 「PDF 没有生成成功」: 预览 / 导出 / 发送 / 打印 wait.
  const pdfWaiting = data ? packagePdfPending(data) : false;
  const pdfReason = data?.pdf_state === "FAILED" ? jb331("pdfFailed") : jb331("pdfBuilding");
  // 「对外分享」 (JB51), the system's one 发送 since JB64: 「发给谁？」, the
  // PIN, the share window, 「发出去了吗？」.
  const packageSend = usePackageSend(data, refresh);

  const remove = useMutation({
    mutationFn: (item: string) => removePackageItem(id, item),
    onSuccess: refresh,
  });
  /*
   * The order of the merged PDF: the records and the files uploaded from the
   * computer in one list (JB63, 客户 10-28: 「所有上传文件及系统业务记录，都
   * 可以自由调整排列顺序，放在最前面、中间或最后面」). Buttons rather than
   * drag-and-drop: this is used on a laptop in a site office and occasionally
   * on a tablet, and a drag target that is a few pixels off is a reorder
   * nobody can undo once the package is confirmed.
   */
  const layout: PackageLayoutRow[] =
    data?.layout ?? (data?.items ?? []).map((entry) => ({ kind: "item" as const, id: entry.id }));
  const itemsById = new Map((data?.items ?? []).map((entry) => [entry.id, entry]));
  // JB307-2: the files uploaded for the next round, which the project manager
  // may still take off before 「重新签名提交」 (the server says so again).
  // A draft's own uploads too (「确认前可以删除」); a Claim's letter is the
  // Claim's, not deleted here.
  const draftFiles = data?.state === "DRAFT" && can("package.manage");
  const nextRoundFiles = new Set(
    data?.takes_supplements || draftFiles
      ? layout.flatMap((row) =>
          row.kind === "file" && !row.letter && (draftFiles || row.next_round) ? [row.id] : [],
        )
      : [],
  );
  const refreshFiles = () => {
    refresh();
    queryClient.invalidateQueries({ queryKey: recordAttachmentsKey("EVIDENCE_PACKAGE", id) });
  };
  const reorder = useMutation({
    mutationFn: (order: { kind: "item" | "file"; id: string }[]) => reorderPackageContents(id, order),
    onSuccess: refresh,
  });

  const moveTo = (index: number, target: number) => {
    const order = layout.map((row) => ({ kind: row.kind, id: row.id }));
    if (target < 0 || target >= order.length || target === index) return;
    const [row] = order.splice(index, 1);
    order.splice(target, 0, row);
    reorder.mutate(order);
  };
  const last = layout.length - 1;
  // 移到最前 · 上移 · 下移 · 移到最后 - each with its words on hover and for
  // a screen reader.
  const moveButtons = (index: number) => (
    <div className="flex gap-1" data-move-buttons>
      {(
        [
          ["moveFirst", ArrowUpToLine, 0, index === 0, "alreadyFirst"],
          ["moveUp", ArrowUp, index - 1, index === 0, "alreadyFirst"],
          ["moveDown", ArrowDown, index + 1, index === last, "alreadyLast"],
          ["moveLast", ArrowDownToLine, last, index === last, "alreadyLast"],
        ] as const
      ).map(([label, Icon, target, off, reason]) => (
        <Button
          key={label}
          size="icon-sm"
          variant="ghost"
          aria-label={t(label)}
          title={t(label)}
          disabled={off || reorder.isPending}
          disabledReason={t(reason)}
          onClick={() => moveTo(index, target)}
        >
          <Icon className="size-4" />
        </Button>
      ))}
    </div>
  );
  // JB63: 「打包前能够预览完整资料」 - the whole draft as one PDF, looked at only.
  const draftFile = useFileActions();
  /*
   * The name is typed in the create dialog, before the package contains
   * anything - so what it turned out to be is only known later. Without this
   * the only way to fix a name is to delete the package and pick every record
   * again, which is why the endpoint is reachable from here rather than from
   * nowhere.
   */
  const rename = useMutation({
    mutationFn: () => updateEvidencePackage(id, { name: (name ?? data?.name ?? "").trim() }),
    onSuccess: () => {
      setName(null);
      refresh();
    },
  });
  // JB252: 「项目经理完成资料打包后，必须电子签名，才能确认锁定并提交审核」.
  const [signature, setSignature] = useState<File | undefined>();
  const confirm = useMutation({
    mutationFn: () => confirmEvidencePackage(id, remarks || data?.remarks || "", signature!),
    onSuccess: () => {
      setSignature(undefined);
      refresh();
    },
  });
  // JB254: 申请金额 while a draft - the server asks for the PIN.
  const [claimAmount, setClaimAmount] = useState<string | null>(null);
  const saveAmount = useMutation({
    mutationFn: () => updateEvidencePackage(id, { claim_amount: (claimAmount ?? "").trim() }),
    onSuccess: () => {
      setClaimAmount(null);
      refresh();
    },
  });
  const retype = useMutation({
    mutationFn: (next: PackageType) => updateEvidencePackage(id, { package_type: next }),
    onSuccess: refresh,
  });
  const drop = useMutation({
    mutationFn: () => deleteEvidencePackage(id),
    onSuccess: () => {
      refresh();
      onClose();
    },
  });

  const isDraft = data?.state === "DRAFT";
  const openItem = (item: PackageItem) => {
    if (!data) return;
    opener.open(item.record_kind as ArchiveRecordKind, item.record_id, {
      reference: item.reference,
      project_id: data.project,
      project_name: data.project_name,
    });
  };

  return (
    <Shell title={data?.name ?? t("title")} onClose={onClose}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {detail.isLoading ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : detail.isLoadingError || !data ? (
          <p role="alert" className="text-sm text-destructive">
            {t("failed")}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {data.package_no ? `${data.package_no} · ` : ""}
              {t(`type.${data.package_type ?? "OTHER"}`)} · {data.project_name} ·{" "}
              {packageStateLabel(data, t, loop)} · <SendStatusWords row={data} inline />
              {(data.current_round ?? 0) > 1 && <> · {t("exchange.round", { n: data.current_round ?? 0 })}</>}
            </p>
            {/* H3 / HD20: 「是谁打包」. */}
            <p className="text-xs text-muted-foreground">
              {t("packedBy", { name: data.created_by_name || "—", when: formatter.dateTime(data.created_at) })}
              {data.confirmed_at && (
                <>
                  {" · "}
                  {t("confirmedBy", {
                    name: data.confirmed_by_name || "—",
                    when: formatter.dateTime(data.confirmed_at),
                  })}
                </>
              )}
            </p>
            {/* JB189 (客户 11-13): 「沟通」 bound to this PKG number - to
                「沟通记录」 on the recipient's own thread - and the packages
                a 【重新发送】 links, each opening the other. */}
            <div className="flex flex-wrap items-center gap-2" data-package-talk-row>
              <PackageTalkButton packageNo={data.package_no ?? ""} recipients={data.recipients ?? []} />
              {data.resent_from && (
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto px-0"
                  onClick={() => onOpenPackage(data.resent_from!.id)}
                  data-resent-from
                >
                  {t("exchange.resentFrom", { number: data.resent_from.package_no })}
                </Button>
              )}
            </div>
            {(data.resends ?? []).length > 0 && (
              <ul className="space-y-0.5" data-package-resends>
                {(data.resends ?? []).map((row) => (
                  <li key={row.id}>
                    <Button
                      size="sm"
                      variant="link"
                      className="h-auto whitespace-normal px-0 text-left"
                      onClick={() => onOpenPackage(row.id)}
                    >
                      {t("exchange.resentTo", {
                        number: row.package_no,
                        date: formatter.date(row.confirmed_at),
                        name: row.recipient_name || (row.recipient_kind ? t(`exchange.kind.${row.recipient_kind}`) : "—"),
                      })}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {/* JB52: a Progress Claim's 期数 / 类型 / 分类 / 分包商 - no amount,
                no 收款 (「MSE Trace 不算工程款」; the data is kept). A Sundry
                Claim package still adds up its sundry claims. */}
            {data.package_type === "PROGRESS_CLAIM" && (
              <ClaimInfoBlock
                pkg={data}
                canEdit={isDraft && can("package.manage")}
                onChanged={refresh}
                onOpenPackage={onOpenPackage}
              />
            )}
            {/* JB315 第 3 点: 「异常」 on top of the window too. */}
            {data.package_type === "SUNDRY_CLAIM" && <SundryAnomalyBanner anomaly={data.sundry_anomaly} />}
            {/* JB340 (客户 12-03 事项 18): 付款对象（Payee） - who is paid. */}
            {data.package_type === "SUNDRY_CLAIM" && (
              <SundryPayeeBlock pkg={data} canEdit={isDraft && can("package.manage")} onChanged={refresh} />
            )}
            {data.claim && data.package_type === "SUNDRY_CLAIM" && (
              <ClaimFacetBlock facet={data.claim} onChanged={refresh} />
            )}
            {/* JB254 (客户 11-24b 事项 1): 申请金额 - typed with the PIN while a
                draft; afterwards with the approved amount and the difference. */}
            {isMoneyType(data) &&
              (isDraft && can("package.manage") ? (
                <FieldWrapper label={loop("money.claim")} hint={loop("money.pinHint")}>
                  <div className="flex gap-2" data-claim-amount>
                    <Input
                      inputMode="decimal"
                      className="w-48"
                      placeholder={loop("money.placeholder")}
                      value={claimAmount ?? data.claim_amount ?? ""}
                      onChange={(event) => setClaimAmount(event.target.value)}
                    />
                    <Button
                      variant="outline"
                      disabled={claimAmount === null || saveAmount.isPending}
                      disabledReason={loop("money.claim")}
                      onClick={() => saveAmount.mutate()}
                    >
                      {loop("money.save")}
                    </Button>
                  </div>
                </FieldWrapper>
              ) : (
                <MoneyBlock pkg={data} />
              ))}
            {/* JB307-7 (客户 11-28j 第 7 点): 核对与结算 back on the package -
                amounts, 凭证编号, the vouchers (查看 / 预览 / 打印 / 下载), who
                and when; a locked line without 「金额查看」. */}
            {(data.package_type === "PROGRESS_CLAIM" || data.package_type === "SUNDRY_CLAIM") &&
            data.reconciliation ? (
              <ReconciliationVouchers links={data.reconciliation} />
            ) : null}
            {/* JB315: 杂费报销 paid in 杂费报销 itself - 「已结算（在杂费报销付款）」,
                with who paid, when and the 付款凭证 (on the claim). */}
            {data.package_type === "SUNDRY_CLAIM" ? (
              <SundryPaidBlock rows={data.claim_settlement?.paid_in_sundry} projectId={data.project} />
            ) : null}

            {data.pdf_state === "BUILDING" && (
              <p
                className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm"
                data-package-pdf-state="BUILDING"
              >
                <Loader2 className="size-4 animate-spin" />
                {jb331("pdfBuilding")}
              </p>
            )}
            {data.pdf_state === "FAILED" && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                data-package-pdf-state="FAILED"
              >
                <span className="flex-1">{jb331("pdfFailed")}</span>
                {can("package.manage") && (
                  <Button size="sm" variant="outline" disabled={rebuild.isPending} onClick={() => rebuild.mutate()}>
                    {rebuild.isPending ? <Loader2 className="animate-spin" /> : null}
                    {jb331("rebuild")}
                  </Button>
                )}
              </div>
            )}
            {data.merge_report.length > 0 && (
              /* Named, not counted. A package that quietly lost two pages is
                 handed on as complete (D-141). */
              <div
                role="alert"
                className="space-y-1 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm"
              >
                <p className="font-medium">{t("mergeReportTitle")}</p>
                <ul className="list-inside list-disc text-xs">
                  {data.merge_report.map((note) => (
                    <li key={`${note.item_id}:${note.reason}`}>
                      {note.reference} —{" "}
                      {note.reason === "build_failed" ? jb331("buildFailed") : t(`mergeReason.${note.reason}`)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <FieldWrapper
              label={t("field.contents")}
              required={isDraft}
              hint={isDraft && can("package.manage") ? t("orderHint") : undefined}
            >
              {/* JB331 (客户 12-03 事项 9-11): 「直接调用各业务模块原有的完整 PDF 进行合并」. */}
              {isDraft && (
                <p className="mb-2 text-xs text-muted-foreground" data-whole-pdf-note>
                  {jb331("wholePdf")}
                </p>
              )}
              {layout.length === 0 ? (
                <p className="rounded-lg border border-dashed bg-muted/20 p-4 text-sm text-muted-foreground">
                  {t("noItems")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {layout.map((row, index) => {
                    if (row.kind === "file") {
                      return (
                        <li key={`file:${row.id}`} className="rounded-lg border border-dashed p-3" data-package-file>
                          <div className="flex flex-wrap items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 font-medium">
                                <span className="tabular-nums text-muted-foreground">{index + 1}.</span>
                                <Paperclip className="size-4 shrink-0 text-muted-foreground" />
                                <span className="truncate" title={row.name}>
                                  {row.name}
                                </span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {t(row.letter ? "layoutLetter" : "layoutUpload")} · {row.uploaded_by_name || "—"} ·{" "}
                                {formatter.dateTime(row.uploaded_at)}
                                {row.next_round && <> · {loop("supplement.nextRoundFile")}</>}
                              </p>
                            </div>
                            {isDraft && can("package.manage") && moveButtons(index)}
                            {nextRoundFiles.has(row.id) && (
                              /* JB307-2 (客户 11-28j 事项 2): taken off before 「重新签名提交」. */
                              <RemoveNextRoundFile
                                draft={draftFiles}
                                name={row.name}
                                onRemove={() => removePackageFile(id, row.id)}
                                onRemoved={refreshFiles}
                              />
                            )}
                          </div>
                        </li>
                      );
                    }
                    const item = itemsById.get(row.id);
                    if (!item) return null;
                    return (
                    <li
                      key={item.id}
                      className="cursor-pointer rounded-lg border p-3 transition-colors hover:bg-muted/30"
                      data-package-item
                      onClick={(event) => {
                        // JB49: the card opens the whole record; its photos,
                        // buttons and links keep their own press.
                        if (!item.source_missing && clickOpensRow(event)) openItem(item);
                      }}
                    >
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">
                            <span className="tabular-nums text-muted-foreground">{index + 1}. </span>
                            {item.reference || packageKindName(t, item)}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {packageKindName(t, item)} ·{" "}
                            {t("partsSummary", {
                              fields: item.fields.length,
                              photos: item.photos.length,
                              documents: item.documents.length,
                              files: (item.files ?? []).length,
                            })}
                          </p>
                          <PackageItemPictures
                            reference={item.reference}
                            photos={item.photos}
                            documents={item.documents}
                          />
                          {item.source_missing && (
                            <p className="text-xs text-destructive">
                              {t("sourceMissing")}
                            </p>
                          )}
                          {item.review_state === "RETURNED" && (
                            <p className="mt-1 rounded border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
                              {t("returnedWithReason", {
                                reason: item.returned_reason,
                              })}
                            </p>
                          )}
                          {item.review_state === "ACCEPTED" && (
                            <p className="mt-1 text-xs text-primary">
                              {t("itemAccepted")}
                            </p>
                          )}
                          {(item.round_no ?? 1) > 1 && (
                            <p className="text-xs text-muted-foreground">
                              {t("exchange.newInRound", { n: item.round_no ?? 1 })}
                            </p>
                          )}
                          <AnswerLines answers={item.answers ?? []} />
                        </div>
                        {!item.source_missing && (
                          <Button size="sm" variant="outline" onClick={() => openItem(item)}>
                            <ExternalLink className="size-4" />
                            {t("openRecord")}
                          </Button>
                        )}
                        {isDraft && can("package.manage") && (
                          <div className="flex flex-wrap items-center gap-2">
                            {moveButtons(index)}
                            {/* JB331 (客户 12-03 事项 9-11): each record goes in as its own
                                complete PDF, so there are no parts to tick any more -
                                no 「选择」 here (the line above the list says so). */}
                            {/* One record on its own (T-348). 客户举例「DO 可以
                                直接 export」 - the whole bundle download below is
                                untouched; this is for the case where sending
                                forty pages and naming a page number was the only
                                way to hand over one delivery order. */}
                            <ExportButton
                              size="sm"
                              formats={["pdf"]}
                              label={t("exportOne")}
                              title={item.reference}
                              record={{ kind: item.record_kind, id: item.record_id }}
                              onExport={() =>
                                downloadPackageItem(id, item.id, item.reference)
                              }
                            />
                            {/* Outlined in the destructive colour as every
                                removal on a record, at the row's size (JB166). */}
                            <Button
                              size="sm"
                              variant="outline-destructive"
                              disabled={remove.isPending}
                              onClick={() => remove.mutate(item.id)}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                        )}
                      </div>
                    </li>
                    );
                  })}
                </ul>
              )}
            </FieldWrapper>

            {isDraft && can("package.manage") && (
              <>
                <FieldWrapper label={t("type.label")} hint={t("type.help")}>
                  <TypePicker
                    value={data.package_type ?? "OTHER"}
                    onChange={(next) => {
                      if (next !== data.package_type) retype.mutate(next);
                    }}
                  />
                </FieldWrapper>
                <FieldWrapper label={t("field.name")} required hint={t("renameHelp")}>
                  <div className="flex gap-2">
                    <Input
                      value={name ?? data.name}
                      onChange={(event) => setName(event.target.value)}
                    />
                    <Button
                      variant="outline"
                      requires={[[(name ?? data.name).trim(), t("field.name")]]}
                      disabled={rename.isPending}
                      onClick={() => rename.mutate()}
                    >
                      {t("rename")}
                    </Button>
                  </div>
                </FieldWrapper>
                {/* 客户 10-26 事项 6: 「multi engine 打包增加一个上传资料的位置」 -
                    records already in the system on the left, files from the
                    computer on the right; both go into the merged PDF. */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => setChoosing(true)}
                  >
                    <Plus className="size-4" />
                    {t("addRecords")}
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full"
                    data-action="upload-files"
                    onClick={() => setUploading(true)}
                  >
                    <Upload className="size-4" />
                    {t("uploads.add")}
                  </Button>
                </div>
                <RecordAttachmentsPanel
                  kind="EVIDENCE_PACKAGE"
                  recordId={data.id}
                  title={t("uploads.title")}
                  hint={t("uploads.hint")}
                  hideWhenEmpty
                  adding={uploading}
                  onAddingChange={setUploading}
                  onChanged={refresh}
                />
                {/* JB50: a Progress Claim's letter - optional, first in the PDF. */}
                {data.package_type === "PROGRESS_CLAIM" && (
                  <RecordAttachmentsPanel
                    kind="PACKAGE_LETTER"
                    recordId={data.id}
                    title={t("letter.title")}
                    hint={t("letter.hint")}
                    addLabel={t("letter.add")}
                    onChanged={refresh}
                  />
                )}
                {/* Asked at Confirm and not at creation: at creation nobody
                    knows yet what the bundle turned out to be, and a
                    required field answered before the answer exists is
                    answered with anything. */}
                <FieldWrapper label={t("field.remarks")} required hint={t("remarksHelp")}>
                  <Textarea
                    rows={3}
                    value={remarks || data.remarks}
                    onChange={(event) => setRemarks(event.target.value)}
                  />
                </FieldWrapper>
                <FieldSignaturePad
                  label={loop("sign.label")}
                  clearLabel={loop("sign.clear")}
                  hint={loop("sign.confirmHint")}
                  required
                  value={signature}
                  onChange={setSignature}
                />
              </>
            )}

            {!isDraft && (
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
                <p className="text-xs text-muted-foreground">
                  {t("confirmedHelp")}
                </p>
                {/* The PDF's fingerprint is for whoever has to prove later
                    that nothing was swapped; to everybody else it is a
                    string of hex. A plain-words badge, and the hash one
                    press away (works on a phone, unlike a hover tooltip). */}
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center rounded-full border bg-background px-2 py-0.5 text-xs"
                    title={data.pdf_sha256 || undefined}
                  >
                    {t("locked")}
                  </span>
                  {data.pdf_sha256 && (
                    <details className="text-xs text-muted-foreground">
                      <summary className="cursor-pointer select-none">{t("technicalDetails")}</summary>
                      <p className="mt-1 break-all font-mono text-2xs">
                        {t("digest", { digest: data.pdf_sha256 })}
                      </p>
                    </details>
                  )}
                </div>
                {data.exported_at && (
                  /* D-148: once the PDF is outside, nothing here can call it
                     back. Said as a sentence, not as a greyed-out button. */
                  <p className="text-xs">{t("exportedHelp")}</p>
                )}
              </div>
            )}
            {!isDraft && data.takes_supplements && (
              /* JB252 (客户 11-24 事项 3): returned, so 「沿用原有上传位置补充
                 文件、照片或选择系统内资料」 for the next round - the same two
                 buttons and upload place as a draft; 「重新签名提交」 sends them. */
              <section className="space-y-2 rounded-lg border border-destructive/30 p-3" data-package-supplement>
                <p className="text-sm font-medium">{loop("supplement.title")}</p>
                <p className="text-xs text-muted-foreground">{loop("supplement.help")}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button variant="outline" className="w-full" onClick={() => setChoosing(true)}>
                    <Plus className="size-4" />
                    {t("addRecords")}
                  </Button>
                  <Button variant="outline" className="w-full" onClick={() => setUploading(true)}>
                    <Upload className="size-4" />
                    {t("uploads.add")}
                  </Button>
                </div>
                {(data.staged_items ?? []).length > 0 && (
                  <ul className="space-y-1.5" data-staged-items>
                    {(data.staged_items ?? []).map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-2.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          {item.reference || packageKindName(t, item)}
                          <span className="ml-2 text-xs text-muted-foreground">{loop("supplement.staged")}</span>
                        </span>
                        <Button
                          size="sm"
                          variant="outline-destructive"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(item.id)}
                        >
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <RecordAttachmentsPanel
                  kind="EVIDENCE_PACKAGE"
                  recordId={data.id}
                  title={t("uploads.title")}
                  hint={t("uploads.hint")}
                  hideWhenEmpty
                  adding={uploading}
                  onAddingChange={setUploading}
                  onChanged={refresh}
                  rowAction={(row) =>
                    /* JB307-2: a file uploaded for this round goes until 「重新签名
                       提交」; one an earlier round was sent with stays. */
                    nextRoundFiles.has(row.id) ? (
                      <span className="flex shrink-0 items-center gap-1.5">
                        {!draftFiles && <span className="text-2xs text-muted-foreground">{loop("supplement.staged")}</span>}
                        <RemoveNextRoundFile
                          draft={draftFiles}
                          name={row.original_name}
                          onRemove={() => removePackageFile(id, row.id)}
                          onRemoved={refreshFiles}
                        />
                      </span>
                    ) : null
                  }
                />
              </section>
            )}
            {(!isDraft || !can("package.manage")) && !data.takes_supplements && (
              /* What was uploaded into it - as it went into the PDF once
                 confirmed (JB30). */
              <>
                {data.package_type === "PROGRESS_CLAIM" && (
                  <RecordAttachmentsPanel
                    kind="PACKAGE_LETTER"
                    recordId={data.id}
                    title={t("letter.title")}
                    readOnly
                    hideWhenEmpty
                  />
                )}
                <RecordAttachmentsPanel
                  kind="EVIDENCE_PACKAGE"
                  recordId={data.id}
                  title={t("uploads.title")}
                  readOnly
                  hideWhenEmpty
                />
              </>
            )}
            {!isDraft && <SendLog pkg={data} onChanged={refresh} />}
            {!isDraft && <ExchangePanel data={data} onChanged={refresh} />}
          </>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
        {data && !isDraft && (
          <>
            {/* 预览 · 打印 · 导出 · 发送 (PDF 统一操作规则). Previewing and
                printing do not count as the package having left; 导出 and
                发送 do, as the download always has (D-148). */}
            <FileActionButtons
              omit={["share"]}
              disabled={pdfWaiting}
              disabledReason={pdfWaiting ? pdfReason : undefined}
              source={{
                load: () => previewEvidencePackage(data.id, data.name),
                loadToSend: () => evidencePackageFile(data.id, data.name),
                title: data.name,
                ...packageRecord(data),
              }}
            />
            {/* JB51: 「系统内发送」 is in 收件方 below; this one leaves the
                system and is written down in 发送记录. */}
            <Button
              size="sm"
              disabled={Boolean(packageSend.busy) || pdfWaiting}
              disabledReason={pdfWaiting ? pdfReason : undefined}
              onClick={() => packageSend.send()}
              data-package-share-button
            >
              <Share2 className="size-3.5" />
              {t("share.button")}
            </Button>
          </>
        )}
        {/* The drawer's size, as the file buttons of a sent package, and
            移除 last, outlined in the destructive colour (JB166). */}
        {data && isDraft && can("package.manage") && (
          <>
            <Button
              size="sm"
              variant="outline"
              data-action="preview-draft"
              requires={[[data.items.length > 0, t("field.contents")]]}
              disabled={Boolean(draftFile.busy)}
              disabledReason={common("loading")}
              onClick={() =>
                void draftFile.run(
                  "preview",
                  { load: () => previewDraftPackage(data.id, data.name), title: data.name, ...packageRecord(data) },
                  { blockedReason: t("draftPreviewOnly") },
                )
              }
            >
              {draftFile.busy ? <Loader2 className="animate-spin" /> : <Eye />}
              {t("previewDraft")}
            </Button>
            <Button
              size="sm"
              requires={[
                [data.items.length > 0, t("field.contents")],
                [(remarks || data.remarks).trim(), t("field.remarks")],
                [signature, loop("sign.label")],
              ]}
              disabled={confirm.isPending}
              onClick={() => confirm.mutate()}
            >
              <FileText />
              {t("confirm")}
            </Button>
            <Button
              size="sm"
              variant="outline-destructive"
              disabled={drop.isPending}
              onClick={() => drop.mutate()}
            >
              {common("remove")}
            </Button>
          </>
        )}
      </footer>

      {choosing && data && (
        <PackTargetChooser
          pkg={{ id: data.id, name: data.name, project: data.project }}
          onClose={() => setChoosing(false)}
          onQuickList={() => {
            setChoosing(false);
            setAdding(true);
          }}
        />
      )}
      {adding && data && (
        <AddRecordsDialog
          packageId={data.id}
          project={data.project}
          claimInfo={data.claim_info ?? null}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            refresh();
          }}
        />
      )}
      {packageSend.element}
      {draftFile.element}
      {opener.element}
      {ticking && data && (
        <TickPartsDialog
          packageId={data.id}
          item={ticking}
          onClose={() => setTicking(null)}
          onSaved={() => {
            setTicking(null);
            refresh();
          }}
        />
      )}
    </Shell>
  );
}

/** Pick records of one column, in this package's project, to add. */
function AddRecordsDialog({
  packageId,
  project,
  claimInfo,
  onClose,
  onAdded,
}: {
  packageId: string;
  project: string;
  /** A Progress Claim's month narrows the list (JB52 第 5 点). */
  claimInfo: PackageClaimInfo | null;
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useTranslations("multiEngine");
  const jb331 = useTranslations("jb331");
  const common = useTranslations("common");
  const formatter = useDateFormat();
  const [kind, setKind] = useState<ArchiveRecordKind>(
    claimInfo?.kind === "PROGRESS" ? "PROGRESS" : "MATERIAL_RECEIPT",
  );
  const month = periodLabel(claimInfo?.period);
  const [monthOnly, setMonthOnly] = useState(Boolean(month));
  // JB309 (客户 11-28l 第 2 点): a subcontractor Progress Claim's list holds
  // its 施工分类 and 实际施工日期范围 unless this is turned off.
  const [claimOnly, setClaimOnly] = useState(true);
  // JB49 第 3 点: each record opens in full before it is ticked.
  const opener = usePackageRecordOpener();
  const [picked, setPicked] = useState<string[]>([]);
  // JB331 (客户 12-03 事项 9-11): a record goes into the PDF as its own complete
  // PDF, so the parts are no longer ticked here (D12's boxes are gone). The
  // record's photographs still show on the package's screens.
  const include: PackagePart[] = ["photos"];

  // Page by page, so an older record is one 【Load more】 away rather than
  // cut off at the newest fifty.
  const query = useInfiniteQuery({
    queryKey: ["evidence-packages", "candidates", kind, project, monthOnly ? month : "", packageId, claimOnly],
    queryFn: ({ pageParam }) =>
      getPackageCandidates({
        kind,
        project,
        ...(monthOnly && month ? { month } : {}),
        package: packageId,
        ...(claimOnly ? {} : { scope: "all" as const }),
        page: pageParam,
        page_size: 50,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.total_pages ? lastPage.page + 1 : undefined,
  });
  const add = useMutation({
    mutationFn: () => addPackageItems(packageId, kind, picked, include),
    onSuccess: onAdded,
  });

  const rows = query.data?.pages.flatMap((page) => page.results) ?? [];
  const total = query.data?.pages[0]?.count ?? 0;
  const claimScope = query.data?.pages[0]?.claim_scope ?? null;

  return (
    <Shell title={t("addRecords")} onClose={onClose}>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <nav aria-label={t("columns")} className="flex flex-wrap gap-1.5">
          {KINDS.map((row) => (
            <button
              key={row}
              type="button"
              onClick={() => {
                setKind(row);
                setPicked([]);
              }}
              aria-current={kind === row ? "true" : undefined}
              className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition-colors pointer-coarse:h-10 ${
                kind === row
                  ? "border-primary/40 bg-primary/12 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {packageKindName(t, { record_kind: row })}
            </button>
          ))}
        </nav>

        {month && (
          <label className="flex items-center gap-2 text-sm" data-month-only>
            <Checkbox
              checked={monthOnly}
              onCheckedChange={(next) => {
                setMonthOnly(next === true);
                setPicked([]);
              }}
            />
            {t("monthOnly", { month })}
          </label>
        )}
        {claimScope && (
          <ClaimScopeToggle
            scope={claimScope}
            checked={claimOnly}
            onChange={(next) => {
              setClaimOnly(next);
              setPicked([]);
            }}
          />
        )}
        <FieldWrapper label={t("field.records")} required>
          {query.isLoading ? (
            <p className="text-sm text-muted-foreground">{t("loading")}</p>
          ) : query.isError ? (
            <LoadFailed what={t("what.candidates")} onRetry={() => void query.refetch()} />
          ) : rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-panel-border p-4 text-center text-sm text-muted-foreground">
              {t("noCandidates")}
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-start gap-3 p-3"
                  data-claimed={row.claimed_by ? "yes" : undefined}
                >
                  {row.claimed_by ? (
                    // JB309: claimed under this 施工分类 already - greyed, and why.
                    <span className="inline-flex" title={t("claimLedger.cannotPick")}>
                      <Checkbox disabled aria-label={t("claimLedger.cannotPick")} />
                    </span>
                  ) : (
                    <Checkbox
                      checked={picked.includes(row.id)}
                      onCheckedChange={(next) =>
                        setPicked((current) =>
                          next
                            ? [...current, row.id]
                            : current.filter((value) => value !== row.id),
                        )
                      }
                      aria-label={row.reference}
                    />
                  )}
                  <div className={`min-w-0 flex-1 ${row.claimed_by ? "opacity-60" : ""}`}>
                    <p className="truncate text-sm font-medium">{row.reference}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {row.detail} · {formatter.dateTime(row.submitted_at)}
                    </p>
                    {row.claimed_by && <ClaimedByLine claimed={row.claimed_by} />}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      opener.open(kind, row.id, {
                        reference: row.reference,
                        project_id: row.project_id,
                        project_name: row.project_name,
                      })
                    }
                  >
                    <ExternalLink className="size-4" />
                    {t("openRecord")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {query.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              className="mt-2 w-full"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {query.isFetchingNextPage ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("loadMore", { shown: rows.length, total })}
            </Button>
          )}
        </FieldWrapper>

        {/* JB331 (客户 12-03 事项 9-11): no part boxes - 「每笔记录会放进它原有的完整 PDF」.
            No chat either (E7, Q25): it stays on the record in the system. */}
        <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground" data-whole-pdf-note>
          {jb331("wholePdf")}
        </p>
      </div>
      <footer className="flex flex-col-reverse gap-2 border-t border-panel-border bg-muted p-4 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="outline" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button
          requires={[[picked.length > 0, t("field.records")]]}
          disabled={add.isPending}
          onClick={() => add.mutate()}
        >
          {t("addSelected", { count: picked.length })}
        </Button>
      </footer>
      {opener.element}
    </Shell>
  );
}

/**
 * Tick which parts of one record this package carries (D-149).
 *
 * 客户：「勾选的时候，最好可以选择照片或者字段，DO 等」. The boxes start as the
 * record was added: its fields and whatever groups were ticked when adding it
 * - photographs only, unless the packer said otherwise (D12).
 */
function TickPartsDialog({
  packageId,
  item,
  onClose,
  onSaved,
}: {
  packageId: string;
  item: PackageItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("multiEngine");
  const labels = useTranslations("mySubmissions");
  const common = useTranslations("common");
  // Every part of the record, not only the ones already ticked: the member
  // row carries the ticked subset, and building the boxes from it meant a part
  // unticked once could never be ticked again.
  const parts = useQuery({
    queryKey: ["package-record-parts", item.record_kind, item.record_id],
    queryFn: () => getPackageRecordParts(item.record_kind, item.record_id),
  });
  const all = parts.data ?? item;
  // A group the stored selection does not mention is the whole group; an
  // empty list is none (D-162). A record added since D12 stores an empty
  // list for every group that was not ticked when it was added.
  const initial = (group: keyof PackageSelection, ids: string[]) =>
    group in item.selection ? (item.selection[group] ?? []) : ids;
  const [edited, setSelection] = useState<PackageSelection | null>(null);
  // A record's own body (JB193: a daily report's PDF, a document's files) is
  // always in: shown ticked and never sent as unticked.
  const selection: PackageSelection = withFixedFiles(
    edited ?? {
      fields: initial("fields", all.fields.map((field) => field.key)),
      photos: initial("photos", all.photos.map((shot) => shot.id ?? "")),
      documents: initial("documents", all.documents.map((doc) => doc.id)),
      files: initial("files", (all.files ?? []).map((file) => file.id)),
    },
    all.files,
  );

  const save = useMutation({
    mutationFn: () => updatePackageItem(packageId, item.id, selection),
    onSuccess: onSaved,
  });

  const toggle = (group: keyof PackageSelection, value: string) =>
    setSelection(() => {
      const current = selection;
      const list = current[group] ?? [];
      return {
        ...current,
        [group]: list.includes(value)
          ? list.filter((entry) => entry !== value)
          : [...list, value],
      };
    });

  return (
    <Shell title={item.reference || t("choose")} onClose={onClose}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Without the full record only the parts already ticked are listed,
            so a part unticked earlier cannot be seen or ticked again. */}
        <QueryFailedNote query={parts} what={t("what.recordParts")} />
        <section className="space-y-2">
          {/*
            Every part can be ticked (D-236): 「资料包里的资料**全部都要能由当事人
            自己勾选**」. What starts ticked changed with D12: 「不默认把所有非照片
            全加」 - a record joins with its fields and photographs, and the
            packer ticks the DO and the files in. The conversation is no longer
            a part at all (E7, Q25): no PDF prints the chat.
          */}
          <h3 className="panel-title">
            {t("group.fields")}
          </h3>
          <ul className="divide-y rounded-lg border">
            {all.fields.map((field) => (
              <li key={field.key} className="flex items-start gap-3 p-2.5">
                <Checkbox
                  checked={(selection.fields ?? []).includes(field.key)}
                  onCheckedChange={() => toggle("fields", field.key)}
                  aria-label={labels(`field.${field.key}`)}
                />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {labels(`field.${field.key}`)}
                  </p>
                  <p className="break-words text-sm">{field.value}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {all.photos.length > 0 && (
          <section className="space-y-2">
            <h3 className="panel-title">
              {t("group.photos")}
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {all.photos.map((shot) => (
                <label
                  key={shot.id ?? shot.url}
                  className="overflow-hidden rounded-lg border"
                >
                  <Image
                    src={shot.url}
                    alt={shot.caption || item.reference}
                    width={320}
                    height={240}
                    unoptimized
                    className="aspect-4/3 w-full object-cover object-bottom"
                  />
                  <span className="flex items-center gap-2 px-2 py-1.5">
                    <Checkbox
                      checked={(selection.photos ?? []).includes(shot.id ?? "")}
                      onCheckedChange={() => toggle("photos", shot.id ?? "")}
                      aria-label={shot.caption || t("group.photos")}
                    />
                    <span className="truncate text-xs text-muted-foreground">
                      {shot.caption || t("group.photos")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </section>
        )}

        {all.documents.length > 0 && (
          <section className="space-y-2">
            <h3 className="panel-title">
              {t("group.documents")}
            </h3>
              <ul className="divide-y rounded-lg border">
              {all.documents.map((doc) => (
                <li key={doc.id} className="flex items-center gap-3 p-2.5">
                  <Checkbox
                    checked={(selection.documents ?? []).includes(doc.id)}
                    onCheckedChange={() => toggle("documents", doc.id)}
                    aria-label={doc.caption}
                  />
                  <FileThumbs files={[{ id: doc.id, name: doc.caption, thumbnail_url: doc.url }]} />
                  <span className="truncate text-sm">{doc.caption}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {(all.files ?? []).length > 0 && (
          <section className="space-y-2">
            <h3 className="panel-title">
              {t("group.files")}
            </h3>
            <ul className="divide-y rounded-lg border">
              {(all.files ?? []).map((file) =>
                file.fixed ? (
                  // The record's own body (JB193): ticked, and it stays ticked.
                  <li key={file.id} className="flex flex-wrap items-center gap-3 p-2.5" data-fixed-file>
                    <span className="inline-flex" title={t("fixedPart")}>
                      <Checkbox checked disabled aria-label={`${file.name} · ${t("fixedPart")}`} />
                    </span>
                    <FileThumbs files={[{ id: file.id, name: file.name }]} />
                    <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                    <span className="shrink-0 text-xs font-medium text-muted-foreground">{t("fixedPart")}</span>
                  </li>
                ) : (
                  <li key={file.id} className="flex items-center gap-3 p-2.5">
                    <Checkbox
                      checked={(selection.files ?? []).includes(file.id)}
                      onCheckedChange={() => toggle("files", file.id)}
                      aria-label={file.name}
                    />
                    <FileThumbs files={[{ id: file.id, name: file.name }]} />
                    <span className="min-w-0 flex-1 truncate text-sm">{file.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{file.uploaded_by_name}</span>
                  </li>
                ),
              )}
            </ul>
          </section>
        )}
      </div>
      <footer className="flex flex-col-reverse gap-2 border-t border-panel-border bg-muted p-4 sm:flex-row sm:items-center sm:justify-end">
        <Button variant="outline" onClick={onClose}>
          {common("cancel")}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {common("save")}
        </Button>
      </footer>
    </Shell>
  );
}

/* The consultant's side (D-147, D-150, D-151) lives in `package-review.tsx`. */
export { PackageReviewWorkspace } from "@/components/contractor-ops/package-review";

/* -- JB51 / JB52 list helpers ------------------------------------------- */

const ALL_VALUES = "__all__";

/**
 * The Progress Claim tab's filters (JB52 第 3 点): 期数, 分类, 分包商. The
 * category list is the page's project's; without one it says so.
 */
function ClaimTabFilters({
  project,
  period,
  category,
  subcontractor,
  onChange,
}: {
  project: string;
  period: string;
  category: string;
  subcontractor: string;
  onChange: (next: { period: string; category: string; subcontractor: string }) => void;
}) {
  const t = useTranslations("multiEngine");
  const categories = useQuery({
    queryKey: ["project-categories", "claims", project, false],
    queryFn: () => getProjectCategories({ project, kind: "CLAIM", page_size: 200 }),
    enabled: Boolean(project),
  });
  const subcontractors = useSubcontractors("");
  const value = { period, category, subcontractor };
  const filtered = Boolean(period || category || subcontractor);
  return (
    <div className="flex w-full flex-wrap items-end gap-2" data-claim-tab-filters>
      <label className="grid gap-1 text-xs text-muted-foreground">
        {t("filter.period")}
        <Input
          type="month"
          value={period}
          onChange={(event) => onChange({ ...value, period: event.target.value })}
          className="w-44"
          aria-label={t("filter.period")}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        {t("filter.category")}
        <Select
          value={category || ALL_VALUES}
          onValueChange={(next) => onChange({ ...value, category: next === ALL_VALUES ? "" : next })}
          disabled={!project}
        >
          <SelectTrigger className="w-52" aria-label={t("filter.category")}>
            <SelectValue placeholder={t("filter.allCategories")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VALUES}>{t("filter.allCategories")}</SelectItem>
            <CategoryOptionItems rows={categories.data?.results ?? []} />
          </SelectContent>
        </Select>
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        {t("filter.subcontractor")}
        <Select
          value={subcontractor || ALL_VALUES}
          onValueChange={(next) => onChange({ ...value, subcontractor: next === ALL_VALUES ? "" : next })}
        >
          <SelectTrigger className="w-52" aria-label={t("filter.subcontractor")}>
            <SelectValue placeholder={t("filter.allSubcontractors")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_VALUES}>{t("filter.allSubcontractors")}</SelectItem>
            {(subcontractors.data?.results ?? []).map((row) => (
              <SelectItem key={row.id} value={row.id}>
                {row.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      {filtered && (
        <Button variant="ghost" onClick={() => onChange({ period: "", category: "", subcontractor: "" })}>
          {t("filter.clear")}
        </Button>
      )}
      {!project && <p className="w-full text-xs text-muted-foreground">{t("filter.pickProject")}</p>}
      <QueryFailedNote query={categories} what={t("filter.category")} />
      <QueryFailedNote query={subcontractors} what={t("filter.subcontractor")} />
    </div>
  );
}

/** A Progress Claim row's number, month and category under its name (JB52). */
function ClaimLine({ info }: { info: PackageClaimInfo | null | undefined }) {
  if (!info) return null;
  // JB309-1: the subcontractor's Claim No. and 施工分类 too.
  const parts = [
    info.claim_no,
    info.ref_no,
    periodLabel(info.period),
    info.category_name,
    info.subcontractor_name,
    // JB317: 收款对象 - beside a 分包商 too (audit B16).
    info.payee,
    info.phase_name,
  ].filter(Boolean);
  if (!parts.length) return null;
  return <span className="block text-xs font-normal text-muted-foreground">{parts.join(" · ")}</span>;
}

/**
 * 未发送 / 已发送系统内 / 已发起分享 / 已对外发送 (JB51 第 4 点), with the
 * consultant's 等待回复 / 已审阅 kept beside 已发送系统内 as before.
 */
function SendStatusWords({ row, inline = false }: { row: EvidencePackageRow; inline?: boolean }) {
  const t = useTranslations("multiEngine");
  const loop = useTranslations("jb252");
  /*
   * JB252 (客户 11-24 事项 3 三): 「审阅」 says where the review is, in the
   * client's own table - 未发送 / 已发送，待审核 / 已查看，待审核 / 审核处理中 /
   * 退回补充资料 / 审核通过，待完成确认 / 审核完成. Only sent to read
   * (资料传阅) says so instead of 未发送; a share by WhatsApp / email (JB51)
   * still says it went.
   */
  const keys = sendStatusKeys(row).filter((key) => key === "STARTED" || key === "SENT");
  const progress = row.review_progress ?? "NOT_SENT";
  const first =
    progress === "NOT_SENT" && row.send_status?.internal ? loop("purpose.CIRCULATION") : progressLabel(row, loop);
  const words = [first, ...keys.map((key) => t(`sendStatus.${key}`))];
  const text = words.join(" · ");
  if (inline) return <>{text}</>;
  return (
    <span className="block" data-send-status data-progress={progress}>
      <StatusBadge label={first} tone={progressTone(progress)} />
      {keys.length > 0 && (
        <span className="block text-xs">{keys.map((key) => t(`sendStatus.${key}`)).join(" · ")}</span>
      )}
    </span>
  );
}

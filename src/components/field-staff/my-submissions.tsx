"use client";

/**
 * "Did what I sent actually arrive?"
 *
 * The customer reported the gap as 「现场工作人员和司机手机端上传资料的时候，手机
 * 上没有，不能够存记录没有历史记录」 - the phone keeps no record of what was
 * uploaded.
 *
 * **This is an evidence-chain problem, not a convenience one.** With nothing on
 * screen proving a submission landed, somebody on site either photographs the
 * same delivery again, so the load exists twice, or assumes it failed and
 * stops sending, so the evidence is missing entirely (F-228).
 *
 * Three states share one list, deliberately:
 *
 * - **待上传** - still in the offline queue. Shown first, because the phone is
 *   the only place that knows about it.
 * - **上传失败** - the queue tried and the server refused. F-230 found that the
 *   refusal was already being stored in `lastError` with nothing anywhere
 *   reading it, so a rejected submission was invisible to the one person who
 *   could fix it.
 * - everything the server has.
 *
 * A queued row and a stored row look alike on purpose: the worker's question is
 * "is my work recorded", and splitting the answer across two screens is how
 * they end up re-photographing.
 */

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  ChevronRight,
  CloudUpload,
  EyeOff,
  FileText,
  Loader2,
  MessagesSquare,
  RefreshCw,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { recordStatusLabel } from "@/lib/record-status";
import { movementStatusKey, offersEquipmentExit } from "@/lib/equipment-exit";
import {
  PHONE_STATUS_NAMESPACE as PHONE_STATUS,
  QUEUED_SUBMISSION_KINDS as QUEUED_KINDS,
  rowTalksAsGateIssue,
  submissionKindKey,
} from "@/lib/submission-kinds";

/**
 * A row's status as the phone says it. An equipment movement says its way and
 * where it stands - 「退场 · 已批准，等待退场」 (2026-10 I13) - since an exit
 * is applied for, approved and recorded in steps.
 */
function submissionStatusText(
  t: ReturnType<typeof useTranslations>,
  row: MySubmissionRow,
): string {
  const base = recordStatusLabel(t, row, PHONE_STATUS);
  // 「已批准 · 待执行」 (JB231): approved is not done until the project
  // manager confirms it completed.
  if (row.kind === "MATERIAL_REQUEST" && row.status === "APPROVED" && row.execution_status) {
    return `${base} · ${t(`materialRequest.execution.${row.execution_status}`)}`;
  }
  if (row.kind !== "EQUIPMENT_MOVEMENT" || !row.movement_status) return base;
  // 「待总部审批」 (JB373): an exit application the project sent to head office.
  const movement =
    row.movement_status === "PENDING_HQ"
      ? t("jb369.status")
      : t(`contractorOps.${movementStatusKey(row.status, row.movement_status)}`);
  return `${base} · ${movement}`;
}

/**
 * A row's name as the phone says it. A disposal execution task is stored as
 * 「Execute site disposal DR-…」; it reads 「执行清运 DR-…」 here, as on My
 * Tasks (`disposalTaskReference`, JB207W walk 11-17). Every other row keeps
 * its own reference.
 */
function submissionReference(
  t: ReturnType<typeof useTranslations>,
  row: MySubmissionRow,
): string {
  const disposal = disposalTaskReference(row);
  return disposal ? t("taskFlow.work.disposalTitle", { reference: disposal }) : row.reference;
}

import { SundryWithdraw } from "@/components/sundry-claims/sundry-withdraw";
import { SundryReminderNote } from "@/components/sundry-claims/sundry-reminder-note";
import { PhotoLink } from "@/components/shared/photo-link";
import { PhotoThumb, recordKindIcon } from "@/components/shared/photo-thumb";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { ReturnProcessingDialog } from "@/components/contractor-ops/operations-workspaces";
import { EquipmentExitHandoverDialog } from "@/components/contractor-ops/equipment-exit";
import { OfficeSentFiles, type OfficeSentKind } from "@/components/field-staff/office-sent-files";
import { disposalTaskReference } from "@/components/field-staff/my-tasks-panel";
import { useEffect, useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { FieldLoadFailed, FieldLoadNote } from "@/components/field-staff/field-load-note";
import { RecordConversationPanel } from "@/components/shared/record-conversation";
import {
  RecordDetailDialog,
  RecordDetailShell,
  ShellPanel,
} from "@/components/shared/record-detail-shell";
import { StatusBadge } from "@/components/shared/page-primitives";
import { parseChatParam, type ChatRecordKind } from "@/lib/record-chat";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isExitPassKind } from "@/interfaces/exit-pass";
import type {
  MySubmissionField,
  MySubmissionRow,
} from "@/interfaces/contractor";
import { useDateFormat } from "@/lib/dates";
import {
  getMySubmissions,
  getSubmissionDetail,
} from "@/services/contractor.service";
import {
  getOfflineQueueEntries,
  getQueuedSubmissionDetail,
  OFFLINE_QUEUE_CHANGED,
  queueErrorKey,
} from "@/services/offline-sync.service";
import { prunePhotoCache } from "@/lib/photo-cache";
import { queuedRowKey } from "@/lib/upload-schedule";
import { photoMeta } from "@/lib/photo-meta";
import { ArmRow } from "@/components/shared/page-primitives";
import { useHiddenSubmissions } from "@/hooks/use-hidden-submissions";
import {
  canHideRow,
  hiddenKey,
  hideSubmission,
  pruneHiddenSubmissions,
  unhideAllSubmissions,
  withoutHidden,
} from "@/lib/hidden-submissions";


/** The three fields the hazard chat room's header needs. */
export interface HazardHandle {
  id: string;
  title: string;
  incident_no: string;
}

/** The kinds whose records carry a record conversation (the backend's CHAT_SUBJECT_KINDS). */
const CONVERSATION_KINDS = new Set<string>([
  "MATERIAL_RECEIPT",
  "MATERIAL_OUTGOING",
  "EQUIPMENT_MOVEMENT",
  "WASTE_OUTGOING",
  "DISPOSAL_REQUEST",
  "PROGRESS",
  "SUNDRY_CLAIM",
  // MR / Other Request (C05): talk to head office while it is pending.
  "MATERIAL_REQUEST",
]);

export function MySubmissions({
  onOpenHazard,
}: {
  /**
   * Where a hazard row goes (D-109). The customer asked for 「可以直接上报然后
   * 进聊天室就好了」, so on the field app a hazard opens its conversation
   * rather than a field sheet.
   *
   * Optional because the driver app renders this same component and has no
   * hazard chat behind it - there, a hazard row opens the ordinary sheet. A
   * driver reports no hazards, so in practice the row is not there either;
   * the fallback exists so the component cannot render a dead row if that
   * ever changes.
   */
  onOpenHazard?: (hazard: HazardHandle) => void;
} = {}) {
  const t = useTranslations();
  const formatter = useDateFormat();
  const { user } = useAuth();
  const [openRow, setOpenRow] = useState<MySubmissionRow | null>(null);
  // The office's 验收 / 不通过 notice for an equipment entry or exit links to
  // `/field-staff?…&movement=<id>` (Fable B4 #15): that movement opens here,
  // with its status, its evidence and the reason it was not accepted.
  const [linkedMovement, setLinkedMovement] = useUrlSelection("movement");
  // A chat notice links to `/field-staff?tab=home&chat=<KIND>:<id>`
  // (2026-10-09): the worker's own submission opens with its conversation;
  // a record that is not in their list opens as the conversation alone.
  const [linkedChat, setLinkedChat] = useUrlSelection("chat");
  const chatTarget = parseChatParam(linkedChat);
  // JB97 (Lucas 11-03: 「铃铛那里按进去确保是可以看到事项的详情，不是首页」):
  // a notice about one of this worker's submissions links to
  // `?submission=<KIND>:<id>` and that submission opens here - from the list
  // when it is on the page shown, else read by itself.
  const [linkedSubmission, setLinkedSubmission] = useUrlSelection("submission");
  const submissionTarget = parseSubmissionParam(linkedSubmission);
  const [openQueued, setOpenQueued] = useState<string | null>(null);

  // The newest page (client 2026-10-09 五.1/五.2): opening the app reads
  // twenty rows and their thumbnails, never six months of them.
  const stored = useQuery({
    queryKey: ["my-submissions"],
    queryFn: () => getMySubmissions(),
  });

  // The older pages, only once the worker asks for them (「加载更早的记录」).
  // Keyed by where the newest page ends: when a new submission pushes that
  // point, the older pages are read again from it, so none is skipped or
  // shown twice.
  const [wantOlder, setWantOlder] = useState(false);
  const firstNext = stored.data?.next_before ?? null;
  const older = useInfiniteQuery({
    queryKey: ["my-submissions", "older", firstNext],
    queryFn: ({ pageParam }) => getMySubmissions(pageParam),
    initialPageParam: firstNext,
    getNextPageParam: (last) => last.next_before ?? undefined,
    enabled: wantOlder && Boolean(firstNext),
  });
  const hasOlder = older.data ? older.hasNextPage : Boolean(firstNext);
  const loadOlder = () => {
    if (!older.data) setWantOlder(true);
    else void older.fetchNextPage();
  };

  // Thumbnails the phone keeps (`public/sw.js`) go when their records leave
  // the company's window (四.2): a picture first kept longer ago than the
  // window belongs to a record older than it.
  // The worker's own 「从我的列表移除」 entries leave with the window too.
  const windowDays = stored.data?.history_window_days;
  useEffect(() => {
    if (!windowDays) return;
    prunePhotoCache(windowDays);
    if (user?.id) pruneHiddenSubmissions(user.id, windowDays);
  }, [windowDays, user?.id]);

  // Records this worker took off their own list (四.4): this phone only.
  const hidden = useHiddenSubmissions(user?.id);
  const hiddenCount = Object.keys(hidden).length;
  // The row whose 「从我的列表移除」 is open in place (tap, then confirm).
  const [removing, setRemoving] = useState<string | null>(null);

  const queued = useQuery({
    queryKey: ["my-submissions", "queued", user?.id],
    queryFn: () => getOfflineQueueEntries(user!.id),
    enabled: Boolean(user?.id),
    // The queue changes without the server being involved, so this cannot
    // rely on an invalidation from a mutation.
    refetchInterval: 15_000,
  });
  // A row flips from 「已暂存，等待上传」 to submitted the moment its upload
  // lands, not up to fifteen seconds later.
  const refetchQueued = queued.refetch;
  useEffect(() => {
    const onChange = () => void refetchQueued();
    window.addEventListener(OFFLINE_QUEUE_CHANGED, onChange);
    return () => window.removeEventListener(OFFLINE_QUEUE_CHANGED, onChange);
  }, [refetchQueued]);

  const rows = useMemo(() => {
    const seen = new Set<string>();
    return [
      ...(stored.data?.results ?? []),
      ...(older.data?.pages.flatMap((page) => page.results) ?? []),
    ].filter((row) => {
      const key = `${row.kind}:${row.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [stored.data, older.data]);
  const visibleRows = withoutHidden(rows, hidden);
  const linkedRow = linkedMovement
    ? rows.find((row) => row.kind === "EQUIPMENT_MOVEMENT" && row.id === linkedMovement) ?? null
    : null;
  const chatRow = chatTarget
    ? rows.find((row) => row.kind === chatTarget.kind && row.id === chatTarget.recordId) ?? null
    : null;
  const submissionRow = submissionTarget
    ? rows.find((row) => row.kind === submissionTarget.kind && row.id === submissionTarget.id) ?? null
    : null;
  const shownRow = openRow ?? linkedRow ?? chatRow ?? submissionRow;
  const waiting = (queued.data ?? []).filter(
    (entry) => entry.kind in QUEUED_KINDS,
  );

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="panel-title">{t("mySubmissions.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("mySubmissions.subtitle")}
          </p>
        </div>
        <Button
          size="icon"
          variant="outline"
          title={t("mySubmissions.refresh")}
          disabled={stored.isFetching}
          disabledReason={t("common.loading")}
          onClick={() => {
            void stored.refetch();
            void queued.refetch();
            if (older.data) void older.refetch();
          }}
        >
          <RefreshCw className={stored.isFetching ? "animate-spin" : ""} />
        </Button>
      </div>

      {/* Queued first: the phone is the only thing that knows these exist. */}
      {waiting.map((entry) => {
        // Refused by the server: the one case the worker must hear about
        // (F-230). Anything else is simply still on the phone and goes by
        // itself - no attempt counts or signal reasons (Lucas 2026-10-09).
        const refused = entry.state === "failed";
        return (
          <button
            key={entry.id}
            type="button"
            onClick={() => setOpenQueued(entry.id)}
            className={`w-full rounded-xl border p-3 text-left transition-colors active:bg-muted/60 ${refused ? "border-destructive/40 bg-destructive/5" : "border-dashed border-panel-border"}`}
            data-queued-row
          >
            <div className="flex items-center gap-2">
              {refused ? (
                <AlertTriangle className="size-4 shrink-0 text-destructive" />
              ) : (
                <CloudUpload className="size-4 shrink-0 text-warning" />
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {entry.reference || t(`mySubmissions.kind.${QUEUED_KINDS[entry.kind]}`)}
              </span>
              <span className={`shrink-0 text-xs ${refused ? "text-destructive" : "text-warning"}`}>
                {/* Lucas 2026-10-09 point 4: not on the server = 「已暂存，等待上传」. */}
                {t(queuedRowKey(entry))}
              </span>
            </div>
            {/* F-230: this sentence was already being stored and nothing read
                it, so a submission the server had refused was invisible to the
                only person who could correct it. */}
            {refused && entry.lastError && (
              <p className="mt-1 text-xs text-destructive">
                {queueErrorKey(entry.lastError)
                  ? t(queueErrorKey(entry.lastError) as string)
                  : entry.lastError}
              </p>
            )}
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              {formatter.dateTime(entry.queuedAt)}
              <ChevronRight className="ml-auto size-4 shrink-0" />
            </p>
          </button>
        );
      })}

      <FieldLoadNote query={queued} what={t("fieldStaffPwa.what.queued")} />
      {stored.isLoading ? (
        <p className="rounded-xl border border-dashed border-panel-border p-4 text-center text-sm text-muted-foreground">
          {t("common.loading")}
        </p>
      ) : stored.isError ? (
        <FieldLoadFailed what={t("fieldStaffPwa.what.submissions")} onRetry={() => stored.refetch()} />
      ) : rows.length === 0 && waiting.length === 0 ? (
        <p className="rounded-xl border border-dashed border-panel-border p-6 text-center text-sm text-muted-foreground">
          {t("mySubmissions.empty")}
        </p>
      ) : (
        <ul className="space-y-2">
          {visibleRows.map((row) => (
            <li key={`${row.kind}:${row.id}`}>
              <div className="relative">
              {/*
                A button, not a `<li>` with a click handler (T-210). Every row
                here was an inert list item, which is the customer's complaint
                - 「确保『我提交过的』每个东西是可以点进去然后查看详细资料的」 -
                and also why a screen reader had nothing to announce.
              */}
              <button
                type="button"
                className={`surface-panel w-full rounded-xl p-3 text-left transition-colors hover:border-primary/50 active:bg-muted/60 ${canHideRow(row) ? "pr-12" : ""}`}
                onClick={() => {
                  if (row.kind === "HAZARD" && onOpenHazard) {
                    onOpenHazard({
                      id: row.id,
                      title: row.detail || row.reference,
                      incident_no: row.reference,
                    });
                    return;
                  }
                  setOpenRow(row);
                }}
              >
              <div className="flex items-start gap-3">
                {/* The submission's photograph on the left (E3); the card
                    itself opens it, so the picture is not a second button. */}
                <PhotoThumb
                  coverUrl={row.cover_photo_url}
                  count={row.photo_count}
                  icon={recordKindIcon(row.kind)}
                  reference={row.reference}
                  openable={false}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{submissionReference(t, row)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {t(submissionKindKey(row))}
                    {row.detail ? ` · ${row.detail}` : ""}
                    {row.project_name ? ` · ${row.project_name}` : ""}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatter.dateTime(row.submitted_at)} · {submissionStatusText(t, row)}
                  </p>
                </div>
                {row.kind === "HAZARD" && onOpenHazard ? (
                  <MessagesSquare className="mt-1 size-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
                )}
              </div>
              </button>
              {/*
                「从我的列表移除」 (四.4): this worker's phone only - nothing
                is deleted, the office and everyone else are unaffected.
                Two steps in place, no dialog: the first tap opens the
                sentence saying so, the second removes. Never on a queued
                row (not on the server yet) nor on one whose originals are
                still owed (四.6) - `canHideRow`.
              */}
              {canHideRow(row) && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="absolute bottom-1.5 right-1.5 size-9 text-muted-foreground"
                  title={t("mySubmissions.removeFromList")}
                  aria-expanded={removing === hiddenKey(row)}
                  onClick={() =>
                    setRemoving((current) => (current === hiddenKey(row) ? null : hiddenKey(row)))
                  }
                  data-remove-from-list
                >
                  <EyeOff />
                </Button>
              )}
              </div>
              {removing === hiddenKey(row) && user?.id && (
                <div className="mt-1" data-remove-strip>
                <ArmRow>
                  <p className="min-w-0 flex-1 basis-full text-xs leading-5 text-muted-foreground">
                    {t("mySubmissions.removeHelp")}
                  </p>
                  {/* 取消 first, the removal last and outlined in the
                      destructive colour, as on every record (JB166). */}
                  <Button type="button" size="sm" variant="outline" onClick={() => setRemoving(null)}>
                    {t("common.cancel")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline-destructive"
                    onClick={() => {
                      hideSubmission(user.id, row);
                      setRemoving(null);
                    }}
                    data-confirm-remove
                  >
                    <EyeOff />
                    {t("mySubmissions.removeFromList")}
                  </Button>
                </ArmRow>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Records this worker took off their own list come back from here:
          the rest of 「本机存储与清理」 is on the technical page now. */}
      {hiddenCount > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 text-xs text-muted-foreground" data-hidden-note>
          <span>{t("mySubmissions.hiddenNote", { count: hiddenCount })}</span>
          {user?.id && (
            <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => unhideAllSubmissions(user.id)} data-show-hidden>
              {t("phoneStorage.showHidden")}
            </Button>
          )}
        </div>
      )}

      {/* Said rather than implied: a list of twenty out of sixty that claims
          to be "everything I sent" is a worse answer than no list. */}
      {hasOlder && stored.data?.count != null && (
        <p className="text-center text-xs text-muted-foreground">
          {t("mySubmissions.truncated", { shown: visibleRows.length, total: stored.data.count })}
        </p>
      )}
      {older.isError ? (
        <FieldLoadFailed what={t("fieldStaffPwa.what.submissions")} onRetry={() => older.refetch()} />
      ) : hasOlder && !stored.isError ? (
        // The next twenty rows and their thumbnails, only when asked for
        // (client 2026-10-09 五.2).
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          disabled={older.isFetching}
          disabledReason={t("common.loading")}
          onClick={loadOlder}
          data-load-older
        >
          {older.isFetching ? <Loader2 className="animate-spin" /> : null}
          {t("mySubmissions.loadOlder")}
        </Button>
      ) : null}

      {/*
        Why the list stops where it does (T-330).

        Without this line a short history reads as "my records are gone", and
        the worker's response to that is to photograph the load again - the
        exact behaviour 「我提交过的」 was built to stop. The number comes from
        the server because the window is per-company and adjustable.
      */}
      {Boolean(stored.data?.history_window_days) && (
        <p className="text-center text-xs text-muted-foreground">
          {t("mySubmissions.historyWindow", {
            days: stored.data!.history_window_days,
          })}
        </p>
      )}


      {shownRow && (
        <StoredDetailSheet
          row={shownRow}
          onClose={() => {
            setOpenRow(null);
            setLinkedMovement(null);
            setLinkedChat(null);
            setLinkedSubmission(null);
          }}
        />
      )}
      {!shownRow && submissionTarget && !stored.isLoading && (
        <LinkedSubmission
          kind={submissionTarget.kind}
          id={submissionTarget.id}
          onClose={() => setLinkedSubmission(null)}
        />
      )}
      {!shownRow && chatTarget && !stored.isLoading && (
        <Dialog open onOpenChange={(next) => !next && setLinkedChat(null)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t("recordChat.sectionTitle")}</DialogTitle>
              <DialogDescription>{t("recordConversation.help")}</DialogDescription>
            </DialogHeader>
            <RecordConversationPanel kind={chatTarget.kind} recordId={chatTarget.recordId} />
          </DialogContent>
        </Dialog>
      )}
      {openQueued && user?.id && (
        <QueuedDetailSheet
          ownerId={user.id}
          jobId={openQueued}
          onClose={() => setOpenQueued(null)}
        />
      )}
    </section>
  );
}

/** One field row of a detail sheet, label translated, unit appended. */
function FieldRows({ fields }: { fields: MySubmissionField[] }) {
  const t = useTranslations();
  return (
    <dl className="divide-y rounded-lg border">
      {fields.map((field) => (
        <div key={field.key} className="grid grid-cols-3 gap-2 px-3 py-2">
          <dt className="text-xs text-muted-foreground">
            {t(`mySubmissions.field.${field.key}`)}
          </dt>
          <dd className="col-span-2 whitespace-pre-wrap break-words text-sm">
            {field.value}
            {field.unit ? ` ${t(`mySubmissions.unit.${field.unit}`)}` : ""}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A row the server holds, opened.
 *
 * Fetched on open rather than carried in the list: the list is six tables
 * merged and capped, and putting every field and every photograph of forty
 * rows into it would make the screen that answers "did it arrive" slow for the
 * sake of the one row somebody taps.
 */
/**
 * The statuses that mean "this application is finished, and not approved".
 *
 * Listed rather than derived from a flag because the six record kinds spell it
 * differently in their own vocabularies, and a missing spelling here shows up
 * as a missing sentence rather than as a wrong action - the safer failure of
 * the two.
 */
/** The exits whose detail shows 「后台发来的文件」 (JB33). */
const OFFICE_SENT_KINDS: readonly OfficeSentKind[] = ["MATERIAL_OUTGOING", "EQUIPMENT_MOVEMENT"];

/** The Return Note's own rows (`return_note_pairs`), shown in that box. */
function isReturnNoteField(key: string) {
  return key.startsWith("return_note_") || key === "approver_name";
}

/** The kinds 「我提交过的」 opens (the backend's `DETAIL_SOURCES`). */
const SUBMISSION_KINDS = new Set<MySubmissionRow["kind"]>([
  "MATERIAL_RECEIPT",
  "SITE_RECORD",
  "WASTE_OUTGOING",
  "HAZARD",
  "PROGRESS",
  "DRIVER_TRIP",
  "MATERIAL_OUTGOING",
  "EQUIPMENT_MOVEMENT",
  "DISPOSAL_REQUEST",
  "SUNDRY_CLAIM",
  "MATERIAL_REQUEST",
  // JB116: everything else the phone sends.
  "GATE_INCIDENT",
  "VISITOR_ARRIVAL",
  "EQUIPMENT_HOURS",
  "ATTENDANCE",
  "PERMIT",
]);

/** `<KIND>:<id>` from a notice's link, or `null` when it is not one (JB97). */
export function parseSubmissionParam(
  value: string | null | undefined,
): { kind: MySubmissionRow["kind"]; id: string } | null {
  if (!value) return null;
  const at = value.indexOf(":");
  if (at <= 0) return null;
  const kind = value.slice(0, at) as MySubmissionRow["kind"];
  const id = value.slice(at + 1);
  if (!id || !SUBMISSION_KINDS.has(kind)) return null;
  return { kind, id };
}

/**
 * A submission a notice names that is not on the page of the list shown -
 * it opens in `StoredDetailSheet`, the record shell, once read -
 * older than the newest twenty (JB97). Read by itself; the detail carries
 * everything the sheet's header needs.
 */
function LinkedSubmission({
  kind,
  id,
  onClose,
}: {
  kind: MySubmissionRow["kind"];
  id: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const detail = useQuery({
    queryKey: ["my-submissions", "detail", kind, id],
    queryFn: () => getSubmissionDetail(kind, id),
    retry: false,
  });
  if (detail.isLoading) return null;
  if (detail.data && !detail.isError) return <StoredDetailSheet row={detail.data} onClose={onClose} />;
  // Failed, or not this worker's: said so, in place of the sheet.
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("mySubmissions.title")}</DialogTitle>
          <DialogDescription>{t("mySubmissions.loadFailed")}</DialogDescription>
        </DialogHeader>
      </DialogContent>
    </Dialog>
  );
}

const RETURNED_STATUSES = new Set([
  "REJECTED",
  "RETURNED",
  "REVISE_RESUBMIT",
  "CANCELLED",
]);

function StoredDetailSheet({
  row,
  onClose,
}: {
  row: MySubmissionRow;
  onClose: () => void;
}) {
  const t = useTranslations();
  const formatter = useDateFormat();
  const queryClient = useQueryClient();
  const [returning, setReturning] = useState(false);
  // 已批准 / 等待退场 of a machine (2026-10 I13): its actual exit is done
  // from here, as material's is.
  const [leaving, setLeaving] = useState(false);
  const closedApplication =
    RETURNED_STATUSES.has(row.status) || RETURNED_STATUSES.has(row.movement_status ?? "");
  const detail = useQuery({
    queryKey: ["my-submissions", "detail", row.kind, row.id],
    queryFn: () => getSubmissionDetail(row.kind, row.id),
  });
  // Material and equipment exits carry 「后台发来的文件」 (JB33).
  const sentBox = OFFICE_SENT_KINDS.find((kind) => kind === row.kind);
  const officeIds = new Set((detail.data?.office_files ?? []).map((shot) => shot.id ?? ""));
  const returnNoteFields = sentBox
    ? (detail.data?.fields ?? []).filter((field) => isReturnNoteField(field.key))
    : [];

  return (
    <RecordDetailDialog
      title={submissionReference(t, row)}
      description={`${t(submissionKindKey(row))} · ${formatter.dateTime(row.submitted_at)}`}
      status={<StatusBadge label={submissionStatusText(t, row)} tone="neutral" />}
      onClose={onClose}
    >
      {detail.isLoading ? (
        <div className="grid min-h-32 place-items-center">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      ) : detail.isLoadingError || !detail.data ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {t("mySubmissions.loadFailed")}
        </p>
      ) : (
        <RecordDetailShell
          reference={row.reference}
          // The field app: even the large first photo is its thumbnail; the
          // full photo loads only when one is opened (client 2026-10-09 二.4).
          heroFromThumbnail
          // No 记录人 here: the worker is looking at their own record.
          /*
            A returned application is over (D-227).

            客户第 45 条：「被退回的申请**不需要【重新提交】按钮**。一旦退回这笔
            申请就结束，原申请、退回原因和沟通记录全部保留，不再修改原记录。
            要再申请就**新建一条、生成新的记录 ID**。」

            So this dialog offers no action at all on a returned record - and
            says why, because a screen that simply has no buttons reads as a
            screen that is broken or still loading. The worker is told the
            one thing they can do instead.
          */
          notices={
            <>
              {closedApplication && (
                <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm leading-6">
                  {t("mySubmissions.returnedClosed")}
                </p>
              )}
              {/* 每 48 小时提醒 (JB184-4): the same lines as the office's detail. */}
              {row.kind === "SUNDRY_CLAIM" && (
                <SundryReminderNote
                  status={detail.data.status ?? row.status}
                  hours={detail.data.reminder_hours}
                  count={detail.data.reminder_count}
                  lastAt={detail.data.reminded_at}
                />
              )}
              {/* 已批准不等于已完成 (JB231): the applicant can still follow it up
                  in the conversation below until the project manager confirms it. */}
              {row.kind === "MATERIAL_REQUEST" &&
                row.status === "APPROVED" &&
                (row.execution_status === "PENDING" || row.execution_status === "IN_PROGRESS") && (
                  <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm leading-6" data-slot="request-execution-note">
                    {/* JB253: a material request completes by itself from the
                        deliveries signed for - never 「等项目经理确认完成」. */}
                    {t(row.execution_automatic ? "materialRequest.jb253.explain" : "materialRequest.execution.explain")}
                  </p>
                )}
            </>
          }
          facts={detail.data.fields.filter((field) => !(sentBox && isReturnNoteField(field.key))).map((field) => ({
            label: t(`mySubmissions.field.${field.key}`),
            value: (
              <span className="whitespace-pre-wrap">
                {field.value}
                {field.unit ? ` ${t(`mySubmissions.unit.${field.unit}`)}` : ""}
              </span>
            ),
            wide: field.value.length > 60 || field.value.includes("\n"),
          }))}
          // The worker's own photographs, served from the API host.
          // The office's uploads are in 「后台发来的文件」 below, not here.
          photos={detail.data.photos.filter((shot) => !officeIds.has(shot.id ?? "")).map((shot, index) => ({
            id: shot.id ?? `${index}:${shot.url}`,
            url: shot.url,
            // The strip shows the thumbnail; the full photo is fetched when
            // one is opened (client 2026-10-09 二.4, 五.3).
            thumbnailUrl: shot.thumbnail_url,
            label: shot.caption || row.reference,
            // Its time and GPS: an in-app photo has both (2026-10-09).
            ...photoMeta(shot),
          }))}
          /*
            The one action this sheet does offer (D-211): an approved
            material-outgoing application is waiting for the site to deal
            with the material and send the photographs back. It is found
            here because this is where the worker looks for what they sent.
          */
          actions={
            row.kind === "MATERIAL_OUTGOING" && row.status === "APPROVED" ? (
              <Button className="h-12 w-full" onClick={() => setReturning(true)}>
                <Camera />
                {t("contractorOps.outgoing.returnProcessing")}
              </Button>
            ) : row.kind === "SUNDRY_CLAIM" && row.status === "SUBMITTED" ? (
              // 撤回 (I12-6): still undecided, so the applicant may take it back.
              <SundryWithdraw id={row.id} onDone={onClose} phone />
            ) : offersEquipmentExit(row) && row.machine ? (
              <Button className="h-12 w-full" onClick={() => setLeaving(true)}>
                <Camera />
                {t("contractorOps.equipmentExit.handover")}
              </Button>
            ) : null
          }
          // The payment result on the applicant's own record (第 57 条):
          // 「手机端只需要把最终付款结果显示出来即可」.
          panel={
            sentBox ? (
              // 「后台发来的文件」 (JB33, 客户 10-26 事项 9): the Gate Pass, the
              // Return Note and the files the office sent for this exit.
              <OfficeSentFiles
                kind={sentBox}
                recordId={row.id}
                files={(detail.data.office_files ?? []).map((shot) => ({
                  id: shot.id ?? shot.url,
                  url: shot.url,
                  thumbnailUrl: shot.thumbnail_url,
                  name: shot.caption,
                }))}
                returnNote={
                  returnNoteFields.length > 0 ? (
                    <section className="rounded-lg border bg-card p-3" data-slot="return-note">
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {t("contractorOps.returnNote.title")}
                      </h3>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-xs">
                        {returnNoteFields.map((field) => (
                          <div key={field.key} className="contents">
                            <dt className="text-muted-foreground">{t(`mySubmissions.field.${field.key}`)}</dt>
                            <dd className="whitespace-pre-wrap break-words font-medium">
                              {field.value}
                              {field.unit ? ` ${t(`mySubmissions.unit.${field.unit}`)}` : ""}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ) : undefined
                }
              />
            ) :
            (row.kind === "MATERIAL_REQUEST" || row.kind === "PERMIT") && (detail.data.files ?? []).length > 0 ? (
              // Every file the request was sent with (I16-14, ID49) - the PDF
              // and the Excel, not only the pictures: opened to preview, or saved.
              // A 施工准证's Word and PDF pages the same way (JB116).
              <ShellPanel title={t("mySubmissions.files")}>
                <ul className="space-y-1.5">
                  {(detail.data.files ?? []).map((file) => (
                    <li key={file.id} className="flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm">
                      {/* The file as a picture (J34-11): a photo itself, else its type. */}
                      <FileThumbs
                        files={[{ id: file.id, name: file.name, thumbnail_url: file.is_image ? file.url : null, href: file.url }]}
                      />
                      <PhotoLink
                        href={file.url}
                        name={file.name}
                        image={file.is_image || undefined}
                        label={file.name}
                        className="min-w-0 flex-1 truncate text-primary underline-offset-4 hover:underline"
                      >
                        {file.name}
                      </PhotoLink>
                      <a href={file.url} download={file.name} className="shrink-0 text-xs text-muted-foreground underline-offset-4 hover:underline">
                        {t("mySubmissions.download")}
                      </a>
                    </li>
                  ))}
                </ul>
              </ShellPanel>
            ) :
            row.kind === "SUNDRY_CLAIM" && (
              <ShellPanel title={t("mySubmissions.paymentProofs")}>
                {(detail.data.payment_proofs ?? []).length === 0 ? (
                  <p className="rounded-lg border border-dashed p-3 text-center text-sm text-muted-foreground">
                    {t("mySubmissions.noPaymentProofs")}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {(detail.data.payment_proofs ?? []).map((proof, _index, all) => (
                      <PhotoLink
                        key={proof.id}
                        href={proof.url}
                        image={!/\.pdf$/i.test(proof.name ?? "")}
                        label={t("mySubmissions.paymentProofs")}
                        photos={all
                          .filter((one) => !/\.pdf$/i.test(one.name ?? ""))
                          .map((one) => ({ id: one.id, url: one.url, label: t("mySubmissions.paymentProofs") }))}
                        index={all.filter((one) => !/\.pdf$/i.test(one.name ?? "")).findIndex((one) => one.id === proof.id)}
                        className="block"
                      >
                        {/\.pdf$/i.test(proof.name ?? "") ? (
                          // The bank's PDF (D11): a file to open, not a photo.
                          <span className="flex aspect-4/3 w-full flex-col items-center justify-center gap-1 rounded-md border p-2 text-center text-2xs">
                            <FileText className="size-6 text-muted-foreground" />
                            <span className="line-clamp-2 break-all">{proof.name}</span>
                          </span>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={proof.url} alt={t("mySubmissions.paymentProofs")} className="aspect-4/3 w-full rounded-md border object-cover object-bottom" />
                        )}
                        {proof.amount ? <span className="mt-1 block text-xs tabular-nums">RM {proof.amount}</span> : null}
                      </PhotoLink>
                    ))}
                  </div>
                )}
              </ShellPanel>
            )
          }
          // 【沟通】 on every record the worker sent (T-324, 第 46 条), bound
          // to that record's ID (D-233). Hazards have their own thread and
          // open it from the row instead. The conversation alone, as this
          // sheet always had it; an exit's attachments are read in
          // 「后台发来的文件」 above (JB33).
          chat={
            // A 门岗事项 is talked about on the gate record itself (C22, JB116).
            (CONVERSATION_KINDS.has(row.kind) || rowTalksAsGateIssue(row)) && (
              <RecordConversationPanel kind={row.kind as ChatRecordKind} recordId={row.id} />
            )
          }
          // JB217: 「预览、打印及手机端均须完整显示该栏」 - the applicant reads
          // 出门条批准（安全经理） · 外部审批 · 门岗放行 on their own record.
          exitPass={isExitPassKind(row.kind) ? { kind: row.kind, recordId: row.id, readOnly: true } : null}
        />
      )}
      {leaving && row.machine && (
        <EquipmentExitHandoverDialog
          movementId={row.id}
          project={row.project_id ?? ""}
          machine={row.machine}
          onClose={() => setLeaving(false)}
          onSaved={() => {
            setLeaving(false);
            void queryClient.invalidateQueries({ queryKey: ["my-submissions"] });
            void queryClient.invalidateQueries({ queryKey: ["site-equipment"] });
            onClose();
          }}
        />
      )}
      {returning && (
        <ReturnProcessingDialog
          row={{ id: row.id, reference_no: row.reference }}
          onClose={() => setReturning(false)}
          onSaved={() => {
            setReturning(false);
            void queryClient.invalidateQueries({ queryKey: ["my-submissions"] });
            onClose();
          }}
        />
      )}
    </RecordDetailDialog>
  );
}

/**
 * A submission still on this phone, opened.
 *
 * The reason this is a separate sheet rather than the same one: there is no
 * server record to ask about. Everything shown here is read out of the queue -
 * including the photographs, which exist only as blobs on this device until
 * the upload succeeds. For a failed upload the server's own refusal is the
 * point of opening it at all; it has been stored since F-230 with nothing
 * reading it back.
 */
function QueuedDetailSheet({
  ownerId,
  jobId,
  onClose,
}: {
  ownerId: string;
  jobId: string;
  onClose: () => void;
}) {
  const t = useTranslations();
  const formatter = useDateFormat();
  const entry = useQuery({
    queryKey: ["my-submissions", "queued", ownerId, jobId],
    queryFn: () => getQueuedSubmissionDetail(ownerId, jobId),
  });

  // Object URLs, not data URIs: these blobs are full-size photographs and
  // base64 would triple them in memory. Revoked on close, or the phone leaks
  // one set per row the worker opens.
  const blobs = entry.data?.photos;
  const urls = useMemo(
    () => (blobs ?? []).map((blob) => URL.createObjectURL(blob)),
    [blobs],
  );
  useEffect(
    () => () => {
      for (const url of urls) URL.revokeObjectURL(url);
    },
    [urls],
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("mySubmissions.queuedTitle")}</DialogTitle>
          <DialogDescription>
            {entry.data
              ? `${t(`mySubmissions.kind.${QUEUED_KINDS[entry.data.kind] ?? "SITE_RECORD"}`)} · ${formatter.dateTime(entry.data.queuedAt)}`
              : t("common.loading")}
          </DialogDescription>
        </DialogHeader>

        {entry.isLoading ? (
          <div className="grid min-h-32 place-items-center">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        ) : entry.isError ? (
          <FieldLoadFailed what={t("fieldStaffPwa.what.queuedEntry")} onRetry={() => entry.refetch()} />
        ) : !entry.data ? (
          // The common race: sync drained the job while the row was tapped.
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            {t("mySubmissions.loadFailed")}
          </p>
        ) : (
          <div className="space-y-3">
            {entry.data.refused ? (
              <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
                <p className="text-sm font-medium text-destructive">
                  {t("mySubmissions.failedHelp")}
                </p>
                <p className="mt-1 text-sm text-destructive">
                  {entry.data.lastError}
                </p>
              </div>
            ) : (
              // Not refused - no signal, or not tried yet: 「已暂存，等待上传」,
              // and it goes by itself. No reasons or attempt counts (Lucas
              // 2026-10-09: the worker only takes photos and submits).
              <p className="rounded-lg border border-info/25 bg-info/5 px-3 py-2 text-sm leading-6">
                <span className="font-medium">{t("offline.queued")}</span>
                {" · "}
                {t("mySubmissions.queuedHelp")}
              </p>
            )}

            {entry.data.fields.length > 0 && (
              <FieldRows fields={entry.data.fields} />
            )}

            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("mySubmissions.photos")}
            </p>
            {urls.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                {t("mySubmissions.noPhotos")}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {urls.map((url) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={url}
                    src={url}
                    alt={t("mySubmissions.photos")}
                    // White under it (JB172): a kept signature is dark ink on
                    // a see-through file; a photograph covers it.
                    className="aspect-4/3 w-full rounded-md border bg-paper object-cover object-bottom"
                  />
                ))}
              </div>
            )}

          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

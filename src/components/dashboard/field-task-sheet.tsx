"use client";

import { AssigneeName } from "@/components/contractor-ops/assignee-left-tag";
import { CloseTaskButton } from "@/components/contractor-ops/close-task-button";
import { PhotoLink, referencePhotos } from "@/components/shared/photo-link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, MapPin, Send, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useNotArchivedReason } from "@/components/shared/delete-record-button";
import { useRecordOpener } from "@/components/shared/record-opener";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import {
  RecordDetailDialog,
  RecordDetailShell,
  RecordRecorder,
  ShellPanel,
} from "@/components/shared/record-detail-shell";
import {
  RecordCorrectionButton,
  RecordCorrectionHistory,
  useCanCorrect,
} from "@/components/shared/record-correction";
import { FieldWrapper, LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { RecordWindowFailure, recordWindowReason } from "@/components/shared/record-window-failure";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { FieldTask } from "@/interfaces/contractor-ops";
import { companyModulesOff } from "@/lib/company-modules";
import { consultantAskType, consultantTaskTitle } from "@/lib/consultant-task-title";
import { disposalTaskTitle } from "@/lib/field-task-title";
import { useDateFormat } from "@/lib/dates";
import { photoCaptionText, siteLocationText } from "@/lib/recorded-words";
import {
  addFieldTaskPhoto,
  getFieldTask,
  transitionFieldTask,
} from "@/services/contractor-ops.service";
import { FileThumbs, pictureByName } from "@/components/shared/file-thumbs";

const OPEN_FOR_RESULT: FieldTask["status"][] = ["OPEN", "IN_PROGRESS", "RETURNED"];

/**
 * One task, opened (C16, C17): what was asked, by when, of whom, the result,
 * its photos and files, and the conversation - with the two actions B18 has:
 * the assignee's 【提交结果】 (words, photos, files - from the desk, for a
 * head-office task) and the confirmer's 【确认完成】 / 【退回】 (with a reason).
 *
 * Who may confirm is the server's rule: the publisher of a head-office task
 * (or whoever takes over an inactive one), any task manager for a site task -
 * never the assignee. The buttons follow it; the server enforces it.
 *
 * Since E8 (Q31) it is the record-detail popup every module uses, and the one
 * detail of every task: the 现场任务 list opens it for a site task too, in
 * place of the strip that used to unfold under the row, so it carries what
 * that strip showed - the phone's 「这次要顾问看什么」, the work location,
 * the reference material, the photo count with its GPS link, and the
 * consultant application a request was sent on as.
 */
export function FieldTaskSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("headquarters.tasks");
  const ops = useTranslations("contractorOps");
  // The four 「这次要顾问看什么」 answers by name, not by code (2026-10 F4).
  const askFor = useTranslations("fieldStaffPwa.consultantCapture");
  const askOption = (code: string) =>
    askFor.has(`askOption.${code}`) ? askFor(`askOption.${code}` as never) : null;
  const df = useDateFormat();
  const { user } = useAuth();
  const flow = useTranslations("taskFlow");
  const tWindow = useTranslations("contractorReports.history.window");
  // Words the app stores in English, said in the reader's language (JB164):
  // the phone's 「GPS captured site location」 a disposal hands its task as
  // the work location, and a linked receipt's photo captions.
  const site = useTranslations("siteDisposal");
  const recorded = useTranslations("recordedWords");
  const notArchived = useNotArchivedReason();
  const queryClient = useQueryClient();
  const task = useQuery({ queryKey: ["field-tasks", "detail", id], queryFn: () => getFieldTask(id) });
  const [result, setResult] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  // 【改正】 (I30): title, instructions, who does it and by when, with a reason.
  const mayCorrect = useCanCorrect("FIELD_TASK");
  // The record the task was done with, opened over this one (JB39).
  const opener = useRecordOpener();
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["field-tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["contractor-dashboard"] });
  };
  const submit = useMutation({
    mutationFn: async (row: FieldTask) => {
      for (const file of photos) {
        await addFieldTaskPhoto(row.id, file, {
          captured_at: new Date().toISOString(),
          client_event_id: crypto.randomUUID(),
        });
      }
      return transitionFieldTask(row.id, "SUBMITTED", result.trim());
    },
    onSuccess: () => {
      setResult("");
      setPhotos([]);
      refresh();
    },
  });
  // 确认完成 only (ID11): no 退回 - the confirmer switches 「需要继续整改」
  // on in the conversation below and says what is still wrong.
  const decide = useMutation({
    mutationFn: (row: FieldTask) => transitionFieldTask(row.id, "ACCEPTED", ""),
    onSuccess: () => {
      refresh();
      void queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
    },
  });

  const row = task.data;
  const mine = row?.assigned_to === user?.id;
  const headOffice = row?.origin === "HQ";
  const maySubmit = !!row && mine && headOffice && OPEN_FOR_RESULT.includes(row.status);
  // The server's answer (I1): the setter or a task manager - for a
  // head-office task its publisher - never the assignee.
  const mayDecide = !!row && row.status === "SUBMITTED" && !mine && Boolean(row.can_confirm);
  const overdue = !!row?.is_overdue;

  if (task.isLoadingError || !row) {
    // JB347 (P9 crawl): a task this account may not read (403) or one gone
    // since (404) says so in plain words, as JB183's record windows do -
    // not 「载入中…」 over 「没有载入成功…请重试」, which a retry never mends.
    const reason = task.isError ? recordWindowReason(task.error) : null;
    return (
      <RecordDetailDialog title={reason ? tWindow("record") : t("loading")} onClose={onClose}>
        {reason ? (
          <RecordWindowFailure query={task} what={tWindow("record")} />
        ) : task.isError ? (
          <LoadFailed onRetry={() => void task.refetch()} />
        ) : (
          <Skeleton className="h-48 w-full" />
        )}
      </RecordDetailDialog>
    );
  }

  // A task done through a site record form (工程进度, 材料, 设备 ...) has its
  // photographs on that record (JB39, 客户 10-27: 「后台没有收到照片」).
  const linkedPhotos = row.linked_photos ?? [];
  const linkedKind = row.linked_record_kind ?? "";
  const linkedId = linkedKind ? row.linked_record_id : null;
  const photoTotal = row.photos.length + linkedPhotos.length;
  const gpsPhoto = [...row.photos, ...linkedPhotos].find((photo) => photo.latitude && photo.longitude);
  // JB381 (客户 12-07 事项 34): no way into 顾问申请 when the company does not have it.
  const sentOn = companyModulesOff(user).has("consultant_applications") ? null : row.consultant_application ?? null;
  // 「这次要顾问看什么」 only on a consultant submission, and always in words
  // (JB215B, walk 11-17): a disposal run printed 「SITE_DISPOSAL_EXECUTION」
  // here, a photo filed into a site column its column's code.
  const askType = consultantAskType(row);
  const category = askType ? askOption(askType) : null;
  // A site disposal's task is 「执行清运 DR-…」, as on the phone (JB215): its
  // stored title is English.
  const disposal = disposalTaskTitle(row, (reference) => flow("work.disposalTitle", { reference }));
  const shownTitle = disposal ?? consultantTaskTitle(row, askOption);

  return (
    <RecordDetailDialog
      title={shownTitle}
      recordNo={row.record_no}
      description={[row.project_name, headOffice ? t("fromHeadOffice") : t("fromSite")].join(" · ")}
      status={
        <>
          <StatusBadge
            label={ops(`taskStatus.${row.status}`)}
            tone={row.status === "ACCEPTED" ? "positive" : row.status === "RETURNED" ? "warning" : "info"}
          />
          {overdue && <StatusBadge label={t("overdue")} tone="danger" />}
        </>
      }
      onClose={onClose}
      // 预览 · 打印 · 导出 · 发送 on this one task (H16, HD13).
      exportRecord={{
        kind: "FIELD_TASK",
        recordId: row.id,
        reference: disposal ?? row.title,
        // JB25: a task nobody has started is still the office's draft.
        blockedReason: row.status === "OPEN" ? notArchived : undefined,
      }}
    >
      <div data-field-task-sheet={row.origin}>
        <RecordDetailShell
          reference={disposal ?? row.title}
          facts={[
            {
              label: t("assignee"),
              value: <AssigneeName name={row.assigned_to_name} left={row.assignee_left_project} />,
            },
            {
              label: t("publisher"),
              value: `${row.created_by_name || "—"} · ${df.dateTime(row.created_at)}`,
            },
            { label: t("due"), value: row.due_at ? df.dateTime(row.due_at) : "—" },
            ...(category ? [{ label: askFor("askFor"), value: category }] : []),
            ...(row.work_location
              ? [{ label: askFor("workLocation"), value: siteLocationText(row.work_location, site("gpsSiteLocation")) }]
              : []),
            {
              label: t("content"),
              value: <span className="whitespace-pre-wrap">{row.instructions || "—"}</span>,
              wide: true,
            },
          ]}
          photos={[
            ...row.photos.map((photo) => ({
              id: photo.id,
              url: photo.watermarked || photo.image,
              label: photoCaptionText(photo.caption, recorded) || row.title,
              takenAt: photo.captured_at,
              latitude: photo.latitude,
              longitude: photo.longitude,
            })),
            ...linkedPhotos.map((photo) => ({
              id: `linked:${photo.id}`,
              url: photo.url,
              thumbnailUrl: photo.thumbnail_url ?? undefined,
              label: photoCaptionText(photo.caption, recorded) || row.linked_record_reference || row.title,
              takenAt: photo.captured_at,
              latitude: photo.latitude,
              longitude: photo.longitude,
            })),
          ]}
          photoActions={
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {ops("tasks.photos", {
                  current: photoTotal,
                  required: row.evidence_required,
                })}
              </span>
              {gpsPhoto ? (
                <a
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  href={`https://www.google.com/maps?q=${gpsPhoto.latitude},${gpsPhoto.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MapPin className="size-3.5" />
                  {ops("tasks.openGps")}
                </a>
              ) : null}
            </div>
          }
          panel={
            row.references.length ? (
              <ShellPanel title={ops("tasks.references", { count: row.references.length })}>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {row.references.map((reference) =>
                    reference.kind === "PHOTO" ? (
                      <PhotoLink
                        key={reference.id}
                        href={reference.file}
                        image
                        label={reference.label || reference.original_filename}
                        photos={referencePhotos(row.references)}
                        index={referencePhotos(row.references).findIndex((one) => one.id === reference.id)}
                      >
                        <Image
                          src={reference.file}
                          alt={reference.label || reference.original_filename}
                          width={180}
                          height={180}
                          unoptimized
                          className="aspect-4/3 w-full rounded-lg object-cover object-bottom"
                        />
                      </PhotoLink>
                    ) : (
                      <a
                        key={reference.id}
                        href={reference.file}
                        target="_blank"
                        rel="noreferrer"
                        className="col-span-3 flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm font-medium text-primary hover:underline"
                      >
                        <FileThumbs
                          files={[
                            {
                              id: reference.id,
                              name: reference.original_filename || reference.label,
                              thumbnail_url: pictureByName(reference.original_filename ?? "", reference.file),
                            },
                          ]}
                        />
                        <span className="truncate">
                          {reference.label || reference.original_filename}
                        </span>
                      </a>
                    ),
                  )}
                </div>
              </ShellPanel>
            ) : undefined
          }
          recorder={<RecordRecorder record={row} />}
          // Every button here at the record panel's size (JB166, Lucas 11-11:
          // 「这些按钮不consistent」): 提交 / 确认完成 were full size beside the
          // small 【改正】.
          actions={
            maySubmit || mayDecide || mayCorrect || row.can_close ? (
              <>
                <RecordCorrectionButton kind="FIELD_TASK" recordId={row.id} onCorrected={refresh} />
                {maySubmit && (
                  <div className="space-y-2" data-task-submit>
                    <FieldWrapper label={t("resultLabel")} required>
                      <Textarea rows={4} value={result} onChange={(event) => setResult(event.target.value)} />
                    </FieldWrapper>
                    <FieldWrapper label={t("photosLabel")} optional={t("optional")}>
                      <PhotoFileInput
                        label={t("photosLabel")}
                        multiple
                        files={photos}
                        onChange={setPhotos}
                        inputClassName="block w-full text-sm"
                      />
                      <ChosenPhotos photos={photos} />
                    </FieldWrapper>
                    <p className="text-xs text-muted-foreground">{t("filesHelp")}</p>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        requires={[[result.trim(), t("resultLabel")]]}
                        disabled={submit.isPending}
                        onClick={() => submit.mutate(row)}
                      >
                        {submit.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                        {t("submit")}
                      </Button>
                    </div>
                  </div>
                )}
                {/* 「确认完成」 after talking it through (JB129). */}
                {row.can_close && (
                  <div className="flex justify-end" data-task-close>
                    <CloseTaskButton
                      task={row}
                      onDone={() => {
                        refresh();
                        void queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
                      }}
                    />
                  </div>
                )}
                {/* A consultant 验收 / 退回 a task sent to him, in plain words
                    (JB210, walk 11-17 F-A5): the contractor's 「需要继续整改」
                    switch is not his. The contractor's own screen as before. */}
                {mayDecide && user?.account_type === "CONSULTANT" && (
                  <ConsultantTaskDecision
                    task={row}
                    onDone={() => {
                      refresh();
                      void queryClient.invalidateQueries({ queryKey: ["my-tasks"] });
                    }}
                  />
                )}
                {mayDecide && user?.account_type !== "CONSULTANT" && (
                  <div className="space-y-2" data-task-decide>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate(row)}>
                        <Check />
                        {t("confirm")}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{flow("moreWork.hint")}</p>
                  </div>
                )}
              </>
            ) : undefined
          }
          corrections={<RecordCorrectionHistory kind="FIELD_TASK" recordId={row.id} />}
          aside={
            row.result_note || row.submitted_at || row.reviewed_at || sentOn || linkedId ? (
              <>
                {linkedId && (
                  <ShellPanel className="space-y-1 text-sm" data-task-linked={linkedKind}>
                    <button
                      type="button"
                      className="text-left font-medium text-primary underline-offset-2 hover:underline"
                      onClick={() =>
                        opener.open(linkedKind, linkedId, {
                          reference: row.linked_record_reference,
                          project_id: row.project,
                          project_name: row.project_name,
                          submitted_at: row.linked_at,
                        })
                      }
                    >
                      {ops("tasks.linkedRecord", {
                        reference: row.linked_record_reference || linkedKind,
                      })}
                    </button>
                    <p className="text-xs text-muted-foreground">{ops("tasks.linkedHint")}</p>
                  </ShellPanel>
                )}
                {(row.result_note || row.submitted_at || row.reviewed_at) && (
                  <ShellPanel data-task-result>
                    <dl className="grid gap-y-3 text-sm">
                      {(row.result_note || row.submitted_at) && (
                        <Fact label={t("result")}>
                          <span className="whitespace-pre-wrap">{row.result_note || "—"}</span>
                          {row.submitted_at && (
                            <span className="block text-xs text-muted-foreground">
                              {t("submittedAt", { at: df.dateTime(row.submitted_at) })}
                            </span>
                          )}
                        </Fact>
                      )}
                      {row.reviewed_at && (
                        <Fact label={row.status === "RETURNED" ? t("returnedBy") : t("confirmedBy")}>
                          {row.reviewed_by_name || "—"} · {df.dateTime(row.reviewed_at)}
                          {row.review_note && (
                            <span className="block whitespace-pre-wrap text-muted-foreground">{row.review_note}</span>
                          )}
                        </Fact>
                      )}
                    </dl>
                  </ShellPanel>
                )}
                {/* B15: a site request the manager sent on to the consultant. */}
                {sentOn && (
                  <ShellPanel className="text-sm">
                    <Link
                      href={`/consultant-applications/${sentOn.id}`}
                      className="font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {ops(sentOn.forwarded_at ? "tasks.forwardedAs" : "tasks.draftedAs", {
                        reference: sentOn.application_no,
                      })}
                    </Link>
                  </ShellPanel>
                )}
              </>
            ) : undefined
          }
          conversation={{ kind: "FIELD_TASK", recordId: row.id }}
        />
      </div>
      {opener.sheet}
    </RecordDetailDialog>
  );
}

function Fact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-1.5">{children}</dd>
    </div>
  );
}

/**
 * The photographs picked for the result, previewed.
 *
 * One object URL per file for as long as the selection stands. Creating them
 * during render made a fresh URL for every photo on every keystroke in the
 * result box - each preview reloaded as the person typed, and none was ever
 * released.
 */
function ChosenPhotos({ photos }: { photos: File[] }) {
  const urls = useMemo(
    () => photos.map((file) => [file, URL.createObjectURL(file)] as const),
    [photos],
  );
  useEffect(() => () => urls.forEach(([, url]) => URL.revokeObjectURL(url)), [urls]);
  if (!urls.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2">
      {urls.map(([file, url]) => (
        <li key={`${file.name}-${file.size}`}>
          <img src={url} alt={file.name} className="size-16 rounded-md border object-cover" />
        </li>
      ))}
    </ul>
  );
}

/**
 * 【验收通过】 and 【退回】 for a consultant (JB210, walk 11-17 F-A5).
 *
 * 「提交顾问审批：发给顾问审批」 (10-13): the consultant accepts the task sent to
 * him, or returns it with the reason the site reads - the explicit 退回 the
 * server allows him (`transition_task`), never the contractor's 「需要继续整改」
 * switch in the conversation.
 */
function ConsultantTaskDecision({ task, onDone }: { task: FieldTask; onDone: () => void }) {
  const t = useTranslations("taskFlow.consultantReview");
  const [returning, setReturning] = useState(false);
  const [reason, setReason] = useState("");
  const decide = useMutation({
    mutationFn: (status: "ACCEPTED" | "RETURNED") =>
      transitionFieldTask(task.id, status, status === "RETURNED" ? reason.trim() : ""),
    onSuccess: () => {
      setReturning(false);
      setReason("");
      onDone();
    },
  });
  return (
    <div className="space-y-2" data-task-consultant-decide>
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {returning ? (
        <div className="space-y-2" data-task-return>
          <FieldWrapper label={t("reason")} required hint={t("reasonHint")}>
            <Textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
          </FieldWrapper>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => setReturning(false)}>
              {t("cancel")}
            </Button>
            <Button
              size="sm"
              variant="outline-destructive"
              requires={[[reason.trim(), t("reason")]]}
              disabled={decide.isPending}
              onClick={() => decide.mutate("RETURNED")}
            >
              {decide.isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
              {t("confirmReturn")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => setReturning(true)}>
            <Undo2 />
            {t("return")}
          </Button>
          <Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate("ACCEPTED")}>
            {decide.isPending ? <Loader2 className="animate-spin" /> : <Check />}
            {t("accept")}
          </Button>
        </div>
      )}
    </div>
  );
}

"use client";

/**
 * 施工准证 (Permit to Work): the pieces the office page and the phone share.
 *
 * The client, 2026-10-10: 「用户使用电脑里原有的施工准证表格（Word/PDF），填写完成
 * 后直接上传系统。填写备注，提交给指定安全经理审批。安全经理可查看文件、沟通、批准
 * 或退回。完成审批后，原文件、审批记录、签名及时间全部保存归档。」 and 「不需要开发
 * 新的电子表格，也不需要提供固定模板」.
 *
 * So there is no form here to fill in - only the company's own file, a remark
 * and the person who approves it. The approver reads the file in the page
 * (Word, PDF or photo: `FilePreview`), talks in the permit's room, and either
 * signs to approve or switches on 退回 and says why. One component for both
 * ends, as the hazard room is.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Download,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  Lock,
  Printer,
  RotateCcw,
  Send,
  UserPlus,
  XCircle,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import { useAuth } from "@/components/providers/auth-provider";
import { FilePreviewDialog } from "@/components/shared/file-preview";
import {
  FieldWrapper,
  LoadFailed,
  QueryFailedNote,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { AttachmentPicker } from "@/components/shared/attachment-picker";
import { RecordAttachmentsPanel } from "@/components/shared/record-attachments";
import {
  RecordDetailDialog,
  RecordDetailShell,
  RecordRecorder,
  type ShellFact,
  type ShellPhoto,
  type ShellPhotoGroup,
} from "@/components/shared/record-detail-shell";
import {
  PermitWorkFormDialog,
  PermitWorkFormTile,
  PermitWorkFormView,
} from "@/components/permits/permit-work-form";
import { HazardConversationPanel } from "@/components/site-operations/hazard-conversation";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/interfaces/api";
import type { Permit, PermitFile, PermitShownStatus } from "@/interfaces/permit";
import { useDateFormat } from "@/lib/dates";
import { printFile } from "@/lib/file-actions";
import { photoMeta } from "@/lib/photo-meta";
import { roleLabel, titleLabel } from "@/lib/role-labels";
import {
  approvePermit,
  createPermit,
  downloadPermitFile,
  getPermit,
  getPermitApprovers,
  permitFileBlob,
  permitFileObjectUrl,
  resubmitPermit,
  returnPermit,
  withdrawPermit,
} from "@/services/permit.service";
import { signFileAction } from "@/services/file-action.service";

/**
 * What a permit form arrives as: Word, Excel, PDF or a photo of it. Exactly
 * the server's suffixes (`site_operations/permits.py` PERMIT_FILE_SUFFIXES):
 * no `image/*`, which let a .gif, .bmp or .avif through here only for the
 * server to refuse it.
 */
export const PERMIT_FILE_SUFFIXES = [
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif",
] as const;
export const PERMIT_FILE_ACCEPT = PERMIT_FILE_SUFFIXES.join(",");

export const PERMIT_TONE: Record<PermitShownStatus, "warning" | "danger" | "positive" | "neutral"> = {
  RECTIFICATION_SUBMITTED: "warning",
  RETURNED: "danger",
  VERIFIED: "positive",
  RESOLVED: "positive",
  // JB346: withdrawn with a reason; approved but past its 有效期至.
  WITHDRAWN: "neutral",
  EXPIRED: "warning",
};

/** JB346: the state a permit shows everywhere - 「已过期」 past its 有效期至. */
export function shownPermitStatus(permit: Pick<Permit, "status" | "shown_status">): PermitShownStatus {
  return permit.shown_status ?? permit.status;
}

export function PermitStatusBadge({ status }: { status: PermitShownStatus }) {
  const t = useTranslations("permits");
  return <StatusBadge label={t(`status.${status}`)} tone={PERMIT_TONE[status]} />;
}

export function permitKeys(id?: string) {
  return id ? (["permits", "detail", id] as const) : (["permits"] as const);
}

function size(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function failure(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

/* ---------------------------------------------------------------- files */

/**
 * The 准证文件 slot: one place, any number of pages (I3).
 *
 * The shared attachment picker: at a desk it is the Word or PDF file, a
 * file dragged in, a picture pasted, or the computer's camera; on a phone
 * the form is often paper, so 拍照 opens the phone's own camera. The limits
 * and the refusals are the permit endpoint's own.
 */
export const PERMIT_FILE_RULE = {
  accept: PERMIT_FILE_ACCEPT,
  maxFiles: 10,
  maxBytes: 50 * 1024 * 1024,
  multiple: true,
} as const;

export function PermitFilesInput({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const t = useTranslations("permits.files");
  const tApi = useTranslations("errors.api");
  return (
    <div className="space-y-2" data-slot="permit-files">
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      <AttachmentPicker
        files={files}
        onChange={onChange}
        rule={PERMIT_FILE_RULE}
        refusalText={(item, { maxFiles, limit }) =>
          // The permit endpoint's own sentences, said before sending.
          item.kind === "type"
            ? tApi("permit_file_type", { name: item.name })
            : item.kind === "size"
              ? tApi("permit_file_too_large", { name: item.name, limit })
              : tApi("permit_too_many_files", { limit: maxFiles ?? 0 })
        }
      />
    </div>
  );
}

/**
 * 预览 · 打印 · 下载 for one permit file (client point 7).
 *
 * The preview reads Word, Excel, PDF and photos in the page; a PDF prints
 * straight away, anything else prints from its preview (a photo) or after
 * download (a Word file - the browser cannot print one it did not draw).
 */
export function PermitFileActions({
  permitId,
  file,
  compact = false,
  project,
}: {
  permitId: string;
  file: PermitFile;
  compact?: boolean;
  /** The permit's project: its print / download log row is filed under it (JB178). */
  project?: string;
}) {
  const t = useTranslations("permits.files");
  const df = useDateFormat();
  const [previewing, setPreviewing] = useState(false);
  const [printing, setPrinting] = useState(false);
  const details = {
    subject: file.original_name,
    file_name: file.original_name,
    project,
    // The permit (logged as HAZARD, as its 完整证据 is): 「打开记录」 opens it (JB183).
    record_kind: "HAZARD",
    record_id: permitId,
    link: typeof window === "undefined" ? undefined : `${window.location.pathname}${window.location.search}`,
  };
  const print = async () => {
    if (file.preview_type === "application/pdf") {
      // 打印 asks for the person's own PIN and is logged (JB27; JB178 audit).
      if (!(await signFileAction("PRINT", details))) return;
      setPrinting(true);
      try {
        if (await printFile(await permitFileBlob(permitId, file))) return;
      } catch {
        // Told by the request layer; the preview below is the way on.
      } finally {
        setPrinting(false);
      }
    }
    setPreviewing(true);
  };
  const buttonSize = compact ? "size-7" : "size-8";
  const download = async () => {
    // 下载 asks for the person's own PIN and is logged (JB27; JB178 audit).
    if (await signFileAction("DOWNLOAD", details)) await downloadPermitFile(permitId, file);
  };
  return (
    <>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className={`${buttonSize} shrink-0`}
        title={t("preview")}
        aria-label={t("preview")}
        onClick={(event) => {
          event.stopPropagation();
          setPreviewing(true);
        }}
      >
        <Eye className="size-3.5" />
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className={`${buttonSize} shrink-0`}
        title={t("print")}
        aria-label={t("print")}
        disabled={printing}
        disabledReason={printing ? t("preparing") : undefined}
        onClick={(event) => {
          event.stopPropagation();
          void print();
        }}
      >
        {printing ? <Loader2 className="size-3.5 animate-spin" /> : <Printer className="size-3.5" />}
      </Button>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className={`${buttonSize} shrink-0`}
        title={t("download")}
        aria-label={t("download")}
        onClick={(event) => {
          event.stopPropagation();
          void download();
        }}
      >
        <Download className="size-3.5" />
      </Button>
      {previewing && (
        <FilePreviewDialog
          title={file.original_name}
          description={`${file.uploaded_by_name ?? "—"} · ${df.dateTime(file.uploaded_at)}`}
          load={() => permitFileObjectUrl(permitId, file)}
          previewType={file.preview_type}
          filename={file.original_name}
          onDownload={() => downloadPermitFile(permitId, file)}
          recordKind="HAZARD"
          recordId={permitId}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
  );
}

/** `PDF` from `form.pdf`: the badge on a document tile. */
function extension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toUpperCase() : "";
}

const BADGE_TONE: Record<string, string> = {
  PDF: "bg-destructive/12 text-destructive",
  DOC: "bg-info/12 text-info",
  DOCX: "bg-info/12 text-info",
  XLS: "bg-success/12 text-success",
  XLSX: "bg-success/12 text-success",
};

/** A photographed page goes in the gallery; anything else is a document tile. */
export function isPermitPhoto(file: PermitFile): boolean {
  return Boolean(file.photo?.url);
}

/**
 * The permit's photographed pages, for the shell's gallery - the same big
 * viewer and thumbnail strip a material receipt uses, with when and where
 * each was taken (client 2026-10-10 round 2: 「照片全部要跟收货进场一样」).
 * Earlier submissions sit in their own row under the current one.
 */
export function permitPhotos(permit: Permit, submissionLabel: (round: number) => string) {
  const files = [...permit.files]
    .filter(isPermitPhoto)
    .sort((a, b) => b.submission - a.submission);
  const rounds = [...new Set(files.map((file) => file.submission))];
  const photos: ShellPhoto[] = files.map((file) => ({
    id: file.id,
    url: file.photo!.url,
    thumbnailUrl: file.photo!.thumbnail_url,
    label: file.original_name,
    ...photoMeta(file.photo!),
    group: rounds.length > 1 ? `round-${file.submission}` : undefined,
  }));
  const groups: ShellPhotoGroup[] | undefined =
    rounds.length > 1
      ? rounds.map((round) => ({ key: `round-${round}`, label: submissionLabel(round) }))
      : undefined;
  return { photos, groups };
}

/**
 * The permit's Word, Excel and PDF files as tiles: tap one and it opens in
 * the page (PDF, Word, Excel and photos all read there - a phone that cannot
 * open the raw file still reads it), with print and download beside it.
 * This submission first; the files it was returned over beneath, kept.
 */
export function PermitDocuments({ permit }: { permit: Permit }) {
  const t = useTranslations("permits.files");
  const tForm = useTranslations("permits.eForm");
  const df = useDateFormat();
  const [previewing, setPreviewing] = useState<PermitFile | null>(null);
  const [eForm, setEForm] = useState<"fill" | "view" | null>(null);
  const documents = permit.files.filter((file) => !isPermitPhoto(file));
  const hasPhotos = permit.files.some(isPermitPhoto);
  const current = documents.filter((file) => file.is_current);
  const earlier = documents.filter((file) => !file.is_current);
  const tiles = (files: PermitFile[]) => (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {files.map((file) => {
        const ext = extension(file.original_name);
        return (
          <li key={file.id} className="flex min-w-0 items-stretch gap-2 rounded-lg border p-2" data-permit-document>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              title={t("preview")}
              onClick={() => setPreviewing(file)}
            >
              <span
                className={`grid size-12 shrink-0 place-items-center rounded-md text-xs font-bold ${
                  BADGE_TONE[ext] ?? "bg-muted text-muted-foreground"
                }`}
              >
                {ext || <FileText className="size-5" />}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 break-all text-sm font-medium">{file.original_name}</span>
                <span className="block truncate text-2xs text-muted-foreground">
                  {size(file.byte_size)} · {file.uploaded_by_name ?? "—"} · {df.dateTime(file.uploaded_at)}
                </span>
              </span>
            </button>
            <div className="flex shrink-0 flex-col justify-center">
              <PermitFileActions permitId={permit.id} file={file} compact project={permit.project} />
            </div>
          </li>
        );
      })}
    </ul>
  );
  return (
    <section className="surface-panel space-y-3 rounded-xl p-4" data-slot="permit-file-list">
      {/* 「在左侧「准证文件」标题右边设置「填写电子准证」按钮，仅后台获授权审批人员
          可操作，申请人不能修改」 (JB216, 客户 11-18 事项 1, 图 1): the server
          says who (`can_fill_work_form`: who may 签名批准 it, in the office). */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="panel-title">{t("documents")}</h3>
        {permit.can_fill_work_form && (
          <Button type="button" onClick={() => setEForm("fill")} data-slot="permit-fill-e-permit">
            <FileSignature className="size-4" />
            {tForm("fill")}
          </Button>
        )}
      </div>
      <PermitWorkFormTile permit={permit} onView={() => setEForm("view")} />
      {/* JB216 S1: the form came only as photos - the panel used to vanish,
          heading and all. It stays, and says where the form is. */}
      {documents.length === 0 && hasPhotos ? (
        <p className="text-xs text-muted-foreground">{tForm("photosOnly")}</p>
      ) : documents.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("noneOnRecord")}</p>
      ) : (
        <>
          {permit.submission > 1 && current.length > 0 && (
            <p className="text-xs font-medium">{t("submission", { round: permit.submission })}</p>
          )}
          {tiles(current)}
          {earlier.length > 0 && (
            <div className="space-y-1.5 border-t pt-3">
              <p className="text-xs text-muted-foreground">{t("earlier")}</p>
              {tiles(earlier)}
            </div>
          )}
        </>
      )}
      {previewing && (
        <FilePreviewDialog
          title={previewing.original_name}
          description={`${previewing.uploaded_by_name ?? "—"} · ${df.dateTime(previewing.uploaded_at)}`}
          load={() => permitFileObjectUrl(permit.id, previewing)}
          previewType={previewing.preview_type}
          filename={previewing.original_name}
          onDownload={() => downloadPermitFile(permit.id, previewing)}
          recordKind="HAZARD"
          recordId={permit.id}
          onClose={() => setPreviewing(null)}
        />
      )}
      {eForm === "fill" && <PermitWorkFormDialog permit={permit} onClose={() => setEForm(null)} />}
      {eForm === "view" && <PermitWorkFormView permit={permit} onClose={() => setEForm(null)} />}
    </section>
  );
}

/* ---------------------------------------------------------------- apply */

/**
 * 新申请: the project, the form's files, a remark and the safety manager.
 *
 * Kept in the draft (the caller wraps it in `FieldDraft`), so a worker who is
 * called away keeps the pages they photographed.
 */
export function PermitApplyForm({
  initialProject = "",
  onSaved,
  onCancel,
}: {
  initialProject?: string;
  onSaved: (permit: Permit) => void;
  onCancel?: () => void;
}) {
  const t = useTranslations("permits");
  const tRoot = useTranslations();
  const queryClient = useQueryClient();
  const clearDraft = useClearDraft();
  const [project, setProject] = useDraftState("project", initialProject);
  const [approver, setApprover] = useDraftState("approver", "");
  const [note, setNote] = useDraftState("note", "");
  const [files, setFiles] = useDraftState<File[]>("files", []);
  const [error, setError] = useState("");
  const approvers = useQuery({
    queryKey: ["permits", "approvers", project],
    queryFn: () => getPermitApprovers(project),
    enabled: Boolean(project),
  });
  const choices = approvers.data ?? [];
  // A name from another project, or one who can no longer approve, is not a
  // choice: the server would refuse it.
  const chosen = choices.some((person) => person.id === approver) ? approver : "";
  const submit = useMutation({
    mutationFn: () =>
      createPermit({
        project,
        approver: chosen,
        note: note.trim(),
        files,
        client_event_id: crypto.randomUUID(),
      }),
    onSuccess: (permit) => {
      setError("");
      clearDraft();
      void queryClient.invalidateQueries({ queryKey: permitKeys() });
      onSaved(permit);
    },
    onError: (reason) => setError(failure(reason, t("failed"))),
  });

  return (
    <div className="space-y-4" data-slot="permit-apply">
      <p className="rounded-lg border border-info/25 bg-info/5 p-3 text-sm leading-6">{t("newHelp")}</p>
      <FieldWrapper label={t("field.project")} required>
        <ProjectPicker
          value={project}
          onValueChange={(next) => {
            setProject(next);
            setApprover("");
          }}
          placeholder={t("chooseProject")}
          className="w-full"
        />
      </FieldWrapper>
      <FieldWrapper label={t("field.files")} required>
        <PermitFilesInput files={files} onChange={setFiles} />
      </FieldWrapper>
      <FieldWrapper label={t("field.note")} optional={t("optional")}>
        <Textarea
          rows={3}
          value={note}
          placeholder={t("notePlaceholder")}
          onChange={(event) => setNote(event.target.value)}
        />
      </FieldWrapper>
      <FieldWrapper label={t("field.approver")} required>
        <Select value={chosen || undefined} onValueChange={setApprover} disabled={!project}>
          <SelectTrigger className="w-full" aria-label={t("field.approver")}>
            <SelectValue placeholder={t("chooseApprover")} />
          </SelectTrigger>
          <SelectContent>
            {choices.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.role_name
                  ? `${person.full_name} · ${roleLabel(person.role_code, person.role_name, tRoot)}`
                  : person.full_name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="mt-1.5 text-xs text-muted-foreground">{t("approverHint")}</p>
        <QueryFailedNote className="mt-2" query={approvers} what={t("what.approvers")} />
        {project && approvers.isSuccess && choices.length === 0 && (
          <NoApproversHelp project={project} />
        )}
      </FieldWrapper>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
            {t("cancel")}
          </Button>
        )}
        <Button
          className="min-h-11"
          requires={[
            [project, t("field.project")],
            [files.length > 0, t("field.files")],
            [chosen, t("field.approver")],
          ]}
          disabled={submit.isPending}
          onClick={() => submit.mutate()}
        >
          {submit.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Nobody can approve a permit on this project yet (I32, appendix A4).
 *
 * The client asked 「目前缺少哪个设置，以及客户管理员应该在哪里自行指定审批人员」.
 * The answer is three settings, said here in the order they are done. Whoever
 * can staff projects also gets the way to the last one - in a new tab, so the
 * pages already photographed stay in this form, and the list refreshes when
 * they come back (the query refetches on focus).
 */
function NoApproversHelp({ project }: { project: string }) {
  const t = useTranslations("permits");
  const { can, user } = useAuth();
  const mayStaff = can("project.assign") && !user?.is_field_staff;
  return (
    <div
      role="alert"
      className="mt-2 space-y-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs leading-5"
    >
      <p className="font-medium text-foreground">{t("noApprovers")}</p>
      <ol className="list-decimal space-y-1 pl-4 text-muted-foreground">
        <li>{t("noApproverSteps.role")}</li>
        <li>{t("noApproverSteps.user")}</li>
        <li>{t("noApproverSteps.team")}</li>
      </ol>
      {mayStaff && (
        <Button asChild size="sm" variant="outline">
          <Link href={`/projects/${project}#project-team`} target="_blank" rel="noopener noreferrer">
            <UserPlus className="size-4" />
            {t("openProjectTeam")}
          </Link>
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- decide */

/** The longest 「施工事项名称」 the server keeps (JB221). */
export const WORK_NAME_MAX = 200;

/** Whether 签名批准 has its formal permit (JB221): an office upload, or the e-permit. */
export function hasFormalPermit(permit: Permit): boolean {
  return Boolean(permit.work_form) || (permit.formal_permit_files?.length ?? 0) > 0;
}

/**
 * 「正式施工准证」 under the name (JB221, 客户 11-19 事项 1): 「安全经理使用公司原有的
 * 施工准证表格，在电脑上填写完成后，通过现有的上传附件按钮上传至系统，再签名批准。
 * 未上传正式施工准证，不允许签名批准。」 Missing, it says what to do (the phone:
 * that it is done on the computer); there, it names the file - who, when - or
 * the e-permit (JB216 stays one way, Lucas 「按1做」).
 */
function FormalPermitStatus({ permit }: { permit: Permit }) {
  const t = useTranslations("permits.formal");
  const common = useTranslations("common");
  const df = useDateFormat();
  const { user } = useAuth();
  const files = permit.formal_permit_files ?? [];
  const form = permit.work_form;
  // Audit F8 (11-20): any office file in 附件 opens 签名批准, so the box names
  // what was uploaded and asks the approver to confirm it is the formal
  // permit - it never calls a file that by itself. Two named, then 「等 N 个」.
  const named = files
    .slice(0, 2)
    .map((file) =>
      t("uploadedFile", {
        file: file.original_name,
        name: file.uploaded_by_name ?? "—",
        time: df.dateTime(file.uploaded_at),
      }),
    )
    .join(common("listSeparator"));
  if (!hasFormalPermit(permit)) {
    return (
      <p
        role="status"
        className="rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5 text-xs"
        data-slot="permit-formal-missing"
      >
        {t(user?.is_field_staff ? "missingPhone" : "missing")}
      </p>
    );
  }
  return (
    <div className="space-y-1 rounded-md border border-success/30 bg-success/5 px-2 py-1.5 text-xs" data-slot="permit-formal-present">
      {files.length > 0 && (
        <p className="break-words" data-slot="permit-formal-uploaded">
          {t("uploaded", {
            files: files.length > 2 ? t("uploadedMore", { files: named, count: files.length }) : named,
          })}
        </p>
      )}
      {form && <p>{t("ePermit", { no: form.permit_no, name: form.filled_by_name ?? "—" })}</p>}
      <p className="text-muted-foreground">{t("archivedWith")}</p>
    </div>
  );
}

/** A refusal of 签名批准 / 退回: the sentence on screen, and the server's code. */
export interface Refusal {
  text: string;
  code?: string;
}

/**
 * The refusal still to show (audit F6, 11-20): one that said the name or
 * the formal permit was missing goes as soon as it is there - the name
 * typed, the 「正式施工准证」 box green - and every other stays until the
 * next try.
 */
export function standingRefusal(refusal: Refusal | null, permit: Permit, workName: string): string {
  if (!refusal) return "";
  if (refusal.code === "permit_formal_permit_required" && hasFormalPermit(permit)) return "";
  if (refusal.code === "permit_work_name_required" && workName.trim()) return "";
  return refusal.text;
}

function DecisionPanel({ permit }: { permit: Permit }) {
  const t = useTranslations("permits");
  const queryClient = useQueryClient();
  // 「设置「施工事项名称」必填栏，由安全经理填写」 (JB221): sent with 签名批准,
  // and kept by a 退回; a returned and resubmitted permit starts from it.
  const [workName, setWorkName] = useState(permit.work_name ?? "");
  const [signature, setSignature] = useState<File | undefined>();
  const [note, setNote] = useState("");
  const [returnArmed, setReturnArmed] = useState(false);
  const [reason, setReason] = useState("");
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const refuse = (reasonError: unknown) =>
    setRefusal({
      text: failure(reasonError, t("failed")),
      code: reasonError instanceof ApiError ? reasonError.code : undefined,
    });
  const error = standingRefusal(refusal, permit, workName);
  const settle = () => {
    setRefusal(null);
    void queryClient.invalidateQueries({ queryKey: permitKeys() });
    void queryClient.invalidateQueries({ queryKey: ["hazard-conversation", permit.id] });
  };
  const approve = useMutation({
    // JB216 audit F5: says which e-permit this window shows, so one changed
    // since is not signed unseen.
    mutationFn: () =>
      approvePermit(permit.id, signature!, note.trim(), permit.work_form?.filled_at ?? null, workName.trim()),
    onSuccess: settle,
    onError: (reasonError) => {
      refuse(reasonError);
      // 「电子准证刚被修改过，请先看一遍再签名批准。」: read it again, so the
      // window shows what will be signed (the signature stays drawn). The same
      // when the formal permit is not there after all (JB221).
      if (
        reasonError instanceof ApiError &&
        (reasonError.code === "permit_form_changed_before_signing" ||
          reasonError.code === "permit_formal_permit_required")
      ) {
        void queryClient.invalidateQueries({ queryKey: permitKeys() });
      }
    },
  });
  const sendBack = useMutation({
    mutationFn: () => returnPermit(permit.id, reason.trim(), workName.trim()),
    onSuccess: () => {
      setReturnArmed(false);
      setReason("");
      settle();
    },
    onError: refuse,
  });
  const busy = approve.isPending || sendBack.isPending;
  return (
    <div className="space-y-3" data-slot="permit-decision">
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("approveHelp")}</p>
      <FieldWrapper label={t("field.workName")} required hint={t("workNameHint")}>
        <Input
          value={workName}
          maxLength={WORK_NAME_MAX}
          onChange={(event) => setWorkName(event.target.value)}
          data-permit-work-name
        />
      </FieldWrapper>
      {/* JB216's 「填写电子准证」 is one way to it, the 「上传附件」 the other. */}
      <FieldWrapper label={t("formal.label")} required>
        <FormalPermitStatus permit={permit} />
      </FieldWrapper>
      <FieldWrapper label={t("field.approvalNote")} optional={t("optional")}>
        <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      <FieldSignaturePad
        label={t("field.signature")}
        clearLabel={t("clearSignature")}
        required
        value={signature}
        onChange={setSignature}
      />
      <Button
        className="min-h-11 w-full"
        // 「未上传正式施工准证，不允许签名批准」: greyed, naming what is missing.
        requires={[
          [workName.trim(), t("field.workName")],
          [hasFormalPermit(permit), t("formal.label")],
          [signature, t("field.signature")],
        ]}
        disabled={busy}
        onClick={() => approve.mutate()}
      >
        {approve.isPending ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        {t("approve")}
      </Button>
      {/* 退回 behind a switch, not a confirm box (spec rule 8). */}
      <label className="flex items-center gap-2 rounded-md border px-2 py-1.5">
        <Switch
          checked={returnArmed}
          onCheckedChange={(next) => {
            setReturnArmed(next);
            if (!next) setReason("");
          }}
          aria-label={t("armReturn")}
        />
        <span className="text-xs text-muted-foreground">{t("armReturnHelp")}</span>
      </label>
      {returnArmed && (
        <FieldWrapper label={t("field.returnReason")} required>
          <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
          {/* The size of 批准 above it (a phone's full width); outlined in
              the destructive colour as every 退回 on a record (JB166). */}
          <Button
            className="mt-2 min-h-11 w-full"
            variant="outline-destructive"
            requires={[[reason.trim(), t("field.returnReason")]]}
            disabled={busy}
            onClick={() => sendBack.mutate()}
          >
            {sendBack.isPending ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />}
            {t("return")}
          </Button>
        </FieldWrapper>
      )}
    </div>
  );
}

function ResubmitPanel({ permit }: { permit: Permit }) {
  const t = useTranslations("permits");
  const queryClient = useQueryClient();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const send = useMutation({
    mutationFn: () => resubmitPermit(permit.id, files, note.trim()),
    onSuccess: () => {
      setFiles([]);
      setNote("");
      setError("");
      void queryClient.invalidateQueries({ queryKey: permitKeys() });
      void queryClient.invalidateQueries({ queryKey: ["hazard-conversation", permit.id] });
    },
    onError: (reason) => setError(failure(reason, t("failed"))),
  });
  return (
    <div className="space-y-3" data-slot="permit-resubmit">
      <p className="text-sm font-medium">{t("resubmitTitle")}</p>
      <p className="text-xs text-muted-foreground">{t("resubmitHelp")}</p>
      <FieldWrapper label={t("field.files")} required>
        <PermitFilesInput files={files} onChange={setFiles} />
      </FieldWrapper>
      <FieldWrapper label={t("field.note")} optional={t("optional")}>
        <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
      <Button
        className="min-h-11 w-full"
        requires={[[files.length > 0, t("field.files")]]}
        disabled={send.isPending}
        onClick={() => send.mutate()}
      >
        {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
        {t("resubmit")}
      </Button>
    </div>
  );
}

/** 【撤回申请】 (JB346): a returned permit nobody will send again ends here. */
function WithdrawPanel({ permit }: { permit: Permit }) {
  const t = useTranslations("permits");
  const tRoot = useTranslations();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const withdraw = useMutation({
    mutationFn: () => withdrawPermit(permit.id, reason.trim()),
    onSuccess: () => {
      setReason("");
      setError("");
      void queryClient.invalidateQueries({ queryKey: permitKeys() });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (failed) => setError(failure(failed, t("failed"))),
  });
  return (
    <div className="space-y-2 border-t pt-3" data-slot="permit-withdraw">
      <p className="text-xs text-muted-foreground">{tRoot("jb346.withdrawHelp")}</p>
      <FieldWrapper label={tRoot("jb346.withdrawReason")} required>
        <Textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
      </FieldWrapper>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
      <Button
        className="min-h-11 w-full"
        variant="outline-destructive"
        requires={[[reason.trim(), tRoot("jb346.withdrawReason")]]}
        disabled={withdraw.isPending}
        onClick={() => withdraw.mutate()}
      >
        {withdraw.isPending ? <Loader2 className="size-4 animate-spin" /> : <XCircle className="size-4" />}
        {tRoot("jb346.withdraw")}
      </Button>
    </div>
  );
}

/** What the reader can do on the permit now, or whose move it is. */
function PermitActions({ permit }: { permit: Permit }) {
  const t = useTranslations("permits");
  const { user } = useAuth();
  const mine = permit.applicant === user?.id;
  const tRoot = useTranslations();
  if (permit.status === "WITHDRAWN") {
    return (
      <p className="flex items-start gap-2 rounded-md border px-2 py-1.5 text-xs" data-slot="permit-withdrawn">
        <Lock className="mt-0.5 size-3.5 shrink-0" />
        {tRoot("jb346.withdrawnNotice", { reason: permit.withdraw_reason || "—" })}
      </p>
    );
  }
  if (permit.is_closed) {
    return (
      <p className="flex items-start gap-2 rounded-md border border-success/25 bg-success/5 px-2 py-1.5 text-xs">
        <Lock className="mt-0.5 size-3.5 shrink-0" />
        {t("archived")}
      </p>
    );
  }
  if (permit.status === "RECTIFICATION_SUBMITTED") {
    // 「仅后台获授权审批人员可操作」 (客户 11-18b), Lucas 11-26 「手机不应该出现审批」:
    // 签名批准 / 退回 only in the office; the server refuses a phone too.
    if (permit.can_decide && !user?.is_field_staff) return <DecisionPanel permit={permit} />;
    if (user?.is_field_staff && permit.approver === user.id) {
      return (
        <p className="rounded-md border border-warning/25 bg-warning/5 px-2 py-1.5 text-xs" data-slot="permit-office-only">
          {t("officeOnly")}
        </p>
      );
    }
    const name = permit.approver_name;
    return (
      <p className="rounded-md border border-warning/25 bg-warning/5 px-2 py-1.5 text-xs">
        {name
          ? t(mine ? "ownWaiting" : "waitingFor", { name })
          : t("waitingLegacy")}
      </p>
    );
  }
  // Returned: the applicant answers it on the same record.
  return (
    <div className="space-y-3">
      <p className="rounded-md border border-destructive/25 bg-destructive/5 px-2 py-1.5 text-xs">
        {t("returnedNotice", { reason: permit.review_note || "—" })}
      </p>
      {permit.can_resubmit ? (
        <ResubmitPanel permit={permit} />
      ) : (
        <p className="text-xs text-muted-foreground">{t("waitingApplicant")}</p>
      )}
      {permit.can_withdraw && <WithdrawPanel permit={permit} />}
    </div>
  );
}

/**
 * One permit: its files, what was decided and by whom, the decision buttons
 * and its conversation. The same on the phone (`inline`, inside the phone's
 * own frame) and in the office (the record popup).
 */
export function PermitDetail({
  id,
  presentation,
  onClose,
}: {
  id: string;
  presentation: "dialog" | "inline";
  onClose?: () => void;
}) {
  const t = useTranslations("permits");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const detail = useQuery({ queryKey: permitKeys(id), queryFn: () => getPermit(id) });
  const permit = detail.data;
  let body: React.ReactNode;
  if (!permit) {
    body = detail.isError ? (
      <LoadFailed what={t("what.detail")} onRetry={() => void detail.refetch()} />
    ) : (
      <div className="grid min-h-32 place-items-center">
        <Loader2 className="size-7 animate-spin text-primary" />
      </div>
    );
  } else {
    const decided = permit.status !== "RECTIFICATION_SUBMITTED" && Boolean(permit.decided_by_name);
    const approved = permit.status === "VERIFIED" || permit.status === "RESOLVED";
    // 「施工事项名称」 (JB221) after 项目, as on the list. A permit approved
    // before it existed has none, and shows no empty row.
    const nameFact: ShellFact[] = permit.work_name
      ? [{ label: t("field.workName"), value: permit.work_name, wide: true }]
      : approved
        ? []
        : [{ label: t("field.workName"), value: t("workNamePending"), wide: true }];
    // While the permit waits for this reader's decision, 「附件」 is where the
    // formal permit goes (「通过现有的上传附件按钮上传」).
    const formalHere = permit.can_decide && permit.status === "RECTIFICATION_SUBMITTED" && presentation !== "inline";
    // Walk 11-18: 「申请人 阿明 · Site Staff」 on a Chinese window - the
    // platform's role names in the reader's words; a company's own stay.
    const named = (name: string | null | undefined, title: string | null | undefined) =>
      [name, titleLabel(title, tRoot)].filter(Boolean).join(" · ");
    const facts: ShellFact[] = [
      { label: t("field.status"), value: <PermitStatusBadge status={shownPermitStatus(permit)} /> },
      { label: t("field.project"), value: permit.project_name },
      ...nameFact,
      {
        label: t("field.applicant"),
        value: named(permit.applicant_name, permit.applicant_title) || "—",
      },
      { label: t("field.appliedAt"), value: df.dateTime(permit.applied_at) },
      { label: t("field.approver"), value: permit.approver_name || t("legacyApprover") },
      ...(decided
        ? [
            {
              label: t(permit.status === "RETURNED" ? "field.returnedBy" : "field.approvedBy"),
              value: named(permit.decided_by_name, permit.decided_by_title),
            },
            {
              label: t("field.decidedAt"),
              value: permit.decided_at ? df.dateTime(permit.decided_at) : "—",
            },
          ]
        : []),
      { label: t("field.note"), value: permit.note || t("noNote"), wide: true },
      ...(permit.review_note
        ? [
            {
              // JB216 S2: back in 待审批 after a return, the note is that
              // return's reason - not a 审批意见 nobody has given yet.
              label: t(
                permit.status === "RETURNED"
                  ? "field.returnReason"
                  : permit.status === "RECTIFICATION_SUBMITTED"
                    ? "field.lastReturnReason"
                    : "field.approvalNote",
              ),
              value: permit.review_note,
              wide: true,
            },
          ]
        : []),
    ];
    const gallery = permitPhotos(permit, (round) => t("files.submission", { round }));
    body = (
      <RecordDetailShell
        reference={permit.incident_no}
        // 记录人 (E8): who applied, with a number to call.
        recorder={<RecordRecorder record={permit} />}
        facts={facts}
        // One record, everything in one place (client 2026-10-10 round 2:
        // 「照片全部要跟收货进场一样，记录也全部要绑定」): the photographed
        // pages in the gallery, the Word / Excel / PDF files as tiles, the
        // decision with its signature, the attachments and the conversation.
        photos={gallery.photos.length > 0 ? gallery.photos : undefined}
        photoGroups={gallery.groups}
        heroFromThumbnail={presentation === "inline"}
        panel={<PermitDocuments permit={permit} />}
        actions={<PermitActions permit={permit} />}
        aside={
          // 附件 (「后台没有附件上传」): the office adds supporting files on the
          // permit's own record ID until the approval archives it; the phone
          // reads and opens them, with nothing to add there.
          <RecordAttachmentsPanel
            kind="HAZARD"
            recordId={permit.id}
            readOnly={presentation === "inline"}
            hint={formalHere ? t("formal.attachHint") : undefined}
            // A new file may be the formal permit (JB221): the decision panel
            // reads the permit again and 签名批准 lights up.
            onChanged={() => void queryClient.invalidateQueries({ queryKey: permitKeys() })}
          />
        }
        signatures={
          permit.signature ? [{ label: t("field.signature"), url: permit.signature }] : []
        }
        chat={<HazardConversationPanel incidentId={permit.id} />}
      />
    );
  }
  if (presentation === "inline") return <>{body}</>;
  return (
    <RecordDetailDialog
      title={permit?.incident_no ?? t("title")}

      description={permit ? `${permit.project_name} · ${permit.title}` : undefined}
      status={permit ? <PermitStatusBadge status={shownPermitStatus(permit)} /> : undefined}
      // 完整证据 PDF (2026-10-10, 审批证据完整性): the permit's details, its
      // form files' content, the safety manager's signed decision and its
      // conversation as one document - archived or not.
      exportRecord={permit ? { kind: "HAZARD", recordId: permit.id, reference: permit.incident_no, noHistory: true } : null}
      onClose={onClose ?? (() => undefined)}
    >
      {body}
    </RecordDetailDialog>
  );
}

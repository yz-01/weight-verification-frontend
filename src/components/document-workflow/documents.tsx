"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  ExternalLink,
  FilePlus2,
  Folder,
  FolderCog,
  FolderInput,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";

import { RecordExportButton } from "@/components/shared/record-export-button";
import { AttachmentPicker } from "@/components/shared/attachment-picker";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { usePackCollect } from "@/components/contractor-ops/pack-collect";
import { CategoryNameFields, hasAName, namesOf, namesPayload } from "@/components/contractor-ops/category-name-fields";
import { useAuth } from "@/components/providers/auth-provider";
import { useCurrentProject } from "@/components/providers/current-project-provider";
import {
  SystemFilePicker,
  useSourceLabel,
} from "@/components/document-workflow/system-file-picker";
import { useRecordOpener } from "@/components/shared/record-opener";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FilePreview } from "@/components/shared/file-preview";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import {
  FieldWrapper,
  ListHeader,
  QueryFailedNote,
  ReadField,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { ExportButton } from "@/components/shared/export-button";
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
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { ApiError } from "@/interfaces/api";
import type { Requirement } from "@/lib/missing-fields";
import { ARCHIVE_LOCKS_CHANGES } from "@/lib/archive-policy";
import type { Project } from "@/interfaces/contractor";
import type { LinkableRecord } from "@/interfaces/document-workflow";
import { RecordLinkPicker } from "@/components/document-workflow/record-link-picker";
import { InspectionDialog, InspectionList } from "@/components/document-workflow/inspection";
import { FileActionButtons } from "@/components/shared/file-actions";
import { DeleteRecordButton, useNotArchivedReason } from "@/components/shared/delete-record-button";
import { CorrectedTag, RecordCorrectionHistory } from "@/components/shared/record-correction";
import { RecordSendLog } from "@/components/shared/record-send-log";
import type { CorrectionHistoryKind } from "@/interfaces/record-correction";
import type { RecordPdfKind } from "@/services/contractor-ops.service";
import type {
  DocumentCategory,
  DocumentCategoryPayload,
  DocumentTaxonomyScope,
  DocumentDetail,
  DocumentPayload,
  DocumentRecord,
  DocumentSubcategory,
  DocumentSubcategoryPayload,
  DocumentSystemFileInfo,
  DocumentVersion,
  SystemFile,
} from "@/interfaces/document-workflow";
import { useDateFormat } from "@/lib/dates";
import { toastSuccess } from "@/services/api-client";
import { getProjects } from "@/services/contractor.service";
import {
  addDocumentRecords,
  addSystemFiles,
  archiveDocument,
  attachDocumentRecords,
  attachSystemFiles,
  documentRecordsPdf,
  deleteDocument,
  createDocumentCategory,
  createDocumentSubcategory,
  deleteDocumentCategory,
  documentVersionObjectUrl,
  downloadDocumentVersion,
  downloadSystemFile,
  getDocument,
  getDocumentCategories,
  exportDocuments,
  getDocuments,
  getDocumentUploaders,
  getDocumentSubcategories,
  systemFileObjectUrl,
  updateDocument,
  updateDocumentCategory,
  updateDocumentSubcategory,
  uploadDocument,
  uploadDocumentVersion,
} from "@/services/document-workflow.service";
import { signFileAction } from "@/services/file-action.service";
import {
  ARCHIVE_COLUMN_WIDTHS,
  DOCUMENT_FILE_ACCEPT,
  DocumentCategoryPicker,
  DocumentPathCell,
  DocumentThumb,
  DocumentTitleCell,
  FILLS_CELL,
  ONE_LINE,
  asksForProject,
  inUseOn,
  initialTaxonomyScope,
  nextUploadBatch,
  parentCategoryOptions,
  scopeBadge,
  subcategoryInUseOn,
  taxonomyScopeChoices,
  taxonomyScopePayload,
  type TaxonomyScopeChoice,
  type TaxonomyScopeContext,
  type TaxonomyScopeState,
} from "@/components/document-workflow/document-archive-parts";
import { cn } from "@/lib/utils";

export function Documents() {
  const t = useTranslations();
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const { can, user } = useAuth();
  // 文件档案 for a consultant (JB210, Lucas 11-16 Q6 = A): 只看和下载.
  const consultant = user?.account_type === "CONSULTANT";
  const searchParams = useSearchParams();
  const list = useListQuery([
    "status",
    "project",
    "category",
    "subcategory",
    "date_from",
    "date_to",
    "uploaded_by",
  ]);
  // A row of the report centre's 文件资料 preview links to `?document=<id>`.
  const [viewingId, setViewingId] = useUrlSelection("document");
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  // Uploading is for everybody who reads the archive and is on the project
  // (B28, E10); filing company-wide and editing stay with the manager.
  const canUpload = !consultant && (can("document.view") || can("document.manage"));
  const manages = can("document.manage");
  const [filing, setFiling] = useState(searchParams.get("create") === "1" && canUpload);
  const [uploading, setUploading] = useState<DocumentRecord | null>(null);
  const [archiving, setArchiving] = useState<DocumentRecord | null>(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [taxonomyOpen, setTaxonomyOpen] = useState(false);
  // E4: a system file's source tag opens the record it came from (F9 routes).
  const opener = useRecordOpener();

  // On the top bar's 「当前项目」 (B13) the archive shows that project's files
  // and the company-wide ones, which belong to every project. So does it while
  // a package of that project is being put together (JB193 三 3: 「公司通用文件」
  // go into any project's package), whoever's screen has no top bar.
  const topBar = useCurrentProject();
  const { collecting } = usePackCollect();
  const documentsQuery =
    (topBar.active || collecting !== null) && list.filters.project
      ? { ...list.query, with_company: "1" }
      : list.query;
  const documents = useQuery({
    queryKey: ["documents", documentsQuery],
    queryFn: () => getDocuments(documentsQuery),
  });
  // The filed documents listed, as a file (H16, HD13).
  const documentsExport = (format: "xlsx" | "pdf") =>
    exportDocuments({
      format,
      title: t("documents.title"),
      query: documentsQuery,
      columns: [
        { key: "document_no", label: t("documents.field.number") },
        { key: "title", label: t("documents.field.title") },
        { key: "project_name", label: t("documents.field.project") },
        { key: "category_name", label: t("documents.field.category") },
        { key: "subcategory_name", label: t("documents.field.subcategory") },
        {
          key: "status",
          label: t("documents.field.status"),
          values: { ACTIVE: t("documents.status.ACTIVE"), ARCHIVED: t("documents.status.ARCHIVED") },
        },
        { key: "file_count", label: t("documents.field.files") },
        { key: "created_by_name", label: t("documents.field.uploadedBy") },
        { key: "created_at", label: t("documents.field.createdAt") },
      ],
    });
  // JB146 (客户 11-10 事项 4): on the top bar's project, the categories in
  // use there - its own and head office's given to it; on 全部项目 every one
  // the reader can see. Another project's own never shows.
  const categoryProject = topBar.active ? topBar.projectId : "";
  const categories = useQuery({
    queryKey: ["documents", "categories", categoryProject],
    queryFn: () =>
      getDocumentCategories({
        page_size: 100,
        sort_by: "name",
        sort_order: "asc",
        project: categoryProject || undefined,
      }),
  });
  const subcategories = useQuery({
    queryKey: ["documents", "subcategories", categoryProject],
    queryFn: () =>
      getDocumentSubcategories({
        page_size: 100,
        sort_by: "name",
        sort_order: "asc",
        project: categoryProject || undefined,
      }),
  });
  const projects = useQuery({
    queryKey: ["projects", "document-options"],
    queryFn: () => getProjects({ page_size: 100, sort_by: "name" }),
    enabled: can("project.view"),
  });
  // JB140 (客户 11-09 事项 5): the uploaders of documents this reader can see.
  // It read the company's user list (user.view, head office's only), so a
  // project user got 「无法载入上传人列表」 and 「你没有权限做这件事」.
  const users = useQuery({
    queryKey: ["documents", "uploaders"],
    queryFn: getDocumentUploaders,
    enabled: can("document.view"),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["documents"] });
  };

  const archiveMutation = useMutation({
    mutationFn: (record: DocumentRecord) =>
      archiveDocument(record.id, archiveReason.trim()),
    onSuccess: () => {
      setArchiving(null);
      setArchiveReason("");
      refresh();
    },
  });

  // JB165 (Lucas 11-11: 「文件归档这里我觉得好乱，能不能弄整齐好看」): every
  // column but the title has its width (`ARCHIVE_COLUMN_WIDTHS`), so the rows
  // line up on every page; nothing in a row wraps or breaks inside a word - a
  // long name ends in 「…」 with the whole of it on hover - and every row is
  // the thumbnail's height.
  const columns = useMemo<ColumnDef<DocumentRecord, unknown>[]>(
    () => [
      {
        accessorKey: "document_no",
        meta: { label: t("documents.field.number"), width: ARCHIVE_COLUMN_WIDTHS.document_no },
        header: ({ column }) => (
          <SortableHeader
            label={t("documents.field.number")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        // The whole number on one line, never cut (JB165: 「DOC-261010-00…」);
        // the reference under it only when there is one.
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-medium tabular-nums text-foreground [white-space:nowrap]" data-document-no>
              {row.original.document_no}
            </p>
            {/* JB202 (Lucas 11-16 「字被裁掉了」): the reference is a number
                too - it wraps in its column instead of 「VO-007/ARCH/202…」. */}
            {row.original.reference_no ? (
              <p
                className={cn(FILLS_CELL, "break-words text-xs text-muted-foreground")}
                title={row.original.reference_no}
              >
                {row.original.reference_no}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        // D5: a photo shows itself in small, any other file its type; a tap
        // opens the same preview as the eye button.
        id: "thumbnail",
        enableSorting: false,
        meta: { label: t("documents.field.thumbnail"), width: ARCHIVE_COLUMN_WIDTHS.thumbnail },
        header: () => <span className="sr-only">{t("documents.field.thumbnail")}</span>,
        // The document's other files as 「+N」 on its picture (J34-11; JB165:
        // on the corner, not a second tile), never 「等 N 个文件」 in words.
        cell: ({ row }) => (
          <DocumentThumb
            version={row.original.latest_version}
            systemFile={row.original.system_file}
            coverUrl={row.original.cover_photo_url}
            more={(row.original.file_count ?? 1) - 1}
            onOpen={() => setViewingId(row.original.id)}
          />
        ),
      },
      {
        // The one column without a width (JB165): see `DocumentTitleCell`.
        accessorKey: "title",
        meta: { label: t("documents.field.title") },
        header: ({ column }) => (
          <SortableHeader
            label={t("documents.field.title")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <DocumentTitleCell
            title={row.original.title}
            detail={
              row.original.system_file ? (
                <SourceTag
                  source={row.original.system_file}
                  records={row.original.source_count}
                  onOpen={() => openSource(row.original)}
                />
              ) : row.original.latest_version ? null : (
                // A list names no file (J34-10, J34-11): the picture beside says what it is.
                <span className={cn(ONE_LINE, "min-w-0 text-muted-foreground")}>
                  {t("documents.noFile")}
                </span>
              )
            }
          />
        ),
      },
      {
        // Where it is filed, as one path (B28): 「显示路径」.
        id: "category",
        meta: { label: t("documents.field.path"), width: ARCHIVE_COLUMN_WIDTHS.category },
        header: () => t("documents.field.path"),
        cell: ({ row }) => (
          <DocumentPathCell
            category={row.original.category_name}
            subcategory={row.original.subcategory_name}
          />
        ),
      },
      {
        accessorKey: "project_name",
        meta: { label: t("documents.field.project"), width: ARCHIVE_COLUMN_WIDTHS.project_name },
        header: () => t("documents.field.project"),
        cell: ({ row }) => {
          const project = row.original.project_name || t("documents.companyWide");
          // JB202: the project's and the uploader's names wrap in their
          // columns (still `FILLS_CELL`, so the widths stay JB165's) instead
          // of 「示范商业大…」 - a phone or a tablet has no hover to show it.
          return (
            <p className={cn(FILLS_CELL, "break-words")} title={project}>
              {project}
            </p>
          );
        },
      },
      {
        accessorKey: "created_by_name",
        meta: { label: t("documents.field.uploadedBy"), width: ARCHIVE_COLUMN_WIDTHS.created_by_name },
        header: () => t("documents.field.uploadedBy"),
        cell: ({ row }) => {
          const uploader = row.original.created_by_name || t("common.emptyValue");
          return (
            <p className={cn(FILLS_CELL, "break-words")} title={uploader}>
              {uploader}
            </p>
          );
        },
      },
      {
        // The pill and the count at the right of their columns, one size on
        // every row (JB165).
        accessorKey: "status",
        meta: { label: t("documents.field.status"), width: ARCHIVE_COLUMN_WIDTHS.status },
        header: ({ column }) => (
          <div className="flex justify-end">
            <SortableHeader
              label={t("documents.field.status")}
              isSorted={column.getIsSorted()}
              onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex justify-end">
            <StatusBadge
              label={t(`documents.status.${row.original.status}`)}
              tone={row.original.status === "ACTIVE" ? "positive" : "neutral"}
            />
          </div>
        ),
      },
      {
        // Every file the document holds - picked from the system or uploaded
        // (2026-10-10: files picked together are one document).
        id: "version_count",
        meta: { label: t("documents.field.files"), width: ARCHIVE_COLUMN_WIDTHS.version_count },
        header: () => <span className="block text-right">{t("documents.field.files")}</span>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <TypeBadge
              className="min-w-7 justify-center tabular-nums"
              label={String(row.original.file_count ?? row.original.version_count ?? 0)}
            />
          </div>
        ),
      },
      {
        accessorKey: "created_at",
        meta: { label: t("documents.field.createdAt"), width: ARCHIVE_COLUMN_WIDTHS.created_at },
        header: ({ column }) => (
          <SortableHeader
            label={t("documents.field.createdAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        // The day over the time, each whole (JB165).
        cell: ({ row }) => (
          <p className="text-muted-foreground tabular-nums [white-space:nowrap]">
            <span className="block">{df.date(row.original.created_at)}</span>
            <span className="block text-xs">{df.time(row.original.created_at)}</span>
          </p>
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => {
          const record = row.original;
          const active = record.status === "ACTIVE";
          // Archived is still changed (Lucas 10-30 evening), not archived twice -
          // unless MSE locked its project (「归档后锁定记录」, JB214-3d).
          const changeable = active || (record.status === "ARCHIVED" && !ARCHIVE_LOCKS_CHANGES && !record.archive_locked);
          const addFiles = addFilesRule(record, can, t);
          // Not a consultant's (JB210, Lucas 11-16 Q6 = A: 只看和下载).
          if (consultant) addFiles.shown = false;
          return (
            <div className="flex items-center justify-end gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title={t("common.view")}
                onClick={() => setViewingId(record.id)}
              >
                <Eye className="h-4 w-4" />
              </Button>
              {/* Add a file (a new version, or more files) to any document -
                  uploaded or picked from the system alike (2026-10-10 图3).
                  Who may, and the greyed reason: `addFilesRule`, the same
                  as the detail's 【添加文件】 (JB196-8). */}
              {addFiles.shown && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  title={t("documents.upload.action")}
                  disabled={Boolean(addFiles.disabledReason)}
                  disabledReason={addFiles.disabledReason}
                  onClick={() => setUploading(record)}
                >
                  <Upload className="h-4 w-4" />
                </Button>
              )}
              {manages && changeable && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  title={t("common.edit")}
                  onClick={() => setEditing(record)}
                >
                  <Pencil className="h-4 w-4" />
                </Button>
              )}
              {can("document.archive") && active && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-warning hover:bg-warning/10"
                  title={t("documents.archive.action")}
                  onClick={() => setArchiving(record)}
                >
                  <Archive className="h-4 w-4" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openSource reads the opener, which is stable per render of this page.
    [can, canUpload, consultant, df, manages, t],
  );

  function openSource(record: DocumentRecord, file?: DocumentSystemFileInfo) {
    openDocumentSource(opener, record, file);
  }

  const rows = documents.data?.results ?? [];
  const totalCount = documents.data?.count ?? 0;
  const categoryRows = categories.data?.results ?? [];
  const subcategoryRows = subcategories.data?.results ?? [];

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("documents.title")}
        subtitle={
          documents.isLoading
            ? t("common.loading")
            : t("documents.count", { count: totalCount })
        }
        action={
          canUpload ? (
            <div className="flex flex-wrap items-center gap-2">
              <ExportButton
                disabled={!totalCount}
                disabledReason={t("documents.count", { count: 0 })}
                title={t("documents.title")}
                onExport={documentsExport}
              />
              {manages && (
                <Button
                  variant="outline"
                  onClick={() => setTaxonomyOpen(true)}
                >
                  <FolderCog className="size-4" />
                  {t("documents.taxonomy.action")}
                </Button>
              )}
              <Button
                disabled={categoryRows.filter((item) => item.is_active).length === 0}
                disabledReason={
                  categoryRows.filter((item) => item.is_active).length === 0
                    ? t("documents.uploadFile.noCategory")
                    : undefined
                }
                onClick={() => setFiling(true)}
              >
                <FilePlus2 className="size-4" />
                {t("documents.uploadFile.action")}
              </Button>
            </div>
          ) : (
            <ExportButton
              disabled={!totalCount}
              disabledReason={t("documents.count", { count: 0 })}
              title={t("documents.title")}
              onExport={documentsExport}
            />
          )
        }
      />

      <DataTable
        onRowClick={(row) => setViewingId(row.id)}
        columns={columns}
        rows={rows}
        // Multi Engine picks documents here, under any category, sub-category
        // or 「全部」 (JB193 三 1). Only an archived one can go in (三 3, the
        // client's own 10-26 rule JB25: 「确认归档前，不能对外转发」).
        pack={{ kind: "DOCUMENT", blocked: (row) => (row.status !== "ARCHIVED" ? "not_archived" : null) }}
        totalCount={totalCount}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={documents.isLoading}
        isError={documents.isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey="document-archive"
        filterPills={[
          {
            key: "all",
            label: t("common.all"),
            active: !list.filters.status,
            onSelect: () => list.setFilter("status", undefined),
          },
          ...(["ACTIVE", "ARCHIVED"] as const).map((status) => ({
            key: status,
            label: t(`documents.status.${status}`),
            active: list.filters.status === status,
            onSelect: () => list.setFilter("status", status),
          })),
        ]}
        toolbarActions={
          <div className="flex flex-wrap items-center gap-2">
            {!topBar.active && (
            <Select value={list.filters.project ?? "all"} onValueChange={(value) => list.setFilter("project", value === "all" ? undefined : value)}>
              <SelectTrigger className="w-full bg-card sm:w-45" aria-label={t("documents.field.project")}><SelectValue placeholder={t("documents.field.project")} /></SelectTrigger>
              <SelectContent><SelectItem value="all">{t("documents.allProjects")}</SelectItem>{(projects.data?.results ?? []).map((project) => <SelectItem key={project.id} value={project.id}>{project.name}</SelectItem>)}</SelectContent>
            </Select>
            )}
            {/* B6 / D5 (X16): one dropdown sets category and subcategory together. */}
            <DocumentCategoryPicker
              categories={categoryRows}
              subcategories={subcategoryRows}
              category={list.filters.category}
              subcategory={list.filters.subcategory}
              onChange={(category, subcategory) => list.setFilters({ category, subcategory })}
            />
            <Select value={list.filters.uploaded_by ?? "all"} onValueChange={(value) => list.setFilter("uploaded_by", value === "all" ? undefined : value)}>
              <SelectTrigger className="w-full bg-card sm:w-45" aria-label={t("documents.field.uploadedBy")}><SelectValue placeholder={t("documents.field.uploadedBy")} /></SelectTrigger>
              <SelectContent><SelectItem value="all">{t("documents.allUploaders")}</SelectItem>{(users.data ?? []).map((user) => <SelectItem key={user.id} value={user.id}>{user.full_name}</SelectItem>)}</SelectContent>
            </Select>
            <Input type="date" className="w-full bg-card sm:w-40" aria-label={t("documents.field.dateFrom")} value={list.filters.date_from ?? ""} max={list.filters.date_to} onChange={(event) => list.setFilter("date_from", event.target.value || undefined)} />
            <Input type="date" className="w-full bg-card sm:w-40" aria-label={t("documents.field.dateTo")} value={list.filters.date_to ?? ""} min={list.filters.date_from} onChange={(event) => list.setFilter("date_to", event.target.value || undefined)} />
            <QueryFailedNote query={projects} what={t("documents.what.projects")} className="basis-full" />
            <QueryFailedNote query={categories} what={t("documents.what.categories")} className="basis-full" />
            <QueryFailedNote query={subcategories} what={t("documents.what.subcategories")} className="basis-full" />
            <QueryFailedNote query={users} what={t("documents.what.uploaders")} className="basis-full" />
          </div>
        }
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      {filing && (
        <UploadDocumentDialog
          categories={categoryRows}
          subcategories={subcategoryRows}
          projects={projects.data?.results ?? []}
          manages={manages}
          category={list.filters.category}
          subcategory={list.filters.subcategory}
          project={list.filters.project}
          onClose={() => setFiling(false)}
          onDone={refresh}
        />
      )}

      {editing && (
        <DocumentEditorDialog
          document={editing}
          categories={categoryRows}
          subcategories={subcategoryRows}
          projects={projects.data?.results ?? []}
          showProject={can("project.view")}
          onClose={() => setEditing(null)}
          onDone={refresh}
        />
      )}

      {viewingId && (
        <DocumentDetailDialog
          documentId={viewingId}
          onOpenSource={openSource}
          // 【添加文件】 opens the row's own 上传 dialog over the detail (JB196-8).
          onAddFiles={setUploading}
          onClose={() => setViewingId(null)}
        />
      )}

      {/* After the detail: opened from its 【添加文件】 it sits over it, and
          closing it leaves the detail open, its versions read again (refresh
          invalidates every ["documents"] query, the detail's too). */}
      {uploading && (
        <VersionUploadDialog
          document={uploading}
          projects={projects.data?.results ?? []}
          onClose={() => setUploading(null)}
          onDone={refresh}
        />
      )}
      {opener.sheet}

      {taxonomyOpen && (
        <TaxonomyDialog
          categories={categoryRows}
          subcategories={subcategoryRows}
          scope={{
            headOffice: can("project.view_all"),
            currentProjectId: categoryProject,
            projects: topBar.active ? topBar.projects : (projects.data?.results ?? []),
          }}
          isLoading={categories.isLoading || subcategories.isLoading}
          loadError={
            <>
              <QueryFailedNote query={categories} what={t("documents.what.categories")} />
              <QueryFailedNote query={subcategories} what={t("documents.what.subcategories")} />
            </>
          }
          onClose={() => setTaxonomyOpen(false)}
        />
      )}

      {archiving && (
        <ConfirmDialog
          open
          onOpenChange={() => {
            setArchiving(null);
            setArchiveReason("");
          }}
          title={t("documents.archive.title", { name: archiving.title })}
          description={t("documents.archive.description")}
          confirmLabel={t("documents.archive.confirm")}
          confirmIcon={Archive}
          variant="default"
          isPending={archiveMutation.isPending}
          reason={archiveReason}
          onReasonChange={setArchiveReason}
          reasonRequired
          onConfirm={() => archiveMutation.mutate(archiving)}
        />
      )}
    </div>
  );
}

/**
 * Field errors from a failed upload. A refused file type (B6) is worded from
 * the catalogue - the field's own message is the server's English - and put
 * under the file input, where the reader is looking.
 */
function uploadErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  if (error.code === "document_file_type_not_allowed") {
    return { ...error.errors, file: error.message };
  }
  return error.errors;
}

/**
 * Adding files to a document (2026-10-10 图3): the list row's 上传 icon and
 * 【添加文件】 in its detail (JB196-8) are one rule, so they cannot drift.
 * Shown on a document that still takes changes, to anybody who reads the
 * archive and is on the project (B28, E10); a company-wide document only from
 * the manager (the server says the same), so it is greyed with the reason
 * rather than missing.
 */
export function addFilesRule(
  record: Pick<DocumentRecord, "status" | "project"> & Partial<Pick<DocumentRecord, "archive_locked">>,
  can: (code: string) => boolean,
  t: (key: string) => string,
): { shown: boolean; disabledReason: string | undefined } {
  // Archived is still changed (Lucas 10-30 evening), not archived twice -
  // unless MSE locked its project (「归档后锁定记录」, JB214-3d).
  const changeable =
    record.status === "ACTIVE" || (record.status === "ARCHIVED" && !ARCHIVE_LOCKS_CHANGES && !record.archive_locked);
  const canUpload = can("document.view") || can("document.manage");
  const manages = can("document.manage");
  return {
    shown: changeable && canUpload,
    disabledReason: !manages && !record.project ? t("documents.upload.companyWideManagerOnly") : undefined,
  };
}

/**
 * 「来自 RC-005 · 材料进场」 under a system file's title (E4), opening the
 * record it came from; 「原记录已删除」 when that record is gone (Q23).
 */
export function SourceTag({
  source,
  onOpen,
  more = 0,
  records = 0,
}: {
  source: DocumentSystemFileInfo;
  onOpen: () => void;
  /** The document's other files, said after the tag: 「等 3 个文件」. */
  more?: number;
  /** How many records the document's system files come from (`source_count`):
   *  more than one adds 「，另有 N 个记录」 (JB196-10). */
  records?: number;
}) {
  const t = useTranslations();
  const sourceLabel = useSourceLabel()(source);
  // The click still opens the first file's record, as it always did.
  const label = records > 1 ? `${sourceLabel}${t("documents.source.more", { count: records - 1 })}` : sourceLabel;
  // From the left edge under the title (JB165: a wrapped button centred its
  // lines, so some rows' tags sat indented - `text-left` keeps them at the
  // edge). JB202: it wraps instead of ending in 「…」 - it names the record's
  // number (「来自 MI-PRJ-0001-001 · 材料进场」).
  return (
    <p className="flex min-w-0 max-w-full items-center gap-1.5 text-xs" data-source-tag>
      <button
        type="button"
        className="min-w-0 break-words text-left text-primary underline-offset-2 hover:underline"
        title={`${label} · ${t("documents.source.open")}`}
        onClick={onOpen}
      >
        {label}
      </button>
      {source.record.deleted && (
        <StatusBadge label={t("documents.source.deleted")} tone="neutral" />
      )}
      {more > 0 && (
        <span className="shrink-0 text-muted-foreground [white-space:nowrap]">
          {t("documents.filesMore", { count: more })}
        </span>
      )}
    </p>
  );
}

/**
 * How a system file is shown: a photograph comes back as its watermarked
 * JPEG whatever it was uploaded as; anything else as the server says. Not
 * keyed on the thumbnail: a list leaves a photo not stamped yet without one
 * (Fable #17), and opening it is what stamps it.
 */
function systemFilePreviewType(source: DocumentSystemFileInfo): string | null {
  if (source.kind === "PHOTO") return "image/jpeg";
  return source.preview_type;
}

function fileStem(name: string): string {
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? name.slice(0, dot) : name).slice(0, 255);
}

/**
 * The name a document of several files gets when nobody types one:
 * 「钢筋照片 等 3 个文件」; one file keeps its own name.
 */
export function groupTitle(
  names: string[],
  format: (values: { name: string; count: number }) => string,
): string {
  if (names.length === 0) return "";
  const first = fileStem(names[0]);
  return names.length === 1 ? first : format({ name: first, count: names.length }).slice(0, 255);
}

/**
 * Upload files into the archive in one step (B28): the files, the folder
 * they go in, and the project. The files chosen together are ONE document
 * (2026-10-10: 「我选了这三个不是应该放在一起的吗」) - from the computer as
 * its first file and the ones after it, from the system as the picked files.
 */
function UploadDocumentDialog({
  categories,
  subcategories,
  projects,
  manages,
  category: initialCategory,
  subcategory: initialSubcategory,
  project: initialProject,
  onClose,
  onDone,
}: {
  categories: DocumentCategory[];
  subcategories: DocumentSubcategory[];
  projects: Project[];
  manages: boolean;
  category?: string;
  subcategory?: string;
  project?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [keywords, setKeywords] = useState("");
  const [note, setNote] = useState("");
  const [chosenCategory, setCategory] = useState(
    categories.find((item) => item.id === initialCategory && item.is_active)?.id ?? "",
  );
  const [chosenSubcategory, setSubcategory] = useState(
    subcategories.find((item) => item.id === initialSubcategory && item.is_active)?.id ?? "none",
  );
  const [project, setProject] = useState(
    initialProject ?? (manages ? "none" : (projects.length === 1 ? projects[0].id : "")),
  );
  // How far an upload of several files got, and the document it made: a
  // retry after a failure carries on into the same document.
  const [done, setDone] = useState(0);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // E4: 「从电脑上传」｜「从系统里选」; J12: 「选整条记录」.
  const [origin, setOrigin] = useState<"computer" | "system" | "records">("computer");
  const [picked, setPicked] = useState<Record<string, SystemFile>>({});
  const [pickedRecords, setPickedRecords] = useState<Record<string, LinkableRecord>>({});
  const recordList = Object.values(pickedRecords);
  const mixedRecordProjects = new Set(recordList.map((record) => record.project_id ?? "")).size > 1;
  const pickedIds = Object.keys(picked);
  // A document belongs to one project, so the picked files must share one.
  const mixedProjects = new Set(Object.values(picked).map((file) => file.project ?? "")).size > 1;
  // JB146 (客户 11-10 事项 4): only the categories in use on the document's
  // project - the one chosen, or the picked files' or records' own - and for
  // a company-wide document head office's. Not known yet: all of them; the
  // server refuses another project's.
  const pickedProjects =
    origin === "records"
      ? recordList.map((record) => record.project_id ?? null)
      : Object.values(picked).map((file) => file.project ?? null);
  const filingProject: string | null | undefined =
    origin === "computer"
      ? project === "none"
        ? null
        : project || undefined
      : pickedProjects.length > 0 && new Set(pickedProjects).size === 1
        ? pickedProjects[0]
        : undefined;
  const active = categories.filter(
    (item) => item.is_active && (filingProject === undefined || inUseOn(item, filingProject)),
  );
  // A choice the project no longer offers falls back to the first one there.
  const category = active.some((item) => item.id === chosenCategory)
    ? chosenCategory
    : (active[0]?.id ?? "");
  const availableSubcategories = subcategories.filter(
    (item) =>
      item.category === category &&
      item.is_active &&
      (filingProject === undefined || subcategoryInUseOn(item, categories, filingProject)),
  );
  const subcategory = availableSubcategories.some((item) => item.id === chosenSubcategory)
    ? chosenSubcategory
    : "none";
  const categoryName = categories.find((item) => item.id === category)?.name ?? "";
  const subcategoryName = availableSubcategories.find((item) => item.id === subcategory)?.name;
  const formatGroup = (values: { name: string; count: number }) =>
    t("documents.uploadFile.groupTitle", values);
  const defaultTitle =
    origin === "records"
      ? groupTitle(recordList.map((record) => record.reference), formatGroup)
      : origin === "system"
        ? groupTitle(Object.values(picked).map((file) => file.file_name), formatGroup)
        : groupTitle(files.map((file) => file.name), formatGroup);
  // Once part of a several-file upload is in, what it was filed as is fixed.
  const started = createdId !== null;
  // J12-6: a subcategory ticked 「需要检验栏位」 asks for the inspection
  // result as part of the upload - the form opens on the new document.
  const { can: canDo } = useAuth();
  const needsInspection = Boolean(
    availableSubcategories.find((item) => item.id === subcategory)?.needs_inspection,
  );
  const [inspecting, setInspecting] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      let documentId = createdId;
      let next = done;
      if (!documentId) {
        const created = await uploadDocument(
          {
            title: title.trim() || defaultTitle,
            reference_no: referenceNo.trim(),
            keywords: keywords.trim(),
            description: note.trim(),
            project: project === "none" || project === "" ? null : project,
            category,
            subcategory: subcategory === "none" ? null : subcategory,
          },
          files[0],
          { quiet: true },
        );
        documentId = created.id;
        setCreatedId(created.id);
        next = 1;
        setDone(1);
      }
      for (let index = next; index < files.length; index += 1) {
        await uploadDocumentVersion(documentId, files[index], "", { quiet: true });
        setDone(index + 1);
      }
      toastSuccess("documents.toast.uploaded");
      return documentId;
    },
    onSuccess: (documentId) => {
      onDone();
      if (needsInspection && canDo("inspection.record") && documentId) {
        setInspecting(documentId);
        return;
      }
      onClose();
    },
    onError: (error) => {
      onDone();
      setErrors(uploadErrors(error));
    },
  });
  const filing = useMutation({
    mutationFn: () =>
      addSystemFiles({
        files: pickedIds,
        category,
        subcategory: subcategory === "none" ? null : subcategory,
        keywords: keywords.trim(),
        title: title.trim() || defaultTitle,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => setErrors(error instanceof ApiError ? error.errors : {}),
  });
  // J12: whole records, linked into one new document.
  const recordFiling = useMutation({
    mutationFn: () =>
      addDocumentRecords({
        records: recordList.map((record) => ({ kind: record.kind, id: record.id })),
        category,
        subcategory: subcategory === "none" ? null : subcategory,
        keywords: keywords.trim(),
        title: title.trim() || defaultTitle,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => setErrors(error instanceof ApiError ? error.errors : {}),
  });
  const pending = mutation.isPending || filing.isPending || recordFiling.isPending;
  // Part of a several-file upload is in: say so, and that 「上传」 carries on.
  const partial = started && done < files.length;

  if (inspecting) {
    // J12-6: uploaded - now its inspection result, while it is to hand.
    // Closing leaves 「填写检验结果」 on the document for later.
    return (
      <InspectionDialog
        documentId={inspecting}
        project={project === "none" || project === "" ? null : project}
        onClose={onClose}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className={cn(
          "max-h-[92dvh] overflow-y-auto [&>button]:hidden",
          origin === "computer" ? "sm:max-w-170" : "sm:max-w-260",
        )}
      >
        <DialogHeader>
          <DialogTitle>{t("documents.uploadFile.title")}</DialogTitle>
          <DialogDescription>
            {t(
              origin === "records"
                ? "documents.pickRecords.description"
                : origin === "system"
                  ? "documents.pickFromSystem.description"
                  : "documents.uploadFile.description",
            )}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={origin}
          onValueChange={(value) => !started && setOrigin(value as "computer" | "system" | "records")}
        >
          <TabsList>
            <TabsTrigger value="computer">{t("documents.uploadFile.fromComputer")}</TabsTrigger>
            <TabsTrigger value="system">{t("documents.pickFromSystem.tab")}</TabsTrigger>
            <TabsTrigger value="records">{t("documents.pickRecords.tab")}</TabsTrigger>
          </TabsList>
        </Tabs>
        {/* One plain line for each way in (2026-10-10: 「我不会用」). */}
        <ul className="space-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground" data-slot="upload-ways">
          <li className={cn(origin === "computer" && "font-medium text-foreground")}>
            {t("documents.uploadFile.computerWay")}
          </li>
          <li className={cn(origin === "system" && "font-medium text-foreground")}>
            {t("documents.pickFromSystem.systemWay")}
          </li>
          <li className={cn(origin === "records" && "font-medium text-foreground")}>
            {t("documents.pickRecords.way")}
          </li>
        </ul>

        <div className="grid gap-4 sm:grid-cols-2">
          {origin === "records" ? (
            <FieldWrapper
              label={t("documents.pickRecords.records")}
              required
              error={errors.records}
              hint={t("documents.pickRecords.hint")}
              className="sm:col-span-2"
            >
              <RecordLinkPicker
                projects={projects}
                initialProject={initialProject}
                selected={pickedRecords}
                onSelectedChange={setPickedRecords}
              />
            </FieldWrapper>
          ) : origin === "system" ? (
            <FieldWrapper
              label={t("documents.pickFromSystem.files")}
              required
              error={errors.files}
              hint={t("documents.pickFromSystem.hint")}
              className="sm:col-span-2"
            >
              <SystemFilePicker
                projects={projects}
                initialProject={initialProject}
                selected={picked}
                onSelectedChange={setPicked}
              />
            </FieldWrapper>
          ) : (
          <>
          <FieldWrapper
            label={t("documents.field.file")}
            required
            error={errors.file}
            hint={t("documents.uploadFile.fileHint")}
            className="sm:col-span-2"
          >
            <AttachmentPicker
              files={files}
              camera={false}
              disabled={pending}
              doneCount={done}
              rule={{ accept: DOCUMENT_FILE_ACCEPT, multiple: true }}
              onChange={(next) => {
                // A new choice is a new document - but not a file added or
                // taken off part-way through, which stays in the one made.
                const batch = nextUploadBatch({ files, done, createdId }, next);
                setFiles(batch.files);
                setDone(batch.done);
                setCreatedId(batch.createdId);
              }}
            />
          </FieldWrapper>
          {partial && !mutation.isPending && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground sm:col-span-2">
              {t("documents.uploadFile.partial", { done, total: files.length })}
            </p>
          )}
          </>
          )}
          {origin === "records" && mixedRecordProjects && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground sm:col-span-2">
              {t("documents.pickRecords.mixedProjects")}
            </p>
          )}
          {origin === "system" && mixedProjects && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground sm:col-span-2">
              {t("documents.pickFromSystem.mixedProjects")}
            </p>
          )}
          <FieldWrapper
            label={t("documents.field.title")}
            optional={t("common.optional")}
            error={errors.title}
            hint={t("documents.uploadFile.titleHint")}
            className="sm:col-span-2"
          >
            <Input
              value={title}
              disabled={started}
              placeholder={defaultTitle || undefined}
              onChange={(event) => setTitle(event.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("documents.field.category")} required error={errors.category}>
            <Select
              value={category}
              disabled={started}
              onValueChange={(value) => {
                setCategory(value);
                setSubcategory("none");
              }}
            >
              <SelectTrigger className="w-full bg-card">
                <SelectValue placeholder={t("common.selectPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {active.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.subcategory")}
            optional={t("common.optional")}
            error={errors.subcategory}
          >
            <Select value={subcategory} onValueChange={setSubcategory} disabled={started}>
              <SelectTrigger className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("common.none")}</SelectItem>
                {availableSubcategories.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <p className="flex flex-wrap items-center gap-1.5 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground sm:col-span-2">
            <Folder className="h-3.5 w-3.5 shrink-0" />
            {t("documents.uploadFile.pathPreview")}
            <span className="font-medium text-foreground">
              {[categoryName, subcategoryName].filter(Boolean).join(" / ") || t("common.emptyValue")}
            </span>
          </p>
          {origin === "computer" && (
          <>
          <FieldWrapper
            label={t("documents.field.project")}
            required={!manages}
            optional={manages ? t("common.optional") : undefined}
            error={errors.project}
            hint={manages ? undefined : t("documents.uploadFile.projectHint")}
            className="sm:col-span-2"
          >
            <Select value={project} onValueChange={setProject} disabled={started}>
              <SelectTrigger className="w-full bg-card">
                <SelectValue placeholder={t("common.selectPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {manages && <SelectItem value="none">{t("documents.companyWide")}</SelectItem>}
                {projects.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.reference")}
            optional={t("common.optional")}
            error={errors.reference_no}
          >
            <Input
              value={referenceNo}
              disabled={started}
              onChange={(event) => setReferenceNo(event.target.value)}
            />
          </FieldWrapper>
          </>
          )}
          <FieldWrapper
            label={t("documents.field.keywords")}
            optional={t("common.optional")}
            error={errors.keywords}
            className={origin === "computer" ? undefined : "sm:col-span-2"}
          >
            <Input
              value={keywords}
              disabled={started}
              placeholder={t("documents.keywordsPlaceholder")}
              onChange={(event) => setKeywords(event.target.value)}
            />
          </FieldWrapper>
          {origin === "computer" && (
          <FieldWrapper
            label={t("documents.field.description")}
            optional={t("common.optional")}
            error={errors.description}
            className="sm:col-span-2"
          >
            <Textarea
              rows={2}
              value={note}
              disabled={started}
              onChange={(event) => setNote(event.target.value)}
            />
          </FieldWrapper>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Button>
          {origin === "records" ? (
            <Button
              requires={[
                [recordList.length > 0, t("documents.pickRecords.records")],
                [category, t("documents.field.category")],
              ]}
              disabled={recordFiling.isPending || mixedRecordProjects}
              disabledReason={mixedRecordProjects ? t("documents.pickRecords.mixedProjects") : undefined}
              onClick={() => recordFiling.mutate()}
            >
              {recordFiling.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderInput className="h-4 w-4" />}
              {t("documents.pickRecords.confirm", { count: recordList.length })}
            </Button>
          ) : origin === "system" ? (
            <Button
              requires={[
                [pickedIds.length > 0, t("documents.pickFromSystem.files")],
                [category, t("documents.field.category")],
              ]}
              disabled={filing.isPending || mixedProjects}
              disabledReason={mixedProjects ? t("documents.pickFromSystem.mixedProjects") : undefined}
              onClick={() => filing.mutate()}
            >
              {filing.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderInput className="h-4 w-4" />}
              {t("documents.pickFromSystem.confirm", { count: pickedIds.length })}
            </Button>
          ) : (
          <Button
            requires={[
              [files.length > 0, t("documents.field.file")],
              [category, t("documents.field.category")],
              [manages || (project && project !== "none"), t("documents.field.project")],
            ]}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {mutation.isPending && files.length > 1
              ? t("documents.uploadFile.progress", { done, total: files.length })
              : partial
                ? t("documents.uploadFile.resume")
                : t("documents.uploadFile.confirm")}
          </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DocumentEditorDialog({
  document,
  categories,
  subcategories,
  projects,
  showProject,
  onClose,
  onDone,
}: {
  document: DocumentRecord;
  categories: DocumentCategory[];
  subcategories: DocumentSubcategory[];
  projects: Project[];
  showProject: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [title, setTitle] = useState(document.title);
  const [referenceNo, setReferenceNo] = useState(document.reference_no);
  const [description, setDescription] = useState(document.description);
  const [keywords, setKeywords] = useState(document.keywords);
  const [project, setProject] = useState(document.project ?? "none");
  const [category, setCategory] = useState(document.category);
  const [subcategory, setSubcategory] = useState(document.subcategory ?? "none");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const mutation = useMutation({
    mutationFn: () => {
      const payload: DocumentPayload = {
        title: title.trim(),
        reference_no: referenceNo.trim(),
        description: description.trim(),
        keywords: keywords.trim(),
        project: showProject ? (project === "none" ? null : project) : undefined,
        category,
        subcategory: subcategory === "none" ? null : subcategory,
      };
      return updateDocument(document.id, payload);
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => {
      setErrors(error instanceof ApiError ? error.errors : {});
    },
  });

  // JB146: the categories in use on the document's own project (head
  // office's for a company-wide one), and always the one it already has -
  // keeping it is not a new choice, whichever project's it is.
  const categoryOptions = categories.filter(
    (item) =>
      item.id === document.category || (item.is_active && inUseOn(item, document.project)),
  );
  const availableSubcategories = subcategories.filter(
    (item) =>
      item.category === category &&
      (item.id === document.subcategory ||
        (item.is_active && subcategoryInUseOn(item, categories, document.project))),
  );

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-180 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("documents.edit.title")}</DialogTitle>
          <DialogDescription>{t("documents.edit.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <FieldWrapper
            label={t("documents.field.title")}
            required
            error={errors.title}
            className="sm:col-span-2"
          >
            <Input value={title} onChange={(event) => setTitle(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.reference")}
            optional={t("common.optional")}
            error={errors.reference_no}
          >
            <Input
              value={referenceNo}
              onChange={(event) => setReferenceNo(event.target.value)}
            />
          </FieldWrapper>
          {showProject && (
            <FieldWrapper
              label={t("documents.field.project")}
              optional={t("common.optional")}
              error={errors.project}
            >
              {/* A document never moves project; the server refuses it too. */}
              <Select value={project} onValueChange={setProject} disabled>
                <SelectTrigger className="w-full bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("documents.companyWide")}</SelectItem>
                  {projects.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name} ({item.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldWrapper>
          )}
          <FieldWrapper
            label={t("documents.field.category")}
            required
            error={errors.category}
          >
            <Select
              value={category}
              onValueChange={(value) => {
                setCategory(value);
                setSubcategory("none");
              }}
            >
              <SelectTrigger className="w-full bg-card">
                <SelectValue placeholder={t("common.selectPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {categoryOptions.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </SelectItem>
                ))}
                {/* Its own, when the list on screen is another project's. */}
                {!categoryOptions.some((item) => item.id === document.category) && (
                  <SelectItem value={document.category}>{document.category_name}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.subcategory")}
            optional={t("common.optional")}
            error={errors.subcategory}
          >
            <Select value={subcategory} onValueChange={setSubcategory}>
              <SelectTrigger className="w-full bg-card">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("common.none")}</SelectItem>
                {availableSubcategories.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name} ({item.code})
                  </SelectItem>
                ))}
                {document.subcategory &&
                  category === document.category &&
                  !availableSubcategories.some((item) => item.id === document.subcategory) && (
                    <SelectItem value={document.subcategory}>
                      {document.subcategory_name ?? document.subcategory}
                    </SelectItem>
                  )}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.keywords")}
            optional={t("common.optional")}
            error={errors.keywords}
            className="sm:col-span-2"
          >
            <Input
              value={keywords}
              placeholder={t("documents.keywordsPlaceholder")}
              onChange={(event) => setKeywords(event.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("documents.field.description")}
            optional={t("common.optional")}
            error={errors.description}
            className="sm:col-span-2"
          >
            <Textarea
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FieldWrapper>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Button>
          <Button
            requires={[
              [title, t("documents.field.title")],
              [category, t("documents.field.category")],
            ]}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Pencil className="h-4 w-4" />
            )}
            {t("common.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Add files to one document: a new version, more files beside the ones it
 * has, or files already in the system (2026-10-10: 「我点这个上传为什么不能上传
 * 系统内部的文件只能外部的？」). The same two ways in as filing a new
 * document. Every document takes them, one picked from the system too; what
 * it already holds, and the records those files came from, stay as they are.
 */
function VersionUploadDialog({
  document,
  projects,
  onClose,
  onDone,
}: {
  document: DocumentRecord;
  projects: Project[];
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [origin, setOrigin] = useState<"computer" | "system" | "records">("computer");
  const [files, setFiles] = useState<File[]>([]);
  const [done, setDone] = useState(0);
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<Record<string, SystemFile>>({});
  // J12-3: whole records join the document beside its files.
  const [pickedRecords, setPickedRecords] = useState<Record<string, LinkableRecord>>({});
  const recordList = Object.values(pickedRecords);
  const otherProjectRecord = recordList.some((record) => (record.project_id ?? null) !== (document.project ?? null));
  const pickedIds = Object.keys(picked);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The files it already holds from the system: greyed in the picker.
  const detail = useQuery({
    queryKey: ["documents", "detail", document.id],
    queryFn: () => getDocument(document.id),
    enabled: origin === "system",
  });
  const held = new Set(
    (detail.data?.system_files ?? []).map((file) => file.evidence_id).filter(Boolean),
  );
  const unavailableReason = (row: SystemFile): string | null => {
    if (held.has(row.id)) return t("documents.attach.alreadyHere");
    if ((row.project ?? null) !== (document.project ?? null)) return t("documents.attach.otherProject");
    return null;
  };
  const mutation = useMutation({
    mutationFn: async () => {
      // A retry after a failure carries on from the file that failed.
      for (let index = done; index < files.length; index += 1) {
        await uploadDocumentVersion(document.id, files[index], note.trim(), { quiet: true });
        setDone(index + 1);
      }
      toastSuccess("documents.toast.versionUploaded");
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => {
      onDone();
      setErrors(uploadErrors(error));
    },
  });
  const attaching = useMutation({
    mutationFn: () => attachSystemFiles(document.id, pickedIds),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => setErrors(error instanceof ApiError ? error.errors : {}),
  });
  const linking = useMutation({
    mutationFn: () =>
      attachDocumentRecords(
        document.id,
        recordList.map((record) => ({ kind: record.kind, id: record.id })),
      ),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (error) => setErrors(error instanceof ApiError ? error.errors : {}),
  });
  const pending = mutation.isPending || attaching.isPending || linking.isPending;

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className={cn(
          "max-h-[92dvh] overflow-y-auto [&>button]:hidden",
          origin === "computer" ? "sm:max-w-130" : "sm:max-w-260",
        )}
      >
        <DialogHeader>
          <DialogTitle>{t("documents.upload.title")}</DialogTitle>
          <DialogDescription>
            {t("documents.upload.description", { name: document.title })}
          </DialogDescription>
        </DialogHeader>
        <Tabs
          value={origin}
          onValueChange={(value) => !pending && setOrigin(value as "computer" | "system" | "records")}
        >
          <TabsList>
            <TabsTrigger value="computer">{t("documents.uploadFile.fromComputer")}</TabsTrigger>
            <TabsTrigger value="system">{t("documents.pickFromSystem.tab")}</TabsTrigger>
            <TabsTrigger value="records">{t("documents.pickRecords.tab")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <ul className="space-y-1 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground" data-slot="upload-ways">
          <li className={cn(origin === "computer" && "font-medium text-foreground")}>
            {t("documents.uploadFile.computerWay")}
          </li>
          <li className={cn(origin === "system" && "font-medium text-foreground")}>
            {t("documents.pickFromSystem.systemWay")}
          </li>
          <li className={cn(origin === "records" && "font-medium text-foreground")}>
            {t("documents.pickRecords.way")}
          </li>
        </ul>
        {origin === "records" ? (
          <div className="space-y-2">
            <FieldWrapper
              label={t("documents.pickRecords.records")}
              required
              error={errors.records}
              hint={t("documents.pickRecords.hint")}
            >
              <RecordLinkPicker
                projects={projects}
                initialProject={document.project ?? undefined}
                selected={pickedRecords}
                onSelectedChange={setPickedRecords}
              />
            </FieldWrapper>
            {otherProjectRecord ? (
              <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground">
                {t("documents.attach.otherProject")}
              </p>
            ) : null}
          </div>
        ) : origin === "system" ? (
          <div className="space-y-2">
            <QueryFailedNote query={detail} what={t("documents.attach.what")} />
            <FieldWrapper
              label={t("documents.pickFromSystem.files")}
              required
              error={errors.files}
              hint={t("documents.attach.hint")}
            >
              <SystemFilePicker
                projects={projects}
                initialProject={document.project ?? undefined}
                lockProject={Boolean(document.project)}
                unavailableReason={unavailableReason}
                selected={picked}
                onSelectedChange={setPicked}
              />
            </FieldWrapper>
          </div>
        ) : (
          <div className="space-y-4">
            <FieldWrapper
              label={t("documents.field.file")}
              required
              error={errors.file}
              hint={t("documents.upload.limit")}
            >
              <AttachmentPicker
                files={files}
                camera={false}
                disabled={mutation.isPending}
                doneCount={done}
                rule={{ accept: DOCUMENT_FILE_ACCEPT, multiple: true }}
                onChange={(next) => {
                  setFiles(next);
                  setDone(0);
                }}
              />
            </FieldWrapper>
            <FieldWrapper
              label={t("documents.field.versionNote")}
              optional={t("common.optional")}
              error={errors.note}
            >
              <Textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
            </FieldWrapper>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            disabled={pending}
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.cancel")}
          </Button>
          {origin === "records" ? (
            <Button
              requires={[[recordList.length > 0, t("documents.pickRecords.records")]]}
              disabled={linking.isPending || otherProjectRecord}
              disabledReason={otherProjectRecord ? t("documents.attach.otherProject") : undefined}
              onClick={() => linking.mutate()}
            >
              {linking.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderInput className="h-4 w-4" />}
              {t("documents.pickRecords.confirm", { count: recordList.length })}
            </Button>
          ) : origin === "system" ? (
            <Button
              requires={[[pickedIds.length > 0, t("documents.pickFromSystem.files")]]}
              disabled={attaching.isPending}
              onClick={() => attaching.mutate()}
            >
              {attaching.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderInput className="h-4 w-4" />}
              {t("documents.attach.confirm", { count: pickedIds.length })}
            </Button>
          ) : (
            <Button
              requires={[[files.length > 0, t("documents.field.file")]]}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
            >
              {mutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {mutation.isPending && files.length > 1
                ? t("documents.uploadFile.progress", { done, total: files.length })
                : done > 0 && done < files.length
                  ? t("documents.uploadFile.resume")
                  : t("documents.upload.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Open the system record a document's file was picked from. */
function openDocumentSource(
  opener: ReturnType<typeof useRecordOpener>,
  record: DocumentRecord,
  file?: DocumentSystemFileInfo,
) {
  const source = file ?? record.system_file;
  if (!source) return;
  opener.open(source.record.kind, source.record.id, {
    reference: source.record.reference,
    project_id: record.project,
    project_name: record.project_name ?? "",
    submitted_at: source.captured_at,
    photo: source.thumbnail_url,
  });
}

/**
 * A document's detail opened over another page - the report centre's
 * 文件资料报表 - so closing it leaves the reader there, search, filters and
 * scroll as they were (客户 10-26 事项 4: 「从哪个页面进入详情，关闭后就返回
 * 哪个页面」). It used to open on 文件档案, and closing stayed there.
 */
export function DocumentInPlace({ id, onClose }: { id: string; onClose: () => void }) {
  const opener = useRecordOpener();
  return (
    <>
      <DocumentDetailDialog
        documentId={id}
        onOpenSource={(record, file) => openDocumentSource(opener, record, file)}
        onClose={onClose}
      />
      {opener.sheet}
    </>
  );
}

/** Which file the detail's preview shows: a picked one or an uploaded one. */
type ShownFile =
  | { kind: "system"; file: DocumentSystemFileInfo }
  | { kind: "version"; version: DocumentVersion };

function DocumentDetailDialog({
  documentId,
  onOpenSource,
  onAddFiles,
  onClose,
}: {
  documentId: string;
  onOpenSource: (record: DocumentRecord, source?: DocumentSystemFileInfo) => void;
  /** The list's 上传 dialog for this document (JB196-8); none, no 【添加文件】. */
  onAddFiles?: (record: DocumentRecord) => void;
  onClose: () => void;
}) {
  const t = useTranslations();
  const notArchived = useNotArchivedReason();
  const queryClient = useQueryClient();
  const [downloading, setDownloading] = useState<string | null>(null);
  // Which file the preview shows (`s:<id>` / `v:<id>`); the newest upload,
  // else the first picked file, until somebody picks another.
  const [previewing, setPreviewing] = useState<string | null>(null);
  const previewSection = useRef<HTMLElement>(null);
  // JB62-6 (客户 10-28 「往下拉点图片，要看左侧的大图片看的时候完全看不到」): on a
  // computer the preview stays in view (sticky); on a phone, where it sits
  // above, choosing a photo brings it back into view.
  const showInPreview = (key: string) => {
    setPreviewing(key);
    const node = previewSection.current;
    if (node && typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
      node.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  const detail = useQuery({
    queryKey: ["documents", "detail", documentId],
    queryFn: () => getDocument(documentId),
  });

  const handleDownload = async (version: DocumentVersion) => {
    // 下载 asks for the person's own PIN and is logged under the document's
    // record and project (JB27; JB178 audit).
    const signed = await signFileAction("DOWNLOAD", {
      subject: version.original_name,
      file_name: version.original_name,
      record_kind: "DOCUMENT",
      record_id: documentId,
      link: `${window.location.pathname}${window.location.search}`,
    });
    if (!signed) return;
    setDownloading(version.id);
    try {
      await downloadDocumentVersion(version);
    } finally {
      setDownloading(null);
    }
  };

  const systemFiles = detail.data
    ? (detail.data.system_files ?? (detail.data.system_file ? [detail.data.system_file] : []))
    : [];
  const versions = detail.data?.versions ?? [];
  const shown: ShownFile | null = (() => {
    const picked = systemFiles.find((file) => `s:${file.id}` === previewing);
    if (picked) return { kind: "system", file: picked };
    const version = versions.find((item) => `v:${item.id}` === previewing);
    if (version) return { kind: "version", version };
    if (versions[0]) return { kind: "version", version: versions[0] };
    if (systemFiles[0]) return { kind: "system", file: systemFiles[0] };
    return null;
  })();
  const shownKey =
    shown?.kind === "system" ? `s:${shown.file.id}` : shown ? `v:${shown.version.id}` : null;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-295 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("documents.detail.title")}</DialogTitle>
          <DialogDescription>
            {detail.data?.document_no ?? t("common.loading")}
          </DialogDescription>
        </DialogHeader>
        {/* 预览 · 打印 · 导出 · 发送: its fields, files and approval history (H16). */}
        {detail.data ? (
          /* JB202 (Lucas 11-16 「字被裁掉了」): RecordExportButton lays out its own
              buttons (one even row of four on a phone, JB85); in a 2-column grid
              it got half the width and its four buttons overlapped on a phone. */
          <div className="min-w-0">
            <RecordExportButton
              kind="DOCUMENT"
              recordId={detail.data.id}
              reference={detail.data.document_no || detail.data.title}
              href={`/documents?document=${detail.data.id}`}
              // JB25: 「确认归档前，不能对外转发、导出、打印」 - preview only.
              blockedReason={detail.data.status === "ARCHIVED" ? undefined : notArchived}
            />
            {detail.data.status !== "ARCHIVED" && (
              <DeleteRecordButton
                what={detail.data.document_no || detail.data.title}
                onDelete={() => deleteDocument(detail.data!.id)}
                onDeleted={() => {
                  void queryClient.invalidateQueries({ queryKey: ["documents"] });
                  onClose();
                }}
              />
            )}
          </div>
        ) : null}

        {detail.isError ? (
          <p className="py-10 text-center text-sm text-destructive">
            {t("table.errorBody")}
          </p>
        ) : !detail.data ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            {/* B27: the file itself, in the page - 「不需要先下载到本地」. */}
            <section
              ref={previewSection}
              data-document-preview
              className="flex min-w-0 scroll-mt-2 flex-col gap-2 lg:sticky lg:top-0 lg:max-h-[calc(94dvh-3rem)] lg:self-start"
              aria-label={t("documents.preview.title")}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-foreground">{t("documents.preview.title")}</h3>
                {shown?.kind === "version" && (
                  <span className="min-w-0 truncate text-xs text-muted-foreground" title={shown.version.original_name}>
                    v{shown.version.version_number} · {shown.version.original_name}
                  </span>
                )}
                {shown?.kind === "system" && (
                  <span className="min-w-0 truncate text-xs text-muted-foreground" title={shown.file.file_name}>
                    {shown.file.file_name}
                  </span>
                )}
              </div>
              {shown?.kind === "system" ? (
                <>
                  <OpenRecordButton
                    source={shown.file}
                    onOpen={() => onOpenSource(detail.data, shown.file)}
                  />
                  <FilePreview
                    key={shownKey}
                    load={() => systemFileObjectUrl(detail.data.id, shown.file)}
                    previewType={systemFilePreviewType(shown.file)}
                    filename={shown.file.file_name}
                    onDownload={() => downloadSystemFile(detail.data, shown.file)}
                    // Its print / download row names the document (JB183 做法 6).
                    recordKind="DOCUMENT"
                    recordId={detail.data.id}
                    className="h-[52dvh] lg:h-[min(64dvh,calc(94dvh-14rem))]"
                  />
                </>
              ) : shown?.kind === "version" ? (
                <FilePreview
                  key={shownKey}
                  load={() => documentVersionObjectUrl(shown.version)}
                  previewType={shown.version.preview_type}
                  filename={shown.version.original_name}
                  onDownload={() => handleDownload(shown.version)}
                  recordKind="DOCUMENT"
                  recordId={detail.data.id}
                  className="h-[52dvh] lg:h-[min(64dvh,calc(94dvh-14rem))]"
                />
              ) : (
                <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
                  {t("documents.versions.empty")}
                </p>
              )}
            </section>
            <DocumentDetailBody
              document={detail.data}
              systemFiles={systemFiles}
              downloading={downloading}
              previewing={shownKey}
              onPreview={showInPreview}
              onDownload={(version) => void handleDownload(version)}
              onOpenSource={(file) => onOpenSource(detail.data, file)}
              onAddFiles={onAddFiles ? () => onAddFiles(detail.data) : undefined}
            />
          </div>
        )}

        {/* 发送记录 (JB65): every send of this record, to whom and whether it went. */}
        {/* 修改记录: every change after 确认归档, as on the site records (Lucas 10-30 evening). */}
        {detail.data?.id ? <RecordCorrectionHistory kind="DOCUMENT" recordId={detail.data.id} /> : null}
        <RecordSendLog recordKind="DOCUMENT" recordId={detail.data?.id} />
        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            className="rounded-full px-4"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A photo of the strip: one with a thumbnail, shown in the row (JB45). */
export function isStripPhoto(file: DocumentSystemFileInfo): boolean {
  return file.kind === "PHOTO" && Boolean(file.thumbnail_url);
}

/** Two presses on the same photo this close together are a double press. */
export const DOUBLE_PRESS_MS = 450;

/**
 * Whether this press on `key` is the second of a double press (JB62): the
 * same photo pressed again within `DOUBLE_PRESS_MS`. Counted by hand, not by
 * the browser's `dblclick`, so a double tap on a phone works the same as a
 * double click with a mouse.
 */
export function isDoublePress(last: { key: string; at: number } | null, key: string, now: number): boolean {
  return Boolean(last && last.key === key && now - last.at <= DOUBLE_PRESS_MS);
}

/**
 * 「打开完整资料」 over the preview (JB62-2): a real button for the record the
 * shown file came from, with where it came from beside it - an older reader
 * need not double-press anything, and a phone's double tap zooms.
 */
function OpenRecordButton({ source, onOpen }: { source: DocumentSystemFileInfo; onOpen: () => void }) {
  const t = useTranslations();
  const label = useSourceLabel()(source);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2" data-open-record>
      <Button size="sm" variant="outline" onClick={onOpen}>
        <ExternalLink className="h-4 w-4" />
        {t("documents.sourcePhotos.openRecord")}
      </Button>
      <span className="min-w-0 truncate text-xs text-muted-foreground" title={label}>
        {label}
      </span>
      {source.record.deleted && <StatusBadge label={t("documents.source.deleted")} tone="neutral" />}
    </div>
  );
}

/**
 * The photographs picked from full records, small and in one row that scrolls
 * sideways (JB45). JB62 (客户 10-28 「小张数列图点一下照片跑到大图那里，再点两下
 * 小照片就是业务资料记录」): one press shows the photo in the 在线预览 - framed
 * here so the reader sees which one is shown - and a double press opens the
 * full record it came from over the document; closing it comes back here.
 */
export function SourcePhotoStrip({
  files,
  shownKey = null,
  onShow,
  onOpenSource,
}: {
  files: DocumentSystemFileInfo[];
  /** `s:<id>` of the file the preview shows. */
  shownKey?: string | null;
  onShow: (key: string) => void;
  onOpenSource: (file: DocumentSystemFileInfo) => void;
}) {
  const t = useTranslations();
  const sourceLabel = useSourceLabel();
  const strip = useRef<HTMLUListElement>(null);
  const lastPress = useRef<{ key: string; at: number } | null>(null);
  const photos = files.filter(isStripPhoto);
  if (!photos.length) return null;
  const scroll = (by: 1 | -1) => {
    const node = strip.current;
    node?.scrollBy({ left: by * node.clientWidth * 0.8, behavior: "smooth" });
  };
  // `now`: the press's own time stamp (the event's), in milliseconds.
  const press = (file: DocumentSystemFileInfo, now: number) => {
    const key = `s:${file.id}`;
    if (isDoublePress(lastPress.current, key, now)) {
      lastPress.current = null;
      onOpenSource(file);
      return;
    }
    lastPress.current = { key, at: now };
    onShow(key);
  };
  return (
    <section className="space-y-2" data-document-source-photos>
      <h3 className="text-sm font-semibold text-foreground">
        {t("documents.sourcePhotos.title", { count: photos.length })}
      </h3>
      <p className="text-xs text-muted-foreground">{t("documents.sourcePhotos.hint")}</p>
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          title={t("documents.sourcePhotos.previous")}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <ul
          ref={strip}
          className="flex min-w-0 flex-1 snap-x gap-2 overflow-x-auto overscroll-x-contain p-1"
        >
          {photos.map((file, index) => {
            const reference = file.record.reference || sourceLabel(file);
            const shown = shownKey === `s:${file.id}`;
            return (
              <li key={file.id ?? index} className="shrink-0 snap-start">
                <button
                  type="button"
                  className="block w-20 touch-manipulation text-left"
                  title={reference}
                  aria-pressed={shown}
                  data-source-photo={file.record.kind}
                  onClick={(event) => press(file, event.timeStamp)}
                >
                  <span
                    className={cn(
                      "relative block aspect-4/3 w-20 overflow-hidden rounded-md bg-muted ring-1 ring-panel-border transition hover:ring-primary/60",
                      shown && "ring-2 ring-primary",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={file.thumbnail_url ?? ""}
                      alt={reference}
                      loading="lazy"
                      className="size-full object-cover object-bottom"
                    />
                  </span>
                  <span
                    className={cn(
                      "mt-1 block truncate text-2xs",
                      shown ? "font-medium text-primary" : "text-muted-foreground",
                    )}
                  >
                    {reference}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          title={t("documents.sourcePhotos.next")}
          onClick={() => scroll(1)}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </section>
  );
}

export function DocumentDetailBody({
  document,
  systemFiles,
  downloading,
  previewing,
  onPreview,
  onDownload,
  onOpenSource,
  onAddFiles,
}: {
  document: DocumentDetail;
  systemFiles: DocumentSystemFileInfo[];
  downloading: string | null;
  /** `s:<id>` or `v:<id>`: the file the preview shows. */
  previewing: string | null;
  onPreview: (key: string) => void;
  onDownload: (version: DocumentVersion) => void;
  onOpenSource: (file: DocumentSystemFileInfo) => void;
  /** 【添加文件】 beside the versions' count (JB196-8); none, no button. */
  onAddFiles?: () => void;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const { can, user } = useAuth();
  const notArchived = useNotArchivedReason();
  // The same rule as the list row's 上传 icon (JB196-8).
  const addFiles = addFilesRule(document, can, t);
  // 文件档案 for a consultant: 只看和下载 (JB210, Lucas 11-16 Q6 = A).
  if (user?.account_type === "CONSULTANT") addFiles.shown = false;
  // 填写检验结果 (J12-7): only where the subcategory asks for it.
  const [inspecting, setInspecting] = useState(false);
  // The picked files the photo row does not show (JB62-3).
  const otherFiles = systemFiles.filter((file) => !isStripPhoto(file));
  // JB346 (客户 10-16 「文件档案直接关联原始完整业务记录…点击可查看完整记录」): a linked
  // whole record opens in its own window over this one, not only as a PDF.
  const linkOpener = useRecordOpener();
  const opensRecords = user?.account_type !== "CONSULTANT";
  return (
    <div className="min-w-0 space-y-6">
      {linkOpener.sheet}
      <SourcePhotoStrip
        files={systemFiles}
        shownKey={previewing}
        onShow={onPreview}
        onOpenSource={onOpenSource}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <ReadField label={t("documents.field.title")} value={document.title} />
        <ReadField
          label={t("documents.field.reference")}
          value={document.reference_no}
        />
        <ReadField
          label={t("documents.field.status")}
          value={
            <StatusBadge
              label={t(`documents.status.${document.status}`)}
              tone={document.status === "ACTIVE" ? "positive" : "neutral"}
            />
          }
        />
        <ReadField label={t("documents.field.category")} value={document.category_name} />
        <ReadField
          label={t("documents.field.subcategory")}
          value={document.subcategory_name}
        />
        <ReadField
          label={t("documents.field.project")}
          value={document.project_name ?? t("documents.companyWide")}
        />
        <ReadField label={t("documents.field.keywords")} value={document.keywords} />
        <ReadField
          label={t("documents.field.createdAt")}
          value={df.dateTime(document.created_at)}
        />
        <ReadField
          label={t("documents.field.updatedAt")}
          value={df.dateTime(document.updated_at)}
        />
        {document.description && (
          <ReadField
            label={t("documents.field.description")}
            value={document.description}
            className="sm:col-span-2"
          />
        )}
        {document.status === "ARCHIVED" && (
          <ReadField
            label={t("documents.field.archiveReason")}
            value={document.archive_reason}
            className="sm:col-span-2"
          />
        )}
      </div>

      {/* Whole records linked into it (J12-1..J12-5): each as it is today,
          its gold 已修改 opening the history, its complete evidence PDF; and
          all of them as one PDF. */}
      {(document.record_links ?? []).length > 0 && (
        <section className="space-y-2 border-t pt-5" data-testid="document-record-links">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-foreground">{t("documents.recordLinks.title")}</h3>
            <FileActionButtons
              label={t("documents.recordLinks.allPdf")}
              blockedReason={document.status === "ARCHIVED" ? undefined : notArchived}
              source={{
                load: () => documentRecordsPdf(document.id, document.document_no),
                title: t("documents.recordLinks.allPdf"),
                project: document.project ?? undefined,
                recordKind: "DOCUMENT",
                recordId: document.id,
              }}
            />
          </div>
          <ul className="divide-y rounded-md border">
            {(document.record_links ?? []).map((link) => (
              <li key={link.id} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {link.was_corrected ? (
                      <CorrectedTag kind={link.kind as CorrectionHistoryKind} recordId={link.record_id} />
                    ) : null}
                    {link.not_granted ? t(`archiveQueue.kind.${link.kind}`) : link.reference}
                  </p>
                  {/* The refusal is read whole (whom to ask), never cut off. */}
                  <p className={cn("text-xs text-muted-foreground", !link.not_granted && "truncate")}>
                    {link.not_granted
                      ? t("documents.recordLinks.notGranted")
                      : link.exists
                        ? [t(`archiveQueue.kind.${link.kind}`), link.detail, link.project_name, link.status_label]
                            .filter(Boolean)
                            .join(" · ")
                        : t("documents.recordLinks.gone")}
                  </p>
                </div>
                {link.exists && opensRecords && !link.not_granted ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      linkOpener.open(link.kind, link.record_id, {
                        reference: link.reference,
                        project_id: document.project ?? null,
                        project_name: link.project_name ?? "",
                        submitted_at: null,
                      })
                    }
                  >
                    <ExternalLink className="h-4 w-4" />
                    {t("documents.sourcePhotos.openRecord")}
                  </Button>
                ) : null}
                {link.exists ? (
                  <RecordExportButton
                    kind={link.kind as RecordPdfKind}
                    recordId={link.record_id}
                    reference={link.reference}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 检验结果 (J12-6..J12-12): filed once, never changed; the newest first. */}
      {(document.needs_inspection || (document.inspections ?? []).length > 0) && (
        <section className="space-y-2 border-t pt-5" data-testid="document-inspections">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-foreground">{t("documents.inspection.section")}</h3>
            {document.needs_inspection && can("inspection.record") && document.status !== "ARCHIVED" ? (
              <Button size="sm" variant="outline" onClick={() => setInspecting(true)}>
                <ClipboardCheck className="h-4 w-4" />
                {t("documents.inspection.add")}
              </Button>
            ) : null}
          </div>
          <InspectionList rows={document.inspections ?? []} />
          {inspecting ? (
            <InspectionDialog
              documentId={document.id}
              project={document.project ?? null}
              onClose={() => setInspecting(false)}
            />
          ) : null}
        </section>
      )}

      {/* The files picked from the system into it (2026-10-10: kept
          together) that the photo row above does not show - a PDF, a sheet
          (JB62-3): none, and the list is not drawn. Pressing one shows it in
          the preview, whose own 新分页打开 / 打印 / 下载 act on it (JB62-4). */}
      {otherFiles.length > 0 && (
        <section className="space-y-2 border-t pt-5" data-document-other-files>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-foreground">
              {t("documents.systemFiles.title")}
            </h3>
            <TypeBadge label={String(otherFiles.length)} />
          </div>
          <ul className="divide-y rounded-md border">
            {otherFiles.map((file, index) => {
              const key = `s:${file.id}`;
              const shown = previewing === key;
              return (
                <li
                  key={file.id ?? index}
                  className={cn("flex items-center gap-2 px-3 py-2", shown && "bg-primary/8")}
                >
                  {/* The file as a picture (J34-11), opening its preview. */}
                  <FileThumbs
                    files={[
                      {
                        id: String(file.id ?? index),
                        name: file.file_name,
                        thumbnail_url: file.thumbnail_url ?? null,
                        onOpen: () => onPreview(key),
                      },
                    ]}
                  />
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      className={cn(
                        "block max-w-full truncate text-left text-sm hover:underline",
                        shown && "font-medium text-primary",
                      )}
                      title={file.file_name}
                      aria-pressed={shown}
                      onClick={() => onPreview(key)}
                    >
                      {file.file_name}
                    </button>
                    <SourceTag source={file} onOpen={() => onOpenSource(file)} />
                  </div>
                  <Button
                    variant={shown ? "secondary" : "ghost"}
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    title={t("filePreview.preview")}
                    aria-pressed={shown}
                    onClick={() => onPreview(key)}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-2 border-t pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-foreground">
            {t("documents.versions.title")}
          </h3>
          <div className="flex items-center gap-2">
            <TypeBadge label={String(document.versions.length)} />
            {/* 【添加文件】 (JB196-8, 客户 11-14 事项 1 第 2 点): the list row's
                上传 dialog, same who-may and greyed reason; a new row here
                afterwards, the inspection results untouched. */}
            {onAddFiles && addFiles.shown ? (
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(addFiles.disabledReason)}
                disabledReason={addFiles.disabledReason}
                onClick={onAddFiles}
                data-testid="document-add-files"
              >
                <Upload className="h-4 w-4" />
                {t("documents.upload.action")}
              </Button>
            ) : null}
          </div>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("documents.field.version")}</TableHead>
                <TableHead>{t("documents.field.file")}</TableHead>
                <TableHead>{t("documents.field.uploadedBy")}</TableHead>
                <TableHead className="hidden xl:table-cell">{t("documents.field.sha256")}</TableHead>
                <TableHead>{t("documents.field.createdAt")}</TableHead>
                <TableHead className="text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {document.versions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    {systemFiles.length > 0
                      ? t("documents.versions.emptyWithSystemFiles")
                      : t("documents.versions.empty")}
                  </TableCell>
                </TableRow>
              ) : (
                document.versions.map((version) => (
                  <TableRow key={version.id}>
                    <TableCell className="font-medium tabular-nums">
                      v{version.version_number}
                    </TableCell>
                    <TableCell className="flex items-center gap-2">
                      {/* The version as a picture (J34-11); its name beside it. */}
                      <FileThumbs
                        files={[{ id: version.id, name: version.original_name, thumbnail_url: version.thumbnail_url ?? null }]}
                      />
                      <span className="min-w-0">
                      <p className="max-w-55 truncate" title={version.original_name}>
                        {version.original_name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(version.byte_size)}
                        {version.note ? ` - ${version.note}` : ""}
                      </p>
                      </span>
                    </TableCell>
                    <TableCell>{version.uploaded_by_name ?? t("common.emptyValue")}</TableCell>
                    <TableCell className="hidden xl:table-cell">
                      <code className="block max-w-42.5 truncate text-xs" title={version.sha256}>
                        {version.sha256}
                      </code>
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">
                      {df.dateTime(version.created_at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <Button
                        variant={previewing === `v:${version.id}` ? "secondary" : "ghost"}
                        size="icon"
                        className="h-8 w-8"
                        title={t("filePreview.preview")}
                        aria-pressed={previewing === `v:${version.id}`}
                        onClick={() => onPreview(`v:${version.id}`)}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title={t("documents.download")}
                        disabledReason={
                          document.status !== "ARCHIVED"
                            ? notArchived
                            : downloading === version.id
                              ? t("documents.downloading")
                              : undefined
                        }
                        disabled={downloading === version.id || document.status !== "ARCHIVED"}
                        onClick={() => onDownload(version)}
                      >
                        {downloading === version.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}

/** Who manages the list when the dialog is opened without saying (a test). */
const NO_SCOPE: TaxonomyScopeContext = { headOffice: false, currentProjectId: "", projects: [] };

/**
 * 文档分类 (图6). JB146 (客户 11-10 事项 4): a project's own categories and
 * sub-categories belong to it alone, head office's are given to every
 * project or the chosen ones. Each row says which; a row the reader may only
 * use (head office's, for a project account) has no pencil.
 */
function TaxonomyDialog({
  categories,
  subcategories,
  scope,
  isLoading,
  loadError,
  onClose,
}: {
  categories: DocumentCategory[];
  subcategories: DocumentSubcategory[];
  scope: TaxonomyScopeContext;
  isLoading: boolean;
  /** Says which list failed, so an empty list is not read as "none set up". */
  loadError: React.ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [categoryForm, setCategoryForm] = useState<DocumentCategory | "new" | null>(null);
  const [subcategoryForm, setSubcategoryForm] = useState<
    DocumentSubcategory | "new" | null
  >(null);
  const currentProject = scope.projects.find((item) => item.id === scope.currentProjectId);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["documents", "categories"] });
    void queryClient.invalidateQueries({ queryKey: ["documents", "subcategories"] });
  };
  const badge = (row: DocumentTaxonomyScope) => {
    const { key, values } = scopeBadge(row, scope.currentProjectId);
    return t(`documents.taxonomy.scope.badge.${key}`, values);
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-245 [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("documents.taxonomy.title")}</DialogTitle>
          <DialogDescription>{t("documents.taxonomy.description")}</DialogDescription>
        </DialogHeader>
        {/* Whose list this is, said before anything is added to it. */}
        <p
          className="rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
          data-slot="taxonomy-scope"
        >
          {t(
            scope.headOffice
              ? "documents.taxonomy.scope.headOfficeHint"
              : "documents.taxonomy.scope.projectHint",
          )}
          {currentProject && (
            <span className="mt-1 block font-medium text-foreground">
              {t("documents.taxonomy.scope.showing", { project: currentProject.name })}
            </span>
          )}
        </p>
        {loadError}

        {categoryForm ? (
          <CategoryForm
            category={categoryForm === "new" ? null : categoryForm}
            scope={scope}
            onCancel={() => setCategoryForm(null)}
            onDone={() => {
              refresh();
              setCategoryForm(null);
            }}
          />
        ) : subcategoryForm ? (
          <SubcategoryForm
            subcategory={subcategoryForm === "new" ? null : subcategoryForm}
            categories={categories}
            scope={scope}
            onCancel={() => setSubcategoryForm(null)}
            onDone={() => {
              refresh();
              setSubcategoryForm(null);
            }}
          />
        ) : (
          <div className="grid min-h-95 gap-6 lg:grid-cols-2">
            <TaxonomyList
              title={t("documents.categories.title")}
              addLabel={t("documents.categories.add")}
              isLoading={isLoading}
              rows={categories.map((category) => ({
                id: category.id,
                code: category.code,
                name: category.name,
                description: category.description,
                active: category.is_active,
                scope: badge(category),
                onEdit: category.can_edit ? () => setCategoryForm(category) : undefined,
              }))}
              onAdd={() => setCategoryForm("new")}
            />
            <TaxonomyList
              title={t("documents.subcategories.title")}
              addLabel={t("documents.subcategories.add")}
              isLoading={isLoading}
              rows={subcategories.map((subcategory) => ({
                id: subcategory.id,
                code: `${subcategory.category_name} / ${subcategory.code}`,
                name: subcategory.name,
                description: subcategory.description,
                active: subcategory.is_active,
                scope: badge(subcategory),
                onEdit: subcategory.can_edit ? () => setSubcategoryForm(subcategory) : undefined,
              }))}
              onAdd={() => setSubcategoryForm("new")}
            />
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
            {t("common.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface TaxonomyListRow {
  id: string;
  code: string;
  name: string;
  description: string;
  active: boolean;
  /** 总部·全部项目 / 总部·N 个项目 / 本项目 (JB146). */
  scope: string;
  /** Absent: the reader may use the row but not change it. */
  onEdit?: () => void;
}

export function TaxonomyList({
  title,
  addLabel,
  isLoading,
  rows,
  onAdd,
}: {
  title: string;
  addLabel: string;
  isLoading: boolean;
  rows: TaxonomyListRow[];
  onAdd: () => void;
}) {
  const t = useTranslations();
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h3 className="panel-title">{title}</h3>
          <TypeBadge label={String(rows.length)} />
        </div>
        <Button variant="outline" onClick={onAdd}>
          <Plus className="h-4 w-4" />
          {addLabel}
        </Button>
      </div>
      <div className="max-h-105 overflow-y-auto rounded-lg border">
        {isLoading ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {t("common.loading")}
          </p>
        ) : rows.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {t("table.noResults")}
          </p>
        ) : (
          <div className="divide-y">
            {rows.map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium text-foreground">
                      {row.name}
                    </p>
                    <StatusBadge
                      label={t(
                        row.active
                          ? "documents.taxonomy.active"
                          : "documents.taxonomy.inactive",
                      )}
                      tone={row.active ? "positive" : "neutral"}
                    />
                    <TypeBadge label={row.scope} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">{row.code}</p>
                  {row.description && (
                    <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                      {row.description}
                    </p>
                  )}
                </div>
                {row.onEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    title={t("common.edit")}
                    onClick={row.onEdit}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** 全部项目 / 指定项目 / 一个项目, as round buttons (the announcement's 适用范围). */
function ScopeChoiceButtons({
  choices,
  value,
  onChange,
}: {
  choices: TaxonomyScopeChoice[];
  value: TaxonomyScopeChoice;
  onChange: (choice: TaxonomyScopeChoice) => void;
}) {
  const t = useTranslations();
  return (
    <div
      role="radiogroup"
      aria-label={t("documents.taxonomy.scope.label")}
      className="flex flex-wrap gap-1.5"
    >
      {choices.map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs",
            value === key ? "border-primary bg-primary/10 text-primary" : "bg-card",
          )}
        >
          {t(`documents.taxonomy.scope.choice.${key}`)}
        </button>
      ))}
    </div>
  );
}

/** The projects ticked for 指定项目. */
function ScopeProjectChecklist({
  projects,
  chosen,
  onChange,
}: {
  projects: TaxonomyScopeContext["projects"];
  chosen: string[];
  onChange: (chosen: string[]) => void;
}) {
  return (
    <ul className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
      {projects.map((project) => (
        <li key={project.id}>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={chosen.includes(project.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...chosen, project.id]
                    : chosen.filter((value) => value !== project.id),
                )
              }
            />
            {project.code} · {project.name}
          </label>
        </li>
      ))}
    </ul>
  );
}

/** Which project's own a new row is. */
function ScopeProjectSelect({
  projects,
  value,
  onChange,
}: {
  projects: TaxonomyScopeContext["projects"];
  value: string;
  onChange: (project: string) => void;
}) {
  const t = useTranslations();
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full bg-card">
        <SelectValue placeholder={t("common.selectPlaceholder")} />
      </SelectTrigger>
      <SelectContent>
        {projects.map((item) => (
          <SelectItem key={item.id} value={item.id}>
            {item.name} ({item.code})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A refused save's field errors. Taking projects off a row they still use
 * (JB146) is said under 使用的项目, where the choice was made.
 */
function scopeErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError)) return {};
  if (error.code === "document_category_still_used") {
    return { ...error.errors, assigned_projects: error.message };
  }
  return error.errors;
}

/** 「属于「…」」: a row whose project is settled, said instead of asked. */
function scopeOwnerName(
  row: DocumentTaxonomyScope | null,
  scope: TaxonomyScopeContext,
  where: TaxonomyScopeState,
): string | null {
  if (where.choice !== "PROJECT") return null;
  if (row) return row.project_name ?? "";
  return scope.projects.find((item) => item.id === where.project)?.name ?? null;
}

/**
 * One document category's form. Exported so Category Management can open it
 * in a dialog in place (D-264) - one form, two places it is shown.
 *
 * Correcting an existing category also offers removing it (p23): this dialog
 * is the only place document categories are managed since B1 took them out of
 * 分类管理 (Q5). Armed by a switch, never a confirm dialog (spec rule 8). A
 * category documents or subcategories still use is refused by the server,
 * which names them; that sentence is shown here, beside the switch.
 *
 * JB146: where it is used - head office chooses 全部项目 / 指定项目 / one
 * project's own; a project account's goes to its project.
 */
export function CategoryForm({
  category,
  scope = NO_SCOPE,
  onCancel,
  onDone,
}: {
  category: DocumentCategory | null;
  scope?: TaxonomyScopeContext;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [code, setCode] = useState(category?.code ?? "");
  const [nameZh, setNameZh] = useState(namesOf(category).zh);
  const [nameEn, setNameEn] = useState(namesOf(category).en);
  const [description, setDescription] = useState(category?.description ?? "");
  const [active, setActive] = useState(category?.is_active ?? true);
  const [where, setWhere] = useState(() => initialTaxonomyScope(category, scope));
  const choices = taxonomyScopeChoices(category, scope);
  const asksProject = asksForProject(category, scope, where);
  const owner = asksProject ? null : scopeOwnerName(category, scope, where);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [removeArmed, setRemoveArmed] = useState(false);
  const [removeRefusal, setRemoveRefusal] = useState("");
  const removal = useMutation({
    mutationFn: () => deleteDocumentCategory(category!.id),
    onSuccess: onDone,
    onError: (error) =>
      setRemoveRefusal(
        error instanceof ApiError ? error.message : t("documents.categories.remove.failed"),
      ),
  });
  const mutation = useMutation({
    mutationFn: () => {
      const payload: DocumentCategoryPayload = {
        code: code.trim(),
        ...namesPayload(nameZh, nameEn),
        description: description.trim(),
        is_active: active,
        ...taxonomyScopePayload(category, scope, where),
      };
      return category
        ? updateDocumentCategory(category.id, payload)
        : createDocumentCategory(payload);
    },
    onSuccess: onDone,
    onError: (error) => setErrors(scopeErrors(error)),
  });

  return (
    <TaxonomyFormShell
      title={t(category ? "documents.categories.edit" : "documents.categories.create")}
      isPending={mutation.isPending}
      requires={[
        // 编号 is the system's on a new one: DOC-0001 on (JB100).
        ...(category ? [[code, t("documents.field.code")] as const] : []),
        [hasAName(nameZh, nameEn), t("jb293.anyName")],
        [!asksProject || where.project, t("documents.taxonomy.scope.projectLabel")],
        [where.choice !== "CHOSEN" || where.chosen.length > 0, t("documents.taxonomy.scope.chosenLabel")],
      ]}
      onCancel={onCancel}
      onSubmit={() => mutation.mutate()}
    >
      {category !== null && (
        <FieldWrapper label={t("documents.field.code")} required error={errors.code}>
          <Input value={code} disabled onChange={(event) => setCode(event.target.value)} />
        </FieldWrapper>
      )}
      {/* 中文名称 / 英文名称 (JB323, 客户 12-03 事项 1). */}
      <CategoryNameFields zh={nameZh} en={nameEn} onZhChange={setNameZh} onEnChange={setNameEn} />
      {(errors.name || errors.name_zh) && (
        <p className="text-xs font-medium text-destructive">{errors.name || errors.name_zh}</p>
      )}
      {choices.length > 0 && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.label")}
          required
          error={errors.all_projects}
          className="sm:col-span-2"
        >
          <ScopeChoiceButtons
            choices={choices}
            value={where.choice}
            onChange={(choice) => setWhere((current) => ({ ...current, choice }))}
          />
        </FieldWrapper>
      )}
      {where.choice === "CHOSEN" && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.chosenLabel")}
          required
          error={errors.assigned_projects}
          className="sm:col-span-2"
        >
          <ScopeProjectChecklist
            projects={scope.projects}
            chosen={where.chosen}
            onChange={(chosen) => setWhere((current) => ({ ...current, chosen }))}
          />
        </FieldWrapper>
      )}
      {asksProject && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.projectLabel")}
          required
          error={errors.project}
        >
          <ScopeProjectSelect
            projects={scope.projects}
            value={where.project}
            onChange={(project) => setWhere((current) => ({ ...current, project }))}
          />
        </FieldWrapper>
      )}
      {owner !== null && (
        <p className="text-xs text-muted-foreground sm:col-span-2" data-slot="taxonomy-owner">
          {t("documents.taxonomy.scope.owner", { project: owner })}
        </p>
      )}
      {!asksProject && errors.project && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {errors.project}
        </p>
      )}
      <FieldWrapper
        label={t("documents.field.description")}
        optional={t("common.optional")}
        error={errors.description}
        className="sm:col-span-2"
      >
        <Textarea
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FieldWrapper>
      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 p-3 sm:col-span-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("documents.taxonomy.active")}</p>
          <p className="text-xs text-muted-foreground">
            {t("documents.taxonomy.activeHint")}
          </p>
        </div>
        <Switch checked={active} onCheckedChange={setActive} />
      </div>
      {category && (
        <div className="space-y-2 rounded-xl border border-tone-rose/25 bg-tone-rose/6 p-3 sm:col-span-2">
          <label className="flex items-start gap-3">
            <Switch
              checked={removeArmed}
              onCheckedChange={(next) => {
                setRemoveArmed(next);
                setRemoveRefusal("");
              }}
              aria-label={t("documents.categories.remove.switch")}
            />
            <span>
              <span className="block text-sm font-medium">
                {t("documents.categories.remove.switch")}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("documents.categories.remove.hint")}
              </span>
            </span>
          </label>
          {removeArmed && (
            <Button
              variant="destructive"
              className="w-full"
              disabled={removal.isPending || mutation.isPending}
              onClick={() => removal.mutate()}
            >
              {removal.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {t("documents.categories.remove.confirm")}
            </Button>
          )}
          {removeRefusal && (
            <p role="alert" className="text-sm text-destructive">
              {removeRefusal}
            </p>
          )}
        </div>
      )}
    </TaxonomyFormShell>
  );
}

export function SubcategoryForm({
  subcategory,
  categories,
  scope = NO_SCOPE,
  onCancel,
  onDone,
}: {
  subcategory: DocumentSubcategory | null;
  categories: DocumentCategory[];
  scope?: TaxonomyScopeContext;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [where, setWhere] = useState(() => initialTaxonomyScope(subcategory, scope));
  const choices = taxonomyScopeChoices(subcategory, scope);
  const asksProject = asksForProject(subcategory, scope, where);
  const owner = asksProject ? null : scopeOwnerName(subcategory, scope, where);
  // JB146: under a category in use on its project - the project's own or
  // head office's given to it; head office's sub-category under head
  // office's. The one it already has never changes.
  const categoryOptions = parentCategoryOptions(categories, subcategory, where);
  const [chosenCategory, setCategory] = useState(
    subcategory?.category ?? categoryOptions[0]?.id ?? "",
  );
  const category = categoryOptions.some((item) => item.id === chosenCategory)
    ? chosenCategory
    : (subcategory?.category ?? categoryOptions[0]?.id ?? "");
  const [code, setCode] = useState(subcategory?.code ?? "");
  const [nameZh, setNameZh] = useState(namesOf(subcategory).zh);
  const [nameEn, setNameEn] = useState(namesOf(subcategory).en);
  const [description, setDescription] = useState(subcategory?.description ?? "");
  const [active, setActive] = useState(subcategory?.is_active ?? true);
  // 「需要检验栏位」 (J12-6, Q12-4).
  const [needsInspection, setNeedsInspection] = useState(subcategory?.needs_inspection ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () => {
      const payload: DocumentSubcategoryPayload = {
        category,
        code: code.trim(),
        ...namesPayload(nameZh, nameEn),
        description: description.trim(),
        is_active: active,
        needs_inspection: needsInspection,
        ...taxonomyScopePayload(subcategory, scope, where),
      };
      return subcategory
        ? updateDocumentSubcategory(subcategory.id, payload)
        : createDocumentSubcategory(payload);
    },
    onSuccess: onDone,
    onError: (error) => setErrors(scopeErrors(error)),
  });

  return (
    <TaxonomyFormShell
      title={t(
        subcategory
          ? "documents.subcategories.edit"
          : "documents.subcategories.create",
      )}
      isPending={mutation.isPending}
      requires={[
        [!asksProject || where.project, t("documents.taxonomy.scope.projectLabel")],
        [where.choice !== "CHOSEN" || where.chosen.length > 0, t("documents.taxonomy.scope.chosenLabel")],
        [category, t("documents.field.category")],
        // 编号 is the system's on a new one: SUB-0001 on in its category (JB100).
        ...(subcategory ? [[code, t("documents.field.code")] as const] : []),
        [hasAName(nameZh, nameEn), t("jb293.anyName")],
      ]}
      onCancel={onCancel}
      onSubmit={() => mutation.mutate()}
    >
      {choices.length > 0 && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.label")}
          required
          error={errors.all_projects}
          className="sm:col-span-2"
        >
          <ScopeChoiceButtons
            choices={choices}
            value={where.choice}
            onChange={(choice) => setWhere((current) => ({ ...current, choice }))}
          />
        </FieldWrapper>
      )}
      {where.choice === "CHOSEN" && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.chosenLabel")}
          required
          error={errors.assigned_projects}
          className="sm:col-span-2"
        >
          <ScopeProjectChecklist
            projects={scope.projects}
            chosen={where.chosen}
            onChange={(chosen) => setWhere((current) => ({ ...current, chosen }))}
          />
        </FieldWrapper>
      )}
      {asksProject && (
        <FieldWrapper
          label={t("documents.taxonomy.scope.projectLabel")}
          required
          error={errors.project}
        >
          <ScopeProjectSelect
            projects={scope.projects}
            value={where.project}
            onChange={(project) => setWhere((current) => ({ ...current, project }))}
          />
        </FieldWrapper>
      )}
      {owner !== null && (
        <p className="text-xs text-muted-foreground sm:col-span-2" data-slot="taxonomy-owner">
          {t("documents.taxonomy.scope.owner", { project: owner })}
        </p>
      )}
      {!asksProject && errors.project && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {errors.project}
        </p>
      )}
      <FieldWrapper
        label={t("documents.field.category")}
        required
        error={errors.category}
        hint={subcategory ? undefined : t("documents.taxonomy.scope.categoryHint")}
      >
        <Select
          value={category}
          onValueChange={setCategory}
          disabled={subcategory !== null}
        >
          <SelectTrigger className="w-full bg-card">
            <SelectValue placeholder={t("common.selectPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            {categoryOptions.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name} ({item.code})
              </SelectItem>
            ))}
            {subcategory && categoryOptions.length === 0 && (
              <SelectItem value={subcategory.category}>{subcategory.category_name}</SelectItem>
            )}
          </SelectContent>
        </Select>
      </FieldWrapper>
      {subcategory !== null && (
        <FieldWrapper label={t("documents.field.code")} required error={errors.code}>
          <Input value={code} disabled onChange={(event) => setCode(event.target.value)} />
        </FieldWrapper>
      )}
      {/* 中文名称 / 英文名称 (JB323, 客户 12-03 事项 1). */}
      <CategoryNameFields zh={nameZh} en={nameEn} onZhChange={setNameZh} onEnChange={setNameEn} />
      {(errors.name || errors.name_zh) && (
        <p className="text-xs font-medium text-destructive">{errors.name || errors.name_zh}</p>
      )}
      <FieldWrapper
        label={t("documents.field.description")}
        optional={t("common.optional")}
        error={errors.description}
      >
        <Textarea
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FieldWrapper>
      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 p-3 sm:col-span-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("documents.taxonomy.active")}</p>
          <p className="text-xs text-muted-foreground">
            {t("documents.taxonomy.activeHint")}
          </p>
        </div>
        <Switch checked={active} onCheckedChange={setActive} />
      </div>
      <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/30 p-3 sm:col-span-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">{t("documents.inspection.needs")}</p>
          <p className="text-xs text-muted-foreground">{t("documents.inspection.needsHint")}</p>
        </div>
        <Switch
          checked={needsInspection}
          onCheckedChange={setNeedsInspection}
          aria-label={t("documents.inspection.needs")}
        />
      </div>
    </TaxonomyFormShell>
  );
}

function TaxonomyFormShell({
  title,
  isPending,
  requires,
  onCancel,
  onSubmit,
  children,
}: {
  title: string;
  isPending: boolean;
  requires: readonly Requirement[];
  onCancel: () => void;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <section className="space-y-5 py-2">
      <h3 className="panel-title">{title}</h3>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
      <div className="flex flex-col-reverse gap-2 border-t border-panel-border pt-4 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={isPending} onClick={onCancel}>
          <X className="h-4 w-4" />
          {t("common.cancel")}
        </Button>
        <Button requires={requires} disabled={isPending} onClick={onSubmit}>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Pencil className="h-4 w-4" />
          )}
          {t("common.save")}
        </Button>
      </div>
    </section>
  );
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

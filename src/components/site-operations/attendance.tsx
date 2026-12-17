"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Camera,
  Eye,
  Loader2,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import { ZoomablePhoto } from "@/components/shared/photo-zoom";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { RecordNo } from "@/components/shared/record-no";
import { LabourCostsButton } from "@/components/labour/labour-costs-button";
import { FieldWrapper, ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { OnSiteMap } from "@/components/site-operations/on-site-map";
import { PresenceSummary } from "@/components/site-operations/presence-summary";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import { ApiError } from "@/interfaces/api";
import type {
  AttendanceEvent,
  AttendanceRecord,
} from "@/interfaces/site-operations";
import { ExportButton } from "@/components/shared/export-button";
import { RecordExportButton } from "@/components/shared/record-export-button";
import { useDateFormat } from "@/lib/dates";
import { submitAttendanceOfflineAware } from "@/services/offline-sync.service";
import { exportAttendance, getAttendance } from "@/services/site-operations.service";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { RecordSendLog } from "@/components/shared/record-send-log";

interface ClockDraft {
  project: string;
  event: AttendanceEvent;
  note: string;
  photo?: File;
  latitude?: string;
  longitude?: string;
  locationAccuracy?: string;
}

const EMPTY_DRAFT: ClockDraft = {
  project: "",
  event: "CLOCK_IN",
  note: "",
};

/**
 * 进场 / 离开, and 离开（系统结束） for the nightly close (L8): the reader of
 * the record should not have to know what a source code means.
 */
function eventKey(record: AttendanceRecord) {
  return record.source === "SYSTEM" && record.event === "CLOCK_OUT"
    ? "attendance.eventSystemClose"
    : `attendance.event.${record.event}`;
}

/** What stands in for the photo a record does not have. */
function noPhotoKey(record: AttendanceRecord) {
  if (record.source === "GEOFENCE") return "attendance.evidence.geofenceNoPhoto";
  if (record.source === "SYSTEM") return "attendance.evidence.systemNoPhoto";
  return "attendance.evidence.noPhoto";
}

export function Attendance() {
  const t = useTranslations();
  const signalWords = useTranslations("jb434");
  const df = useDateFormat();
  const { can, user } = useAuth();
  const queryClient = useQueryClient();
  // `geofence_result` and the dates arrive from the dashboard's 越界打卡
  // figure (C15), which opens this list filtered the way it counted.
  const list = useListQuery([
    "project",
    "event",
    "geofence_result",
    "date_from",
    "date_to",
    // One person's day, from a row of the dashboard's 今日进出打卡 card (B8).
    "user",
  ]);
  const dateFrom = list.filters.date_from;
  const dateTo = list.filters.date_to;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ClockDraft>(EMPTY_DRAFT);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [clockError, setClockError] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["attendance", list.query],
    queryFn: () => getAttendance(list.query),
  });

  const clock = useMutation({
    mutationFn: () => {
      if (!user) throw new Error("A signed-in user is required.");
      return submitAttendanceOfflineAware(user.id, {
        project: draft.project,
        event: draft.event,
        note: draft.note,
        photo: draft.photo,
        latitude: draft.latitude,
        longitude: draft.longitude,
        locationAccuracyM: draft.locationAccuracy,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      setOpen(false);
      setDraft(EMPTY_DRAFT);
      setLocationError("");
      setClockError("");
    },
    onError: (error) => {
      setClockError(
        error instanceof ApiError
          ? // JB434 (客户 12-17 图 3): the coded sentence is in the reader's
            // language; the field's own is English. A computer has no GPS.
            error.code === "attendance_gps_inaccurate"
            ? signalWords("computerVague", { accuracy: Math.ceil(Number(draft.locationAccuracy)) })
            : error.message || Object.values(error.errors)[0]
          : t("errors.generic"),
      );
    },
  });

  function locate() {
    setLocationError("");
    setClockError("");
    if (!navigator.geolocation) {
      setLocationError(t("attendance.clock.locationUnavailable"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setDraft((value) => ({
          ...value,
          // The API stores coordinates at seven decimal places. Browsers can
          // return more precision, which would exceed the DecimalField digit
          // limit and turn a valid GPS fix into a 400 response.
          latitude: position.coords.latitude.toFixed(7),
          longitude: position.coords.longitude.toFixed(7),
          locationAccuracy: position.coords.accuracy.toFixed(2),
        }));
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocationError(t("attendance.clock.locationError"));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  function openClockDialog() {
    setDraft(EMPTY_DRAFT);
    setLocationError("");
    setClockError("");
    setOpen(true);
    // Automatic on opening the clock form, not on opening the page: a manager
    // reading the list is not asked for a position (「确保每个模块都是自动获取
    // GPS」). The button in the form stays as the retry.
    locate();
  }

  const columns = useMemo<ColumnDef<AttendanceRecord, unknown>[]>(
    () => [
      // 记录编号 (I6): AT-<project>-001, one per clock-in or clock-out.
      {
        accessorKey: "record_no",
        meta: { label: t("recordNo.column") },
        header: () => t("recordNo.column"),
        cell: ({ row }) => <RecordNo value={row.original.record_no} />,
      },
      {
        accessorKey: "occurred_at",
        meta: { label: t("attendance.field.time") },
        header: ({ column }) => (
          <SortableHeader
            label={t("attendance.field.time")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {df.dateTime(row.original.occurred_at)}
          </span>
        ),
      },
      {
        accessorKey: "user_name",
        meta: { label: t("attendance.field.worker") },
        header: () => t("attendance.field.worker"),
        cell: ({ row }) => (
          <span className="font-medium text-foreground">
            {row.original.user_name}
            {/* JB351 「人员账号识别」: a deleted account, told apart by name. */}
            {row.original.user_removed && (
              <span className="ml-1 font-normal text-muted-foreground">{t("jb351.removedAccount")}</span>
            )}
          </span>
        ),
      },
      {
        accessorKey: "project_name",
        meta: { label: t("attendance.field.project") },
        header: () => t("attendance.field.project"),
      },
      {
        accessorKey: "event",
        meta: { label: t("attendance.field.event") },
        header: () => t("attendance.field.event"),
        cell: ({ row }) => (
          <StatusBadge
            label={t(eventKey(row.original))}
            tone={row.original.event === "CLOCK_IN" ? "positive" : "neutral"}
          />
        ),
      },
      {
        accessorKey: "source",
        meta: { label: t("attendance.field.source") },
        header: () => t("attendance.field.source"),
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {t(`attendance.source.${row.original.source ?? "MANUAL"}`)}
          </span>
        ),
      },
      {
        id: "evidence",
        meta: { label: t("attendance.field.evidence") },
        header: () => t("attendance.field.evidence"),
        cell: ({ row }) => {
          const record = row.original;
          const hasEvidence = Boolean(record.photo || record.latitude);
          return hasEvidence ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="gap-1.5 text-primary"
              onClick={() => setSelectedRecord(record)}
            >
              {/* The photo itself (J34-11), its stamped copy; a fix only, the pin. */}
              {record.photo && record.watermarked_photo ? (
                <FileThumbs files={[{ id: String(record.id), name: t("attendance.evidence.view"), thumbnail_url: record.watermarked_photo }]} />
              ) : record.photo ? (
                <Camera className="h-4 w-4" />
              ) : (
                <MapPin className="h-4 w-4" />
              )}
              <span>{t("attendance.evidence.view")}</span>
              <Eye className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <span className="text-muted-foreground">{t(noPhotoKey(record))}</span>
          );
        },
      },
    ],
    [t, df],
  );

  const total = data?.count ?? 0;
  const selectedProject = list.filters.project ?? "all";

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("attendance.title")}
        subtitle={isLoading ? t("common.loading") : t("attendance.count", { count: total })}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <ProjectPicker
              value={selectedProject}
              onValueChange={(value) =>
                list.setFilter("project", value === "all" ? undefined : value)
              }
              placeholder={t("attendance.filter.project")}
              allowAll
              allLabel={t("attendance.filter.allProjects")}
              className="hidden w-55 sm:flex"
            />
            {/* JB295 「没有看到人工费用统计及结算入口」: the 人工费用 page. */}
            <LabourCostsButton project={selectedProject} />
            {/* 「包括人进场记录」 (事项16): the rows on screen, as a file. */}
            <ExportButton
              disabled={total === 0}
              disabledReason={t("attendance.count", { count: 0 })}
              title={t("attendance.title")}
              onExport={(format) =>
                exportAttendance({
                  format,
                  title: t("attendance.title"),
                  subtitle: t("attendance.count", { count: total }),
                  query: list.query,
                  columns: [
                    { key: "record_no", label: t("recordNo.column") },
                    { key: "occurred_at", label: t("attendance.field.time") },
                    { key: "user_name", label: t("attendance.field.worker") },
                    {
                      key: "event",
                      label: t("attendance.field.event"),
                      values: { CLOCK_IN: t("attendance.event.CLOCK_IN"), CLOCK_OUT: t("attendance.event.CLOCK_OUT") },
                    },
                    { key: "project_name", label: t("attendance.field.project") },
                    {
                      key: "source",
                      label: t("attendance.field.source"),
                      values: {
                        MANUAL: t("attendance.source.MANUAL"),
                        GEOFENCE: t("attendance.source.GEOFENCE"),
                        SYSTEM: t("attendance.source.SYSTEM"),
                      },
                    },
                    { key: "note", label: t("attendance.field.note") },
                  ],
                })
              }
            />
            {can("attendance.clock") && (
              <Button onClick={openClockDialog}>
                <LogIn className="h-4 w-4" />
                {t("attendance.clock.action")}
              </Button>
            )}
          </div>
        }
      />

      <PresenceSummary project={list.filters.project} />

      {/* Where the people counted above are, inside the fence (2026-10-10).
          Folded by default: this page's main job is the table below. */}
      {can("field_position.view") && (
        <OnSiteMap project={list.filters.project} collapsible className="shrink-0" />
      )}

      <DataTable
        // A record with a photo or a position opens it, as its button does.
        onRowClick={(record) => {
          if (record.photo || record.latitude) setSelectedRecord(record);
        }}
        columns={columns}
        rows={data?.results ?? []}
        totalCount={total}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={isLoading}
        isError={isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey="attendance"
        filterPills={[
          {
            key: "all",
            label: t("common.all"),
            active: !list.filters.event,
            onSelect: () => list.setFilter("event", undefined),
          },
          ...(["CLOCK_IN", "CLOCK_OUT"] as const).map((event) => ({
            key: event,
            label: t(`attendance.event.${event}`),
            active: list.filters.event === event,
            onSelect: () => list.setFilter("event", event),
          })),
          {
            key: "outside",
            label: t("attendance.filter.outsideFence"),
            active: list.filters.geofence_result === "OUTSIDE",
            onSelect: () =>
              list.setFilter(
                "geofence_result",
                list.filters.geofence_result === "OUTSIDE" ? undefined : "OUTSIDE",
              ),
          },
          // Shown only while a date came in with the link, so the reader can
          // see why the list is short and take the limit off.
          ...(dateFrom || dateTo
            ? [
                {
                  key: "dates",
                  label:
                    dateFrom && dateFrom === dateTo
                      ? t("attendance.filter.onDay", { date: df.date(dateFrom) })
                      : t("attendance.filter.since", { date: df.date(dateFrom ?? dateTo) }),
                  active: true,
                  onSelect: () =>
                    list.setFilters({ date_from: undefined, date_to: undefined }),
                },
              ]
            : []),
          ...(list.filters.user
            ? [
                {
                  key: "person",
                  label: t("attendance.filter.onePerson", {
                    name:
                      data?.results.find((row) => row.user === list.filters.user)
                        ?.user_name ?? "…",
                  }),
                  active: true,
                  onSelect: () => list.setFilter("user", undefined),
                },
              ]
            : []),
        ]}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("attendance.clock.title")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
              <FieldWrapper label={t("attendance.field.project")} required className="sm:col-span-2">
                <ProjectPicker
                  value={draft.project}
                  onValueChange={(project) => {
                    setClockError("");
                    setDraft((value) => ({ ...value, project }));
                  }}
                  placeholder={t("attendance.filter.project")}
                />
              </FieldWrapper>
            <Button
              type="button"
              variant={draft.event === "CLOCK_IN" ? "default" : "outline"}
              onClick={() => setDraft((value) => ({ ...value, event: "CLOCK_IN" }))}
            >
              <LogIn className="h-4 w-4" />
              {t("attendance.event.CLOCK_IN")}
            </Button>
            <Button
              type="button"
              variant={draft.event === "CLOCK_OUT" ? "default" : "outline"}
              onClick={() => setDraft((value) => ({ ...value, event: "CLOCK_OUT" }))}
            >
              <LogOut className="h-4 w-4" />
              {t("attendance.event.CLOCK_OUT")}
            </Button>
            <FieldWrapper label={t("attendance.field.photo")} optional={t("common.optional")}>
              <PhotoFileInput
                label={t("attendance.field.photo")}
                facingMode="user"
                files={draft.photo ? [draft.photo] : []}
                onChange={(next) => setDraft((value) => ({ ...value, photo: next[0] }))}
              />
            </FieldWrapper>
              <FieldWrapper label={t("attendance.field.location")} required>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={locate}
                disabled={locating}
              >
                {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                {draft.latitude ? t("attendance.clock.locationCaptured") : t("attendance.clock.captureLocation")}
              </Button>
              {locationError && (
                <p className="mt-1 text-xs text-destructive" role="alert">
                  {locationError}
                </p>
              )}
            </FieldWrapper>
            <FieldWrapper label={t("attendance.field.note")} optional={t("common.optional")} className="sm:col-span-2">
              <Textarea value={draft.note} onChange={(event) => setDraft((value) => ({ ...value, note: event.target.value }))} />
            </FieldWrapper>
          </div>
          {(clockError || !draft.project || (!draft.latitude && !locating)) && (
            <p
              className={clockError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
              role={clockError ? "alert" : undefined}
            >
              {clockError ||
                (!draft.project
                  ? t("attendance.clock.projectRequired")
                  : t("attendance.clock.locationRequired"))}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
            <Button
              onClick={() => clock.mutate()}
              disabled={!draft.project || !draft.latitude || clock.isPending}
            >
              {clock.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {t("attendance.clock.confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(selectedRecord)}
        onOpenChange={(value) => {
          if (!value) setSelectedRecord(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("attendance.evidence.title")}</DialogTitle>
          </DialogHeader>
          {/* 预览 · 打印 · 导出 · 发送 on this one clock-in or -out (H16, HD13). */}
          {selectedRecord ? (
            /* JB202 (Lucas 11-16 「字被裁掉了」): RecordExportButton lays out its own
                buttons (one even row of four on a phone, JB85); in a 2-column grid
                it got half the width and its four buttons overlapped on a phone. */
            <div className="min-w-0">
              <RecordExportButton
                kind="ATTENDANCE"
                recordId={selectedRecord.id}
                reference={`${selectedRecord.user_name} ${df.dateTime(selectedRecord.occurred_at)}`}
                href="/attendance"
              />
            </div>
          ) : null}
          {/*
            C21: 「详情不展示匹配围栏技术信息或地图，实时位置页保留地图」 - the
            record shows who, where, when, the photo and the GPS reading. The
            fence verdict, distance and accuracy stay on the server; the map
            is on 实时位置.
          */}
          {selectedRecord && (
            <div className="space-y-4">
              {selectedRecord.photo ? (
                // 放大 / 缩小 / 整张显示, as every photo opened large (`photo-zoom`).
                <ZoomablePhoto
                  src={selectedRecord.watermarked_photo || selectedRecord.photo}
                  alt={t("attendance.evidence.photoAlt")}
                  frameClassName="h-[min(26rem,55dvh)] w-full rounded-lg border bg-muted/20"
                />
              ) : (
                <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                  {t(noPhotoKey(selectedRecord))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <EvidenceValue label={t("attendance.evidence.worker")} value={selectedRecord.user_name} />
                <EvidenceValue label={t("attendance.evidence.project")} value={selectedRecord.project_name} />
                <EvidenceValue
                  label={t("attendance.evidence.event")}
                  value={t(eventKey(selectedRecord))}
                />
                <EvidenceValue
                  label={t("attendance.field.source")}
                  value={t(`attendance.source.${selectedRecord.source ?? "MANUAL"}`)}
                />
                <EvidenceValue
                  label={t("attendance.evidence.recordedAt")}
                  value={df.dateTime(selectedRecord.occurred_at)}
                />
                <EvidenceValue
                  label={t("attendance.evidence.gps")}
                  value={
                    selectedRecord.latitude && selectedRecord.longitude
                      ? `${selectedRecord.latitude}, ${selectedRecord.longitude}`
                      : t("attendance.evidence.noLocation")
                  }
                />
                <EvidenceValue
                  label={t("attendance.evidence.uploadedAt")}
                  value={df.dateTime(selectedRecord.uploaded_at)}
                />
              </div>
              {selectedRecord.note && (
                <EvidenceValue label={t("attendance.evidence.note")} value={selectedRecord.note} />
              )}
            </div>
          )}
          {/* 发送记录 (JB65): every send of this record, to whom and whether it went. */}
          <RecordSendLog recordKind="ATTENDANCE" recordId={selectedRecord?.id} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedRecord(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EvidenceValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-md border bg-muted/20 p-2.5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 break-words font-medium text-foreground">{value}</div>
    </div>
  );
}

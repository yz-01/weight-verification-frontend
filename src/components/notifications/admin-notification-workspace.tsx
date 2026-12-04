"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  Eye,
  Mail,
  Radio,
  Send,
  Trash2,
  Undo2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import { ClosedOr, closedValue, PlatformClosedNote } from "@/components/platform-access/closed";
import { TraceLink } from "@/components/shared/trace-link";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import {
  FieldWrapper,
  ListHeader,
  LoadFailed,
  QueryFailedNote,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/components/providers/auth-provider";
import { setPlatformConfig } from "@/services/platform-settings.service";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type {
  AdminNotificationCategory,
  AdminNotificationRow,
} from "@/interfaces/admin-notification";
import { useDateFormat } from "@/lib/dates";
import { getCompanies } from "@/services/companies.service";
import {
  getAdminNotifications,
  getNotificationChannelStatus,
  getNotificationDeliveryRecords,
  getNotificationStatusRecords,
  reopenAdminNotification,
  removeAdminNotification,
  sendAdminNotification,
} from "@/services/platform-ops.service";

export type AdminNotificationSection =
  | "overview"
  | "manage"
  | "channels"
  | "records";

const SUBMODULES: Array<{
  section: Exclude<AdminNotificationSection, "overview">;
  number: string;
}> = [
  { section: "manage", number: "10.2.8" },
  { section: "channels", number: "10.2.9" },
  { section: "records", number: "10.2.10" },
];

const CATEGORY_OPTIONS: Array<{
  value: AdminNotificationCategory;
  section: "contractors" | "recyclers" | "saas" | "commission" | "cwe" | "system";
}> = [
  { value: "CONTRACTOR", section: "contractors" },
  { value: "RECYCLER", section: "recyclers" },
  { value: "SAAS", section: "saas" },
  { value: "COMMISSION", section: "commission" },
  { value: "CWE", section: "cwe" },
  { value: "SYSTEM", section: "system" },
];

export function AdminNotificationWorkspace({
  section = "overview",
}: {
  section?: AdminNotificationSection;
}) {
  const t = useTranslations("adminNotifications");

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={section === "overview" ? t("title") : t(`section.${section}.title`)}
        subtitle={
          section === "overview"
            ? t("subtitle")
            : t(`section.${section}.subtitle`)
        }
      />
      {section === "overview" ? (
        <div className="min-h-0 flex-1 overflow-y-auto surface-panel rounded-xl">
          <div className="grid md:grid-cols-2 xl:grid-cols-3">
            {SUBMODULES.map((module) => (
              <Link
                key={module.section}
                href={`/notifications/${module.section}`}
                className="flex min-h-20 items-center gap-3 border-b border-r px-4 py-4 transition-colors hover:bg-muted/40 sm:px-6"
              >
                
                <span className="min-w-0 flex-1 font-medium">
                  {t(`section.${module.section}.title`)}
                </span>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </div>
      ) : section === "channels" ? (
        <ChannelWorkspace />
      ) : section === "records" ? (
        <NotificationRecords />
      ) : (
        <AdminNotificationList
          searchable
          manageable
        />
      )}
    </div>
  );
}

function AdminNotificationList({
  category,
  searchable,
  manageable,
}: {
  category?: AdminNotificationCategory;
  searchable: boolean;
  manageable: boolean;
}) {
  const t = useTranslations("adminNotifications");
  const df = useDateFormat();
  const queryClient = useQueryClient();
  // JB205-7 (Lucas 11-16 audit): 退回待处理 and 移除 are
  // `platform_settings.manage` on the server; a read-only role only looks.
  const { can } = useAuth();
  const canManage = can("platform_settings.manage");
  // JB205-9: the list stopped at its first 100 rows with no way further.
  const [page, setPage] = useState(1);
  const [search, setSearchValue] = useState("");
  // JB346c: a delivery record opens this list narrowed to its notice.
  const notificationFilter = useSearchParams().get("notification") ?? "";
  const [categoryFilter, setCategoryFilterValue] = useState("");
  const [company, setCompanyValue] = useState("");
  const [status, setStatusValue] = useState("");
  const [dateFrom, setDateFromValue] = useState("");
  const [dateTo, setDateToValue] = useState("");
  // A new filter starts again from its first page.
  const firstPage = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };
  const setSearch = firstPage(setSearchValue);
  const setCategoryFilter = firstPage(setCategoryFilterValue);
  const setCompany = firstPage(setCompanyValue);
  const setStatus = firstPage(setStatusValue);
  const setDateFrom = firstPage(setDateFromValue);
  const setDateTo = firstPage(setDateToValue);
  const [pendingRemoval, setPendingRemoval] = useState<AdminNotificationRow | null>(null);
  const [selected, setSelected] = useState<AdminNotificationRow | null>(null);
  const companies = useQuery({
    queryKey: ["companies", "notification-options"],
    queryFn: () => getCompanies({ page_size: 200 }),
    enabled: searchable,
  });
  const params = useMemo(
    () => ({
      page,
      page_size: 100,
      category: (category ?? categoryFilter) || undefined,
      search: search || undefined,
      notification: notificationFilter || undefined,
      company: company || undefined,
      status: status || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    }),
    [category, categoryFilter, company, dateFrom, dateTo, notificationFilter, page, search, status],
  );
  const notifications = useQuery({
    queryKey: ["admin-notifications", params],
    queryFn: () => getAdminNotifications(params),
  });
  const invalidate = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin-notifications"] });
  /*
   * Platform staff can put a notice back on somebody's pile, and that is all.
   * There is no "mark it read for them" any more - D-206 retired reading as a
   * state, and a second vocabulary for MSE staff alone is how one table ends
   * up meaning two things.
   */
  const reopen = useMutation({
    mutationFn: reopenAdminNotification,
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: removeAdminNotification,
    onSuccess: () => {
      setPendingRemoval(null);
      invalidate();
    },
  });

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
      {searchable && (
        <div className="surface-panel grid items-end gap-3 rounded-xl px-4 py-3 sm:grid-cols-2 sm:px-6 sm:py-4 xl:grid-cols-6">
          <label className="space-y-1.5 text-xs font-medium text-muted-foreground">
            <span>{t("filter.search")}</span>
            <Input value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          {!category && (
            <SelectFilter
              label={t("filter.category")}
              value={categoryFilter}
              onChange={setCategoryFilter}
              allLabel={t("filter.allCategories")}
              options={CATEGORY_OPTIONS.map((option) => ({
                value: option.value,
                label: t(`section.${option.section}.title`),
              }))}
            />
          )}
          <SelectFilter
            label={t("filter.company")}
            value={company}
            onChange={setCompany}
            allLabel={t("filter.allCompanies")}
            options={(companies.data?.results ?? []).map((row) => ({
              value: row.id,
              label: `${row.code} - ${row.name}`,
            }))}
            failure={<QueryFailedNote query={companies} what={t("what.companies")} />}
          />
          <SelectFilter
            label={t("filter.status")}
            value={status}
            onChange={setStatus}
            allLabel={t("filter.allStatuses")}
            options={[
              { value: "PENDING", label: t("status.PENDING") },
              { value: "DONE", label: t("status.DONE") },
              { value: "CLOSED", label: t("status.CLOSED") },
            ]}
          />
          <DateFilter label={t("filter.dateFrom")} value={dateFrom} onChange={setDateFrom} />
          <DateFilter label={t("filter.dateTo")} value={dateTo} onChange={setDateTo} />
        </div>
      )}
      {/* JB220 (客户 11-18): a customer's business notices keep who, kind and
          delivery; their wording waits for the customer's 「允许 MSE 查看」. */}
      <PlatformClosedNote rows={notifications.data?.results} />
      <div className="overflow-auto surface-panel rounded-xl">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("field.notification")}</TableHead>
              <TableHead>{t("field.recipient")}</TableHead>
              <TableHead>{t("field.company")}</TableHead>
              <TableHead>{t("field.kind")}</TableHead>
              <TableHead>{t("field.status")}</TableHead>
              <TableHead>{t("field.time")}</TableHead>
              {manageable && <TableHead className="text-right" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {(notifications.data?.results ?? []).map((row) => (
              <TableRow
                key={row.id}
                className={manageable ? "cursor-pointer" : undefined}
                onClick={(event) => {
                  if (manageable && clickOpensRow(event)) setSelected(row);
                }}
              >
                <TableCell className="max-w-md">
                  <p className="font-medium"><ClosedOr row={row} value={row.title} /></p>
                  {row.message && <p className="line-clamp-2 text-xs text-muted-foreground">{row.message}</p>}
                </TableCell>
                <TableCell>
                  <p>{row.recipient_name}</p>
                  <p className="text-xs text-muted-foreground">{row.recipient_email}</p>
                </TableCell>
                <TableCell>{row.company_name ?? "-"}</TableCell>
                <TableCell>{row.kind_label}</TableCell>
                <TableCell>
                  <StatusBadge
                    label={t(`status.${row.state}`)}
                    tone={row.is_outstanding ? "info" : "neutral"}
                  />
                </TableCell>
                <TableCell>{df.dateTime(row.created_at)}</TableCell>
                {manageable && (
                  <TableCell>
                    <div className="flex items-center justify-end gap-0.5">
                      <Button
                        size="icon"
                        variant="ghost"
                        title={t("action.view")}
                        onClick={() => setSelected(row)}
                      >
                        <Eye />
                      </Button>
                      {canManage && !row.is_outstanding && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t("action.reopen")}
                          disabled={reopen.isPending}
                          onClick={() => reopen.mutate(row.id)}
                        >
                          <Undo2 />
                        </Button>
                      )}
                      {canManage && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title={t("action.remove")}
                          onClick={() => setPendingRemoval(row)}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
            {notifications.isError && (
              <TableRow>
                <TableCell colSpan={manageable ? 7 : 6} className="whitespace-normal p-4">
                  <LoadFailed what={t("what.notifications")} onRetry={() => void notifications.refetch()} />
                </TableCell>
              </TableRow>
            )}
            {!notifications.isLoading && !notifications.isError && (notifications.data?.results.length ?? 0) === 0 && (
              <TableRow>
                <TableCell colSpan={manageable ? 7 : 6} className="h-28 text-center text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <Pager page={page} data={notifications.data} onPage={setPage} />
      <ConfirmDialog
        open={pendingRemoval !== null}
        onOpenChange={(open) => !open && setPendingRemoval(null)}
        title={t("remove.title")}
        description={t("remove.description")}
        confirmLabel={t("action.remove")}
        isPending={remove.isPending}
        onConfirm={() => pendingRemoval && remove.mutate(pendingRemoval.id)}
      />
      <NotificationDetails
        row={selected}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

function NotificationDetails({
  row,
  onClose,
}: {
  row: AdminNotificationRow | null;
  onClose: () => void;
}) {
  const t = useTranslations("adminNotifications");
  const system = useTranslations("adminSystemSettings");
  const df = useDateFormat();

  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {row && (
          <>
            <DialogHeader>
              <DialogTitle>{closedValue(row, row.title)}</DialogTitle>
              <DialogDescription>{df.dateTime(row.created_at)}</DialogDescription>
            </DialogHeader>
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">{t("field.recipient")}</dt>
                <dd>{row.recipient_name} ({row.recipient_email})</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("field.company")}</dt>
                <dd>{row.company_name ?? "-"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("field.kind")}</dt>
                <dd>{row.kind_label}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{t("field.status")}</dt>
                <dd>{t(`status.${row.state}`)}</dd>
              </div>
            </dl>
            <div className="space-y-1 border-t pt-4">
              <p className="text-xs text-muted-foreground">{t("field.message")}</p>
              <p className="whitespace-pre-wrap text-sm">{closedValue(row, row.message)}</p>
            </div>
            {Object.keys(row.latest_delivery_status).length > 0 && (
              <div className="space-y-2 border-t pt-4">
                <p className="text-xs text-muted-foreground">{t("field.channelStatus")}</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(row.latest_delivery_status).map(([channel, delivery]) => (
                    <span key={channel} className="inline-flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5">
                      <StatusBadge label={t(`channel.${channel}`)} />
                      <StatusBadge
                        label={system(`mode.${delivery.mode}`)}
                        tone={delivery.mode === "LIVE" ? "positive" : delivery.mode === "SIMULATED" ? "warning" : "neutral"}
                      />
                      <StatusBadge
                        label={delivery.mode === "SIMULATED" ? t("channel.simulatedLabel") : t(`deliveryStatus.${delivery.status}`)}
                        tone={delivery.status === "FAILED" ? "danger" : delivery.status === "SENT" ? "positive" : "neutral"}
                      />
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ChannelWorkspace() {
  const { can } = useAuth();
  const t = useTranslations("adminNotifications");
  const system = useTranslations("adminSystemSettings");
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [channels, setChannels] = useState<Array<"IN_APP" | "EMAIL" | "PUSH">>(["IN_APP"]);
  const status = useQuery({ queryKey: ["notification-channels"], queryFn: getNotificationChannelStatus, refetchInterval: 15000 });
  const companies = useQuery({
    queryKey: ["companies", "notification-send"],
    queryFn: () => getCompanies({ page_size: 200 }),
  });
  const send = useMutation({
    mutationFn: sendAdminNotification,
    onSuccess: () => {
      setTitle("");
      setMessage("");
      void queryClient.invalidateQueries({ queryKey: ["notification-channels"] });
    },
  });

  const toggle = (channel: "IN_APP" | "EMAIL" | "PUSH") =>
    setChannels((current) =>
      current.includes(channel)
        ? current.filter((value) => value !== channel)
        : [...current, channel],
    );

  const channelRows = status.data?.channels ?? [];
  const configure = useMutation({
    mutationFn: setPlatformConfig,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["notification-channels"] }),
        queryClient.invalidateQueries({ queryKey: ["platform-config-catalogue"] }),
      ]);
    },
  });
  const available = (channel: "IN_APP" | "EMAIL" | "PUSH") =>
    channelRows.some((row) => row.channel === channel && row.enabled && row.mode !== "NOT_CONFIGURED");
  const selectedChannels = channels.filter(available);
  const channelIcon = {
    IN_APP: Bell,
    EMAIL: Mail,
    PUSH: Radio,
  } as const;

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-2">
      <section className="surface-panel overflow-hidden rounded-xl">
        <div className="grid md:grid-cols-3">
          {status.isLoading
            ? (["IN_APP", "EMAIL", "PUSH"] as const).map((channel) => (
                <div
                  key={channel}
                  className="min-h-44 animate-pulse border-b p-4 last:border-b-0 sm:p-6 md:border-b-0 md:border-r md:last:border-r-0"
                >
                  <div className="h-5 w-32 rounded bg-muted" />
                  <div className="mt-7 h-12 rounded bg-muted/70" />
                  <div className="mt-5 h-4 w-40 rounded bg-muted/70" />
                </div>
              ))
            : channelRows.map((row) => {
                const Icon = channelIcon[row.channel];
                return (
                  <div
                    key={row.channel}
                    className="min-h-44 border-b p-4 last:border-b-0 sm:p-6 md:border-b-0 md:border-r md:last:border-r-0"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 font-medium leading-5">
                          {t(`channel.${row.channel}`)}
                        </span>
                      </div>
                      <StatusBadge
                        label={row.enabled ? system(`mode.${row.mode}`) : t("channel.disabled")}
                        tone={
                          row.enabled && row.mode === "LIVE"
                            ? "positive"
                            : row.mode === "SIMULATED"
                              ? "warning"
                              : "neutral"
                        }
                      />
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 text-sm">
                        <Switch
                          checked={row.enabled}
                          disabled={!can("platform_settings.manage") || configure.isPending}
                          onCheckedChange={(enabled) => configure.mutate({ key: `notification.${row.channel.toLowerCase()}.enabled`, value: enabled })}
                          aria-label={t("channel.enabledLabel", { channel: t(`channel.${row.channel}`) })}
                        />
                        {t(row.enabled ? "channel.enabled" : "channel.disabled")}
                      </label>
                      {row.channel !== "IN_APP" && (
                        <select
                          className="native-control sm:w-auto"
                          value={row.configured_mode}
                          aria-label={t("channel.modeLabel", { channel: t(`channel.${row.channel}`) })}
                          disabled={!can("platform_settings.manage") || configure.isPending}
                          onChange={(event) => configure.mutate({ key: `notification.${row.channel.toLowerCase()}.mode`, value: event.target.value })}
                        >
                          <option value="SIMULATED">{system("mode.SIMULATED")}</option>
                          <option value="LIVE">{system("mode.LIVE")}</option>
                        </select>
                      )}
                    </div>
                    {row.channel !== "IN_APP" && <p className="mt-3 text-xs text-muted-foreground">{t("channel.policyHint")}</p>}
                    <div className="mt-5 grid grid-cols-2 gap-3">
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <p className="text-xs text-muted-foreground">{t("channel.sentLabel")}</p>
                        <p className="tabular mt-1 text-lg font-semibold">{row.sent}</p>
                      </div>
                      <div className="rounded-lg border bg-muted/30 p-3">
                        <p className="text-xs text-muted-foreground">{t("channel.failedLabel")}</p>
                        <p className="tabular mt-1 text-lg font-semibold">{row.failed}</p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-muted-foreground">{t("channel.simulatedLabel")}: {row.simulated}</p>
                    <p className="mt-4 text-xs leading-5 text-muted-foreground">
                      {t("channel.lastAttempt")}: {row.last_attempt_at ? df.dateTime(row.last_attempt_at) : t("channel.never")}
                    </p>
                  </div>
                );
              })}
        </div>
        {configure.isError && <p role="alert" className="px-4 py-3 text-sm text-destructive sm:px-6">{t("channel.saveError")}</p>}
        {status.isError && (
          <p className="border-t px-4 py-3 text-sm text-destructive sm:px-6">
            {t("channel.loadError")}
          </p>
        )}
      </section>

      <section className="surface-panel overflow-hidden rounded-xl">
        <div className="border-b px-4 py-4 sm:px-6">
          <h3 className="panel-title">{t("composer.title")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("composer.subtitle")}</p>
        </div>
        <div className="grid gap-6 p-4 sm:p-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.65fr)]">
          <div className="grid content-start gap-4">
            <FieldWrapper label={t("filter.company")} required>
              <Select
                value={company || undefined}
                onValueChange={setCompany}
                disabled={companies.isLoading || companies.isError}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("composer.chooseCompany")} />
                </SelectTrigger>
                <SelectContent position="popper">
                  {(companies.data?.results ?? []).map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {row.code} - {row.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <QueryFailedNote query={companies} what={t("what.companies")} />
            </FieldWrapper>
            <FieldWrapper label={t("field.title")} required>
              <Input
                value={title}
                maxLength={200}
                placeholder={t("composer.titlePlaceholder")}
                onChange={(event) => setTitle(event.target.value)}
              />
            </FieldWrapper>
            <FieldWrapper label={t("field.message")} required>
              <Textarea
                rows={6}
                value={message}
                placeholder={t("composer.messagePlaceholder")}
                onChange={(event) => setMessage(event.target.value)}
              />
            </FieldWrapper>
          </div>

          <div className="flex min-w-0 flex-col">
            <FieldWrapper label={t("composer.channels")} required>
              <p className="text-xs leading-5 text-muted-foreground">
                {t("composer.channelsHint")}
              </p>
              <div className="mt-3 grid gap-2">
                {(["IN_APP", "EMAIL", "PUSH"] as const).map((channel) => {
                  const Icon = channelIcon[channel];
                  const unavailable = !available(channel);
                  return (
                    <label
                      key={channel}
                      className={`flex min-h-16 items-center gap-3 rounded-lg border p-3 transition-colors ${
                        unavailable
                          ? "cursor-not-allowed bg-muted/25 text-muted-foreground"
                          : "cursor-pointer hover:bg-muted/35"
                      }`}
                    >
                      <Checkbox
                        checked={!unavailable && channels.includes(channel)}
                        disabled={unavailable}
                        onCheckedChange={() => !unavailable && toggle(channel)}
                      />
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground">
                          {t(`channel.${channel}`)}
                        </span>
                        <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                          {unavailable
                            ? t("channel.unavailable")
                            : t(`composer.channelDescription.${channel}`)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </FieldWrapper>
            {send.isError && (
              <p role="alert" className="mt-4 text-sm text-destructive">
                {t("composer.sendError")}
              </p>
            )}
            <Button
              className="mt-6 w-full xl:mt-auto"
              requires={[[company, t("filter.company")], [title, t("field.title")], [message, t("field.message")], [selectedChannels.length, t("composer.channels")]]}
              disabled={send.isPending}
              onClick={() => send.mutate({ company_id: company, kind: "SYSTEM", title, message, channels: selectedChannels })}
            >
              <Send />
              {send.isPending ? t("composer.sending") : t("action.send")}
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}

function NotificationRecords() {
  const t = useTranslations("adminNotifications");
  const system = useTranslations("adminSystemSettings");
  const df = useDateFormat();
  const [recordType, setRecordType] = useState<"DELIVERY" | "STATUS">("DELIVERY");
  // JB205-9 (Lucas 11-16 audit): both lists stopped at their first 100 rows.
  const [page, setPage] = useState(1);
  const showRecords = (type: "DELIVERY" | "STATUS") => {
    setRecordType(type);
    setPage(1);
  };
  const delivery = useQuery({
    queryKey: ["notification-records", "delivery", page],
    queryFn: () => getNotificationDeliveryRecords({ page, page_size: 100 }),
    enabled: recordType === "DELIVERY",
  });
  const statuses = useQuery({
    queryKey: ["notification-records", "status", page],
    queryFn: () => getNotificationStatusRecords({ page, page_size: 100 }),
    enabled: recordType === "STATUS",
  });

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
      <div className="flex flex-wrap gap-2">
        <Button variant={recordType === "DELIVERY" ? "default" : "outline"} onClick={() => showRecords("DELIVERY")}>{t("record.delivery")}</Button>
        <Button variant={recordType === "STATUS" ? "default" : "outline"} onClick={() => showRecords("STATUS")}>{t("record.status")}</Button>
      </div>
      <PlatformClosedNote rows={recordType === "DELIVERY" ? delivery.data?.results : statuses.data?.results} />
      <div className="overflow-auto surface-panel rounded-xl">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("field.notification")}</TableHead>
              <TableHead>{t("field.recipient")}</TableHead>
              <TableHead>{t("field.channelStatus")}</TableHead>
              <TableHead>{t("field.time")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(recordType === "DELIVERY" ? delivery.isError : statuses.isError) && (
              <TableRow>
                <TableCell colSpan={4} className="whitespace-normal p-4">
                  <LoadFailed
                    what={t(recordType === "DELIVERY" ? "what.deliveryRecords" : "what.statusRecords")}
                    onRetry={() => void (recordType === "DELIVERY" ? delivery.refetch() : statuses.refetch())}
                  />
                </TableCell>
              </TableRow>
            )}
            {recordType === "DELIVERY"
              ? (delivery.data?.results ?? []).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell><RecordNotice row={row} /></TableCell>
                    <TableCell><RecordPerson row={row} /></TableCell>
                    <TableCell>
                      <span className="inline-flex flex-wrap gap-2">
                        <StatusBadge label={t(`channel.${row.channel}`)} />
                        <StatusBadge
                          label={system(`mode.${row.mode}`)}
                          tone={row.mode === "LIVE" ? "positive" : row.mode === "SIMULATED" ? "warning" : "neutral"}
                        />
                        <StatusBadge
                          label={row.mode === "SIMULATED" ? t("channel.simulatedLabel") : t(`deliveryStatus.${row.status}`)}
                          tone={row.status === "FAILED" ? "danger" : row.status === "SENT" ? "positive" : "neutral"}
                        />
                      </span>
                      {row.error && <p className="mt-1 max-w-xl whitespace-normal text-xs text-destructive">{row.error}</p>}
                    </TableCell>
                    <TableCell>{df.dateTime(row.attempted_at)}</TableCell>
                  </TableRow>
                ))
              : (statuses.data?.results ?? []).map((row) => (
                  <TableRow key={row.id}>
                    <TableCell><RecordNotice row={row} /></TableCell>
                    <TableCell><RecordPerson row={row} /></TableCell>
                    <TableCell><StatusBadge label={t(`status.${row.status}`)} /></TableCell>
                    <TableCell>{df.dateTime(row.changed_at)}</TableCell>
                  </TableRow>
                ))}
          </TableBody>
        </Table>
      </div>
      <Pager
        page={page}
        data={recordType === "DELIVERY" ? delivery.data : statuses.data}
        onPage={setPage}
      />
    </div>
  );
}

/**
 * 上一页 / 下一页 under a list, as the QR and CWE registers have (JB205-9).
 * Hidden while the list fits on one page, so nothing changes for a short one.
 */
/**
 * JB346c (客户 12-03 事项 24 「双向追溯」): a delivery / status record opens
 * its notice (the notice list, narrowed to it) and its person.
 */
function RecordNotice({ row }: { row: { notification: string; notification_title: string } }) {
  return (
    <TraceLink href={`/notifications/manage?notification=${row.notification}`}>
      <ClosedOr row={row} value={row.notification_title} />
    </TraceLink>
  );
}

function RecordPerson({ row }: { row: { recipient?: string; recipient_email: string } }) {
  return row.recipient ? (
    <TraceLink href={`/users/${row.recipient}`}>{row.recipient_email}</TraceLink>
  ) : (
    <>{row.recipient_email}</>
  );
}

function Pager({
  page,
  data,
  onPage,
}: {
  page: number;
  data?: { count: number; page_size: number; total_pages: number };
  onPage: (page: number) => void;
}) {
  const common = useTranslations("common");
  const table = useTranslations("table");
  if (!data || data.total_pages <= 1) return null;
  const from = (page - 1) * data.page_size + 1;
  const to = Math.min(page * data.page_size, data.count);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">
        {table("showing", { from, to, total: data.count })}
      </span>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabledReason={page <= 1 ? common("alreadyFirstPage") : undefined}
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          {table("previous")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabledReason={page >= data.total_pages ? common("alreadyLastPage") : undefined}
          disabled={page >= data.total_pages}
          onClick={() => onPage(page + 1)}
        >
          {table("next")}
        </Button>
      </div>
    </div>
  );
}

function SelectFilter({ label, value, onChange, options, allLabel, failure }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }>; allLabel?: string; failure?: React.ReactNode }) {
  return <div className="space-y-1"><label className="block space-y-1.5 text-xs font-medium text-muted-foreground"><span>{label}</span><select className="native-control" value={value} onChange={(event) => onChange(event.target.value)}>{allLabel && <option value="">{allLabel}</option>}{!allLabel && <option value="">-</option>}{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>{failure}</div>;
}

function DateFilter({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="space-y-1.5 text-xs font-medium text-muted-foreground"><span>{label}</span><Input type="date" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

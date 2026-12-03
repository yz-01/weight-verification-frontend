"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Cable,
  Check,
  CircleCheckBig,
  CircleDashed,
  FlaskConical,
  HardHat,
  History,
  Loader2,
  Plus,
  RadioTower,
  Save,
  Settings2,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { ExportButton } from "@/components/shared/export-button";
import { KpiCard } from "@/components/shared/kpi-card";
import { LoadMoreRow } from "@/components/shared/load-more-row";
import {
  EmptyState,
  FieldWrapper,
  ListHeader,
  QueryFailedNote,
  StatusBadge,
} from "@/components/shared/page-primitives";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { readAllPages, usePagedList } from "@/hooks/use-paged-list";
import type { CompanyRow } from "@/interfaces/company";
import type {
  IntegrationConfig,
  IntegrationDevice,
} from "@/interfaces/integration";
import type {
  APIIntegration,
  BugReport,
  BugState,
  DeviceMaintenance,
  RemoteOperation,
  SupportTicket,
  TicketPriority,
  TicketState,
} from "@/interfaces/support";
import { useDateFormat } from "@/lib/dates";
import { getCompanies } from "@/services/companies.service";
import {
  getIntegrationDevices,
  getIntegrations,
} from "@/services/integration.service";
import {
  completeMaintenance,
  createAPIIntegration,
  createBug,
  createMaintenance,
  createTicket,
  exportTechnicalSupportReport,
  getAPIIntegrations,
  getBugs,
  getMaintenance,
  getSupportAssigneeOptions,
  getTechnicalSupportSummary,
  getTickets,
  getRemoteSessions,
  remoteOperate,
  updateTicket,
  addTicketComment,
  transitionTicket,
  updateAPIIntegration,
  updateBug,
  type BugPayload,
  type DevicePayload,
  type IntegrationPayload,
  type TicketPayload,
} from "@/services/support.service";

export type TechnicalSupportSection =
  | "overview"
  | "tickets"
  | "bugs"
  | "api"
  | "installations"
  | "maintenance"
  | "reports";
const SUBMODULES: Array<{
  section: Exclude<TechnicalSupportSection, "overview">;
  number: string;
}> = [
  { section: "tickets", number: "15.2.1" },
  { section: "bugs", number: "15.2.3" },
  { section: "api", number: "15.2.4" },
  { section: "installations", number: "15.2.5" },
  { section: "maintenance", number: "15.2.6" },
  { section: "reports", number: "15.2.7" },
];
const TICKET_PRIORITIES: TicketPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

/**
 * Where a ticket may go next - the server's `TICKET_TRANSITIONS`
 * (`support/views.py`) word for word.
 *
 * JB209-5 (Lucas 11-16 audit, C-F1): 推进状态 offered all five states, the
 * server refused most of them, and the refusal came back as a server error. A
 * 待处理 ticket fixed on the phone and set straight to 已完成 just failed,
 * with nothing saying to go through 处理中. Now the list holds only what the
 * server accepts; 已关闭 is final and is said so.
 */
export const TICKET_TRANSITIONS: Record<TicketState, TicketState[]> = {
  PENDING: ["IN_PROGRESS", "CLOSED"],
  IN_PROGRESS: ["TESTING", "COMPLETED", "CLOSED"],
  TESTING: ["IN_PROGRESS", "COMPLETED"],
  COMPLETED: ["IN_PROGRESS", "CLOSED"],
  CLOSED: [],
};

/** The 推进状态 choices: where the ticket is now, then where it may go. */
export function ticketStateOptions(state: TicketState): TicketState[] {
  return [state, ...TICKET_TRANSITIONS[state]];
}

type CapabilityState =
  | "READY"
  | "CONFIG_REQUIRED"
  | "SIMULATOR"
  | "HARDWARE_REQUIRED";

function connectionMode(settings: Record<string, unknown>) {
  return String(settings.mode ?? "SIMULATED").toUpperCase() === "LIVE"
    ? "LIVE"
    : "SIMULATED";
}

function normalizeIdentity(value: string | null | undefined) {
  return String(value ?? "").trim().toLowerCase();
}

function apiCapability(
  row: APIIntegration,
  integrations: IntegrationConfig[],
): CapabilityState {
  const endpoint = normalizeIdentity(row.endpoint);
  const name = normalizeIdentity(row.api_name);
  const connection = integrations.find((candidate) =>
    row.linked_integration
      ? candidate.id === row.linked_integration
      : candidate.company === row.company &&
        ((endpoint && normalizeIdentity(candidate.base_url) === endpoint) ||
          normalizeIdentity(candidate.name) === name),
  );
  if (!connection) return "CONFIG_REQUIRED";
  if (connectionMode(connection.settings) === "SIMULATED") return "SIMULATOR";
  if (
    connection.is_enabled &&
    connection.status === "READY" &&
    connection.last_success_at
  ) {
    return "READY";
  }
  return "CONFIG_REQUIRED";
}

function deviceCapability(
  row: DeviceMaintenance,
  devices: IntegrationDevice[],
): CapabilityState {
  if (row.operation_mode === "SIMULATED") return "SIMULATOR";
  const device = linkedDevice(row, devices);
  if (!device) return "HARDWARE_REQUIRED";
  if (!device.is_active || !device.has_secret) return "CONFIG_REQUIRED";
  return device.is_online ? "READY" : "HARDWARE_REQUIRED";
}

function deviceTelemetry(row: DeviceMaintenance, devices: IntegrationDevice[]) {
  const device = linkedDevice(row, devices);
  const metrics =
    device?.settings.heartbeat_metrics &&
    typeof device.settings.heartbeat_metrics === "object"
      ? (device.settings.heartbeat_metrics as Record<string, unknown>)
      : {};
  return {
    online: device?.is_online ?? row.is_online,
    lastOnlineAt: device?.last_seen_at ?? row.last_online_at,
    firmware: device?.firmware_version || row.firmware_version,
    simStatus:
      typeof metrics.sim_status === "string"
        ? metrics.sim_status
        : row.sim_status,
    signal:
      typeof metrics.signal_dbm === "number"
        ? metrics.signal_dbm
        : row.signal_strength,
  };
}

function linkedDevice(row: DeviceMaintenance, devices: IntegrationDevice[]) {
  const deviceId = normalizeIdentity(row.device_id);
  return devices.find((candidate) =>
    row.linked_device
      ? candidate.id === row.linked_device
      : candidate.company === row.company &&
        (normalizeIdentity(candidate.device_id) === deviceId ||
          normalizeIdentity(candidate.gateway_device_id) === deviceId),
  );
}

function CapabilityStatus({ state }: { state: CapabilityState }) {
  const t = useTranslations("adminTechnicalSupport");
  const tone =
    state === "READY"
      ? "positive"
      : state === "SIMULATOR"
        ? "warning"
        : "neutral";
  return (
    <div className="min-w-44 space-y-1.5">
      <StatusBadge label={t(`capability.${state}.label`)} tone={tone} />
      <p className="text-xs leading-5 text-muted-foreground">
        {t(`capability.${state}.description`)}
      </p>
    </div>
  );
}

export function TechnicalSupportWorkspace({
  section = "overview",
}: {
  section?: TechnicalSupportSection;
}) {
  if (section === "overview") return <Overview />;
  // Each section draws its own header so its "add" button can sit in the
  // header's action slot (top right), like every other list page.
  return (
    <div className="flex flex-col gap-4">
      {section === "tickets" && <TicketPanel createAllowed />}
      {section === "bugs" && <BugPanel />}
      {section === "api" && <APIIntegrationPanel />}
      {section === "installations" && <DevicePanel installations />}
      {section === "maintenance" && <DevicePanel installations={false} />}
      {section === "reports" && (
        <>
          <SectionListHeader section="reports" />
          <ReportPanel />
        </>
      )}
    </div>
  );
}

function SectionListHeader({
  section,
  action,
}: {
  section: Exclude<TechnicalSupportSection, "overview">;
  action?: React.ReactNode;
}) {
  const t = useTranslations("adminTechnicalSupport");
  return (
    <ListHeader
      title={t(`section.${section}.title`)}
      subtitle={t(`section.${section}.subtitle`)}
      action={action}
    />
  );
}

function Overview() {
  const t = useTranslations("adminTechnicalSupport");
  const summary = useQuery({
    queryKey: ["technical-support-summary"],
    queryFn: getTechnicalSupportSummary,
  });
  const common = useTranslations("common");
  const none = common("emptyValue");
  const d = summary.data;
  // JB209-16 (Lucas 11-16 audit, C usability): 系统集成 is a page the Support
  // Agent role cannot open, so for it these steps are text, not links that
  // bounce back to the dashboard.
  const { can } = useAuth();
  const mayOpenIntegrations = can("integration.view");
  return (
    <div className="flex flex-col gap-4">
      <ListHeader title={t("title")} subtitle={t("subtitle")} />
      <QueryFailedNote query={summary} what={t("what.summary")} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["tickets", d ? d.tickets : none],
          ["bugs", d ? d.bugs : none],
          ["installations", d ? d.installations : none],
          ["completion", d ? `${d.completion_rate}%` : none],
        ].map(([key, value]) => (
          <KpiCard key={key} label={t(`metric.${key}`)} value={value} />
        ))}
      </div>
      <section className="rounded-xl border border-warning/30 bg-warning/5 p-4 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-warning/15 text-warning">
            <Cable className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{t("readiness.title")}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {t("readiness.description")}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {([
                ["register", "/integrations"],
                ["connect", "/integrations"],
                ["commission", "/monitoring/live-platform"],
              ] as const).map(
                ([step, href], index) => {
                  const body = (
                    <>
                      <p className="text-xs font-semibold text-primary">
                        {t("readiness.step", { number: index + 1 })}
                      </p>
                      <p className="mt-1 text-sm font-medium">
                        {t(`readiness.${step}`)}
                      </p>
                    </>
                  );
                  return href === "/integrations" && !mayOpenIntegrations ? (
                    <div key={step} className="rounded-lg border bg-background p-3">
                      {body}
                    </div>
                  ) : (
                    <Link
                      key={step}
                      href={href}
                      className="rounded-lg border bg-background p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                    >
                      {body}
                    </Link>
                  );
                },
              )}
            </div>
          </div>
          {mayOpenIntegrations && (
            <Button asChild variant="outline" size="sm" className="hidden shrink-0 lg:inline-flex">
              <Link href="/integrations">
                {t("guide.action.integrations")}
                <ArrowRight />
              </Link>
            </Button>
          )}
        </div>
      </section>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {SUBMODULES.map((item) => (
          <Link
            key={item.section}
            href={`/support-tickets/${item.section}`}
            className="surface-panel group flex min-h-24 items-center gap-3 rounded-xl p-4 transition hover:border-primary/35"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {t(`section.${item.section}.title`)}
              </span>
              <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                {t(`section.${item.section}.subtitle`)}
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
          </Link>
        ))}
      </div>
    </div>
  );
}
function Panel({
  loading,
  error,
  children,
}: {
  loading: boolean;
  error: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminTechnicalSupport");
  if (loading)
    return (
      <div className="surface-panel flex min-h-48 items-center justify-center gap-2 rounded-xl p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t("loading")}
      </div>
    );
  if (error)
    return (
      <div className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive sm:p-6">
        {t("loadError")}
      </div>
    );
  return (
    <div className="surface-panel overflow-hidden rounded-xl">
      {children}
    </div>
  );
}
function useCompanies() {
  return useQuery({
    queryKey: ["companies", "support-options"],
    // JB209-14 (Lucas 11-16 audit, X-2): every company, page after page; the
    // 101st could never be chosen for a ticket, API record or device.
    queryFn: () =>
      readAllPages((paging) => getCompanies({ ...paging, sort_by: "name" })),
  });
}

/**
 * The 负责人 picker (JB209-6, Lucas 11-16 audit C-F2): platform staff who hold
 * `support.manage`, and 「未指定」. The server took a handler all along and no
 * screen offered one, so 负责人 read "-" on every ticket and Bug. Someone
 * already on the record who has since lost the permission stays listed, so
 * opening the dialog never quietly changes who has it.
 */
export function SupportAssigneeSelect({
  value,
  onChange,
  currentName,
}: {
  value: string;
  onChange: (value: string) => void;
  currentName?: string | null;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const options = useQuery({
    queryKey: ["support-assignee-options"],
    queryFn: getSupportAssigneeOptions,
  });
  const people = options.data ?? [];
  const kept = value && !people.some((person) => person.id === value);
  return (
    <>
      <select
        className="native-control"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{t("field.unassigned")}</option>
        {kept && <option value={value}>{currentName || value}</option>}
        {people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.full_name || person.email}
          </option>
        ))}
      </select>
      <QueryFailedNote query={options} what={t("what.assignees")} />
    </>
  );
}
/**
 * The company picker. The caller wraps it in the labelled FieldWrapper (so the
 * star sits in the form that demands it); the options query lives here so a
 * failed load is said right under the select instead of reading as "no companies".
 */
function CompanySelect({
  value,
  onChange,
  optional = false,
}: {
  value: string;
  onChange: (v: string) => void;
  optional?: boolean;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const companyOptions = useCompanies();
  const companies: CompanyRow[] = companyOptions.data?.results ?? [];
  return (
    <>
      <Select
        value={value || (optional ? "__platform__" : undefined)}
        onValueChange={(next) => onChange(next === "__platform__" ? "" : next)}
      >
        <SelectTrigger className="w-full">
          <SelectValue
            placeholder={t(
              optional ? "field.platformIssue" : "field.selectCompany",
            )}
          />
        </SelectTrigger>
        <SelectContent>
          {optional && (
            <SelectItem value="__platform__">
              {t("field.platformIssue")}
            </SelectItem>
          )}
          {companies.map((x) => (
            <SelectItem key={x.id} value={x.id}>
              {x.code} / {x.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <QueryFailedNote query={companyOptions} what={t("what.companies")} />
    </>
  );
}

function TechnicalSetupGuide({
  kind,
}: {
  kind: "api" | "installations" | "maintenance";
}) {
  const t = useTranslations("adminTechnicalSupport");
  // JB209-16 (Lucas 11-16 audit, C usability): no 「打开系统集成」 for a role
  // that cannot open that page.
  const { can } = useAuth();
  const mayOpenIntegrations = can("integration.view");
  const links = {
    api: [
      ["/integrations", "guide.action.integrations"],
      ["/system-settings/api-gateway", "guide.action.gatewaySettings"],
    ],
    installations: [
      ["/scales", "guide.action.scales"],
      ["/integrations", "guide.action.integrations"],
    ],
    maintenance: [
      ["/monitoring/live-platform", "guide.action.monitoring"],
      ["/integrations", "guide.action.integrations"],
    ],
  } as const;
  const capabilityIcons = {
    READY: CircleCheckBig,
    CONFIG_REQUIRED: CircleDashed,
    SIMULATOR: FlaskConical,
    HARDWARE_REQUIRED: HardHat,
  } as const;

  return (
    <section className="grid grid-cols-1 gap-4 rounded-xl border border-info/25 bg-info/5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="flex min-w-0 gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-info/10 text-info">
          {kind === "maintenance" ? <RadioTower /> : <Settings2 />}
        </span>
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{t(`guide.${kind}.title`)}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {t(`guide.${kind}.description`)}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 lg:justify-end">
        {links[kind].filter(([href]) => href !== "/integrations" || mayOpenIntegrations).map(([href, label]) => (
          <Button key={href} asChild size="sm" variant="outline">
            <Link href={href}>
              {t(label)}
              <ArrowRight />
            </Link>
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:col-span-2 xl:grid-cols-4">
        {(Object.keys(capabilityIcons) as CapabilityState[]).map((state) => {
          const Icon = capabilityIcons[state];
          return (
            <div
              key={state}
              className="flex min-w-0 gap-3 bg-card p-3"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
                <Icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {t(`capability.${state}.label`)}
                </p>
                <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                  {t(`capability.${state}.description`)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function TicketPanel({ createAllowed }: { createAllowed: boolean }) {
  const t = useTranslations("adminTechnicalSupport");
  const df = useDateFormat();
  const qc = useQueryClient();
  // JB209-16 (Lucas 11-16 audit, C usability): 新增 and 处理 only for whoever
  // may save them; `createAllowed` alone was always true.
  const { can } = useAuth();
  const manage = can("support.manage");
  // JB209-14 (X-2): a hundred at a time with 「加载更多」 instead of a silent 100.
  // JB346c: a company's page opens its own tickets (`?company=`).
  const company = useSearchParams().get("company") ?? undefined;
  const rows = usePagedList({
    queryKey: ["support-tickets", createAllowed, company],
    queryFn: (paging) => getTickets({ ...paging, company }),
  });
  const [creating, setCreating] = useState(false);
  const [processing, setProcessing] = useState<SupportTicket | null>(null);
  // JB209-16 (C usability): the dialog reads the row from the refreshed list,
  // so a reply just sent shows in 对话记录 without closing and reopening.
  const processingRow = processing
    ? (rows.data?.results.find((row) => row.id === processing.id) ?? processing)
    : null;
  return (
    <>
    <SectionListHeader
      section="tickets"
      action={
        createAllowed &&
        manage &&
        !rows.isLoading &&
        !rows.isError && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            {t("action.addTicket")}
          </Button>
        )
      }
    />
    <Panel loading={rows.isLoading} error={rows.isError}>
      <Table>
        <TableHeader>
          <TableRow>
            {[
              "code",
              "type",
              "company",
              "subject",
              "priority",
              "handler",
              "date",
              "status",
              "actions",
            ].map((x) => (
              <TableHead key={x}>{t(`column.${x}`)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(rows.data?.results ?? []).map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.code}</TableCell>
              <TableCell>{t(`ticketType.${row.type}`)}</TableCell>
              <TableCell>
                {row.company_name || t("field.platformIssue")}
              </TableCell>
              <TableCell>{row.title}</TableCell>
              <TableCell>{t(`priority.${row.priority}`)}</TableCell>
              <TableCell>{row.assigned_to_name || "-"}</TableCell>
              <TableCell>{df.date(row.created_at)}</TableCell>
              <TableCell>
                <StatusBadge
                  label={t(`ticketState.${row.state}`)}
                  tone={
                    row.state === "COMPLETED"
                      ? "positive"
                      : row.state === "CLOSED"
                        ? "neutral"
                        : "warning"
                  }
                />
              </TableCell>
              <TableCell>
                {manage && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setProcessing(row)}
                  >
                    <Settings2 />
                    {t("action.process")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <LoadMoreRow list={rows} />
      {creating && (
        <TicketDialog
          onClose={() => setCreating(false)}
          onSaved={() =>
            qc.invalidateQueries({ queryKey: ["support-tickets"] })
          }
        />
      )}
      {processingRow && (
        <TicketStateDialog
          row={processingRow}
          onClose={() => setProcessing(null)}
          onSaved={() =>
            qc.invalidateQueries({ queryKey: ["support-tickets"] })
          }
        />
      )}
    </Panel>
    </>
  );
}

function TicketDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [form, setForm] = useState<TicketPayload>({
    type: "SYSTEM_ISSUE",
    priority: "MEDIUM",
    title: "",
    description: "",
    company: null,
    expected_result: "",
    actual_result: "",
    due_date: "",
    estimated_hours: "",
  });
  const set = (key: keyof TicketPayload, value: unknown) =>
    setForm((x) => ({ ...x, [key]: value }));
  const save = useMutation({
    mutationFn: () =>
      createTicket({
        ...form,
        due_date: form.due_date || null,
        estimated_hours: form.estimated_hours || null,
      }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("action.addTicket")}</DialogTitle>
          <DialogDescription>{t("dialog.ticket")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldWrapper
            className="sm:col-span-2"
            label={t("field.company")}
            hint={t("field.companyOptionalHelp")}
          >
            <CompanySelect
              optional
              value={form.company ?? ""}
              onChange={(x) => set("company", x || null)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("column.type")}>
            <select
              className="native-control"
              value={form.type}
              onChange={(e) => set("type", e.target.value)}
            >
              {[
                "BUG",
                "SYSTEM_ISSUE",
                "API_INTEGRATION",
                "WEIGHBRIDGE_INSTALL",
                "AI_CCTV",
                "ANPR",
                "DEVICE_MAINTENANCE",
                "OTHER",
              ].map((x) => (
                <option key={x} value={x}>
                  {t(`ticketType.${x}`)}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label={t("column.priority")}>
            <select
              className="native-control"
              value={form.priority}
              onChange={(e) => set("priority", e.target.value)}
            >
              {["LOW", "MEDIUM", "HIGH", "URGENT"].map((x) => (
                <option key={x} value={x}>
                  {t(`priority.${x}`)}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper className="sm:col-span-2" label={t("field.subject")} required>
            <Input
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper className="sm:col-span-2" label={t("field.description")} required>
            <Textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.environment")}>
            <Textarea
              value={form.environment ?? ""}
              onChange={(e) => set("environment", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.steps")}>
            <Textarea
              value={form.steps_to_reproduce ?? ""}
              onChange={(e) => set("steps_to_reproduce", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.expectedResult")}>
            <Textarea
              value={form.expected_result ?? ""}
              onChange={(e) => set("expected_result", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.actualResult")}>
            <Textarea
              value={form.actual_result ?? ""}
              onChange={(e) => set("actual_result", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.dueDate")}>
            <Input
              type="date"
              value={form.due_date ?? ""}
              onChange={(e) => set("due_date", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.estimatedHours")}>
            <Input
              type="number"
              min="0"
              step="0.25"
              value={form.estimated_hours ?? ""}
              onChange={(e) => set("estimated_hours", e.target.value)}
            />
          </FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.title, t("field.subject")],
              [form.description, t("field.description")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
/**
 * Working one ticket: move it, correct it, and talk on it.
 *
 * It used to do only the first of those. The backend has accepted an edit and
 * a comment since the module was written, and no screen ever called either, so
 * a ticket raised with the wrong priority stayed wrong for its whole life and
 * nobody could reply on it at all (F-101). For a support system, a ticket you
 * cannot comment on is most of the product missing.
 */
function TicketStateDialog({
  row,
  onClose,
  onSaved,
}: {
  row: SupportTicket;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const common = useTranslations("common");
  const df = useDateFormat();
  const [state, setState] = useState<TicketState>(row.state);
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TicketPriority>(row.priority);
  const [title, setTitle] = useState(row.title);
  const [description, setDescription] = useState(row.description);
  // JB209-6 (Lucas 11-16 audit, C-F2): who handles it, saved with the correction.
  const [assignee, setAssignee] = useState(row.assigned_to ?? "");
  const nextStates = TICKET_TRANSITIONS[row.state];
  // The rest of the ticket the backend keeps and nobody could fill (T-382):
  // what should have happened, what did, when it is due, the effort planned and
  // spent, and how it was resolved. Prefilled so a correction never blanks them.
  const [details, setDetails] = useState({
    expected_result: row.expected_result ?? "",
    actual_result: row.actual_result ?? "",
    due_date: row.due_date ?? "",
    estimated_hours: row.estimated_hours ?? "",
    actual_hours: row.actual_hours ?? "",
    resolution_notes: row.resolution_notes ?? "",
  });
  const setDetail = (key: keyof typeof details, value: string) =>
    setDetails((current) => ({ ...current, [key]: value }));
  const [comment, setComment] = useState("");
  const [internal, setInternal] = useState(false);

  const save = useMutation({
    mutationFn: () => transitionTicket(row.id, state, note),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const edit = useMutation({
    mutationFn: () =>
      updateTicket(row.id, {
        priority,
        title,
        description,
        assigned_to: assignee || null,
        expected_result: details.expected_result,
        actual_result: details.actual_result,
        resolution_notes: details.resolution_notes,
        due_date: details.due_date || null,
        estimated_hours: details.estimated_hours || null,
        actual_hours: details.actual_hours || null,
      }),
    onSuccess: onSaved,
  });
  const speak = useMutation({
    mutationFn: () => addTicketComment(row.id, comment.trim(), internal),
    onSuccess: () => {
      setComment("");
      onSaved();
    },
  });

  const edited =
    priority !== row.priority ||
    assignee !== (row.assigned_to ?? "") ||
    title !== row.title ||
    description !== row.description ||
    details.expected_result !== (row.expected_result ?? "") ||
    details.actual_result !== (row.actual_result ?? "") ||
    details.due_date !== (row.due_date ?? "") ||
    details.estimated_hours !== (row.estimated_hours ?? "") ||
    details.actual_hours !== (row.actual_hours ?? "") ||
    details.resolution_notes !== (row.resolution_notes ?? "");
  const comments = row.comments ?? [];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("action.process")}</DialogTitle>
          <DialogDescription className="break-words">
            {row.code} / {row.title}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <p className="panel-title">{t("ticketEdit.title")}</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldWrapper label={t("field.subject")} required>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} />
            </FieldWrapper>
            <FieldWrapper label={t("column.priority")}>
              <select
                className="native-control"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
              >
                {TICKET_PRIORITIES.map((x) => (
                  <option key={x} value={x}>
                    {t(`priority.${x}`)}
                  </option>
                ))}
              </select>
            </FieldWrapper>
            <FieldWrapper className="sm:col-span-2" label={t("field.assignee")}>
              <SupportAssigneeSelect
                value={assignee}
                onChange={setAssignee}
                currentName={row.assigned_to_name}
              />
            </FieldWrapper>
            <FieldWrapper className="sm:col-span-2" label={t("field.description")}>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </FieldWrapper>
            <FieldWrapper label={t("field.expectedResult")}>
              <Textarea
                value={details.expected_result}
                onChange={(e) => setDetail("expected_result", e.target.value)}
                rows={2}
              />
            </FieldWrapper>
            <FieldWrapper label={t("field.actualResult")}>
              <Textarea
                value={details.actual_result}
                onChange={(e) => setDetail("actual_result", e.target.value)}
                rows={2}
              />
            </FieldWrapper>
            <FieldWrapper label={t("field.dueDate")}>
              <Input
                type="date"
                value={details.due_date}
                onChange={(e) => setDetail("due_date", e.target.value)}
              />
            </FieldWrapper>
            <div className="grid grid-cols-2 gap-4">
              <FieldWrapper label={t("field.estimatedHours")}>
                <Input
                  type="number"
                  min="0"
                  step="0.25"
                  value={details.estimated_hours}
                  onChange={(e) => setDetail("estimated_hours", e.target.value)}
                />
              </FieldWrapper>
              <FieldWrapper label={t("field.actualHours")}>
                <Input
                  type="number"
                  min="0"
                  step="0.25"
                  value={details.actual_hours}
                  onChange={(e) => setDetail("actual_hours", e.target.value)}
                />
              </FieldWrapper>
            </div>
            <FieldWrapper
              className="sm:col-span-2"
              label={t("field.resolutionNotes")}
              hint={t("field.resolutionNotesHelp")}
            >
              <Textarea
                value={details.resolution_notes}
                onChange={(e) => setDetail("resolution_notes", e.target.value)}
                rows={2}
              />
            </FieldWrapper>
          </div>
          <Button
            variant="outline"
            requires={[[title, t("field.subject")]]}
            disabledReason={!edited ? common("noChanges") : undefined}
            disabled={!edited || edit.isPending}
            onClick={() => edit.mutate()}
          >
            <Check className="size-4" />
            {t("ticketEdit.save")}
          </Button>
        </div>

        <div className="space-y-3 border-t pt-4">
          <p className="panel-title">{t("ticketComment.title")}</p>
          {comments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-panel-border p-6 text-center text-sm text-muted-foreground">
              {t("ticketComment.empty")}
            </p>
          ) : (
            <ul className="space-y-2">
              {comments.map((item) => (
                <li key={item.id} className="rounded-lg border bg-muted/30 p-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {item.author_name ?? t("ticketComment.unknownAuthor")}
                    </span>
                    <span>{df.dateTime(item.created_at)}</span>
                    {item.is_internal && (
                      <StatusBadge
                        label={t("ticketComment.internal")}
                        tone="warning"
                      />
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.body}</p>
                </li>
              ))}
            </ul>
          )}
          <FieldWrapper label={t("ticketComment.reply")} required>
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
            />
          </FieldWrapper>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border"
              checked={internal}
              onChange={(e) => setInternal(e.target.checked)}
            />
            {t("ticketComment.internalHelp")}
          </label>
          <Button
            variant="outline"
            requires={[[comment, t("ticketComment.reply")]]}
            disabled={speak.isPending}
            onClick={() => speak.mutate()}
          >
            {t("ticketComment.send")}
          </Button>
        </div>

        <div className="space-y-3 border-t pt-4">
          <p className="panel-title">{t("ticketEdit.moveOn")}</p>
          {nextStates.length === 0 ? (
            <p data-ticket-final className="rounded-lg border border-dashed border-panel-border p-3 text-sm text-muted-foreground">
              {t("ticketEdit.closedFinal")}
            </p>
          ) : (
            <>
              <select
                className="native-control"
                aria-label={t("action.process")}
                value={state}
                onChange={(e) => setState(e.target.value as TicketState)}
              >
                {ticketStateOptions(row.state).map((x) => (
                  <option key={x} value={x}>
                    {t(`ticketState.${x}`)}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">{t("ticketEdit.moveOnHint")}</p>
              <FieldWrapper label={t("field.result")}>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </FieldWrapper>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          {nextStates.length > 0 && (
            <Button
              disabledReason={
                state === row.state ? common("noChanges") : undefined
              }
              disabled={state === row.state || save.isPending}
              onClick={() => save.mutate()}
            >
              <Check />
              {t("action.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BugPanel() {
  const t = useTranslations("adminTechnicalSupport");
  const df = useDateFormat();
  const qc = useQueryClient();
  const { can } = useAuth();
  const manage = can("support.manage");
  const rows = usePagedList({
    queryKey: ["bug-reports"],
    queryFn: (paging) => getBugs({ ...paging }),
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BugReport | null>(null);
  return (
    <>
    <SectionListHeader
      section="bugs"
      action={
        manage &&
        !rows.isLoading &&
        !rows.isError && (
          <Button onClick={() => setCreating(true)}>
            <Plus />
            {t("action.addBug")}
          </Button>
        )
      }
    />
    <Panel loading={rows.isLoading} error={rows.isError}>
      <Table>
        <TableHeader>
          <TableRow>
            {[
              "code",
              "module",
              "subject",
              "severity",
              "handler",
              "date",
              "status",
              "actions",
            ].map((x) => (
              <TableHead key={x}>{t(`column.${x}`)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(rows.data?.results ?? []).map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.bug_code}</TableCell>
              <TableCell>{row.module || "-"}</TableCell>
              <TableCell>{row.title}</TableCell>
              <TableCell>{t(`severity.${row.severity}`)}</TableCell>
              <TableCell>{row.assigned_to_name || "-"}</TableCell>
              <TableCell>{df.date(row.created_at)}</TableCell>
              <TableCell>{t(`bugState.${row.state}`)}</TableCell>
              <TableCell>
                {manage && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(row)}
                  >
                    {t("action.process")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <LoadMoreRow list={rows} />
      {creating && (
        <BugDialog
          onClose={() => setCreating(false)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["bug-reports"] })}
        />
      )}
      {editing && (
        <BugUpdateDialog
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => qc.invalidateQueries({ queryKey: ["bug-reports"] })}
        />
      )}
    </Panel>
    </>
  );
}
function BugDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [form, setForm] = useState<BugPayload>({
    title: "",
    description: "",
    severity: "NORMAL",
    module: "",
    company: null,
    expected_result: "",
    actual_result: "",
  });
  const set = (key: keyof BugPayload, value: string | null) =>
    setForm((x) => ({ ...x, [key]: value }));
  const save = useMutation({
    mutationFn: () => createBug(form),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("action.addBug")}</DialogTitle>
          <DialogDescription>{t("dialog.bug")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldWrapper
          className="sm:col-span-2"
          label={t("field.company")}
          hint={t("field.companyOptionalHelp")}
        >
          <CompanySelect
            optional
            value={form.company ?? ""}
            onChange={(x) => set("company", x || null)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("column.severity")}>
          <select
            className="native-control"
            value={form.severity}
            onChange={(e) => set("severity", e.target.value)}
          >
            {["MINOR", "NORMAL", "MAJOR", "CRITICAL"].map((x) => (
              <option key={x} value={x}>
                {t(`severity.${x}`)}
              </option>
            ))}
          </select>
        </FieldWrapper>
        <FieldWrapper label={t("field.module")}>
          <Input
            value={form.module}
            onChange={(e) => set("module", e.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper className="sm:col-span-2" label={t("field.subject")} required>
          <Input
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper className="sm:col-span-2" label={t("field.description")} required>
          <Textarea
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("field.expectedResult")}>
          <Textarea
            value={form.expected_result ?? ""}
            onChange={(e) => set("expected_result", e.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("field.actualResult")}>
          <Textarea
            value={form.actual_result ?? ""}
            onChange={(e) => set("actual_result", e.target.value)}
          />
        </FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.title, t("field.subject")],
              [form.description, t("field.description")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function BugUpdateDialog({
  row,
  onClose,
  onSaved,
}: {
  row: BugReport;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [state, setState] = useState<BugState>(row.state);
  const [root, setRoot] = useState(row.root_cause);
  const [fix, setFix] = useState(row.fix_description);
  const [version, setVersion] = useState(row.fixed_in_version);
  // JB209-6 (Lucas 11-16 audit, C-F2): the Bug's 处理人 (its ticket's handler),
  // sent only when changed.
  const [assignee, setAssignee] = useState(row.assigned_to ?? "");
  const save = useMutation({
    mutationFn: () =>
      updateBug(row.id, {
        state,
        root_cause: root,
        fix_description: fix,
        fixed_in_version: version,
        ...(assignee !== (row.assigned_to ?? "")
          ? { assigned_to: assignee || null }
          : {}),
      }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row.bug_code}</DialogTitle>
          <DialogDescription>{row.title}</DialogDescription>
        </DialogHeader>
        {/* JB209-16 (Lucas 11-16 audit, C usability): every box has its name
            above it, not a placeholder that vanishes on typing, and 修复版本
            is no longer labelled 「Firmware 版本」. */}
        <div className="grid gap-4">
          <FieldWrapper label={t("column.status")}>
            <select
              className="native-control"
              value={state}
              onChange={(e) => setState(e.target.value as BugState)}
            >
              {[
                "OPEN",
                "CONFIRMED",
                "IN_PROGRESS",
                "FIXED",
                "VERIFIED",
                "CLOSED",
                "WONT_FIX",
              ].map((x) => (
                <option key={x} value={x}>
                  {t(`bugState.${x}`)}
                </option>
              ))}
            </select>
          </FieldWrapper>
          <FieldWrapper label={t("field.assignee")}>
            <SupportAssigneeSelect
              value={assignee}
              onChange={setAssignee}
              currentName={row.assigned_to_name}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.rootCause")}>
            <Textarea value={root} onChange={(e) => setRoot(e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.fix")}>
            <Textarea value={fix} onChange={(e) => setFix(e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.fixedInVersion")}>
            <Input value={version} onChange={(e) => setVersion(e.target.value)} />
          </FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function APIIntegrationPanel() {
  const t = useTranslations("adminTechnicalSupport");
  const qc = useQueryClient();
  const { can } = useAuth();
  const manage = can("support.manage");
  const mayOpenIntegrations = can("integration.view");
  const rows = usePagedList({
    queryKey: ["support-api-integrations"],
    queryFn: (paging) => getAPIIntegrations({ ...paging }),
  });
  // JB209-8 (Lucas 11-16 audit, C-F4): the live connections are a lookup for
  // the 实际能力 column and the 已连接 picker, and they need
  // `integration.view`, which the Support Agent role does not hold. That one
  // refused lookup used to blank the whole page with 「无法加载技术记录」.
  // It is now asked only of those who may read it, and its failure is a note:
  // the records still show, capability reads as not yet connected and the
  // picker offers only 「尚未绑定」.
  const liveConnections = useQuery({
    queryKey: ["integrations", "support-capability"],
    queryFn: () => readAllPages((paging) => getIntegrations({ ...paging })),
    enabled: mayOpenIntegrations,
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<APIIntegration | null>(null);
  const ready = !rows.isLoading && !rows.isError;
  return (
    <>
      <SectionListHeader
        section="api"
        action={
          ready && manage && (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              {t("action.addIntegration")}
            </Button>
          )
        }
      />
      <TechnicalSetupGuide kind="api" />
      <QueryFailedNote query={liveConnections} what={t("what.integrations")} />
      <Panel
        loading={rows.isLoading}
        error={rows.isError}
      >
      <Table>
        <TableHeader>
          <TableRow>
            {[
              "code",
              "company",
              "apiName",
              "date",
              "handler",
              "testStatus",
              "liveStatus",
              "capability",
              "actions",
            ].map((x) => (
              <TableHead key={x}>{t(`column.${x}`)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(rows.data?.results ?? []).map((row) => (
            <TableRow key={row.id}>
              <TableCell>{row.code}</TableCell>
              <TableCell>{row.company_name}</TableCell>
              <TableCell>{row.api_name}</TableCell>
              <TableCell>{row.integration_date}</TableCell>
              <TableCell>{row.owner_name || "-"}</TableCell>
              <TableCell>{t(`testStatus.${row.test_status}`)}</TableCell>
              <TableCell>{t(`activationStatus.${row.live_status}`)}</TableCell>
              <TableCell>
                <CapabilityStatus
                  state={apiCapability(
                    row,
                    liveConnections.data?.results ?? [],
                  )}
                />
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-2">
                  {manage && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing(row)}
                    >
                      {t("action.process")}
                    </Button>
                  )}
                  {mayOpenIntegrations && (
                    <Button size="sm" variant="outline" asChild>
                      <Link href={`/integrations?company=${row.company}`}>
                        <Cable />
                        {t("action.openConfiguration")}
                      </Link>
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <LoadMoreRow list={rows} />
      {creating && (
        <IntegrationDialog
          connections={liveConnections.data?.results ?? []}
          onClose={() => setCreating(false)}
          onSaved={() =>
            qc.invalidateQueries({ queryKey: ["support-api-integrations"] })
          }
        />
      )}
      {editing && (
        <IntegrationUpdateDialog
          row={editing}
          connections={liveConnections.data?.results ?? []}
          onClose={() => setEditing(null)}
          onSaved={() =>
            qc.invalidateQueries({ queryKey: ["support-api-integrations"] })
          }
        />
      )}
      </Panel>
    </>
  );
}
function IntegrationDialog({
  connections,
  onClose,
  onSaved,
}: {
  connections: IntegrationConfig[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [form, setForm] = useState<IntegrationPayload>({
    company: "",
    api_name: "",
    endpoint: "",
    linked_integration: null,
    integration_date: "",
  });
  const set = (key: keyof IntegrationPayload, value: string | null) =>
    setForm((x) => ({ ...x, [key]: value }));
  const availableConnections = connections.filter(
    (connection) => connection.company === form.company,
  );
  const save = useMutation({
    mutationFn: () => createAPIIntegration(form),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("action.addIntegration")}</DialogTitle>
          <DialogDescription>{t("dialog.api")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FieldWrapper label={t("field.company")} required>
            <CompanySelect
              value={form.company}
              onChange={(x) =>
                setForm((current) => ({
                  ...current,
                  company: x,
                  linked_integration: null,
                }))
              }
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.linkedIntegration")}
            hint={t("field.linkedIntegrationHelp")}
          >
            <Select
              value={form.linked_integration || "unlinked"}
              onValueChange={(value) => {
                const selected = availableConnections.find(
                  (connection) => connection.id === value,
                );
                setForm((current) => ({
                  ...current,
                  linked_integration: value === "unlinked" ? null : value,
                  api_name: selected?.name || current.api_name,
                  endpoint: selected?.base_url || current.endpoint,
                }));
              }}
            >
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unlinked">{t("field.notLinked")}</SelectItem>
                {availableConnections.map((connection) => (
                  <SelectItem key={connection.id} value={connection.id}>
                    {connection.name} / {t(`integrationKind.${connection.kind}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.apiName")} required>
            <Input
              value={form.api_name}
              onChange={(e) => set("api_name", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.endpoint")}
            hint={t("field.endpointHelp")}
          >
            <Input
              type="url"
              placeholder="https://vendor.example/api"
              value={form.endpoint}
              onChange={(e) => set("endpoint", e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.integrationDate")} required>
            <Input
              type="date"
              value={form.integration_date}
              onChange={(e) => set("integration_date", e.target.value)}
            />
          </FieldWrapper>
        </div>
        {save.isError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {t("state.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.company, t("field.company")],
              [form.api_name, t("field.apiName")],
              [form.integration_date, t("field.integrationDate")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function IntegrationUpdateDialog({
  row,
  connections,
  onClose,
  onSaved,
}: {
  row: APIIntegration;
  connections: IntegrationConfig[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [test, setTest] = useState(row.test_status);
  const [live, setLive] = useState(row.live_status);
  const [result, setResult] = useState(row.test_result);
  const [linkedIntegration, setLinkedIntegration] = useState(
    row.linked_integration ?? "unlinked",
  );
  const save = useMutation({
    mutationFn: () =>
      updateAPIIntegration(row.id, {
        test_status: test,
        live_status: live,
        test_result: result,
        linked_integration:
          linkedIntegration === "unlinked" ? null : linkedIntegration,
      }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row.code}</DialogTitle>
          <DialogDescription>
            {row.company_name} / {row.api_name}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FieldWrapper
            label={t("field.linkedIntegration")}
            hint={t("field.linkedIntegrationHelp")}
          >
            <Select value={linkedIntegration} onValueChange={setLinkedIntegration}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unlinked">{t("field.notLinked")}</SelectItem>
                {connections
                  .filter((connection) => connection.company === row.company)
                  .map((connection) => (
                    <SelectItem key={connection.id} value={connection.id}>
                      {connection.name} / {t(`integrationKind.${connection.kind}`)}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.testStatus")}>
            <Select value={test} onValueChange={(value) => setTest(value as typeof test)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["PENDING", "PASSED", "FAILED"].map((x) => (
                  <SelectItem key={x} value={x}>{t(`testStatus.${x}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.liveStatus")} hint={t("field.liveStatusHelp")}>
            <Select value={live} onValueChange={(value) => setLive(value as typeof live)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["INACTIVE", "ACTIVE", "SUSPENDED"].map((x) => (
                  <SelectItem key={x} value={x}>{t(`activationStatus.${x}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.testResult")}>
            <Textarea value={result} onChange={(e) => setResult(e.target.value)} />
          </FieldWrapper>
        </div>
        {save.isError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {t("state.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DevicePanel({ installations }: { installations: boolean }) {
  const t = useTranslations("adminTechnicalSupport");
  const system = useTranslations("adminSystemSettings");
  const df = useDateFormat();
  const qc = useQueryClient();
  const { can } = useAuth();
  const manage = can("support.manage");
  const mayOpenIntegrations = can("integration.view");
  const rows = usePagedList({
    queryKey: ["device-maintenance", installations],
    queryFn: (paging) =>
      getMaintenance({
        ...paging,
        ...(installations ? { installation: true } : {}),
      }),
  });
  // JB209-8 (Lucas 11-16 audit, C-F4): the registered devices are a lookup
  // for telemetry, 实际能力 and the 已连接 picker, and need
  // `integration.view`. Asked only of those who may read them; when refused
  // the records still show (as 「需要硬件」) and the picker offers 「尚未绑定」.
  const registeredDevices = useQuery({
    queryKey: ["integration-devices", "support-capability"],
    queryFn: () => readAllPages((paging) => getIntegrationDevices({ ...paging })),
    enabled: mayOpenIntegrations,
  });
  const [creating, setCreating] = useState(false);
  const [completing, setCompleting] = useState<DeviceMaintenance | null>(null);
  const [remote, setRemote] = useState<DeviceMaintenance | null>(null);
  const refresh = () =>
    qc.invalidateQueries({ queryKey: ["device-maintenance"] });

  const ready = !rows.isLoading && !rows.isError;
  return (
    <>
      <SectionListHeader
        section={installations ? "installations" : "maintenance"}
        action={
          ready && manage && (
            <Button onClick={() => setCreating(true)}>
              <Plus />
              {t(
                installations
                  ? "action.addInstallation"
                  : "action.addMaintenance",
              )}
            </Button>
          )
        }
      />
      <TechnicalSetupGuide kind={installations ? "installations" : "maintenance"} />
      <QueryFailedNote query={registeredDevices} what={t("what.devices")} />
      <Panel
        loading={rows.isLoading}
        error={rows.isError}
      >
      <Table className="min-w-470">
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-32">{t("column.code")}</TableHead>
            <TableHead className="min-w-32">{t("column.company")}</TableHead>
            <TableHead className="min-w-32">{t("column.device")}</TableHead>
            <TableHead className="min-w-32">{t("column.location")}</TableHead>
            <TableHead>{t("column.installDate")}</TableHead>
            <TableHead>{t("column.firmware")}</TableHead>
            <TableHead>{t("column.testStatus")}</TableHead>
            <TableHead>{t("column.liveStatus")}</TableHead>
            <TableHead>{t("column.online")}</TableHead>
            <TableHead>{t("column.lastOnline")}</TableHead>
            <TableHead>{t("column.sim")}</TableHead>
            <TableHead className="text-right tabular">
              {t("column.signal")}
            </TableHead>
            <TableHead>{t("column.mode")}</TableHead>
            <TableHead className="min-w-72">{t("column.capability")}</TableHead>
            <TableHead className="min-w-64">{t("column.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(rows.data?.results ?? [])
            .filter((x) => installations || x.type !== "INSTALLATION")
            .map((row) => {
              const telemetry = deviceTelemetry(
                row,
                registeredDevices.data?.results ?? [],
              );
              return (
              <TableRow key={row.id}>
                <TableCell className="font-mono">{row.code}</TableCell>
                <TableCell>{row.company_name}</TableCell>
                <TableCell className="min-w-32">
                  {row.device_type}
                  <p className="text-xs text-muted-foreground">
                    {row.device_id}
                  </p>
                </TableCell>
                <TableCell>{row.installation_location || "-"}</TableCell>
                <TableCell>
                  {df.date(row.installed_on || row.scheduled_date)}
                </TableCell>
                <TableCell>{telemetry.firmware || "-"}</TableCell>
                <TableCell>{t(`testStatus.${row.test_status}`)}</TableCell>
                <TableCell>
                  {t(`activationStatus.${row.activation_status}`)}
                </TableCell>
                <TableCell>
                  <StatusBadge
                    label={t(
                      telemetry.online ? "status.online" : "status.offline",
                    )}
                    tone={telemetry.online ? "positive" : "neutral"}
                  />
                </TableCell>
                <TableCell>{df.dateTime(telemetry.lastOnlineAt) || "-"}</TableCell>
                <TableCell>{telemetry.simStatus || "-"}</TableCell>
                <TableCell className="text-right tabular">
                  {telemetry.signal ?? "-"}
                </TableCell>
                <TableCell>
                  <StatusBadge
                    label={system(`mode.${row.operation_mode}`)}
                    tone={
                      row.operation_mode === "LIVE" ? "positive" : "warning"
                    }
                  />
                </TableCell>
                <TableCell className="min-w-72 max-w-80 whitespace-normal">
                  <CapabilityStatus
                    state={deviceCapability(
                      row,
                      registeredDevices.data?.results ?? [],
                    )}
                  />
                </TableCell>
                <TableCell className="min-w-64">
                  <div className="flex flex-wrap gap-2">
                    {manage && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCompleting(row)}
                      >
                        {t("action.complete")}
                      </Button>
                    )}
                    {mayOpenIntegrations && (
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`/integrations?company=${row.company}`}>
                          <Cable />
                          {t("action.openConfiguration")}
                        </Link>
                      </Button>
                    )}
                    {!installations && can("support.remote_operate") && (
                      // JB209-16 (Lucas 11-16 audit, C usability): a LIVE
                      // record is refused by the server every time (no
                      // hardware connector yet) and the refusal read 「请检查
                      // 标红的字段」 with nothing red. The button now says why
                      // before anyone fills the form.
                      <Button
                        size="sm"
                        variant="outline"
                        disabledReason={
                          row.operation_mode === "LIVE" ? t("mode.live") : undefined
                        }
                        disabled={row.operation_mode === "LIVE"}
                        onClick={() => setRemote(row)}
                      >
                        <RadioTower />
                        {t("action.remote")}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
              );
            })}
        </TableBody>
      </Table>
      <LoadMoreRow list={rows} />
      {creating && (
        <DeviceDialog
          installations={installations}
          devices={registeredDevices.data?.results ?? []}
          onClose={() => setCreating(false)}
          onSaved={refresh}
        />
      )}
      {completing && (
        <MaintenanceCompleteDialog
          row={completing}
          onClose={() => setCompleting(null)}
          onSaved={refresh}
        />
      )}
      {remote && (
        <RemoteOperationDialog
          row={remote}
          onClose={() => setRemote(null)}
          onSaved={refresh}
        />
      )}
      </Panel>
      {/* 15.2.8 keeps the maintenance record permanently, so it has to be
          readable. Every remote operation writes a session; nothing read them
          back until now. */}
      {!installations && <RemoteSessionHistory />}
    </>
  );
}

function RemoteSessionHistory() {
  const t = useTranslations("support");
  const ts = useTranslations("adminTechnicalSupport");
  const df = useDateFormat();
  // JB209-14 (X-2): the permanent record (15.2.8) no longer stops at the
  // newest 100 - older sessions are one 「加载更多」 away.
  const sessions = usePagedList({
    queryKey: ["remote-sessions"],
    queryFn: (paging) => getRemoteSessions({
        ...paging,
        sort_by: "started_at",
        sort_order: "desc",
      }),
  });
  const rows = sessions.data?.results ?? [];
  return (
    <section className="surface-panel overflow-hidden rounded-xl">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 sm:px-6">
        <p className="panel-title">{t("remoteHistory.title")}</p>
        <p className="text-xs text-muted-foreground">{t("remoteHistory.help")}</p>
      </div>
      {sessions.isLoading ? (
        <p className="p-4 text-sm text-muted-foreground sm:p-6">
          {t("remoteHistory.loading")}
        </p>
      ) : sessions.isError ? (
        <div className="m-4 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/25 bg-destructive/5 p-3 sm:m-6">
          <p className="text-sm text-destructive">{t("remoteHistory.loadError")}</p>
          <Button
            variant="outline"
            onClick={() => void sessions.refetch()}
          >
            {t("action.retry")}
          </Button>
        </div>
      ) : !rows.length ? (
        <EmptyState
          icon={History}
          title={t("remoteHistory.empty")}
          className="m-4 sm:m-6"
        />
      ) : (
        <div className="min-w-0">
          <Table>
            <TableHeader>
              <TableRow>
                {["when", "company", "operation", "operator", "reason", "result"].map((key) => (
                  <TableHead key={key}>{t(`remoteHistory.column.${key}`)}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="whitespace-nowrap tabular">
                    {df.dateTime(row.started_at)}
                  </TableCell>
                  <TableCell>{row.company_name}</TableCell>
                  {/* JB209-16 (Lucas 11-16 audit, C usability): 远端测试, not TEST. */}
                  <TableCell>
                    {ts.has(`remoteOperation.${row.session_type}`)
                      ? ts(`remoteOperation.${row.session_type}`)
                      : row.session_type}
                  </TableCell>
                  <TableCell>{row.operator_name || "-"}</TableCell>
                  <TableCell className="max-w-64 truncate">{row.description}</TableCell>
                  <TableCell>
                    <StatusBadge
                      label={
                        row.result === "SIMULATED_SUCCESS"
                          ? t("remoteHistory.simulated")
                          : row.result
                      }
                      tone={row.result === "SIMULATED_SUCCESS" ? "warning" : "positive"}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <LoadMoreRow list={sessions} />
        </div>
      )}
    </section>
  );
}
function DeviceDialog({
  installations,
  devices,
  onClose,
  onSaved,
}: {
  installations: boolean;
  devices: IntegrationDevice[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [form, setForm] = useState<DevicePayload>({
    company: "",
    type: installations ? "INSTALLATION" : "INSPECTION",
    device_type: installations ? "WEIGHBRIDGE" : "AI_CCTV",
    device_id: "",
    linked_device: null,
    installed_on: "",
    installation_location: "",
    firmware_version: "",
    sim_status: "",
    signal_strength: null,
    operation_mode: "SIMULATED",
    scheduled_date: "",
    description: "",
  });
  const set = (key: keyof DevicePayload, value: unknown) =>
    setForm((x) => ({ ...x, [key]: value }));
  const availableDevices = devices.filter(
    (device) => device.company === form.company,
  );
  const save = useMutation({
    mutationFn: () => createMaintenance(form),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {t(
              installations
                ? "action.addInstallation"
                : "action.addMaintenance",
            )}
          </DialogTitle>
          <DialogDescription>{t("dialog.device")}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FieldWrapper label={t("field.company")} required>
            <CompanySelect
              value={form.company}
              onChange={(x) =>
                setForm((current) => ({
                  ...current,
                  company: x,
                  linked_device: null,
                }))
              }
            />
          </FieldWrapper>
          <FieldWrapper
            label={t("field.linkedDevice")}
            hint={t("field.linkedDeviceHelp")}
          >
            <Select
              value={form.linked_device || "unlinked"}
              onValueChange={(value) => {
                const selected = availableDevices.find(
                  (device) => device.id === value,
                );
                setForm((current) => ({
                  ...current,
                  linked_device: value === "unlinked" ? null : value,
                  device_id:
                    selected?.gateway_device_id ||
                    selected?.device_id ||
                    current.device_id,
                  device_type: selected?.device_type || current.device_type,
                  firmware_version:
                    selected?.firmware_version || current.firmware_version,
                  operation_mode: selected ? "LIVE" : current.operation_mode,
                }));
              }}
            >
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unlinked">{t("field.notLinked")}</SelectItem>
                {availableDevices.map((device) => (
                  <SelectItem key={device.id} value={device.id}>
                    {device.device_id} / {device.device_type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          {!installations && (
            <FieldWrapper label={t("field.maintenanceType")} required>
              <Select value={form.type} onValueChange={(value) => set("type", value)}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["INSPECTION", "REPAIR", "CALIBRATION", "UPGRADE", "REPLACEMENT"].map((x) => (
                    <SelectItem key={x} value={x}>{t(`maintenanceType.${x}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldWrapper>
          )}
          <FieldWrapper label={t("field.deviceType")} required>
            <Select value={form.device_type} onValueChange={(value) => set("device_type", value)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["WEIGHBRIDGE", "GATEWAY", "AI_CCTV", "ANPR", "CWE", "OTHER"].map((x) => (
                  <SelectItem key={x} value={x}>{t(`deviceType.${x}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.deviceId")} required>
            <Input value={form.device_id} onChange={(e) => set("device_id", e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.scheduledDate")} required>
            <Input
              type="date"
              value={form.scheduled_date}
              onChange={(e) => {
                set("scheduled_date", e.target.value);
                if (installations) set("installed_on", e.target.value);
              }}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.location")}>
            <Input value={form.installation_location} onChange={(e) => set("installation_location", e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.firmware")}>
            <Input value={form.firmware_version} onChange={(e) => set("firmware_version", e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.sim")}>
            <Input value={form.sim_status} onChange={(e) => set("sim_status", e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.signal")}>
            <Input
              type="number"
              min="-120"
              max="0"
              value={form.signal_strength ?? ""}
              onChange={(e) => set("signal_strength", e.target.value ? Number(e.target.value) : null)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.operationMode")} hint={t("field.operationModeHelp")}>
            <Select
              value={form.operation_mode ?? "SIMULATED"}
              onValueChange={(value) => set("operation_mode", value)}
            >
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="SIMULATED">{t("operationMode.SIMULATED")}</SelectItem>
                <SelectItem value="LIVE">{t("operationMode.LIVE")}</SelectItem>
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.description")} required className="sm:col-span-2">
            <Textarea value={form.description} onChange={(e) => set("description", e.target.value)} />
          </FieldWrapper>
        </div>
        {save.isError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {t("state.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[
              [form.company, t("field.company")],
              [form.device_type, t("field.deviceType")],
              [form.device_id, t("field.deviceId")],
              [form.scheduled_date, t("field.scheduledDate")],
              [form.description, t("field.description")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Save />
            {t("action.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function MaintenanceCompleteDialog({
  row,
  onClose,
  onSaved,
}: {
  row: DeviceMaintenance;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [work, setWork] = useState("");
  const [result, setResult] = useState("");
  const [laborHours, setLaborHours] = useState(row.labor_hours ?? "");
  const [test, setTest] = useState(row.test_status);
  const [active, setActive] = useState(row.activation_status);
  const save = useMutation({
    mutationFn: () =>
      completeMaintenance(row.id, {
        work_performed: work,
        labor_hours: laborHours || null,
        result_notes: result,
        test_status: test,
        activation_status: active,
      }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("action.complete")}</DialogTitle>
          <DialogDescription>
            {row.code} / {row.device_id}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FieldWrapper label={t("field.work")} required>
            <Textarea value={work} onChange={(e) => setWork(e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.laborHours")}>
            <Input
              type="number"
              min="0"
              step="0.25"
              value={laborHours}
              onChange={(e) => setLaborHours(e.target.value)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("field.result")}>
            <Textarea value={result} onChange={(e) => setResult(e.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("field.testStatus")}>
            <Select value={test} onValueChange={(value) => setTest(value as typeof test)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["PENDING", "PASSED", "FAILED"].map((x) => (
                  <SelectItem key={x} value={x}>{t(`testStatus.${x}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("field.liveStatus")} hint={t("field.liveStatusHelp")}>
            <Select value={active} onValueChange={(value) => setActive(value as typeof active)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["INACTIVE", "ACTIVE", "SUSPENDED"].map((x) => (
                  <SelectItem key={x} value={x}>{t(`activationStatus.${x}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
        </div>
        {save.isError && (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            {t("state.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            requires={[[work, t("field.work")]]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            <Check />
            {t("action.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoteOperationDialog({
  row,
  onClose,
  onSaved,
}: {
  row: DeviceMaintenance;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("adminTechnicalSupport");
  const [operation, setOperation] = useState<RemoteOperation>("TEST");
  const [reason, setReason] = useState("");
  const [configuration, setConfiguration] = useState("{}");
  const [firmware, setFirmware] = useState("");
  const [jsonError, setJsonError] = useState(false);
  const save = useMutation({
    mutationFn: () => {
      const parsed = operation === "CONFIGURE" ? JSON.parse(configuration) : {};
      return remoteOperate(
        row.id,
        operation,
        row.operation_mode,
        reason.trim(),
        parsed,
        firmware.trim(),
      );
    },
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const errorMessage = save.error instanceof Error ? save.error.message : "";

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("action.remote")}</DialogTitle>
          <DialogDescription>
            {row.code} / {row.device_id}
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm leading-6">
          {t(
            row.operation_mode === "LIVE"
              ? "mode.live"
              : "mode.simulatedOnly",
          )}
        </div>
        <div className="grid gap-4">
          <FieldWrapper label={t("action.remote")} required>
            <Select
              value={operation}
              onValueChange={(value) => setOperation(value as RemoteOperation)}
            >
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["TEST", "CONFIGURE", "RESTART", "FIRMWARE_UPGRADE"] as const).map((item) => (
                  <SelectItem key={item} value={item}>
                    {t(`remoteOperation.${item}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          {operation === "CONFIGURE" && (
            <FieldWrapper
              label={t("field.advancedConfig")}
              hint={t("field.advancedConfigHelp")}
            >
              <Textarea
                className="min-h-28 font-mono md:text-xs"
                value={configuration}
                onChange={(event) => {
                  setConfiguration(event.target.value);
                  setJsonError(false);
                }}
              />
              {jsonError && (
                <p role="alert" className="mt-2 text-xs text-destructive">
                  {t("field.invalidJson")}
                </p>
              )}
            </FieldWrapper>
          )}
          {operation === "FIRMWARE_UPGRADE" && (
            <FieldWrapper label={t("field.firmware")} required>
              <Input
                value={firmware}
                onChange={(event) => setFirmware(event.target.value)}
              />
            </FieldWrapper>
          )}
          <FieldWrapper label={t("field.reason")} required>
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </FieldWrapper>
        </div>
        {save.isError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {errorMessage || t("state.saveError")}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t("action.cancel")}</Button>
          <Button
            requires={[
              [reason, t("field.reason")],
              [
                operation !== "FIRMWARE_UPGRADE" || firmware,
                t("field.firmware"),
              ],
            ]}
            disabled={save.isPending}
            onClick={() => {
              try {
                if (operation === "CONFIGURE") JSON.parse(configuration);
                save.mutate();
              } catch {
                setJsonError(true);
              }
            }}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <RadioTower />}
            {t(row.operation_mode === "LIVE" ? "action.confirm" : "action.simulate")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReportPanel() {
  const t = useTranslations("adminTechnicalSupport");
  const summary = useQuery({
    queryKey: ["technical-support-summary"],
    queryFn: getTechnicalSupportSummary,
  });
  const reports = [
    [
      "tickets",
      [
        "code",
        "type",
        "state",
        "priority",
        "company_name",
        "title",
        "assigned_to_name",
        "created_at",
      ],
    ],
    [
      "bugs",
      [
        "bug_code",
        "severity",
        "state",
        "module",
        "title",
        "description",
        "assigned_to_name",
        "created_at",
      ],
    ],
    [
      "api",
      [
        "code",
        "company_name",
        "api_name",
        "integration_date",
        "test_status",
        "live_status",
        "owner_name",
        "test_result",
      ],
    ],
    [
      "installations",
      [
        "code",
        "company_name",
        "device_type",
        "device_id",
        "installed_on",
        "installed_by_name",
        "installation_location",
        "test_status",
        "activation_status",
      ],
    ],
    [
      "maintenance",
      [
        "code",
        "company_name",
        "device_type",
        "device_id",
        "scheduled_date",
        "completed_date",
        "technician_name",
        "firmware_version",
        "is_online",
        "last_online_at",
        "sim_status",
        "signal_strength",
      ],
    ],
  ] as const;
  // JB209-16 (Lucas 11-16 audit, C usability): the files printed PENDING,
  // HIGH, WEIGHBRIDGE and True/False; each code column now carries the words
  // the screen already shows.
  const words = (key: string) => t.raw(key) as Record<string, string>;
  const values: Record<string, Record<string, Record<string, string>>> = {
    tickets: { type: words("ticketType"), state: words("ticketState"), priority: words("priority") },
    bugs: { severity: words("severity"), state: words("bugState") },
    api: { test_status: words("testStatus"), live_status: words("activationStatus") },
    installations: { device_type: words("deviceType"), test_status: words("testStatus"), activation_status: words("activationStatus") },
    maintenance: { device_type: words("deviceType"), is_online: { true: t("status.online"), false: t("status.offline") } },
  };
  const exporting = useMutation({
    mutationFn: ({
      dataset,
      format,
      fields,
    }: {
      dataset: string;
      format: "pdf" | "xlsx";
      fields: readonly string[];
    }) =>
      exportTechnicalSupportReport(
        dataset,
        format,
        t(`report.${dataset}`),
        fields.map((key) => ({
          key,
          label: t(`exportColumn.${key}`),
          ...(values[dataset]?.[key] ? { values: values[dataset][key] } : {}),
        })),
      ),
  });
  const common = useTranslations("common");
  const none = common("emptyValue");
  const d = summary.data;
  return (
    <div className="surface-panel overflow-hidden rounded-xl">
      <QueryFailedNote
        query={summary}
        what={t("what.summary")}
        className="border-b px-4 py-2 sm:px-6"
      />
      <div className="grid grid-cols-1 gap-px border-b bg-border sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["tickets", d ? d.tickets : none],
          ["bugs", d ? d.bugs : none],
          ["installations", d ? d.installations : none],
          ["completion", d ? `${d.completion_rate}%` : none],
        ].map(([key, value]) => (
          <div key={key} className="bg-card px-4 py-4 sm:px-6">
            <p className="text-xs font-medium text-muted-foreground">
              {t(`metric.${key}`)}
            </p>
            <p className="tabular mt-1 text-xl font-semibold">{value}</p>
          </div>
        ))}
      </div>
      <div className="divide-y">
        {reports.map(([dataset, fields]) => (
          <div
            key={dataset}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6"
          >
            <div className="min-w-0">
              <p className="font-medium">{t(`report.${dataset}`)}</p>
              <p className="text-xs text-muted-foreground">
                {t(`report.${dataset}Subtitle`)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {/* 预览 · 打印 · 导出 · 发送 (PDF 统一操作规则). */}
              <ExportButton
                onExport={(format) => exporting.mutateAsync({ dataset, format, fields })}
                title={t(`report.${dataset}`)}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

"use client";

/**
 * 设备详情的司机 (JB355, 客户 12-07 事项 8).
 *
 * 「目前设备登记、设备检验、司机登记、设备绑定及发送司机链接，需要反复切换多个页面。
 * 实际测试完成司机绑定及保存后，设备清单及设备详情仍然无法查看已绑定的司机姓名及资料。」
 * 「以上操作必须能够在同一个页面完成，允许使用弹窗，无须退出页面或切换其他模块，保存后
 * 自动更新相关资料。」
 *
 * Everything about a machine's drivers sits on its record (设备详情) and opens
 * in pop-up windows: who is bound, who runs it now and since when, today's
 * 开工 / 收工 state; 绑定 / 更换 / 解除绑定 / 停用; 司机登记 and his papers;
 * 管理模式; the 预备司机 list; his own link (copy, WhatsApp); the machine's own
 * QR code; its recent hours. Every save reads the machine again, and the
 * register list with it. Every rule is the server's (`site_operations/drivers.py`).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  Copy,
  IdCard,
  Link2,
  ListChecks,
  Loader2,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Repeat,
  Square,
  Unlink,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { EquipmentQrDialog } from "@/components/contractor-ops/equipment-qr";
import { OperatorExpiryTag, OperatorProfileWindow } from "@/components/equipment-hours/operator-profile-window";
import { OtherIdentitiesNote } from "@/components/field-staff/other-identities-note";
import { numberHolder, StopDriverLinkButton } from "@/components/field-staff/number-held-note";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldWrapper, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { ShellPanel } from "@/components/shared/record-detail-shell";
import { SupplierPicker } from "@/components/shared/supplier-picker";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiError } from "@/interfaces/api";
import type { DriverMode, MachineBoundDriver, SiteEquipment } from "@/interfaces/contractor-ops";
import { useDateFormat } from "@/lib/dates";
import { workerWhatsappUrl } from "@/lib/site-workers";
import { cn } from "@/lib/utils";
import { reissueDriverLink } from "@/services/driver-clock.service";
import {
  bindDriver,
  changeDriver,
  disableDriver,
  enableDriver,
  listProjectDrivers,
  logDriverLinkSent,
  registerDriver,
  setDriverMode,
  unbindDriver,
  updateDriver,
  type ProjectDriver,
} from "@/services/equipment-drivers.service";
import { getEquipmentHoursDays, getEquipmentToday } from "@/services/equipment-hours.service";

/** The machine's 设备编号 as the phone and the sticker show it. */
function machineNo(machine: Pick<SiteEquipment, "site_no" | "code">): string {
  return machine.site_no || machine.code;
}

/** The driver list's query key (one per project, shared by every pop-up). */
export const driversKey = (project: string) => ["equipment-drivers", project] as const;

/** A link shown once, to copy or send (J26: never kept on the server). */
interface ShownLink {
  driver: string;
  name: string;
  phone: string;
  url: string;
  /** The project's name, for the WhatsApp message. */
  project?: string;
}

type Open =
  | { kind: "bind" }
  | { kind: "change"; driver: MachineBoundDriver }
  | { kind: "register"; standby?: boolean }
  | { kind: "edit"; driver: ProjectDriver }
  | { kind: "list" }
  | { kind: "standby" }
  | { kind: "links" }
  | { kind: "qr" }
  | { kind: "hours" }
  | { kind: "mode"; driver: ProjectDriver }
  | null;

function failure(reason: unknown, fallback: string): string {
  return reason instanceof ApiError ? reason.message : fallback;
}

/**
 * The 司机 panel on a machine's record: its bound drivers (at once after
 * binding - 「无须等待开工打卡」), who runs it now, today's state, and every
 * driver action as a pop-up. ``onChanged`` reads the machine again (and the
 * register list) after each save.
 */
export function MachineDriversPanel({ machine, onChanged }: { machine: SiteEquipment; onChanged: () => void }) {
  const t = useTranslations("jb355");
  const tOps = useTranslations("contractorOps");
  const tLink = useTranslations("driverClock");
  const tPapers = useTranslations("equipmentHours.papers");
  const df = useDateFormat();
  const { can } = useAuth();
  const manage = can("equipment.manage");
  const qc = useQueryClient();
  const [open, setOpen] = useState<Open>(null);
  const [papersOf, setPapersOf] = useState<string | null>(null);
  const [shown, setShown] = useState<ShownLink | null>(null);
  const [asking, setAsking] = useState<{
    driver: MachineBoundDriver;
    what: "unbind" | "stop";
    /** The server's sentence when he is running a machine: asked once more. */
    running?: { name: string; time: string; message: string };
  } | null>(null);
  const [error, setError] = useState("");
  // 今日 (J27): the same read the register's 「今日」 column makes.
  // query-failure: one line of the panel; the drivers above it still show
  const today = useQuery({
    queryKey: ["equipment-hours", "today", machine.project],
    queryFn: () => getEquipmentToday(machine.project),
  });
  const todayRow = today.data?.rows.find((row) => row.equipment === machine.id);
  const bound = machine.bound_drivers ?? [];
  const now = machine.operating_now ?? null;
  const clockable = machine.clockable !== false;

  const saved = () => {
    void qc.invalidateQueries({ queryKey: ["equipment-drivers"] });
    void qc.invalidateQueries({ queryKey: ["equipment-hours", "today"] });
    void qc.invalidateQueries({ queryKey: ["driver-clock-links"] });
    void qc.invalidateQueries({ queryKey: ["driver-bindings"] });
    onChanged();
  };

  const act = useMutation({
    mutationFn: async ({ confirm }: { confirm: boolean }) => {
      if (!asking) return;
      if (asking.what === "unbind") {
        await unbindDriver({ equipment: machine.id, driver: asking.driver.id, confirm_running: confirm });
      } else {
        await disableDriver({ driver: asking.driver.id, confirm_running: confirm });
      }
    },
    onSuccess: () => {
      setAsking(null);
      setError("");
      saved();
    },
    onError: (reason) => {
      if (
        asking &&
        reason instanceof ApiError &&
        (reason.code === "equipment_binding_driver_running" || reason.code === "driver_disable_running")
      ) {
        const values = (reason.values ?? {}) as Record<string, string>;
        setAsking({
          ...asking,
          running: {
            name: values.name ?? asking.driver.name,
            time: values.time ?? values.since ?? "",
            message: reason.message,
          },
        });
        setError("");
        return;
      }
      setError(failure(reason, tLink("office.failed")));
    },
  });

  const showLink = (link: ShownLink | null) => {
    if (link) setShown({ ...link, project: machine.project_name });
  };

  return (
    <ShellPanel title={t("panel.title")} data-slot="machine-drivers">
      <div className="space-y-4 text-sm">
        {!clockable ? (
          <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">{t("panel.notClockable")}</p>
        ) : null}

        {/* 当前绑定司机 - shown the moment the binding is saved. */}
        <section className="space-y-2" data-slot="machine-bound-drivers">
          <p className="text-xs font-semibold text-muted-foreground">{t("panel.bound")}</p>
          {bound.length === 0 ? (
            <p className="text-muted-foreground">{t("panel.boundNone")}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {bound.map((driver) => (
                <li key={driver.binding} className="space-y-1.5 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="font-semibold text-primary underline-offset-2 hover:underline"
                      title={tPapers("papersLink")}
                      onClick={() => setPapersOf(driver.id)}
                    >
                      {driver.name}
                    </button>
                    <StatusBadge label={t(`mode.${driver.mode}`)} tone="info" />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {[
                      driver.cidb_no ? `CIDB ${driver.cidb_no}` : "",
                      driver.company_name,
                      t("panel.boundAt", { time: df.dateTime(driver.bound_at) }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {asking?.driver.binding === driver.binding ? (
                    <div className="space-y-2" data-slot="machine-driver-ask">
                      <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs">
                        {asking.running
                          ? asking.what === "unbind"
                            ? t("bind.runningAsk", { name: asking.running.name, time: asking.running.time })
                            : asking.running.message
                          : asking.what === "unbind"
                            ? t("bind.unbindAsk", { name: driver.name })
                            : t("list.stopAsk", { name: driver.name })}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline-destructive"
                          disabled={act.isPending}
                          disabledReason={tLink("office.working")}
                          onClick={() => act.mutate({ confirm: Boolean(asking.running) })}
                        >
                          {act.isPending ? <Loader2 className="animate-spin" /> : asking.what === "unbind" ? <Unlink /> : <Square />}
                          {asking.running
                            ? asking.what === "unbind"
                              ? t("bind.runningConfirm")
                              : t("list.stopConfirm")
                            : asking.what === "unbind"
                              ? t("bind.unbindConfirm")
                              : t("list.stopConfirm")}
                        </Button>
                        <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => setAsking(null)}>
                          {tLink("office.cancel")}
                        </Button>
                      </div>
                    </div>
                  ) : manage && clockable ? (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "change", driver })}>
                        <Repeat />
                        {t("panel.change")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setAsking({ driver, what: "unbind" })}>
                        <Unlink />
                        {t("panel.unbind")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setAsking({ driver, what: "stop" })}>
                        <Square />
                        {t("panel.stop")}
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 实际操作司机 and 开工 / 收工 状态. */}
        <section className="space-y-1" data-slot="machine-operating-now">
          <p className="text-xs font-semibold text-muted-foreground">{t("panel.operating")}</p>
          {now ? (
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {t("panel.operatingLine", { name: now.name, time: df.dateTime(now.since) })}
              {now.is_standby ? <StatusBadge label={t("mode.standby")} tone="warning" /> : null}
              {!now.is_standby && !now.regular && now.mode === "SCAN" ? (
                <StatusBadge label={t("mode.SCAN")} tone="info" />
              ) : null}
            </p>
          ) : (
            <p className="text-muted-foreground">{t("panel.operatingNone")}</p>
          )}
          {todayRow ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              {t("panel.today")}
              <StatusBadge
                label={tOps(`equipmentToday.status.${todayRow.status}`)}
                tone={todayRow.status === "WORKING" ? "positive" : todayRow.status === "FINISHED" ? "info" : "neutral"}
              />
            </p>
          ) : null}
          <QueryFailedNote query={today} what={tOps("equipmentToday.column")} />
        </section>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <div className="flex flex-wrap gap-2" data-slot="machine-driver-actions">
          {manage && clockable ? (
            <>
              <Button size="sm" onClick={() => setOpen({ kind: "bind" })}>
                <Link2 />
                {t("panel.bind")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "register" })}>
                <UserPlus />
                {t("panel.register")}
              </Button>
            </>
          ) : null}
          {manage ? (
            <>
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "list" })}>
                <Users />
                {t("panel.drivers")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "standby" })}>
                <ListChecks />
                {t("panel.standby")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "links" })}>
                <MessageCircle />
                {t("panel.link")}
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "qr" })}>
            <QrCode />
            {t("panel.qr")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setOpen({ kind: "hours" })}>
            <Clock />
            {t("panel.hours")}
          </Button>
        </div>
        {!manage ? <p className="text-xs text-muted-foreground">{t("panel.viewOnly")}</p> : null}
      </div>

      {open?.kind === "bind" || open?.kind === "change" ? (
        <BindDriverDialog
          machine={machine}
          replacing={open.kind === "change" ? open.driver : null}
          onClose={() => setOpen(null)}
          onRegister={() => setOpen({ kind: "register" })}
          onDone={() => {
            setOpen(null);
            saved();
          }}
        />
      ) : null}
      {open?.kind === "register" || open?.kind === "edit" ? (
        <DriverFormDialog
          project={machine.project}
          machine={open.kind === "register" ? machine : null}
          standby={open.kind === "register" ? Boolean(open.standby) : false}
          editing={open.kind === "edit" ? open.driver : null}
          onClose={() => setOpen(null)}
          onDone={(link) => {
            setOpen(null);
            saved();
            showLink(link);
          }}
        />
      ) : null}
      {open?.kind === "list" ? (
        <DriverListDialog
          project={machine.project}
          onClose={() => setOpen(null)}
          onChanged={saved}
          onShown={showLink}
          onPapers={setPapersOf}
          onEdit={(driver) => setOpen({ kind: "edit", driver })}
          onMode={(driver) => setOpen({ kind: "mode", driver })}
          onRegister={() => setOpen({ kind: "register" })}
        />
      ) : null}
      {open?.kind === "mode" ? (
        <DriverModeDialog
          driver={open.driver}
          onClose={() => setOpen({ kind: "list" })}
          onDone={() => {
            setOpen({ kind: "list" });
            saved();
          }}
        />
      ) : null}
      {open?.kind === "standby" ? (
        <StandbyListDialog
          project={machine.project}
          onClose={() => setOpen(null)}
          onChanged={saved}
          onRegister={() => setOpen({ kind: "register", standby: true })}
        />
      ) : null}
      {open?.kind === "links" ? (
        <DriverLinksDialog project={machine.project} onClose={() => setOpen(null)} onShown={showLink} />
      ) : null}
      {open?.kind === "qr" ? (
        <EquipmentQrDialog
          machine={machine}
          onClose={() => setOpen(null)}
          note={
            <span className="space-y-1">
              <span className="block">{t("qr.fixedNote")}</span>
              <span className="block">{t("qr.scanNote")}</span>
            </span>
          }
        />
      ) : null}
      {open?.kind === "hours" ? <MachineHoursDialog machine={machine} onClose={() => setOpen(null)} /> : null}
      {papersOf ? <OperatorProfileWindow profile={papersOf} onClose={() => setPapersOf(null)} /> : null}
      {shown ? <LinkShownDialog shown={shown} onClose={() => setShown(null)} /> : null}
    </ShellPanel>
  );
}

/** 「12 号 · 挖土机」 lines of a driver's machines. */
function machinesLine(driver: ProjectDriver, tRoot: ReturnType<typeof useTranslations>): string {
  return driver.machines
    .map((row) => tRoot("equipmentHours.phone.machineLine", { number: row.number, name: row.name }))
    .join(tRoot("equipmentHours.phone.boundJoin"));
}

/** A driver's mode as badges: 固定绑定 / 扫码操作, and 预备司机. */
function ModeBadges({ driver }: { driver: Pick<ProjectDriver, "mode" | "is_standby" | "is_active" | "kind"> }) {
  const t = useTranslations("jb355");
  return (
    <>
      {driver.is_standby ? (
        <StatusBadge label={t("mode.standby")} tone="warning" />
      ) : (
        <StatusBadge label={t(`mode.${driver.mode}`)} tone="info" />
      )}
      {!driver.is_active ? <StatusBadge label={t("list.stopped")} tone="neutral" /> : null}
      {driver.kind === "account" ? <StatusBadge label={t("list.account")} tone="neutral" /> : null}
    </>
  );
}

/**
 * 司机绑定 / 更换司机: a fixed-mode driver of the project onto this machine.
 * A scan-mode or standby driver is bound to no machine and says so.
 */
export function BindDriverDialog({
  machine,
  replacing,
  onClose,
  onDone,
  onRegister,
}: {
  machine: SiteEquipment;
  replacing: MachineBoundDriver | null;
  onClose: () => void;
  onDone: () => void;
  onRegister: () => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const drivers = useQuery({ queryKey: driversKey(machine.project), queryFn: () => listProjectDrivers(machine.project) });
  const [running, setRunning] = useState<{ to: string; name: string; time: string } | null>(null);
  const [error, setError] = useState("");
  const boundIds = new Set((machine.bound_drivers ?? []).map((row) => row.id));
  const rows = (drivers.data?.drivers ?? []).filter((row) => row.is_active);
  const pick = useMutation({
    mutationFn: ({ to, confirm }: { to: string; confirm: boolean }) =>
      replacing
        ? changeDriver({ equipment: machine.id, from_driver: replacing.id, to_driver: to, confirm_running: confirm })
        : bindDriver(machine.id, to),
    onSuccess: onDone,
    onError: (reason, variables) => {
      if (reason instanceof ApiError && reason.code === "equipment_binding_driver_running") {
        const values = (reason.values ?? {}) as Record<string, string>;
        setRunning({ to: variables.to, name: values.name ?? "", time: values.time ?? "" });
        setError("");
        return;
      }
      setError(failure(reason, tLink("office.failed")));
    },
  });
  const title = replacing ? t("bind.changeTitle") : t("bind.title");
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" data-testid="bind-driver-dialog">
        <DialogHeader>
          <DialogTitle>{`${title} · ${machineNo(machine)} ${machine.name}`}</DialogTitle>
          <DialogDescription>
            {replacing ? t("bind.changeHelp", { name: replacing.name }) : t("bind.help", { machine: machineNo(machine) })}
          </DialogDescription>
        </DialogHeader>
        <QueryFailedNote query={drivers} what={t("list.title")} />
        {drivers.isLoading ? <Loader2 className="mx-auto size-6 animate-spin text-primary" /> : null}
        {drivers.isSuccess && rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("bind.none")}</p> : null}
        <ul className="divide-y rounded-lg border">
          {rows.map((row) => {
            const fixed = row.mode === "FIXED" && !row.is_standby;
            const already = boundIds.has(row.id);
            return (
              <li key={row.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {row.name}
                    <ModeBadges driver={row} />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[row.cidb_no ? `CIDB ${row.cidb_no}` : "", row.company_name].filter(Boolean).join(" · ")}
                  </p>
                  {row.qualifications.length > 0 ? (
                    <p className="text-xs text-muted-foreground">{t("standby.kinds", { kinds: row.qualifications.join("、") })}</p>
                  ) : null}
                </div>
                {already ? (
                  <StatusBadge label={t("bind.already")} tone="positive" />
                ) : running?.to === row.id ? (
                  <div className="space-y-2 sm:max-w-xs">
                    <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs">
                      {t("bind.runningAsk", { name: running.name, time: running.time })}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline-destructive"
                        disabled={pick.isPending}
                        onClick={() => pick.mutate({ to: row.id, confirm: true })}
                      >
                        {t("bind.changeRunningConfirm")}
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setRunning(null)}>
                        {tLink("office.cancel")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    disabled={!fixed || pick.isPending}
                    disabledReason={!fixed ? t("bind.notFixed") : tLink("office.working")}
                    onClick={() => pick.mutate({ to: row.id, confirm: false })}
                  >
                    {pick.isPending && pick.variables?.to === row.id ? <Loader2 className="animate-spin" /> : <Link2 />}
                    {replacing ? t("bind.pickChange") : t("bind.pick")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onRegister}>
            <UserPlus />
            {t("panel.register")}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 司机登记 (and 修改资料): 「登记司机姓名、CIDB卡号码、所属公司、手机号码及操作资格」,
 * his 管理模式 and 预备司机. From a machine's page in the fixed mode he is bound
 * to it at once. Registering makes his own link, shown once afterwards.
 */
export function DriverFormDialog({
  project,
  machine,
  standby,
  editing,
  onClose,
  onDone,
}: {
  project: string;
  machine: SiteEquipment | null;
  standby: boolean;
  editing: ProjectDriver | null;
  onClose: () => void;
  onDone: (link: ShownLink | null) => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  // query-failure: only the 操作资格 tick list's names; the office can still type them under it
  const drivers = useQuery({ queryKey: driversKey(project), queryFn: () => listProjectDrivers(project) });
  const account = editing?.kind === "account";
  const [name, setName] = useState(editing?.name ?? "");
  const [cidb, setCidb] = useState(editing?.cidb_no ?? "");
  const [supplier, setSupplier] = useState(editing?.supplier ?? "");
  const [company, setCompany] = useState(editing && !editing.supplier ? editing.company_name : "");
  const [phone, setPhone] = useState(editing?.phone ?? "");
  const [kinds, setKinds] = useState<string[]>(editing?.qualifications ?? []);
  const [extra, setExtra] = useState("");
  const [mode, setMode] = useState<DriverMode>(standby ? "SCAN" : "FIXED");
  const [isStandby, setIsStandby] = useState(standby);
  const [bindHere, setBindHere] = useState(Boolean(machine && machine.clockable !== false));
  const [error, setError] = useState("");
  const scanWay = mode === "SCAN" || isStandby;
  const options = Array.from(new Set([...(drivers.data?.qualification_options ?? []), ...kinds]));
  const toggleKind = (kind: string, on: boolean) =>
    setKinds((current) => (on ? [...current.filter((row) => row !== kind), kind] : current.filter((row) => row !== kind)));
  const addExtra = () => {
    const kind = extra.trim().replace(/\s+/g, " ");
    if (kind) toggleKind(kind, true);
    setExtra("");
  };

  const save = useMutation({
    mutationFn: async (): Promise<ShownLink | null> => {
      if (editing) {
        await updateDriver({
          driver: editing.id,
          ...(account
            ? {}
            : {
                driver_name: name.trim(),
                supplier: supplier || null,
                company_name: supplier ? "" : company.trim(),
                phone: phone.trim(),
              }),
          cidb_no: cidb.trim(),
          qualifications: kinds,
        });
        return null;
      }
      const made = await registerDriver({
        project,
        driver_name: name.trim(),
        cidb_no: cidb.trim(),
        supplier: supplier || null,
        company_name: supplier ? "" : company.trim(),
        phone: phone.trim(),
        qualifications: kinds,
        mode: scanWay ? "SCAN" : "FIXED",
        is_standby: isStandby,
        equipment: machine && !scanWay && bindHere ? machine.id : null,
      });
      return made.driver
        ? { driver: made.driver.id, name: made.driver.name, phone: made.driver.phone ?? phone.trim(), url: made.url }
        : null;
    },
    onSuccess: onDone,
    onError: (reason) => setError(failure(reason, tLink("office.failed"))),
  });
  // JB344: the number belongs to someone else - who, and 【停用这个司机打卡链接】.
  const holder = numberHolder(save.error);

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl" data-testid="driver-form-dialog">
        <DialogHeader>
          <DialogTitle>{editing ? t("form.editTitle") : t("form.registerTitle")}</DialogTitle>
          {account ? <DialogDescription>{t("form.accountNote")}</DialogDescription> : null}
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldWrapper label={tLink("office.driverName")} required>
            <Input value={name} maxLength={150} disabled={account} onChange={(event) => setName(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={tLink("office.cidb")}>
            <Input value={cidb} maxLength={50} onChange={(event) => setCidb(event.target.value)} />
          </FieldWrapper>
          {!account ? (
            <>
              <FieldWrapper label={tLink("office.company")} required hint={tLink("office.companyHint")}>
                <SupplierPicker
                  value={supplier}
                  onChange={(id) => setSupplier(id)}
                  placeholder={tLink("office.companyTyped")}
                  allowNone
                  noneLabel={tLink("office.companyTyped")}
                />
              </FieldWrapper>
              {!supplier ? (
                <FieldWrapper label={tLink("office.companyName")} required>
                  <Input value={company} maxLength={200} onChange={(event) => setCompany(event.target.value)} />
                </FieldWrapper>
              ) : null}
              <FieldWrapper label={tLink("office.phone")} required hint={tLink("office.phoneHint")}>
                <Input type="tel" value={phone} maxLength={40} onChange={(event) => setPhone(event.target.value)} />
              </FieldWrapper>
            </>
          ) : null}
        </div>

        {/* 操作资格: the company's 「设备名称」, the names machines are filed by. */}
        <FieldWrapper label={t("form.qualifications")} required={scanWay} hint={t("form.qualificationsHint")}>
          <div className="space-y-2" data-slot="driver-qualifications">
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {options.map((kind) => (
                <label key={kind} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={kinds.includes(kind)} onCheckedChange={(next) => toggleKind(kind, next === true)} />
                  {kind}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                value={extra}
                maxLength={200}
                placeholder={t("form.addKindPlaceholder")}
                onChange={(event) => setExtra(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") addExtra();
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={addExtra}
                disabled={!extra.trim()}
                disabledReason={t("form.addKindPlaceholder")}
              >
                <Plus />
                {t("form.addKind")}
              </Button>
            </div>
          </div>
        </FieldWrapper>

        {/* 司机管理模式 - chosen per driver; changed later from the driver list. */}
        {!editing ? (
          <FieldWrapper label={t("mode.label")} required="quiet">
            <div className="space-y-2" data-slot="driver-mode">
              <div className="grid gap-2 sm:grid-cols-2">
                {(["FIXED", "SCAN"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value && !(value === "FIXED" && isStandby)}
                    disabled={value === "FIXED" && isStandby}
                    onClick={() => setMode(value)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left text-sm",
                      mode === value && !(value === "FIXED" && isStandby)
                        ? "border-primary bg-primary/10"
                        : "text-muted-foreground",
                    )}
                  >
                    <span className="block font-semibold">{t(`mode.${value}`)}</span>
                    <span className="block text-xs">{t(value === "FIXED" ? "mode.fixedHelp" : "mode.scanHelp")}</span>
                  </button>
                ))}
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox
                  checked={isStandby}
                  onCheckedChange={(next) => {
                    setIsStandby(next === true);
                    if (next === true) setMode("SCAN");
                  }}
                />
                <span>
                  <span className="block font-medium">{t("form.standby")}</span>
                  <span className="block text-xs text-muted-foreground">{t("mode.standbyHelp")}</span>
                </span>
              </label>
              {machine && !scanWay && machine.clockable !== false ? (
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox checked={bindHere} onCheckedChange={(next) => setBindHere(next === true)} />
                  {t("form.bindHere", { machine: `${machineNo(machine)} ${machine.name}` })}
                </label>
              ) : null}
            </div>
          </FieldWrapper>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {holder ? <StopDriverLinkButton holder={holder} onStopped={() => save.mutate()} /> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {tLink("office.cancel")}
          </Button>
          <Button
            disabled={save.isPending}
            requires={[
              [name.trim(), tLink("office.driverName")],
              ...(account
                ? []
                : ([
                    [supplier || company.trim(), tLink("office.company")],
                    [phone.trim(), tLink("office.phone")],
                  ] as [unknown, string][])),
              ...(scanWay ? ([[kinds.length > 0 ? "ok" : "", t("form.qualifications")]] as [unknown, string][]) : []),
            ]}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : editing ? null : <Link2 />}
            {editing ? t("form.saveEdit") : t("form.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The link, once: 【用 WhatsApp 发送】 or 【复制链接】 - each recorded. */
export function LinkShownDialog({ shown, onClose }: { shown: ShownLink; onClose: () => void }) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const [copied, setCopied] = useState(false);
  const message = t("link.message", { name: shown.name, project: shown.project ?? "", link: shown.url });
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="sm:max-w-md" data-testid="driver-link-shown">
        <DialogHeader>
          <DialogTitle>{t("link.for", { name: shown.name })}</DialogTitle>
          <DialogDescription>{tLink("office.shownOnce")}</DialogDescription>
        </DialogHeader>
        <p className="break-all rounded-md border bg-muted/30 p-2 font-mono text-xs">{shown.url}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button asChild>
            <a
              href={workerWhatsappUrl(shown.phone, message)}
              target="_blank"
              rel="noreferrer"
              onClick={() => void logDriverLinkSent(shown.driver, "whatsapp").catch(() => undefined)}
            >
              <MessageCircle className="h-4 w-4" />
              {t("link.whatsapp")}
            </a>
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(shown.url)
                .then(() => {
                  setCopied(true);
                  void logDriverLinkSent(shown.driver, "copy").catch(() => undefined);
                })
                .catch(() => setCopied(false));
            }}
          >
            <Copy className="h-4 w-4" />
            {copied ? tLink("office.copied") : tLink("office.copy")}
          </Button>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 司机名单: every driver of the project - 固定绑定 and 扫码操作 together - with
 * his papers, 修改资料, 改模式, the 预备 list, 停用 / 重新启用 and 重新发送.
 */
export function DriverListDialog({
  project,
  onClose,
  onChanged,
  onShown,
  onPapers,
  onEdit,
  onMode,
  onRegister,
}: {
  project: string;
  onClose: () => void;
  onChanged: () => void;
  onShown: (link: ShownLink | null) => void;
  onPapers: (profile: string) => void;
  onEdit: (driver: ProjectDriver) => void;
  onMode: (driver: ProjectDriver) => void;
  onRegister: () => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const drivers = useQuery({ queryKey: driversKey(project), queryFn: () => listProjectDrivers(project) });
  // The row's question waiting for its 确定: 停用, 重新发送, or putting him on the
  // 预备 list when that ends his fixed bindings (the server's sentence).
  const [asking, setAsking] = useState<{ id: string; what: "stop" | "resend" | "standbyOn"; message?: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  const rows = drivers.data?.drivers ?? [];

  const act = useMutation({
    mutationFn: async ({ driver, what, confirm }: { driver: ProjectDriver; what: string; confirm?: boolean }) => {
      if (what === "stop") {
        await disableDriver({ driver: driver.id, confirm_running: confirm });
        return null;
      }
      if (what === "start") {
        const made = await enableDriver(driver.id);
        return made.url ? { driver: driver.id, name: driver.name, phone: driver.phone ?? "", url: made.url } : null;
      }
      if (what === "resend" && driver.link) {
        const made = await reissueDriverLink(driver.link);
        return made.url ? { driver: driver.id, name: driver.name, phone: driver.phone ?? "", url: made.url } : null;
      }
      if (what === "standbyOn" || what === "standbyOff") {
        await setDriverMode({
          driver: driver.id,
          mode: "SCAN",
          is_standby: what === "standbyOn",
          confirm: Boolean(confirm),
        });
      }
      return null;
    },
    onSuccess: (link) => {
      setAsking(null);
      setError("");
      onChanged();
      onShown(link);
    },
    onError: (reason, variables) => {
      if (reason instanceof ApiError && reason.code === "driver_disable_running") {
        setAsking({ id: variables.driver.id, what: "stop", message: reason.message });
        setError("");
        return;
      }
      if (reason instanceof ApiError && reason.code === "driver_mode_unbinds") {
        setAsking({ id: variables.driver.id, what: "standbyOn", message: reason.message });
        setError("");
        return;
      }
      setError(failure(reason, tLink("office.failed")));
    },
  });

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl" data-testid="driver-list-dialog">
        <DialogHeader>
          <DialogTitle>{t("list.title")}</DialogTitle>
          <DialogDescription>{t("list.help")}</DialogDescription>
        </DialogHeader>
        <QueryFailedNote query={drivers} what={t("list.title")} />
        {drivers.isSuccess && rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("list.empty")}</p> : null}
        <ul className="divide-y rounded-lg border">
          {rows.map((row) => (
            <li key={row.id} className="space-y-2 p-3" data-slot="driver-row">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="font-semibold text-primary underline-offset-2 hover:underline"
                  onClick={() => onPapers(row.id)}
                >
                  {row.name}
                </button>
                <ModeBadges driver={row} />
                <OperatorExpiryTag expiry={row.expiry} />
                {row.link_status ? <StatusBadge label={tLink(`status.${row.link_status}`)} tone="neutral" /> : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {[row.cidb_no ? `CIDB ${row.cidb_no}` : "", row.company_name, row.phone ?? ""].filter(Boolean).join(" · ")}
              </p>
              <p className="text-xs text-muted-foreground">
                {row.qualifications.length > 0
                  ? t("standby.kinds", { kinds: row.qualifications.join("、") })
                  : `${t("form.qualifications")}：${t("form.qualificationsNone")}`}
              </p>
              {row.mode === "FIXED" && !row.is_standby ? (
                <p className="text-xs text-muted-foreground">
                  {row.machines.length > 0 ? t("list.machines", { machines: machinesLine(row, tRoot) }) : t("list.machinesNone")}
                </p>
              ) : null}
              {row.operating ? (
                <p className="text-xs font-medium text-tone-green-fg">
                  {t("list.operating", { machine: `${row.operating.number} ${row.operating.name}`, time: df.dateTime(row.operating.since) })}
                </p>
              ) : null}
              <OtherIdentitiesNote others={row.other_identities} />
              {asking?.id === row.id ? (
                <div className="space-y-2" data-slot="driver-ask">
                  <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs">
                    {asking.message ??
                      (asking.what === "stop" ? t("list.stopAsk", { name: row.name }) : tLink("office.askReissue"))}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={asking.what === "stop" ? "outline-destructive" : "default"}
                      disabled={act.isPending}
                      onClick={() => act.mutate({ driver: row, what: asking.what, confirm: Boolean(asking.message) })}
                    >
                      {act.isPending ? <Loader2 className="animate-spin" /> : asking.what === "stop" ? <Square /> : <RefreshCw />}
                      {asking.what === "stop"
                        ? t("list.stopConfirm")
                        : asking.what === "standbyOn"
                          ? t("list.modeConfirm")
                          : tLink("office.confirmReissue")}
                    </Button>
                    <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => setAsking(null)}>
                      {tLink("office.cancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => onPapers(row.id)}>
                    <IdCard />
                    {tRoot("equipmentHours.papers.papersLink")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onEdit(row)}>
                    {t("list.edit")}
                  </Button>
                  {row.is_active ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => onMode(row)}>
                        {t("list.setMode")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={act.isPending}
                        onClick={() => act.mutate({ driver: row, what: row.is_standby ? "standbyOff" : "standbyOn" })}
                      >
                        {row.is_standby ? t("list.fromStandby") : t("list.toStandby")}
                      </Button>
                      {row.kind === "link" ? (
                        <Button size="sm" variant="outline" onClick={() => setAsking({ id: row.id, what: "resend" })}>
                          <RefreshCw />
                          {tLink("office.sendAgain")}
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => setAsking({ id: row.id, what: "stop" })}>
                        <Square />
                        {t("panel.stop")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={act.isPending}
                      onClick={() => act.mutate({ driver: row, what: "start" })}
                    >
                      <RefreshCw />
                      {row.kind === "link" ? t("list.startLink") : t("list.start")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onRegister}>
            <UserPlus />
            {t("panel.register")}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 司机管理模式: 固定绑定 or 扫码操作, and 预备司机 - asked once when it unbinds. */
export function DriverModeDialog({
  driver,
  onClose,
  onDone,
}: {
  driver: ProjectDriver;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const [mode, setMode] = useState<DriverMode>(driver.mode);
  const [isStandby, setIsStandby] = useState(driver.is_standby);
  const [unbinds, setUnbinds] = useState<string | null>(null);
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: (confirm: boolean) =>
      setDriverMode({ driver: driver.id, mode: isStandby ? "SCAN" : mode, is_standby: isStandby, confirm }),
    onSuccess: onDone,
    onError: (reason) => {
      if (reason instanceof ApiError && reason.code === "driver_mode_unbinds") {
        setUnbinds(reason.message);
        setError("");
        return;
      }
      setError(failure(reason, tLink("office.failed")));
    },
  });
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="driver-mode-dialog">
        <DialogHeader>
          <DialogTitle>{t("list.modeTitle", { name: driver.name })}</DialogTitle>
          <DialogDescription>{t("mode.label")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {(["FIXED", "SCAN"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value && !(value === "FIXED" && isStandby)}
              disabled={value === "FIXED" && isStandby}
              onClick={() => {
                setMode(value);
                setUnbinds(null);
              }}
              className={cn(
                "block w-full rounded-lg border px-3 py-2 text-left text-sm",
                mode === value && !(value === "FIXED" && isStandby) ? "border-primary bg-primary/10" : "text-muted-foreground",
              )}
            >
              <span className="block font-semibold">{t(`mode.${value}`)}</span>
              <span className="block text-xs">{t(value === "FIXED" ? "mode.fixedHelp" : "mode.scanHelp")}</span>
            </button>
          ))}
          <label className="flex items-start gap-2 text-sm">
            <Checkbox
              checked={isStandby}
              onCheckedChange={(next) => {
                setIsStandby(next === true);
                if (next === true) setMode("SCAN");
                setUnbinds(null);
              }}
            />
            <span>
              <span className="block font-medium">{t("form.standby")}</span>
              <span className="block text-xs text-muted-foreground">{t("mode.standbyHelp")}</span>
            </span>
          </label>
        </div>
        {unbinds ? (
          <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-sm">
            {unbinds}
          </p>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            {tLink("office.cancel")}
          </Button>
          <Button disabled={save.isPending} onClick={() => save.mutate(Boolean(unbinds))}>
            {save.isPending ? <Loader2 className="animate-spin" /> : null}
            {t("list.modeConfirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 预备司机名单: the project's public list - registered once, bound to no
 * machine, clocking the scan way to take over a fixed machine.
 */
export function StandbyListDialog({
  project,
  onClose,
  onChanged,
  onRegister,
}: {
  project: string;
  onClose: () => void;
  onChanged: () => void;
  onRegister: () => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const drivers = useQuery({ queryKey: driversKey(project), queryFn: () => listProjectDrivers(project) });
  const [adding, setAdding] = useState("");
  const [unbinds, setUnbinds] = useState<string | null>(null);
  const [error, setError] = useState("");
  const rows = drivers.data?.drivers ?? [];
  const standby = rows.filter((row) => row.is_standby && row.is_active);
  const others = rows.filter((row) => !row.is_standby && row.is_active);
  const change = useMutation({
    mutationFn: ({ driver, on, confirm }: { driver: string; on: boolean; confirm?: boolean }) =>
      setDriverMode({ driver, mode: "SCAN", is_standby: on, confirm: Boolean(confirm) }),
    onSuccess: () => {
      setAdding("");
      setUnbinds(null);
      setError("");
      onChanged();
    },
    onError: (reason) => {
      if (reason instanceof ApiError && reason.code === "driver_mode_unbinds") {
        setUnbinds(reason.message);
        return;
      }
      setError(failure(reason, tLink("office.failed")));
    },
  });
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" data-testid="standby-list-dialog">
        <DialogHeader>
          <DialogTitle>{t("standby.title")}</DialogTitle>
          <DialogDescription>{t("standby.help")}</DialogDescription>
        </DialogHeader>
        <QueryFailedNote query={drivers} what={t("standby.title")} />
        {drivers.isSuccess && standby.length === 0 ? <p className="text-sm text-muted-foreground">{t("standby.empty")}</p> : null}
        <ul className="divide-y rounded-lg border">
          {standby.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium">{row.name}</p>
                <p className="text-xs text-muted-foreground">
                  {[row.cidb_no ? `CIDB ${row.cidb_no}` : "", row.company_name].filter(Boolean).join(" · ")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("standby.kinds", { kinds: row.qualifications.join("、") || t("form.qualificationsNone") })}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={change.isPending}
                onClick={() => change.mutate({ driver: row.id, on: false })}
              >
                {t("standby.remove")}
              </Button>
            </li>
          ))}
        </ul>
        {others.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{t("standby.addExisting")}</p>
            <div className="flex flex-wrap gap-2">
              <select
                className="h-10 min-w-0 flex-1 rounded-md border bg-background px-2 text-sm"
                value={adding}
                aria-label={t("standby.addExisting")}
                onChange={(event) => {
                  setAdding(event.target.value);
                  setUnbinds(null);
                }}
              >
                <option value="">—</option>
                {others.map((row) => (
                  <option key={row.id} value={row.id}>
                    {`${row.name}（${t(`mode.${row.mode}`)}）`}
                  </option>
                ))}
              </select>
              <Button
                disabled={!adding || change.isPending}
                disabledReason={!adding ? t("standby.addExisting") : tLink("office.working")}
                onClick={() => change.mutate({ driver: adding, on: true, confirm: Boolean(unbinds) })}
              >
                {unbinds ? t("list.modeConfirm") : t("standby.addPick")}
              </Button>
            </div>
            {unbinds ? (
              <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs">
                {unbinds}
              </p>
            ) : null}
          </div>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onRegister}>
            <UserPlus />
            {t("standby.add")}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 建立、复制及发送司机专属链接: a link is shown once (only its fingerprint is
 * kept), so sending it again makes a new one (the old one stops at once).
 */
export function DriverLinksDialog({
  project,
  onClose,
  onShown,
}: {
  project: string;
  onClose: () => void;
  onShown: (link: ShownLink | null) => void;
}) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const df = useDateFormat();
  const drivers = useQuery({ queryKey: driversKey(project), queryFn: () => listProjectDrivers(project) });
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState("");
  const links = (drivers.data?.drivers ?? []).filter((row) => row.kind === "link");
  const resend = useMutation({
    mutationFn: async (driver: ProjectDriver) => {
      const made = driver.is_active ? await reissueDriverLink(driver.link ?? "") : null;
      if (made?.url) return { driver: driver.id, name: driver.name, phone: driver.phone ?? "", url: made.url };
      const again = await enableDriver(driver.id);
      return again.url ? { driver: driver.id, name: driver.name, phone: driver.phone ?? "", url: again.url } : null;
    },
    onSuccess: (link) => {
      setAsking(null);
      setError("");
      onShown(link);
    },
    onError: (reason) => setError(failure(reason, tLink("office.failed"))),
  });
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl" data-testid="driver-links-dialog">
        <DialogHeader>
          <DialogTitle>{t("link.title")}</DialogTitle>
          <DialogDescription>{t("link.help")}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">{t("link.accountNoLink")}</p>
        <QueryFailedNote query={drivers} what={t("link.title")} />
        {drivers.isSuccess && links.length === 0 ? <p className="text-sm text-muted-foreground">{t("link.none")}</p> : null}
        <ul className="divide-y rounded-lg border">
          {links.map((row) => (
            <li key={row.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {row.name}
                  {row.link_status ? <StatusBadge label={tLink(`status.${row.link_status}`)} tone="neutral" /> : null}
                </p>
                <p className="text-xs text-muted-foreground">{row.phone}</p>
                {row.link_last_used_at ? (
                  <p className="text-xs text-muted-foreground">{tLink("office.lastUsed", { at: df.dateTime(row.link_last_used_at) })}</p>
                ) : null}
              </div>
              {asking === row.id ? (
                <div className="flex flex-col gap-2 sm:max-w-xs">
                  <p role="alert" className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1.5 text-xs">
                    {tLink("office.askReissue")}
                  </p>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={resend.isPending} onClick={() => resend.mutate(row)}>
                      {resend.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                      {tLink("office.confirmReissue")}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setAsking(null)}>
                      {tLink("office.cancel")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setAsking(row.id)}>
                  <RefreshCw />
                  {tLink("office.sendAgain")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The site's day (Malaysia), as yyyy-mm-dd. */
function siteDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" }).format(date);
}

/** 历史工时: this machine's last 30 days, with a link to the full page. */
export function MachineHoursDialog({ machine, onClose }: { machine: SiteEquipment; onClose: () => void }) {
  const t = useTranslations("jb355");
  const tLink = useTranslations("driverClock");
  const df = useDateFormat();
  const [range] = useState(() => {
    const today = new Date();
    return { from: siteDay(new Date(today.getTime() - 29 * 24 * 3600 * 1000)), to: siteDay(today) };
  });
  const hours = useQuery({
    queryKey: ["equipment-hours", "machine-days", machine.id, range.from, range.to],
    queryFn: () =>
      getEquipmentHoursDays({ project: machine.project, equipment: machine.id, date_from: range.from, date_to: range.to }),
  });
  const rows = hours.data?.rows ?? [];
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl" data-testid="machine-hours-dialog">
        <DialogHeader>
          <DialogTitle>{t("hours.title", { machine: `${machineNo(machine)} ${machine.name}` })}</DialogTitle>
          <DialogDescription>{t("hours.help")}</DialogDescription>
        </DialogHeader>
        <QueryFailedNote query={hours} what={t("panel.hours")} />
        {hours.isLoading ? <Loader2 className="mx-auto size-6 animate-spin text-primary" /> : null}
        {hours.isSuccess && rows.length === 0 ? <p className="text-sm text-muted-foreground">{t("hours.empty")}</p> : null}
        {rows.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("hours.date")}</TableHead>
                <TableHead>{t("hours.operator")}</TableHead>
                <TableHead>{t("hours.start")}</TableHead>
                <TableHead>{t("hours.end")}</TableHead>
                <TableHead className="text-right">{t("hours.hours")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell className="tabular">{df.date(row.work_date)}</TableCell>
                  <TableCell>{row.operator_name || "—"}</TableCell>
                  <TableCell className="tabular">{row.start_at ? df.time(row.start_at) : "—"}</TableCell>
                  <TableCell className="tabular">{row.end_at ? df.time(row.end_at) : "—"}</TableCell>
                  <TableCell className="text-right tabular">{row.hours ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
        <DialogFooter className="gap-2">
          <Button asChild variant="outline">
            <Link href={`/equipment-operator-hours?project=${machine.project}&equipment=${machine.id}`}>
              {t("hours.openFull")}
            </Link>
          </Button>
          <Button variant="outline" onClick={onClose}>
            {tLink("office.close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

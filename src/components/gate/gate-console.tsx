"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Hand,
  Info,
  Loader2,
  PackageMinus,
  PackagePlus,
  Plus,
  Truck,
  TriangleAlert,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";

import { GATE_LIVE_POLL_MS, GateLivePanel } from "@/components/gate/gate-live-panel";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  FieldWrapper,
  LoadFailed,
  QueryFailedNote,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/interfaces/api";
import { RECYCLER_MATERIAL_TYPES } from "@/interfaces/recycler-business";
import { useDateFormat } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  GateArrival,
  GateBinding,
  OutboundWaiting,
  ReleaseCommand,
} from "@/interfaces/recycler";
import { createBuyer } from "@/services/recycler-business.service";
import {
  clearGateBinding,
  getGateArrivals,
  getGateBinding,
  getGateBuyers,
  getOutboundWaiting,
  manualRelease,
  queueByPlate,
  queueOutbound,
  queueOutboundLoaded,
} from "@/services/recycler.service";
import { getScales, getWeighSessions } from "@/services/weighing.service";
import { getGateLive } from "@/services/weigh-ticket.service";

/**
 * What the yard's LED board, voice unit and barrier were told, and answered.
 *
 * The loud line is the barrier, and it is loud because the operator is being
 * asked to trust it from a few feet away. It says the gate is open only when a
 * barrier reported that it opened — never because two other devices worked,
 * never because a command was sent, and never on a weighbridge that has no
 * barrier registered at all.
 */
function ReleasePanel({
  binding,
  onManualRelease,
}: {
  binding: GateBinding;
  onManualRelease: () => void;
}) {
  const t = useTranslations();
  const release = binding.release;
  const commands = release?.commands ?? [];

  // A yard that bought no controllers is a normal yard. Showing it an empty
  // "release" panel every vehicle would be noise it can do nothing about.
  if (!release || (commands.length === 0 && !release.released_manually)) {
    return null;
  }

  const tone = release.gate_open
    ? "positive"
    : release.needs_operator
      ? "danger"
      : release.waiting
        ? "info"
        : "warning";
  const headline = release.gate_open
    ? t("gate.release.gateOpen")
    : release.released_manually
      ? t("gate.release.releasedByHand")
      : release.waiting
        ? t("gate.release.waiting")
        : release.barrier_configured
          ? t("gate.release.gateClosed")
          : t("gate.release.noBarrier");

  return (
    <div className="space-y-2 rounded-lg border bg-card/60 p-3">
      <div className="flex items-center gap-2">
        <span className="panel-title">
          {t("gate.release.title")}
        </span>
        <span className="ml-auto">
          <StatusBadge label={headline} tone={tone} />
        </span>
      </div>

      <ul className="space-y-1.5">
        {commands.map((command: ReleaseCommand) => (
          <li
            key={command.id}
            className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
          >
            <span className="w-24 shrink-0 text-muted-foreground">
              {t(`gate.release.deviceType.${command.device_type}`)}
            </span>
            <StatusBadge
              label={t(`gate.release.state.${command.state}`)}
              tone={
                command.acted
                  ? "positive"
                  : command.is_open
                    ? "info"
                    : command.state === "CLOSED_MANUALLY"
                      ? "neutral"
                      : "danger"
              }
            />
            {command.text !== "" && (
              <span className="tabular text-xs text-muted-foreground">
                “{command.text}”
              </span>
            )}
            {command.detail !== "" && (
              <span className="text-xs text-muted-foreground">
                {command.detail}
              </span>
            )}
          </li>
        ))}
      </ul>

      {release.released_manually ? (
        <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {t("gate.release.manualNote", {
            name: release.manual_release_by_name,
            reason: binding.manual_release_reason,
          })}
        </p>
      ) : release.needs_operator ? (
        <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
          <p className="flex items-start gap-2 text-xs font-medium text-destructive">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {t("gate.release.needsOperator")}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={onManualRelease}
          >
            <Hand className="size-4" />
            {t("gate.release.manualRelease")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The 地磅门口 (JB410, 客户 12-12b 事项 6 第 2 点 / 事项 9).
 *
 * 「我们的业务是根据建筑商发出的订单编号，关联对应车辆进行称重…并不是大型钢铁厂
 * 或冶炼厂」. The weighbridge starts recording by itself the moment a lorry
 * drives on. JB431 (客户 12-17 事项 5 / 8): 「已安装ANPR：系统自动识别车牌号码。
 * 未安装ANPR：操作员只需人工输入车牌号码。…不需要人工选择订单、车次、称重次数」 -
 * 【进货】 is one plate box and 【上磅】; the lorries below are only for reading.
 * 【出货】 is a buyer's lorry, weighed empty first and loaded second (Lucas
 * 12-12 新增出货过磅).
 */
export function GateConsole() {
  const t = useTranslations();
  const { can } = useAuth();
  const queryClient = useQueryClient();

  const [chosenScale, setChosenScale] = useState("");
  const [tab, setTab] = useState<"in" | "out">("in");
  const [clearing, setClearing] = useState(false);
  const [releasingByHand, setReleasingByHand] = useState(false);
  const [releaseReason, setReleaseReason] = useState("");

  const scaleQuery = useQuery({
    queryKey: ["scales", "options"],
    queryFn: () => getScales({ page_size: 100 }),
  });
  const scalePage = scaleQuery.data;
  const scales = useMemo(() => scalePage?.results ?? [], [scalePage]);
  // Most yards run one weighbridge: chosen for the operator, and the picker
  // only shows when there is more than one.
  const scaleId = chosenScale || scales[0]?.id || "";

  const binding = useQuery({
    queryKey: ["gate-binding", scaleId],
    queryFn: () => getGateBinding(scaleId),
    enabled: scaleId !== "",
    // The engine consumes it when the lorry drives on; look again.
    refetchInterval: 5000,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["gate-binding"] });
    void queryClient.invalidateQueries({ queryKey: ["gate-arrivals"] });
    void queryClient.invalidateQueries({ queryKey: ["gate-outbound-waiting"] });
  };

  const clear = useMutation({
    mutationFn: () => clearGateBinding(scaleId),
    onSuccess: () => {
      setClearing(false);
      refresh();
    },
  });

  const releaseByHand = useMutation({
    mutationFn: () => manualRelease(scaleId, releaseReason.trim()),
    onSuccess: () => {
      setReleasingByHand(false);
      setReleaseReason("");
      void queryClient.invalidateQueries({ queryKey: ["gate-binding"] });
    },
  });

  // The weighing running on the deck right now, with its plate when known. An
  // indicator no longer heard cannot say a lorry is still there.
  const live = useQuery({
    queryKey: ["gate-live", scaleId],
    queryFn: () => getGateLive(scaleId),
    enabled: scaleId !== "",
    refetchInterval: GATE_LIVE_POLL_MS,
  });
  const running = useQuery({
    queryKey: ["gate-running", scaleId],
    queryFn: () =>
      getWeighSessions({ scale: scaleId, state: "ON_SCALE", page_size: 1, sort_by: "started_at", sort_order: "desc" }),
    enabled: scaleId !== "" && can("weighing.view"),
    refetchInterval: GATE_LIVE_POLL_MS,
  });
  // A failed live read is said by the panel above; then nothing is claimed here.
  const onDeck = !live.isError && live.data?.online ? (running.data?.results[0] ?? null) : null;

  const waiting = binding.data ?? null;
  const expired = waiting !== null && !waiting.is_live;

  // The lorry drove on and the weighbridge took its selection: the order rows
  // (「已选好，等上磅」 → 「卸完货，称空车」) and the lorries waiting to load
  // change at the same moment, so look at them again now, not at their next
  // 15-second poll (12-12b walk).
  const lastWaitingId = useRef<string | null>(null);
  const waitingId = waiting?.id ?? null;
  useEffect(() => {
    if (lastWaitingId.current !== null && lastWaitingId.current !== waitingId) {
      void queryClient.invalidateQueries({ queryKey: ["gate-arrivals"] });
      void queryClient.invalidateQueries({ queryKey: ["gate-outbound-waiting"] });
    }
    lastWaitingId.current = waitingId;
  }, [waitingId, queryClient]);

  return (
    <div className="flex flex-col gap-4">
      {/* Not ListHeader: that adds a help button this page never had. */}
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="h-10 w-1 shrink-0 rounded-full bg-primary shadow-glow-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-semibold leading-tight sm:text-2xl">{t("gate.title")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("jb410.gate.subtitle")}</p>
        </div>
        {scales.length > 1 && (
          <div className="w-full sm:w-64" data-scale-picker="">
            <FieldWrapper label={t("gate.selectScale")}>
              <Select value={scaleId} onValueChange={setChosenScale}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("common.selectPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {scales.map((scale) => (
                    <SelectItem key={scale.id} value={scale.id}>
                      {scale.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldWrapper>
          </div>
        )}
      </div>
      <QueryFailedNote query={scaleQuery} what={t("gate.what.scales")} />
      {!scaleQuery.isLoading && !scaleQuery.isError && scales.length === 0 && (
        <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
          {t("gate.noScales")}
        </p>
      )}

      {/* JB413 (客户 12-14 图10): the weight on the deck right now, and the cameras. */}
      {scaleId !== "" && <GateLivePanel scaleId={scaleId} />}

      {/* The one thing the operator reads from the barrier: which lorry may
          drive on now. */}
      <div
        data-gate-banner=""
        className={cn(
          "rounded-xl p-4 sm:p-6",
          waiting && !expired
            ? "border-2 border-primary/40 bg-primary/5"
            : "surface-panel",
        )}
      >
        {onDeck && (
          <p data-gate-weighing="" className={cn("flex items-center justify-center gap-2 text-2xl font-semibold text-primary", waiting && "mb-3")}>
            <Loader2 className="size-6 animate-spin" />
            {weighingText(t, onDeck.vehicle_plate)}
          </p>
        )}
        <QueryFailedNote query={running} what={t("weighing.title")} />
        {binding.isError ? (
          <LoadFailed onRetry={() => void binding.refetch()} />
        ) : binding.isLoading && scaleId !== "" ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : waiting === null && onDeck ? null : waiting === null ? (
          <p className="py-2 text-center text-base text-muted-foreground">
            {t("jb410.gate.bannerNone")}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start gap-3">
              <Truck className="mt-1 size-7 shrink-0 text-primary" />
              <p className="min-w-0 flex-1 text-2xl font-semibold leading-snug text-foreground">
                {bannerText(t, waiting)}
              </p>
              <Button
                variant="outline-destructive"
                size="lg"
                onClick={() => setClearing(true)}
              >
                <X className="size-4" />
                {t("common.cancel")}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {waiting.purpose !== "OUTBOUND" && waiting.contractor_name ? (
                <span>
                  {waiting.contractor_name}
                  {waiting.project_name ? ` / ${waiting.project_name}` : ""}
                </span>
              ) : null}
              {waiting.purpose !== "OUTBOUND" && waiting.waste_type ? (
                <TypeBadge label={t(`dispatches.wasteType.${waiting.waste_type}`)} />
              ) : null}
              {waiting.purpose === "OUTBOUND" && (
                <StatusBadge
                  label={t(`gate.direction.${waiting.direction}`)}
                  tone={waiting.direction === "GROSS" ? "info" : "neutral"}
                />
              )}
            </div>
            {/* JB431 (客户 12-17 事项 8): what the plate was matched to - the
                same line whether a camera read it or somebody typed it. */}
            {waiting.purpose !== "OUTBOUND" && (
              <p data-gate-matched="" className="text-lg font-semibold text-foreground">
                {t("jb431.gate.matched")}：{matchedText(t, waiting)}
              </p>
            )}

            {waiting.test_weighbridge_seconds ? (
              <p
                data-test-weighbridge=""
                className="rounded-lg border border-info/30 bg-info/10 px-3 py-2 text-sm font-medium text-info"
              >
                {t("jb404.gate.testWeighbridge", {
                  seconds: waiting.test_weighbridge_seconds,
                })}
              </p>
            ) : null}

            <ReleasePanel
              binding={waiting}
              onManualRelease={() => setReleasingByHand(true)}
            />

            {expired && (
              <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-medium text-warning">
                <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t("jb410.gate.expired")}
              </p>
            )}
          </div>
        )}
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as "in" | "out")}>
        <TabsList className="h-12 w-full justify-start p-1 sm:w-fit">
          <TabsTrigger value="in" className="px-6 py-2 text-base">
            <PackagePlus className="size-4" />
            {t("jb410.gate.tabInbound")}
          </TabsTrigger>
          <TabsTrigger value="out" className="px-6 py-2 text-base">
            <PackageMinus className="size-4" />
            {t("jb410.gate.tabOutbound")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="in" className="mt-3">
          <InboundPanel scaleId={scaleId} onQueued={refresh} />
        </TabsContent>
        <TabsContent value="out" className="mt-3">
          <OutboundPanel scaleId={scaleId} onQueued={refresh} />
        </TabsContent>
      </Tabs>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {t("jb410.gate.why")}
      </p>

      <Dialog
        open={releasingByHand}
        onOpenChange={(open) => !open && setReleasingByHand(false)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("gate.release.manualTitle")}</DialogTitle>
            <DialogDescription>
              {t("gate.release.manualDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">
              {t("gate.release.manualReason")}
              <span className="ml-0.5 text-destructive pointer-coarse:hidden">*</span>
            </Label>
            <Textarea
              value={releaseReason}
              onChange={(event) => setReleaseReason(event.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setReleasingByHand(false)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              disabledReason={releaseReason.trim().length < 4 ? t("common.minLength", { field: t("common.reason"), count: 4 }) : undefined}
              disabled={releaseReason.trim().length < 4 || releaseByHand.isPending}
              onClick={() => releaseByHand.mutate()}
            >
              {releaseByHand.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Hand className="h-4 w-4" />
              )}
              {t("gate.release.manualConfirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {clearing && (
        <ConfirmDialog
          open
          onOpenChange={() => setClearing(false)}
          title={t("jb410.gate.cancelTitle")}
          description={t("jb410.gate.cancelDescription")}
          confirmLabel={t("jb410.gate.cancelConfirm")}
          confirmIcon={X}
          isPending={clear.isPending}
          onConfirm={() => clear.mutate()}
        />
      )}
    </div>
  );
}

type Translate = ReturnType<typeof useTranslations>;

/** 「请 <车牌> 开上地磅（订单 DS-…）」 and its two 出货 forms. */
export function bannerText(t: Translate, binding: GateBinding): string {
  const plate = binding.expected_plate || t("jb410.gate.thisLorry");
  if (binding.purpose === "OUTBOUND") {
    return t(
      binding.direction === "TARE"
        ? "jb410.gate.bannerOutboundEmpty"
        : "jb410.gate.bannerOutboundLoaded",
      { plate, buyer: binding.buyer_name ?? "" },
    );
  }
  return t("jb410.gate.bannerInbound", { plate, no: binding.dispatch_no ?? "" });
}

/** 「WXX 1001 正在过磅」, or 「正在过磅」 when the plate is not known. */
export function weighingText(t: Translate, plate: string | null | undefined): string {
  return plate ? t("jb431.gate.weighingPlate", { plate }) : t("jb431.gate.weighing");
}

/** 「第2车 · 第一次过磅（重车，记毛重）」 - what the system matched the plate to. */
export function matchedText(t: Translate, binding: GateBinding): string {
  return [
    binding.dispatch_no ?? "",
    binding.trip_no ? t("jb426.tripNo", { no: binding.trip_no }) : "",
    t(`jb431.gate.pass.${binding.direction}`),
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * 【进货】 (JB431, 客户 12-17 事项 5 / 8): type the plate, press 【上磅】. The
 * order, 第几车 and 第一次 / 第二次 are the system's to decide, as they are when
 * a camera reads the plate.
 */
function InboundPanel({
  scaleId,
  onQueued,
}: {
  scaleId: string;
  onQueued: () => void;
}) {
  const t = useTranslations();
  const [plate, setPlate] = useState("");
  const [error, setError] = useState<string | null>(null);

  // JB420 (客户 12-14b 事项 8): 「地磅是否连接…不应影响待称重车辆及订单的显示」 -
  // the list is read with no weighbridge chosen or installed too.
  const arrivals = useQuery({
    queryKey: ["gate-arrivals", scaleId],
    queryFn: () => getGateArrivals(scaleId),
    refetchInterval: 15000,
  });

  const weigh = useMutation({
    mutationFn: () => queueByPlate({ scale: scaleId, vehicle_plate: plate.trim().toUpperCase() }),
    onSuccess: () => {
      setPlate("");
      setError(null);
      onQueued();
    },
    onError: (failure) => {
      if (failure instanceof ApiError) setError(failure.message);
      // Walk 12-12b: weighed both ways already - the row leaves the list.
      if (failure instanceof ApiError && failure.code === "dispatch_already_weighed") {
        void arrivals.refetch();
      }
    },
  });

  const rows = arrivals.data ?? [];

  return (
    <div className="space-y-4">
      <form
        data-gate-plate-form=""
        className="surface-panel space-y-3 rounded-xl p-4 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (plate.trim() !== "" && scaleId !== "" && !weigh.isPending) weigh.mutate();
        }}
      >
        <p className="text-sm text-muted-foreground">{t("jb431.gate.how")}</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 sm:max-w-md">
            <FieldWrapper label={t("jb431.gate.plate")} required>
              <Input
                value={plate}
                onChange={(event) => {
                  setPlate(event.target.value);
                  setError(null);
                }}
                placeholder={t("jb431.gate.platePlaceholder")}
                aria-label={t("jb431.gate.plate")}
                autoComplete="off"
                autoFocus
                className="h-14 text-2xl font-semibold uppercase tabular placeholder:font-normal placeholder:normal-case"
              />
            </FieldWrapper>
          </div>
          <Button
            type="submit"
            size="lg"
            className="h-14 w-full px-8 text-lg sm:w-auto"
            requires={[[plate.trim(), t("jb431.gate.plate")]]}
            disabledReason={scaleId === "" ? t("jb420.gate.weighNeedsScale") : undefined}
            disabled={weigh.isPending || scaleId === ""}
          >
            {weigh.isPending ? <Loader2 className="animate-spin" /> : <Truck />}
            {t("jb431.gate.weigh")}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-base font-medium text-destructive">
            {error}
          </p>
        )}
        {scaleId === "" && (
          <p data-gate-no-scale-note="" className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <Info className="mt-0.5 size-4 shrink-0" />
            {t("jb420.gate.noScaleNote")}
          </p>
        )}
      </form>

      <section className="surface-panel space-y-3 rounded-xl p-4 sm:p-6">
        <div className="space-y-1">
          <h3 className="panel-title">{t("jb431.gate.boardTitle")}</h3>
          <p className="text-sm text-muted-foreground">{t("jb431.gate.boardHint")}</p>
        </div>
        {arrivals.isError ? (
          <LoadFailed onRetry={() => void arrivals.refetch()} />
        ) : arrivals.isLoading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {t("jb410.gate.noArrivals")}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border" data-gate-arrivals="">
            {rows.map((row) => (
              <ArrivalRow key={`${row.id}:${row.task_id ?? ""}`} row={row} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** One lorry on its way or between its two weighings. For reading only. */
export function ArrivalRow({ row }: { row: GateArrival }) {
  const t = useTranslations();
  const df = useDateFormat();
  const format = useFormatter();
  const grossDone = Boolean(row.gross_weight_kg) || row.next_pass === "TARE";
  const state = grossDone
    ? row.gross_weight_kg && row.gross_weighed_at
      ? t("jb431.gate.grossRecorded", {
          weight: format.number(Number(row.gross_weight_kg), { maximumFractionDigits: 0 }),
          time: sameDay(df, row.gross_weighed_at) ? df.time(row.gross_weighed_at) : df.dateTime(row.gross_weighed_at),
        })
      : t("jb431.gate.waitSecond")
    : row.can_weigh
      ? t("jb431.gate.waitFirst")
      : t("jb410.gate.notLoaded");
  return (
    <li className="space-y-1 px-3 py-3 sm:px-4" data-gate-arrival={row.vehicle_plate}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular text-lg font-semibold text-foreground">
          {row.vehicle_plate || t("common.emptyValue")}
        </span>
        <span className="tabular text-sm text-muted-foreground">{row.dispatch_no}</span>
        {row.task_id && row.trip_no ? (
          <StatusBadge label={t("jb426.tripNo", { no: row.trip_no })} tone="info" />
        ) : null}
        {row.waste_type && (
          <TypeBadge label={t(`dispatches.wasteType.${row.waste_type}`)} />
        )}
        {row.queued && <StatusBadge label={t("jb431.gate.queued")} tone="info" />}
        {row.arrived && !grossDone && (
          <StatusBadge label={t("jb420.gate.arrived")} tone="positive" />
        )}
      </div>
      <p
        data-gate-state=""
        className={cn(
          "text-base font-medium",
          grossDone ? "text-success" : row.can_weigh ? "text-foreground" : "text-warning",
        )}
      >
        {state}
      </p>
      {row.arrived && row.arrived_at && !grossDone && (
        <p data-gate-arrived-at="" className="text-sm text-muted-foreground">
          {row.site_name
            ? t("jb420.gate.arrivedAtSite", { time: df.dateTime(row.arrived_at), site: row.site_name })
            : t("jb420.gate.arrivedAt", { time: df.dateTime(row.arrived_at) })}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {row.contractor_name}
        {row.project_name ? ` / ${row.project_name}` : ""}
        {row.driver_name ? ` · ${t("jb410.gate.driver")}: ${row.driver_name}` : ""}
      </p>
    </li>
  );
}

/** Weighed today: the clock is enough (「11:25」); another day says its date. */
function sameDay(df: ReturnType<typeof useDateFormat>, value: string): boolean {
  return df.date(value) === df.date(new Date());
}

function OutboundPanel({
  scaleId,
  onQueued,
}: {
  scaleId: string;
  onQueued: () => void;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  // Walk 12-12b: 「空车 8,450.095 kg」 like the other pages, not the raw decimal.
  const format = useFormatter();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [buyer, setBuyer] = useState("");
  const [plate, setPlate] = useState("");
  const [materials, setMaterials] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addingBuyer, setAddingBuyer] = useState(false);

  const buyers = useQuery({ queryKey: ["gate-buyers"], queryFn: getGateBuyers });
  const waiting = useQuery({
    queryKey: ["gate-outbound-waiting"],
    queryFn: getOutboundWaiting,
    refetchInterval: 15000,
  });

  const empty = useMutation({
    mutationFn: () =>
      queueOutbound({ scale: scaleId, buyer, vehicle_plate: plate.trim(), materials }),
    onSuccess: () => {
      setPlate("");
      setMaterials([]);
      setError(null);
      onQueued();
    },
    onError: (failure) => {
      if (failure instanceof ApiError) setError(failure.message);
    },
  });
  const loaded = useMutation({
    mutationFn: (row: OutboundWaiting) => queueOutboundLoaded(scaleId, row.id),
    onSuccess: () => {
      setError(null);
      onQueued();
    },
    onError: (failure) => {
      if (failure instanceof ApiError) setError(failure.message);
    },
  });

  const list = buyers.data ?? [];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="surface-panel space-y-4 rounded-xl p-4 sm:p-6">
        <p className="text-sm text-muted-foreground">{t("jb410.gate.outboundHelp")}</p>
        <FieldWrapper label={t("jb410.gate.buyer")} required>
          <div className="flex gap-2">
            <Select value={buyer} onValueChange={setBuyer}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("common.selectPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {list.length === 0 ? (
                  <div className="px-2 py-3 text-center text-sm text-muted-foreground">
                    {t("jb410.gate.noBuyers")}
                  </div>
                ) : (
                  list.map((row) => (
                    <SelectItem key={row.id} value={row.id}>
                      {row.company_name}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            {can("outbound.manage") && (
              <Button variant="outline" onClick={() => setAddingBuyer(true)}>
                <Plus />
                {t("jb410.gate.newBuyer")}
              </Button>
            )}
          </div>
          <QueryFailedNote query={buyers} what={t("jb410.gate.buyer")} />
        </FieldWrapper>
        <FieldWrapper label={t("jb410.gate.plate")} required>
          <Input
            value={plate}
            onChange={(event) => setPlate(event.target.value)}
            className="h-11 tabular uppercase"
          />
        </FieldWrapper>
        <FieldWrapper label={t("jb410.gate.materials")}>
          <div className="flex flex-wrap gap-2">
            {RECYCLER_MATERIAL_TYPES.map((value) => {
              const on = materials.includes(value);
              return (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={on ? "default" : "outline"}
                  aria-pressed={on}
                  onClick={() =>
                    setMaterials(on ? materials.filter((item) => item !== value) : [...materials, value])
                  }
                >
                  {t(`recyclerBusiness.material.${value}`)}
                </Button>
              );
            })}
          </div>
        </FieldWrapper>
        {error && <p className="text-sm font-medium text-destructive">{error}</p>}
        <Button
          size="lg"
          className="w-full sm:w-auto"
          requires={[[buyer, t("jb410.gate.buyer")], [plate.trim(), t("jb410.gate.plate")]]}
          disabledReason={scaleId === "" ? t("gate.noScales") : undefined}
          disabled={empty.isPending || scaleId === ""}
          onClick={() => empty.mutate()}
        >
          {empty.isPending ? <Loader2 className="animate-spin" /> : <Truck />}
          {t("jb410.gate.emptyOn")}
        </Button>
      </div>

      <div className="surface-panel space-y-3 rounded-xl p-4 sm:p-6">
        <h3 className="panel-title">{t("jb410.gate.waitingTitle")}</h3>
        {waiting.isError ? (
          <LoadFailed onRetry={() => void waiting.refetch()} />
        ) : (waiting.data ?? []).length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {waiting.isLoading ? t("common.loading") : t("jb410.gate.noWaiting")}
          </p>
        ) : (
          <ul className="divide-y rounded-lg border" data-gate-outbound-waiting="">
            {(waiting.data ?? []).map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-base font-semibold text-foreground">
                    {t("jb410.gate.waitingRow", { plate: row.vehicle_plate })}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {row.buyer_name}
                    {row.tare_weight_kg
                      ? ` · ${t("jb410.gate.emptyWeight")} ${format.number(Number(row.tare_weight_kg), { maximumFractionDigits: 3 })} kg`
                      : ""}
                    {row.weighed_at ? ` · ${df.dateTime(row.weighed_at)}` : ""}
                  </p>
                  {row.queued && <StatusBadge label={t("jb410.gate.selected")} tone="info" />}
                </div>
                <Button
                  size="lg"
                  className="w-full sm:w-auto"
                  disabledReason={scaleId === "" ? t("gate.noScales") : undefined}
                  disabled={loaded.isPending || scaleId === ""}
                  onClick={() => loaded.mutate(row)}
                >
                  {loaded.isPending && loaded.variables?.id === row.id ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Truck />
                  )}
                  {t("jb410.gate.loadedOn")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {addingBuyer && (
        <NewBuyerDialog
          onClose={() => setAddingBuyer(false)}
          onCreated={(id) => {
            void queryClient.invalidateQueries({ queryKey: ["gate-buyers"] });
            setBuyer(id);
            setAddingBuyer(false);
          }}
        />
      )}
    </div>
  );
}

function NewBuyerDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const save = useMutation({
    mutationFn: () => createBuyer({ company_name: name.trim(), contact_phone: phone.trim() }),
    onSuccess: (created) => onCreated(created.id),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("jb410.gate.newBuyer")}</DialogTitle>
          <DialogDescription>{t("jb410.gate.newBuyerHelp")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FieldWrapper label={t("jb410.gate.buyerName")} required>
            <Input value={name} onChange={(event) => setName(event.target.value)} autoFocus />
          </FieldWrapper>
          <FieldWrapper label={t("jb410.gate.buyerPhone")}>
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            requires={[[name.trim(), t("jb410.gate.buyerName")]]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            {t("jb410.gate.newBuyer")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

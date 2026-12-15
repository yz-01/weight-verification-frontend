"use client";

/** The two photographs a trip cannot be marked loaded without (T-223). */
export type DriverPhotoKind = "LOADING" | "GATEPASS" | "ISSUE";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  CircleAlert,
  ExternalLink,
  Loader2,
  MapPin,
  PackageOpen,
  Scale,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  DriverError,
  DriverLoading,
} from "@/components/driver/driver-shell";
import { FieldCamera } from "@/components/shared/field-camera";
import { FieldWrapper, StatusBadge } from "@/components/shared/page-primitives";
import {
  LocationMap,
  type LocationMapMarker,
  type LocationMapPath,
  type LocationMapZone,
} from "@/components/shared/location-map";
import { TASK_STATE_TONE } from "@/components/tasks/tasks";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  TASK_TRANSITIONS,
  type DriverTaskDetail,
  type TaskPositionEvent,
  type TaskState,
} from "@/interfaces/recycler";
import { useDateFormat } from "@/lib/dates";
import { notRecorded, type NotRecorded } from "@/lib/driver-not-recorded";
import { MAP_PRIMARY } from "@/lib/map-palette";
import { balanceText } from "@/lib/settlement-balance";
import { getDriverTaskOfflineAware } from "@/services/driver-offline.service";
import {
  submitTaskPhotoOfflineAware,
  submitTaskPositionOfflineAware,
  submitTaskTransitionOfflineAware,
} from "@/services/offline-sync.service";
import { useAuth } from "@/components/providers/auth-provider";
import { trackPaths } from "@/lib/track-paths";
import {
  useDriverDeviceStatus,
  type DevicePermissionStatus,
} from "@/components/driver/use-driver-device-status";
import { useScreenWakeLock } from "@/components/driver/use-screen-wake-lock";

/**
 * One trip, on a phone.
 *
 * The screen is arranged around the single question a driver has at any moment:
 * what do I press next. So the next step is one full-width button pinned under
 * the content, and everything above it is the context needed to be sure it is
 * the right button — where, what, which lorry.
 *
 * Only the steps the machine allows are offered. The list comes from the same
 * transition table the backend enforces, so a driver is never shown a button
 * that will be refused.
 */
export interface DriverTaskPosition {
  latitude: string;
  longitude: string;
  accuracyM?: string;
  eventType?: TaskPositionEvent;
  originalOccurredAt?: string;
}

/**
 * Where one trip's screen reads and writes.
 *
 * Two of them: a driver signed in to an account (older drivers, through the
 * offline queue), and the trip's link (「只是用链接而已，不是账号了」), where
 * the token in the address is the credential. The screen is the same either
 * way - same steps, same photographs, same GPS - only the door differs.
 * `"queued"` means the offline queue took it and it will upload later.
 */
export interface DriverTaskSource {
  queryKey: readonly unknown[];
  /** What to refresh after a step: the list too, for an account. */
  invalidateKey: readonly unknown[];
  enabled: boolean;
  load: () => Promise<DriverTaskDetail>;
  advance: (input: {
    state: TaskState;
    reason: string;
    latitude?: string;
    longitude?: string;
  }) => Promise<unknown>;
  addPhoto: (
    file: File,
    kind: DriverPhotoKind,
    position: { latitude?: string; longitude?: string },
  ) => Promise<unknown>;
  recordPosition: (sample: DriverTaskPosition) => Promise<unknown>;
}

/** The signed-in driver's source: the offline-aware services, by account. */
function useAccountSource(id: string, ownerId: string | undefined): DriverTaskSource {
  return useMemo(
    () => ({
      queryKey: ["tasks", "detail", id],
      invalidateKey: ["tasks"],
      enabled: Boolean(ownerId),
      load: () => getDriverTaskOfflineAware(ownerId!, id),
      advance: (input) =>
        submitTaskTransitionOfflineAware(ownerId!, { taskId: id, ...input }),
      addPhoto: (file, kind, position) =>
        submitTaskPhotoOfflineAware(ownerId!, id, file, kind, position),
      recordPosition: (sample) =>
        submitTaskPositionOfflineAware(ownerId!, { taskId: id, ...sample }),
    }),
    [id, ownerId],
  );
}

export function DriverTask({
  id,
  source: givenSource,
  backHref = "/driver/jobs",
}: {
  id: string;
  /** Leave out for a signed-in driver; the trip link page passes its own. */
  source?: DriverTaskSource;
  /** Where 返回 goes; null on the link page, which has nowhere to go back to. */
  backHref?: string | null;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const accountSource = useAccountSource(id, user?.id);
  const source = givenSource ?? accountSource;
  const { gpsStatus } = useDriverDeviceStatus();

  const [moving, setMoving] = useState<TaskState | null>(null);
  const [reason, setReason] = useState("");
  const [locating, setLocating] = useState(false);
  const [gpsUnavailable, setGpsUnavailable] = useState(false);
  const [queuedKinds, setQueuedKinds] = useState<string[]>([]);
  // The customer's way of protecting a destructive action: a switch that has
  // to be turned on first, not a dialog afterwards (C-018, D-229). They asked
  // for the same shape in two unrelated places - here, and the material
  // receipt's 退回 - so it is their house style rather than a one-off.
  const [armed, setArmed] = useState(false);
  const lastPositionAt = useRef(0);

  const { data, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: source.queryKey,
    queryFn: source.load,
    enabled: source.enabled,
    refetchInterval: 15_000,
  });

  const advance = useMutation({
    mutationFn: async (state: TaskState) => {
      // Location is asked for only on arrival, and only then. A page that
      // prompted for it on load would be denied once and never ask again,
      // exactly when it is finally wanted.
      let position: {
        latitude?: string;
        longitude?: string;
        accuracyM?: string;
      } = {};
      if (state === "ARRIVED") {
        setLocating(true);
        position = await currentPosition();
        setLocating(false);
        if (position.latitude && position.longitude) {
          await source.recordPosition({
            eventType: "ARRIVAL",
            latitude: position.latitude,
            longitude: position.longitude,
            accuracyM: position.accuracyM,
          });
        }
      }
      return source.advance({
        state,
        reason: reason.trim(),
        latitude: position.latitude,
        longitude: position.longitude,
      });
    },
    onSuccess: (result, state) => {
      if (result === "queued") {
        queryClient.setQueryData(
          source.queryKey,
          (current: typeof data) =>
            current
              ? {
                  ...current,
                  state,
                  is_running: !["COMPLETED", "CANCELLED", "FAILED"].includes(state),
                }
              : current,
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: source.invalidateKey });
      }
      setMoving(null);
      setReason("");
    },
    onError: () => setLocating(false),
  });

  const upload = useMutation({
    mutationFn: async ({ file, kind }: { file: File; kind: DriverPhotoKind }) => {
      const position = await currentPosition();
      const missingGps = !position.latitude || !position.longitude;
      setGpsUnavailable(missingGps);
      if (missingGps) throw new Error("driver_photo_gps_required");
      return source.addPhoto(file, kind, {
        latitude: position.latitude,
        longitude: position.longitude,
      });
    },
    onSuccess: (result, variables) => {
      if (result === "queued") {
        // Which one was queued, not just that one was: the loaded step needs
        // both photographs and a bare flag cannot say which is still missing.
        setQueuedKinds((current) =>
          current.includes(variables.kind) ? current : [...current, variables.kind],
        );
      } else {
        void queryClient.invalidateQueries({ queryKey: source.queryKey });
      }
    },
  });

  function recordNavigation(eventType: TaskPositionEvent): void {
    if (!source.enabled) return;
    void currentPosition()
      .then((position) => {
        if (!position.latitude || !position.longitude) return;
        return source.recordPosition({
          eventType,
          latitude: position.latitude,
          longitude: position.longitude,
          accuracyM: position.accuracyM,
        });
      })
      .catch(() => setGpsUnavailable(true));
  }

  useEffect(() => {
    if (!source.enabled || !data?.is_running || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setGpsUnavailable(false);
        const now = Date.now();
        if (now - lastPositionAt.current < 30_000) return;
        lastPositionAt.current = now;
        void source.recordPosition({
          latitude: position.coords.latitude.toFixed(7),
          longitude: position.coords.longitude.toFixed(7),
          accuracyM: position.coords.accuracy.toFixed(2),
          originalOccurredAt: new Date(position.timestamp).toISOString(),
        }).catch(() => undefined);
      },
      () => setGpsUnavailable(true),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [data?.is_running, source]);

  // Declared before the early returns: a hook that only runs on some renders
  // is the one React rule this file cannot bend.
  const wakeLock = useScreenWakeLock(Boolean(data?.is_running));

  if (isLoading) return <DriverLoading />;
  if (isLoadingError || !data) return <DriverError onRetry={() => void refetch()} />;

  const next = TASK_TRANSITIONS[data.state];
  // A gate somebody typed beats the project pin: the pin is the site, and the
  // whole point of typing an address was that the site has more than one way
  // in. An address merely inherited from the project record is not more precise
  // than the project's own coordinates, so that case keeps the pin.
  const projectDestination = data.pickup_address_is_manual
    ? mapDestination(null, null, [data.pickup_address])
    : mapDestination(
        data.project_latitude,
        data.project_longitude,
        [
          data.project_address_line_1,
          data.project_address_line_2,
          data.project_city,
          data.project_state,
          data.project_postcode,
        ],
      );
  const yardDestination = mapDestination(
    data.site_latitude,
    data.site_longitude,
    [
      data.site_address_line_1,
      data.site_address_line_2,
      data.site_city,
      data.site_state,
      data.site_postcode,
    ],
  );
  /*
   * The loaded step needs two photographs, and the screen has to say which one
   * is still missing (T-223, D-110). Telling a driver who has already
   * photographed the load to "attach a loading photograph" sends them to
   * photograph the load again - the failure shape F-270 records.
   *
   * Queued photographs count. A driver on a dead signal has done the work; the
   * job is on the device and will upload. Their kinds come from the offline
   * store so a reload does not lose which of the two was taken.
   */
  const takenKinds = new Set<string>([
    ...data.photos.map((photo) => photo.kind),
    ...queuedKinds,
    ...(data.local_pending_photo_kinds ?? []),
  ]);
  // Mirrors PHOTO_CLOSED_TASK_STATES in haulage/models.py (T-326/T-327).
  // ARRIVED is deliberately absent: that is arrival at the *site*, where the
  // loading and gate pass still have to be photographed. DELIVERED is arrival
  // at the *yard*, which is where the customer's screenshot showed two live
  // camera buttons under a task that was already finished.
  const tripIsOver =
    data.state === "DELIVERED" ||
    data.state === "COMPLETED" ||
    data.state === "CANCELLED" ||
    data.state === "FAILED";
  const hasLoadingPhoto = takenKinds.has("LOADING") || takenKinds.has("LOADED");
  const hasGatepass = takenKinds.has("GATEPASS");
  const missingForLoaded = !(hasLoadingPhoto && hasGatepass);
  const missingLabel = !hasLoadingPhoto
    ? hasGatepass
      ? t("driver.photoRequired")
      : t("driver.bothPhotosRequired")
    : t("driver.gatepassRequired");
  // The step that carries the trip forward, as opposed to abandoning it.
  const forward = next.find((state) => state !== "FAILED" && state !== "CANCELLED");
  const canFail = next.includes("FAILED");
  // A press or a photo that did not go, said where the driver is looking
  // (JB207-5): offline the API client is silent and the link keeps nothing.
  const stepMissed = notRecorded(advance.error);
  const photoMissed = notRecorded(upload.error);

  return (
    <div className="space-y-4 pb-4">
      {backHref && (
        <Link
          href={backHref}
          className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {t("driver.back")}
        </Link>
      )}

      {/*
        Whether the phone is recording, in one line, always visible while a
        trip is running.

        The platform records position only while this page is open and the
        screen is on (D-020). Saying so is not an apology — it is the
        difference between a driver who keeps the phone awake and a customer
        who concludes the GPS is broken (R-019).
      */}
      {data.is_running && (
        <TrackingBanner gpsStatus={gpsStatus} wakeLock={wakeLock} />
      )}

      <div className="surface-panel space-y-3 rounded-xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={t(`tasks.state.${data.state}`)}
            tone={TASK_STATE_TONE[data.state]}
          />
          {data.dispatch_no !== null && (
            <span className="tabular text-xs text-muted-foreground">
              {data.task_no}
            </span>
          )}
          {/* JB426 (客户 12-15 事项 5): which lorry of the order this is. */}
          {data.dispatch_no !== null && data.trip_no ? (
            <StatusBadge label={t("jb426.tripNo", { no: data.trip_no })} tone="info" />
          ) : null}
        </div>

        {/* The dispatch number is what the driver quotes at the gate, so it
            is the heading when there is one. A trip raised without a load —
            a yard collecting something that turned up unannounced — falls
            back to its own number rather than shouting about the absence. */}
        <p className="text-xl font-semibold text-foreground">
          {data.dispatch_no ?? data.task_no}
        </p>
        {data.dispatch_no === null && (
          <p className="text-sm text-muted-foreground">
            {t("tasks.noDispatch")}
          </p>
        )}

        <dl className="space-y-2.5 text-sm">
          {data.waste_type && (
            <Row
              icon={PackageOpen}
              label={t("tasks.field.dispatch")}
              value={t(`dispatches.wasteType.${data.waste_type}`)}
            />
          )}
          {/* Only when there is a load. Without one there is no producer and
              no site to go to, and a row reading "Site —" is a line the
              driver has to read before discovering it says nothing. */}
          {data.dispatch_no !== null && (
            <Row
              icon={Building2}
              label={t("tasks.field.project")}
              value={
                [data.contractor_name, data.project_name]
                  .filter(Boolean)
                  .join(" · ") || "—"
              }
            />
          )}
          <Row
            icon={MapPin}
            label={t("tasks.field.site")}
            value={data.site_name}
          />
          <Row
            icon={Truck}
            label={t("tasks.field.vehicle")}
            value={data.vehicle_plate}
          />
        </dl>

        {data.scheduled_for && (
          <p className="tabular text-xs text-muted-foreground">
            {t("tasks.field.scheduledFor")}: {df.dateTime(data.scheduled_for)}
          </p>
        )}
      </div>

      <DriverTripMap data={data} />

      {data.pickup_address && (
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="text-xs text-muted-foreground">
            {t("driver.pickupAddress")}
          </p>
          <p className="mt-0.5 text-sm font-medium">{data.pickup_address}</p>
        </div>
      )}

      {projectDestination &&
        data.state !== "RETURNING" &&
        data.state !== "DELIVERED" &&
        data.state !== "COMPLETED" && (
        <Button asChild variant="outline" size="lg" className="h-12 w-full">
          <a
            href={googleMapsDirections(projectDestination)}
            target="_blank"
            rel="noreferrer"
            onClick={() => recordNavigation("NAVIGATION_START")}
          >
            <MapPin className="h-4 w-4" />
            {t("driver.navigate")}
            <ExternalLink className="ml-auto h-4 w-4" />
          </a>
        </Button>
      )}

      {yardDestination && data.state === "RETURNING" && (
          <Button asChild variant="outline" size="lg" className="h-12 w-full">
            <a
              href={googleMapsDirections(yardDestination)}
              target="_blank"
              rel="noreferrer"
              onClick={() => recordNavigation("NAVIGATION_RETURN")}
            >
              <Truck className="h-4 w-4" />
              {t("driver.returnYard")}
              <ExternalLink className="ml-auto h-4 w-4" />
            </a>
          </Button>
        )}

      {data.weighing && (
        <div className="surface-panel space-y-3 rounded-xl p-4">
          <div className="flex items-center gap-2">
            <h2 className="panel-title">
              {t("ticket.section.weighing")}
            </h2>
          </div>
          <dl className="space-y-2.5 text-sm">
            <Row
              icon={Scale}
              label={t("ticket.field.grossWeight")}
              value={data.weighing.gross_weight_kg ? `${data.weighing.gross_weight_kg} kg` : "—"}
            />
            <Row
              icon={Scale}
              label={t("ticket.field.tareWeight")}
              value={data.weighing.tare_weight_kg ? `${data.weighing.tare_weight_kg} kg` : "—"}
            />
            <Row
              icon={Scale}
              label={t("ticket.field.netWeight")}
              value={data.weighing.net_weight_kg ? `${data.weighing.net_weight_kg} kg` : "—"}
            />
          </dl>
        </div>
      )}

      {data.settlement && (
        <div className="surface-panel space-y-3 rounded-xl p-4">
          <div className="flex items-center gap-2">
            <h2 className="panel-title">
              {t("driver.settlement.title")}
            </h2>
          </div>
          <dl className="space-y-2.5 text-sm">
            <Row icon={Scale} label={t("driver.settlement.deduction")} value={`${data.settlement.deduction_weight_kg ?? "0"} kg`} />
            <Row icon={Scale} label={t("driver.settlement.payableWeight")} value={`${data.settlement.settled_weight_kg ?? "0"} kg`} />
            <Row icon={Scale} label={t("driver.settlement.amount")} value={data.settlement.total_amount ? `${data.settlement.currency} ${data.settlement.total_amount}` : "—"} />
            <Row icon={Scale} label={t("driver.settlement.paid")} value={`${data.settlement.currency ?? "MYR"} ${data.settlement.amount_paid}`} />
            <Row icon={Scale} label={t("driver.settlement.outstanding")} value={data.settlement.outstanding === null ? "—" : `${data.settlement.currency ?? "MYR"} ${data.settlement.outstanding}`} />
            {/* JB404 (客户 12-12 事项 7): 已付清 / 未付 RM X / 多付 RM X. */}
            <Row icon={Scale} label={t("jb404.balance.label")} value={balanceText(t, data.settlement.total_amount, data.settlement.amount_paid, data.settlement.currency) ?? "—"} />
          </dl>
          {data.settlement.deductions.length > 0 && (
            <div className="divide-y border-y">
              {data.settlement.deductions.map((deduction) => (
                <div key={deduction.id} className="py-2 text-xs">
                  <p className="font-medium text-foreground">
                    {t.has(`driver.deduction.kind.${deduction.kind}`)
                      ? t(`driver.deduction.kind.${deduction.kind}`)
                      : deduction.kind}{" "}
                    · {deduction.weight_kg} kg
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    {deduction.reason} ·{" "}
                    {t.has(`driver.deduction.state.${deduction.state}`)
                      ? t(`driver.deduction.state.${deduction.state}`)
                      : deduction.state}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {data.state === "DELIVERED" && (
        <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
          <p className="text-sm font-semibold text-foreground">
            {t("driver.awaitingWeighing")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("driver.awaitingWeighingBody")}
          </p>
        </div>
      )}

      {gpsUnavailable && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
          {upload.isError
            ? t("driver.photoGpsRequired")
            : t("driver.gpsUnavailable")}
        </p>
      )}

      <div className="surface-panel space-y-3 rounded-xl p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="panel-title">
            {t("tasks.section.photos")}
          </h2>
          <span className="text-xs text-muted-foreground">
            {data.photos.length}
          </span>
        </div>

        {data.photos.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {data.photos.map((photo) => (
              <div
                key={photo.id}
                className="photo-hatch relative aspect-4/3 overflow-hidden rounded-lg border"
              >
                <Image
                  src={photo.watermarked || photo.image}
                  alt={photo.caption || photo.kind}
                  fill
                  sizes="120px"
                  className="object-cover object-bottom"
                  unoptimized
                />
              </div>
            ))}
          </div>
        )}

        {tripIsOver ? (
          /* Said, not just hidden. A driver who was told to photograph the
             load and finds no button needs to know the trip closed rather
             than that the app is broken. The photographs above stay on
             screen: 「记录全部都要留着」 - what closes is adding to them. */
          <p className="rounded-lg border border-dashed border-panel-border px-4 py-3 text-sm text-muted-foreground">
            {t("driver.photosClosed")}
          </p>
        ) : (
          <>
        {/* The app's own square camera (J45, Lucas 2026-10-22: no phone
              camera app, no gallery): a photograph taken now, at the load,
              framed as it is kept. Two buttons, not one picker: a driver at a
              site gate should not have to choose a category from a list
              before the camera opens, and each button says on its face
              whether that photograph is done. */}
          <FieldCamera
            trigger="button"
            size="lg"
            className="h-12 w-full"
            label={t("driver.takePhoto")}
            disabled={upload.isPending}
            icon={
              upload.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : hasLoadingPhoto ? (
                <Check className="h-4 w-4" />
              ) : (
                <Camera className="h-4 w-4" />
              )
            }
            onCapture={(file) => upload.mutate({ file, kind: "LOADING" })}
          />
          <FieldCamera
            trigger="button"
            size="lg"
            className="h-12 w-full"
            label={t("driver.takeGatepass")}
            disabled={upload.isPending}
            icon={
              upload.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : hasGatepass ? (
                <Check className="h-4 w-4" />
              ) : (
                <Camera className="h-4 w-4" />
              )
            }
            onCapture={(file) => upload.mutate({ file, kind: "GATEPASS" })}
          />
          {/* C10: an accident, a breakdown, anything on the road - one
              photograph that goes to the recycler and the contractor both.
              Only while the trip is running: the server refuses it after
              「到达回收场（结束任务）」 like any other photograph. */}
          <FieldCamera
            trigger="button"
            size="lg"
            className="h-12 w-full border-warning/50 text-foreground"
            label={t("driver.takeIssuePhoto")}
            disabled={upload.isPending}
            icon={
              upload.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <TriangleAlert className="h-4 w-4 text-warning" />
              )
            }
            onCapture={(file) => upload.mutate({ file, kind: "ISSUE" })}
          />
          <p className="text-center text-xs text-muted-foreground">
            {t("driver.issuePhotoHelp")}
          </p>
          <NotRecordedLine missed={photoMissed} photo />
          </>
        )}
      </div>

      {data.failure_reason && (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {data.failure_reason}
        </p>
      )}

      {/* The next step, as one button the size of a thumb. */}
      {forward === "LOADED" && missingForLoaded && (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground">
          {missingLabel}
        </p>
      )}
      {/* Ending the trip is the one step that cannot be taken back, so it is
          armed rather than confirmed: the driver turns the switch on, then the
          button works, and pressing it ends the trip immediately with no
          second dialog (D-229). Every other step keeps the existing confirm. */}
      {forward === "DELIVERED" && (
        <label className="surface-panel flex min-h-14 items-center gap-3 rounded-xl px-4 py-3">
          <Switch
            checked={armed}
            onCheckedChange={setArmed}
            aria-label={t("driver.armEndTrip")}
          />
          <span className="text-sm text-muted-foreground">
            {t("driver.armEndTripHelp")}
          </span>
        </label>
      )}
      {forward && (
        <Button
          size="lg"
          className="h-14 w-full text-base"
          disabledReason={
            forward === "LOADED" && missingForLoaded
              ? missingLabel
              : forward === "DELIVERED" && !armed
                ? t("driver.armEndTripHelp")
                : undefined
          }
          disabled={
            advance.isPending ||
            locating ||
            (forward === "LOADED" && missingForLoaded) ||
            (forward === "DELIVERED" && !armed)
          }
          onClick={() => {
            // Straight through for the armed step; the switch already was the
            // confirmation. Asking twice is what the customer said not to do.
            if (forward === "DELIVERED") {
              advance.mutate("DELIVERED");
              setArmed(false);
              return;
            }
            setMoving(forward);
          }}
        >
          {advance.isPending || locating ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <ArrowRight className="h-5 w-5" />
          )}
          {t(`driver.action.${forward}`)}
        </Button>
      )}

      {canFail && (
        <Button
          variant="ghost"
          size="lg"
          className="h-12 w-full text-destructive"
          onClick={() => setMoving("FAILED")}
        >
          <CircleAlert className="h-4 w-4" />
          {t("driver.cannotComplete")}
        </Button>
      )}

      {!moving && <NotRecordedLine missed={stepMissed} />}

      {moving && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setMoving(null);
              setReason("");
            }
          }}
        >
          <DialogContent className="sm:max-w-110 [&>button]:hidden">
            <DialogHeader>
              <DialogTitle>{t(`driver.action.${moving}`)}</DialogTitle>
              <DialogDescription>
                {moving === "ARRIVED"
                  ? t("driver.arrivedNote")
                  : moving === "LOADED"
                      ? t("tasks.loadedNote")
                      : moving === "FAILED"
                        ? t("tasks.failNote")
                      : t("tasks.advanceDescription")}
              </DialogDescription>
            </DialogHeader>

            {moving === "FAILED" && (
              <FieldWrapper label={t("common.reason")} required>
                <Textarea
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </FieldWrapper>
            )}

            {/* The confirm stays open when the step did not go: said here. */}
            <NotRecordedLine missed={stepMissed} />

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                variant="outline"
                size="lg"
                className="h-12"
                onClick={() => {
                  setMoving(null);
                  setReason("");
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                size="lg"
                variant={moving === "FAILED" ? "destructive" : "default"}
                className="h-12"
                requires={[[moving !== "FAILED" || reason, t("common.reason")]]}
                disabled={advance.isPending || locating}
                onClick={() => advance.mutate(moving)}
              >
                {advance.isPending || locating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                {t("common.confirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/**
 * One plain line when a step or a photo did not reach the server (JB207-5,
 * Lucas 11-16 audit). Offline it says so and what to do - press again once
 * there is signal - because the link keeps nothing to send later; refused,
 * it carries the server's reason, which a toast shows for only a moment.
 */
function NotRecordedLine({ missed, photo = false }: { missed: NotRecorded; photo?: boolean }) {
  const t = useTranslations();
  if (!missed) return null;
  let text: string;
  if (missed.kind === "offline") {
    text = photo ? t("driver.notRecorded.photoOffline") : t("driver.notRecorded.stepOffline");
  } else {
    text = photo
      ? t("driver.notRecorded.photo", { reason: missed.reason })
      : t("driver.notRecorded.step", { reason: missed.reason });
  }
  return (
    <p
      role="alert"
      className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      {text}
    </p>
  );
}

/**
 * One line saying whether the phone is actually recording.
 *
 * Three states worth telling apart, because the fix for each is different:
 * permission was refused (the driver must change a browser setting), the
 * browser will not hold the screen awake (the driver must stop it locking),
 * or everything is running (nothing to do, and worth saying so — silence
 * reads as "no idea").
 */
function TrackingBanner({
  gpsStatus,
  wakeLock,
}: {
  gpsStatus: DevicePermissionStatus;
  wakeLock: { supported: boolean; held: boolean };
}) {
  const t = useTranslations();
  const denied = gpsStatus === "denied" || gpsStatus === "unsupported";
  const tone = denied
    ? "border-destructive/40 bg-destructive/10 text-destructive"
    : wakeLock.held
      ? "border-success/40 bg-success/10 text-success"
      : "border-tone-amber/40 bg-tone-amber/10 text-tone-amber-fg";
  const message = denied
    ? t("driver.track.denied")
    : wakeLock.held
      ? t("driver.track.recording")
      : wakeLock.supported
        ? t("driver.track.mayPause")
        : t("driver.track.noWakeLock");

  return (
    <p
      role="status"
      className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-medium ${tone}`}
    >
      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  );
}

function DriverTripMap({ data }: { data: DriverTaskDetail }) {
  const t = useTranslations();
  const df = useDateFormat();
  const latest = data.latest_position;
  if (!latest) return null;

  const latitude = Number(latest.latitude);
  const longitude = Number(latest.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const projectLatitude = Number(data.project_latitude);
  const projectLongitude = Number(data.project_longitude);
  const hasProject =
    Number.isFinite(projectLatitude) && Number.isFinite(projectLongitude);
  const markers: LocationMapMarker[] = [
    {
      id: `driver-${data.id}`,
      latitude,
      longitude,
      label: data.driver_name,
      detail: data.vehicle_plate,
      tone: latest.geofence_result === "OUTSIDE" ? "warning" : "positive",
      icon: "truck",
    },
    ...(hasProject
      ? [
          {
            id: `project-${data.id}`,
            latitude: projectLatitude,
            longitude: projectLongitude,
            label: data.project_name ?? data.contractor_name ?? data.dispatch_no ?? data.task_no,
            icon: "project" as const,
          },
        ]
      : []),
  ];
  // Broken into recorded runs and holes: geolocation stops when the screen
  // locks, and a solid line through that would claim a road nobody recorded.
  const paths: LocationMapPath[] = trackPaths({
    id: `route-${data.id}`,
    points: data.route.map((point) => ({
      latitude: point.latitude,
      longitude: point.longitude,
      occurredAt: point.original_occurred_at,
    })),
    label: data.task_no,
    gapLabel: (minutes) => t("driver.track.gap", { minutes }),
  });
  const zones: LocationMapZone[] =
    hasProject && data.project_geofence_radius_m
      ? [
          {
            id: `geofence-${data.id}`,
            center: [projectLatitude, projectLongitude],
            radiusM: data.project_geofence_radius_m,
            label: data.project_name ?? data.task_no,
            color: MAP_PRIMARY,
          },
        ]
      : [];

  return (
    <section className="surface-panel space-y-3 rounded-xl p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="panel-title">
          {t("driver.dashboard.gps")}
        </h2>
        <span className="text-xs tabular-nums text-muted-foreground">
          {df.dateTime(latest.original_occurred_at)}
        </span>
      </div>
      <LocationMap
        markers={markers}
        paths={paths}
        zones={zones}
        preserveViewOnDataUpdate
        fitBoundsKey={data.id}
        ariaLabel={t("driver.dashboard.gps")}
        className="h-64 min-h-64 rounded-md"
      />
      <p className="text-xs text-muted-foreground">{t("tasks.locationNote")}</p>
    </section>
  );
}

function mapDestination(
  latitude: string | null,
  longitude: string | null,
  // Nullable on purpose: a trip raised without a dispatch has no project, so
  // every project address line comes back null. Calling `.trim()` on one of
  // those took the whole driver screen down rather than losing a map link
  // (F-355).
  addressParts: (string | null | undefined)[],
): string | null {
  if (latitude && longitude) return `${latitude},${longitude}`;
  const address = addressParts
    .map((part) => part?.trim() ?? "")
    .filter(Boolean)
    .join(", ");
  return address || null;
}

function googleMapsDirections(destination: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof MapPin;
  label: string;
  value: string;
}) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="text-foreground">{value}</dd>
      </div>
    </div>
  );
}

/**
 * The device's position, or nothing.
 *
 * Never rejects. A driver in a basement, or one who declined the prompt
 * months ago, must still be able to mark themselves arrived — the alternative
 * is a trip that cannot be completed, which is worse than a trip with no
 * coordinates. What is recorded is what the device reported, and the record
 * says so.
 */
function currentPosition(): Promise<{
  latitude?: string;
  longitude?: string;
  accuracyM?: string;
}> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve({});
  }
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude.toFixed(7),
          longitude: position.coords.longitude.toFixed(7),
          accuracyM: position.coords.accuracy.toFixed(2),
        }),
      () => resolve({}),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  });
}

"use client";

/**
 * Each lorry's plate and two signatures before the gate (JB290, 客户 11-27d):
 *
 *   「请完善手机端垃圾清运流程，在门岗拍照上传之前，必须完成以下资料：填写车辆车牌号码。
 *   清运司机签名。工地现场负责人签名。以上资料全部必填，完成后才进入门岗拍照、上传及
 *   正式放行环节。车牌号码、双方签名及门岗照片必须关联同一条垃圾清运记录，并同步至后台
 *   预览、打印及归档资料，形成完整的清运证据闭环。」
 *
 * The site phone fills the job's next lorry - the first one not yet released -
 * on the 垃圾清运 record (【填写车牌和签名】): the plate, the driver's name and
 * drawn signature, the site person-in-charge's name and drawn signature. The
 * server holds the order: the gate cannot photograph, upload or release that
 * lorry before it (`disposal_lorry_sheet_missing`). The record window shows
 * each lorry's sheet and the 门岗事项 that let it out.
 */

import { useMutation } from "@tanstack/react-query";
import { Camera, CheckCircle2, Loader2, Lock, PenLine, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import { LocationField } from "@/components/field-staff/location-field";
import { useAuth } from "@/components/providers/auth-provider";
import { FieldCamera } from "@/components/shared/field-camera";
import { PhotoLink } from "@/components/shared/photo-link";
import { FieldWrapper } from "@/components/shared/page-primitives";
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
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/interfaces/api";
import type {
  DisposalLorryExit,
  DisposalLorrySheet,
  DisposalRequest,
  DisposalSiteEvidenceKind,
  DisposalTrip,
} from "@/interfaces/contractor-ops";
import { useDateFormat } from "@/lib/dates";
import { normalisePlate } from "@/lib/disposal-supplier";
import type { LocationValue } from "@/lib/field-location";
import { signDisposalLorry, submitDisposalLorryExit } from "@/services/contractor-ops.service";

/** Approved and not yet finished: the only time a lorry is filled (the server's rule too). */
const RUNNING = ["APPROVED", "ASSIGNED", "IN_PROGRESS", "RETURNED"];

/**
 * The lorry the site fills and the gate releases now: the first one still
 * planned that the gate has not released (`disposal_lorries.next_lorry`).
 * `null` when every lorry has left.
 */
export function nextLorry(row: Pick<DisposalRequest, "trips">): DisposalTrip | null {
  const trips = [...(row.trips ?? [])].sort((a, b) => a.seq - b.seq);
  // A lorry whose proof the driver sent early, after the site filled its
  // sheet, still waits at the gate (QA290; the server's rule too).
  return (
    trips.find(
      (trip) => !trip.release && trip.status !== "CANCELLED" && (trip.status === "PLANNED" || !!trip.sheet),
    ) ?? null
  );
}

/**
 * The number of the lorry a fill adds when every planned lorry has left
 * (QA290: the server adds it, as the office's 【加一车】 - before JB290 the
 * gate released any number of lorries, so there is no new limit).
 */
export function extraLorrySeq(row: Pick<DisposalRequest, "trips">): number {
  return Math.max(0, ...(row.trips ?? []).map((trip) => trip.seq)) + 1;
}

/**
 * 「第 N 车：车牌和签名已填」 (QA290): the lorry at the gate whose sheet is in,
 * so the site person sees it is done; `null` when there is none.
 */
export function filledLorrySeq(row: Pick<DisposalRequest, "trips">): number | null {
  const lorry = nextLorry(row);
  return lorry?.sheet ? lorry.seq : null;
}

/**
 * Whether this reader is offered 【填写车牌和签名】: `"open"` on a running
 * job (when every planned lorry has left, the fill adds the next one);
 * `null` when the job is not running or the reader may not take the site's
 * photographs (`disposal.submit`, the same people as 【拍车辆出场 / Gate Pass】).
 */
export function lorrySheetStep(
  row: Pick<DisposalRequest, "status" | "trips" | "trips_closed_at">,
  may: { submit: boolean },
): "open" | null {
  if (!may.submit || !RUNNING.includes(row.status) || row.trips_closed_at) return null;
  return "open";
}

/** The five items, as the server requires them; what is still missing, in the form's order. */
export function lorrySheetMissing(draft: {
  plate: string;
  driverName: string;
  driverSignature?: File;
  siteName: string;
  siteSignature?: File;
}): Array<"plate" | "driverName" | "driverSignature" | "siteName" | "siteSignature"> {
  const missing: Array<"plate" | "driverName" | "driverSignature" | "siteName" | "siteSignature"> = [];
  if (!normalisePlate(draft.plate)) missing.push("plate");
  if (!draft.driverName.trim()) missing.push("driverName");
  if (!draft.driverSignature) missing.push("driverSignature");
  if (!draft.siteName.trim()) missing.push("siteName");
  if (!draft.siteSignature) missing.push("siteSignature");
  return missing;
}

function fieldError(error: unknown, field: string): string | undefined {
  return error instanceof ApiError ? error.fieldError(field) : undefined;
}

/**
 * 【填写车牌和签名】: the next lorry's sheet. The site person-in-charge is the
 * account on this phone - its name is filled in, and changed when somebody
 * else on site signs on it. All five are required; the button says what is
 * still missing.
 */
export function LorrySignDialog({
  row,
  onClose,
  onSaved,
}: {
  row: DisposalRequest;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("jb290");
  const field = useTranslations("fieldStaffPwa");
  const common = useTranslations("siteDisposal");
  const { user } = useAuth();
  const lorry = nextLorry(row);
  // Every planned lorry has left: this fill adds the next one (QA290).
  const extra = !lorry && (row.trips ?? []).length > 0;
  const seq = lorry?.seq ?? extraLorrySeq(row);
  const [plate, setPlate] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverSignature, setDriverSignature] = useState<File | undefined>();
  const [siteName, setSiteName] = useState(user?.full_name ?? "");
  const [siteSignature, setSiteSignature] = useState<File | undefined>();
  // One id per fill, kept across a retry (a resend is the same fill).
  const eventId = useRef(`lorry-${crypto.randomUUID()}`);
  const save = useMutation({
    mutationFn: () =>
      signDisposalLorry(row.id, {
        vehicle_plate: normalisePlate(plate),
        driver_name: driverName.trim(),
        driver_signature: driverSignature as File,
        site_signer_name: siteName.trim(),
        site_signature: siteSignature as File,
        client_event_id: eventId.current,
      }),
    onSuccess: onSaved,
  });
  const missing = new Set(lorrySheetMissing({ plate, driverName, driverSignature, siteName, siteSignature }));
  const label = {
    plate: t("plate"),
    driverName: t("driverName"),
    driverSignature: t("driverSignature"),
    siteName: t("siteName"),
    siteSignature: t("siteSignature"),
  } as const;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-lg" data-lorry-sheet-dialog>
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("dialogTitle", { seq })}</DialogTitle>
          <DialogDescription>{t("dialogHelp", { reference: row.reference_no })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
          {lorry?.sheet ? (
            <p className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-lorry-sheet-refill>
              {t("refillNote", { plate: lorry.sheet.vehicle_plate })}
            </p>
          ) : null}
          {extra ? (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-lorry-sheet-extra>
              {t("extraLorryNote", { seq })}
            </p>
          ) : null}
          <FieldWrapper label={label.plate} required error={fieldError(save.error, "vehicle_plate")}>
            <Input
              value={plate}
              autoCapitalize="characters"
              onChange={(event) => setPlate(event.target.value)}
              onBlur={() => setPlate((value) => normalisePlate(value))}
            />
          </FieldWrapper>
          <FieldWrapper label={label.driverName} required error={fieldError(save.error, "driver_name")}>
            <Input value={driverName} onChange={(event) => setDriverName(event.target.value)} />
          </FieldWrapper>
          <FieldSignaturePad
            label={label.driverSignature}
            clearLabel={field("action.clearSignature")}
            required
            hint={t("driverHint")}
            value={driverSignature}
            onChange={setDriverSignature}
          />
          <FieldWrapper label={label.siteName} required hint={t("siteHint")} error={fieldError(save.error, "site_signer_name")}>
            <Input value={siteName} onChange={(event) => setSiteName(event.target.value)} />
          </FieldWrapper>
          <FieldSignaturePad
            label={label.siteSignature}
            clearLabel={field("action.clearSignature")}
            required
            value={siteSignature}
            onChange={setSiteSignature}
          />
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>
            {common("action.cancel")}
          </Button>
          <Button
            data-lorry-sheet-submit
            requires={(Object.keys(label) as Array<keyof typeof label>).map((key) => [!missing.has(key), label[key]] as const)}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The record's button 【填写车牌和签名】 and, once the lorry at the gate has
 * its sheet, the plain mark 「第 N 车：车牌和签名已填」 beside it (QA290).
 */
export function LorrySignButton({
  step,
  filled,
  onOpen,
}: {
  step: "open" | null;
  /** The lorry at the gate whose sheet is in (`filledLorrySeq`). */
  filled?: number | null;
  onOpen: () => void;
}) {
  const t = useTranslations("jb290");
  if (step !== "open") return null;
  return (
    <>
      {filled ? (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-success" data-lorry-sheet-filled={filled}>
          <CheckCircle2 className="size-4" />
          {t("filledMark", { seq: filled })}
        </span>
      ) : null}
      <Button size="sm" data-lorry-sheet-open onClick={onOpen}>
        <PenLine />
        {t("action")}
      </Button>
    </>
  );
}

function SignatureThumb({ url, label }: { url: string | null; label: string }) {
  if (!url) return null;
  return (
    <PhotoLink href={url} image label={label} title={label}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a stored signature, not a static asset */}
      <img loading="lazy" decoding="async" src={url} alt={label} className="h-12 w-24 rounded border bg-paper object-contain" />
    </PhotoLink>
  );
}

/**
 * One lorry's sheet and release on the record window (per lorry): 车牌, 清运司机
 * and 工地现场负责人 with their signatures, who filled it and when, and the
 * 门岗事项 that let it out. The next lorry still waiting says so.
 */
export function LorrySignLines({
  trip,
  waiting,
}: {
  trip: Pick<DisposalTrip, "sheet" | "release" | "vehicle_plate">;
  /** This is the lorry the gate releases next. */
  waiting: boolean;
}) {
  const t = useTranslations("jb290");
  const df = useDateFormat();
  const sheet: DisposalLorrySheet | null | undefined = trip.sheet;
  const release = trip.release;
  if (!sheet && !release) {
    return waiting ? (
      <p className="mt-1 text-xs font-medium text-warning" data-lorry-sheet-waiting>
        {t("tripWaiting")}
      </p>
    ) : null;
  }
  return (
    <div className="mt-2 space-y-1.5 rounded-md bg-muted/30 p-2 text-xs" data-lorry-sheet-lines>
      {sheet ? (
        <>
          <p className="font-medium text-foreground">{t("tripPlate", { plate: trip.vehicle_plate || sheet.vehicle_plate })}</p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <p>{t("tripDriver", { name: sheet.driver_name })}</p>
              <SignatureThumb url={sheet.driver_signature} label={t("driverSignature")} />
            </div>
            <div className="space-y-1">
              <p>{t("tripSite", { name: sheet.site_signer_name })}</p>
              <SignatureThumb url={sheet.site_signature} label={t("siteSignature")} />
            </div>
          </div>
          <p className="text-muted-foreground">
            {t("tripFilled", { name: sheet.filled_by_name, at: sheet.signed_at ? df.dateTime(sheet.signed_at) : "" })}
          </p>
        </>
      ) : null}
      {release ? (
        <p className="text-muted-foreground" data-lorry-released={release.incident_no}>
          {t("tripReleased", {
            number: release.incident_no,
            name: release.by,
            at: release.at ? df.dateTime(release.at) : "",
            count: release.photo_count,
          })}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ JB439 */

/** At most four exit photos per submission (the server holds the same number). */
export const EXIT_PHOTO_MAX = 4;
const EXIT_KINDS: DisposalSiteEvidenceKind[] = ["VEHICLE_EXIT", "GATE_PASS"];

/**
 * What the record offers for the next lorry's exit data (JB439, 客户 12-19 事项 1):
 * the server's `lorry_exit`, or - from an older backend - JB290's rule (open
 * while the job runs). `null`: the reader may not take the site's photographs.
 */
export function lorryExitStep(
  row: Pick<DisposalRequest, "status" | "trips" | "trips_closed_at" | "lorry_exit">,
  may: { submit: boolean },
): DisposalLorryExit | null {
  if (!may.submit) return null;
  if (row.lorry_exit) return row.lorry_exit.state === "closed" ? null : row.lorry_exit;
  if (lorrySheetStep(row, may) !== "open") return null;
  const lorry = nextLorry(row);
  return {
    state: "open",
    seq: lorry?.seq ?? extraLorrySeq(row),
    trip: lorry?.id ?? null,
    refill: Boolean(lorry?.sheet),
    photos_needed: true,
  };
}

/** Everything the one page still needs, in the page's order. */
export function lorryExitMissing(draft: {
  photos: number;
  photosNeeded: boolean;
  plate: string;
  driverName: string;
  driverSignature?: File;
  siteName: string;
  siteSignature?: File;
  location: boolean;
}): Array<"photos" | "location" | "plate" | "driverName" | "driverSignature" | "siteName" | "siteSignature"> {
  return [
    ...(draft.photosNeeded && draft.photos < 1 ? (["photos"] as const) : []),
    ...(!draft.location ? (["location"] as const) : []),
    ...lorrySheetMissing(draft),
  ];
}

/**
 * 【车辆出场：拍照、车牌和签名】 (JB439, 客户 12-19 事项 1):
 *
 *   「1. 将「拍车辆出场 / Gate Pass」和「填写车牌和签名」两个按钮合并为一个操作入口。
 *   2. 拍照、填写车牌、备注、司机及工地负责人签名，全部在同一个页面完成，一次性提交
 *   后台，避免重复操作。」
 *
 * One page, one submission: the exit photos (up to four, 车辆出场 / Gate Pass),
 * GPS on the phone, the optional note, the plate, the driver's name and
 * signature, the site person-in-charge's name and signature.
 */
export function LorryExitDialog({
  row,
  onClose,
  onSaved,
}: {
  row: DisposalRequest;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("jb439");
  const sheetWords = useTranslations("jb290");
  const field = useTranslations("fieldStaffPwa");
  const common = useTranslations("siteDisposal");
  const { user } = useAuth();
  const isFieldStaff = Boolean(user?.is_field_staff);
  const step = lorryExitStep(row, { submit: true });
  const seq = step?.seq ?? extraLorrySeq(row);
  const photosNeeded = step?.photos_needed ?? true;
  const [shots, setShots] = useState<Array<{ file: File; kind: DisposalSiteEvidenceKind }>>([]);
  const [location, setLocation] = useState<LocationValue | null>(null);
  const [note, setNote] = useState("");
  const [plate, setPlate] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverSignature, setDriverSignature] = useState<File | undefined>();
  const [siteName, setSiteName] = useState(user?.full_name ?? "");
  const [siteSignature, setSiteSignature] = useState<File | undefined>();
  // One id per page, kept across a retry (a resend is the same submission).
  const eventId = useRef(`exit-${crypto.randomUUID()}`);
  const full = shots.length >= EXIT_PHOTO_MAX;
  const save = useMutation({
    mutationFn: () =>
      submitDisposalLorryExit(row.id, {
        photos: shots,
        note: note.trim(),
        latitude: location?.latitude,
        longitude: location?.longitude,
        accuracy_m: location?.accuracy,
        vehicle_plate: normalisePlate(plate),
        driver_name: driverName.trim(),
        driver_signature: driverSignature as File,
        site_signer_name: siteName.trim(),
        site_signature: siteSignature as File,
        client_event_id: eventId.current,
      }),
    onSuccess: onSaved,
  });
  const missing = new Set(
    lorryExitMissing({
      photos: shots.length,
      photosNeeded,
      plate,
      driverName,
      driverSignature,
      siteName,
      siteSignature,
      location: isFieldStaff ? Boolean(location) : true,
    }),
  );
  const label = {
    photos: common("siteEvidence.photos"),
    location: common("field.gps"),
    plate: sheetWords("plate"),
    driverName: sheetWords("driverName"),
    driverSignature: sheetWords("driverSignature"),
    siteName: sheetWords("siteName"),
    siteSignature: sheetWords("siteSignature"),
  } as const;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-hidden sm:max-w-lg" data-lorry-exit-dialog>
        <DialogHeader className="shrink-0">
          <DialogTitle>{t("dialogTitle", { seq })}</DialogTitle>
          <DialogDescription>{t("dialogHelp", { reference: row.reference_no })}</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
          {step?.refill ? (
            <p className="rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm" data-lorry-exit-refill>
              {t("refillNote", { seq })}
            </p>
          ) : null}
          {!step?.trip && (row.trips ?? []).length > 0 ? (
            <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-lorry-exit-extra>
              {sheetWords("extraLorryNote", { seq })}
            </p>
          ) : null}
          <FieldWrapper
            label={label.photos}
            required={photosNeeded}
            optional={photosNeeded ? undefined : common("optional")}
            error={fieldError(save.error, "photos") ?? fieldError(save.error, "kinds")}
          >
            <p className="mb-2 text-xs text-muted-foreground">
              {common("siteEvidence.progress", { current: shots.length, max: EXIT_PHOTO_MAX })}
              {photosNeeded ? "" : ` · ${t("photosAlreadyIn")}`}
            </p>
            <div className="grid gap-3">
              {EXIT_KINDS.map((kind) => {
                const taken = shots.filter((shot) => shot.kind === kind);
                return (
                  <FieldCamera
                    key={kind}
                    label={common(kind === "VEHICLE_EXIT" ? "siteEvidence.vehicleExit" : "siteEvidence.gatePass")}
                    fileCount={taken.length}
                    file={taken[taken.length - 1]?.file}
                    adds
                    disabled={full}
                    onCapture={(file) =>
                      setShots((current) => (current.length >= EXIT_PHOTO_MAX ? current : [...current, { file, kind }]))
                    }
                    onClear={() => setShots((current) => current.filter((shot) => shot.kind !== kind))}
                  />
                );
              })}
            </div>
          </FieldWrapper>
          {isFieldStaff ? (
            <LocationField
              label={label.location}
              readyLabel={common("action.locationReady")}
              value={location}
              onChange={setLocation}
              required
              allowMissing
            />
          ) : null}
          <FieldWrapper label={common("siteEvidence.note")} optional={common("optional")}>
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={label.plate} required error={fieldError(save.error, "vehicle_plate")}>
            <Input
              value={plate}
              autoCapitalize="characters"
              onChange={(event) => setPlate(event.target.value)}
              onBlur={() => setPlate((value) => normalisePlate(value))}
            />
          </FieldWrapper>
          <FieldWrapper label={label.driverName} required error={fieldError(save.error, "driver_name")}>
            <Input value={driverName} onChange={(event) => setDriverName(event.target.value)} />
          </FieldWrapper>
          <FieldSignaturePad
            label={label.driverSignature}
            clearLabel={field("action.clearSignature")}
            required
            hint={sheetWords("driverHint")}
            value={driverSignature}
            onChange={setDriverSignature}
          />
          <FieldWrapper
            label={label.siteName}
            required
            hint={sheetWords("siteHint")}
            error={fieldError(save.error, "site_signer_name")}
          >
            <Input value={siteName} onChange={(event) => setSiteName(event.target.value)} />
          </FieldWrapper>
          <FieldSignaturePad
            label={label.siteSignature}
            clearLabel={field("action.clearSignature")}
            required
            value={siteSignature}
            onChange={setSiteSignature}
          />
        </div>
        <DialogFooter className="shrink-0">
          <Button variant="outline" onClick={onClose}>
            {common("action.cancel")}
          </Button>
          <Button
            data-lorry-exit-submit
            requires={(Object.keys(label) as Array<keyof typeof label>).map((key) => [!missing.has(key), label[key]] as const)}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The record's one button 【车辆出场：拍照、车牌和签名】 (JB439) - in place of
 * 【拍车辆出场 / Gate Pass】 and 【填写车牌和签名】. Once the 出门条 is approved
 * and the lorry's data is in, no button: 「第 N 车出场资料已随出门条批准锁定，
 * 只能查看」 (客户: 「隐藏或禁用相关操作按钮，只允许查看已批准的出场记录」).
 */
export function LorryExitButton({
  step,
  onOpen,
}: {
  step: DisposalLorryExit | null;
  onOpen: () => void;
}) {
  const t = useTranslations("jb439");
  const sheetWords = useTranslations("jb290");
  if (!step || step.state === "closed") return null;
  if (step.state === "locked") {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-success" data-lorry-exit-locked={step.seq ?? ""}>
        <Lock className="size-4" />
        {t("lockedMark", { seq: step.seq ?? "" })}
      </span>
    );
  }
  return (
    <>
      {step.refill && step.seq ? (
        <span className="inline-flex items-center gap-1 text-sm font-medium text-success" data-lorry-sheet-filled={step.seq}>
          <CheckCircle2 className="size-4" />
          {sheetWords("filledMark", { seq: step.seq })}
        </span>
      ) : null}
      <Button size="sm" data-lorry-exit-open onClick={onOpen}>
        {step.refill ? <PenLine /> : <Camera />}
        {step.refill ? t("actionRefill") : t("action")}
      </Button>
    </>
  );
}

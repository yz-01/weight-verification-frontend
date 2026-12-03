"use client";

/**
 * 材料取样 on the phone (JB334, 客户 12-03 事项 12 一).
 *
 * 「进场时取样：正常填写收货资料及数量，同时通过独立的取样拍照区域记录样品」 -
 * `DeliverySampling`, an optional section under the delivery's own photos: it
 * never touches them, and the samples go with the delivery when it is saved
 * (`createReceiptWithEvidence`, offline queue included).
 *
 * 「后期取样：选择原有材料进场记录，单独拍摄取样照片及填写备注，无需重新填写收货
 * 数量」 - `LaterSamplePanel`, from 现场记录: the project's deliveries (search by
 * number, material or date; newest first), the photos, a note and an optional
 * quantity. 「系统自动记录取样编号、取样人、时间及GPS位置」: the server numbers
 * it and stamps who and when; the phone sends its fix. 「取样数量为选填，不参与
 * 材料进场数量及成本统计」: the quantity is the sample's own.
 */

import { useMutation, useQuery } from "@tanstack/react-query";
import { FlaskConical, Loader2, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { LocationField } from "@/components/field-staff/location-field";
import { FieldCamera } from "@/components/shared/field-camera";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/hooks/use-debounce";
import { useUnitName } from "@/hooks/use-material-units";
import { ApiError } from "@/interfaces/api";
import type { DeliverySampleDraft, SampleReceiptOption } from "@/interfaces/material-sample";
import { useDateFormat } from "@/lib/dates";
import type { LocationValue } from "@/lib/field-location";
import { getOrCreateFieldDeviceId } from "@/services/field-access.service";
import { createLaterSample, getSampleReceipts } from "@/services/material-sample.service";

/** The most photos and samples, as the server takes them. */
export const SAMPLE_PHOTO_LIMIT = 10;
export const DELIVERY_SAMPLE_LIMIT = 5;

export function emptySample(unit = ""): DeliverySampleDraft {
  return { photos: [], quantity: "", unit, note: "" };
}

/** Photos of one sample: the app's camera only, as the delivery's own. */
function SamplePhotos({ photos, onChange }: { photos: File[]; onChange: (photos: File[]) => void }) {
  const t = useTranslations("jb334.phone");
  return (
    <div className="grid grid-cols-3 gap-2">
      {photos.map((file, index) => (
        <FieldCamera
          key={`${file.name}-${file.lastModified}-${index}`}
          label={t("photoNumber", { number: index + 1 })}
          file={file}
          fileCount={1}
          onCapture={(replacement) => onChange(photos.map((current, at) => (at === index ? replacement : current)))}
          onClear={() => onChange(photos.filter((_, at) => at !== index))}
        />
      ))}
      {photos.length < SAMPLE_PHOTO_LIMIT && (
        <FieldCamera
          label={t(photos.length ? "morePhoto" : "takePhoto")}
          fileCount={0}
          onCapture={(file) => onChange([...photos, file])}
        />
      )}
    </div>
  );
}

/** One sample's optional quantity + unit and note. */
function SampleFields({
  sample,
  onChange,
}: {
  sample: DeliverySampleDraft;
  onChange: (sample: DeliverySampleDraft) => void;
}) {
  const t = useTranslations("jb334.phone");
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
        <FieldWrapper label={t("quantity")} optional={t("optional")}>
          <Input
            className="h-12"
            type="number"
            min="0"
            step="0.001"
            inputMode="decimal"
            value={sample.quantity}
            onChange={(event) => onChange({ ...sample, quantity: event.target.value })}
          />
        </FieldWrapper>
        <FieldWrapper label={t("unit")}>
          <Input
            className="h-12"
            maxLength={20}
            value={sample.unit}
            onChange={(event) => onChange({ ...sample, unit: event.target.value })}
          />
        </FieldWrapper>
      </div>
      <p className="text-xs text-muted-foreground">{t("quantityNote")}</p>
      <FieldWrapper label={t("note")} optional={t("optional")}>
        <Textarea
          value={sample.note}
          maxLength={2000}
          onChange={(event) => onChange({ ...sample, note: event.target.value })}
        />
      </FieldWrapper>
    </>
  );
}

/**
 * 「取样拍照」 on the delivery's form: optional, its own box, under the
 * delivery's photos. A sample with no photo is not sent.
 */
export function DeliverySampling({
  value,
  onChange,
  unit = "",
}: {
  value: DeliverySampleDraft[];
  onChange: (next: DeliverySampleDraft[]) => void;
  unit?: string;
}) {
  const t = useTranslations("jb334.phone");
  // The delivery's unit, in words (「吨」, not 「TONNE」), as the sample's first guess.
  const unitName = useUnitName();
  const samples = value ?? [];
  const update = (index: number, sample: DeliverySampleDraft) =>
    onChange(samples.map((current, at) => (at === index ? sample : current)));
  return (
    <section className="space-y-3 rounded-xl border border-dashed p-3" data-testid="delivery-sampling">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <FlaskConical className="size-4" />
            {t("sectionTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("sectionHint")}</p>
        </div>
      </div>
      {samples.map((sample, index) => (
        <div key={index} className="space-y-2 rounded-lg border bg-card p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{t("sampleNumber", { number: index + 1 })}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange(samples.filter((_, at) => at !== index))}
              aria-label={t("remove")}
            >
              <Trash2 />
              {t("remove")}
            </Button>
          </div>
          <SamplePhotos photos={sample.photos} onChange={(photos) => update(index, { ...sample, photos })} />
          <SampleFields sample={sample} onChange={(next) => update(index, next)} />
        </div>
      ))}
      {samples.length < DELIVERY_SAMPLE_LIMIT && (
        <Button
          variant="outline"
          className="h-12 w-full"
          onClick={() => onChange([...samples, emptySample(unit ? unitName(unit) : "")])}
        >
          <Plus />
          {t(samples.length ? "addAnother" : "addSample")}
        </Button>
      )}
    </section>
  );
}

/** One delivery in the picker: number, material, date. */
export function receiptLabel(row: SampleReceiptOption, date: (value: string) => string): string {
  return [
    row.receipt_no,
    [row.material_name, row.material_specification].filter(Boolean).join(" · "),
    date(row.captured_at),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** 「后期取样」 from 现场记录. */
export function LaterSamplePanel({
  initialProject = "",
  onSaved,
}: {
  initialProject?: string;
  onSaved: () => void;
}) {
  const t = useTranslations("jb334.phone");
  const df = useDateFormat();
  const unitName = useUnitName();
  const [project, setProject] = useState(initialProject);
  const [searchText, setSearchText] = useState("");
  const search = useDebounce(searchText, 300);
  const [receipt, setReceipt] = useState<SampleReceiptOption | null>(null);
  const [line, setLine] = useState("");
  const [sample, setSample] = useState<DeliverySampleDraft>(emptySample());
  const [location, setLocation] = useState<LocationValue>();
  const [error, setError] = useState("");
  const [eventId] = useState(() => `later-sample-${crypto.randomUUID?.() ?? Date.now()}`);
  const receipts = useQuery({
    queryKey: ["material-samples", "receipts", project, search],
    queryFn: () => getSampleReceipts(project, search),
    enabled: Boolean(project),
  });
  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("receipt", receipt?.id ?? "");
      if (line) form.append("line", line);
      if (sample.quantity.trim()) {
        form.append("quantity", sample.quantity.trim());
        form.append("unit", sample.unit.trim());
      }
      if (sample.note.trim()) form.append("note", sample.note.trim());
      if (location && !("missing" in location)) {
        form.append("latitude", location.latitude);
        form.append("longitude", location.longitude);
        form.append("location_accuracy_m", location.accuracy);
      }
      form.append("client_event_id", eventId);
      form.append("device_id", getOrCreateFieldDeviceId());
      for (const photo of sample.photos) form.append("photos", photo);
      return createLaterSample(form);
    },
    onSuccess: () => onSaved(),
    onError: (reason) => setError(reason instanceof ApiError ? reason.message : t("failed")),
  });
  const lines = receipt?.lines ?? [];
  return (
    <div className="space-y-4 surface-panel rounded-xl p-4" data-testid="later-sample">
      <p className="text-sm text-muted-foreground">{t("laterHint")}</p>
      <FieldWrapper label={t("project")} required>
        <ProjectPicker
          value={project}
          onValueChange={(next) => {
            setProject(next);
            setReceipt(null);
            setLine("");
          }}
          placeholder={t("chooseProject")}
          className="h-12 w-full"
        />
      </FieldWrapper>
      <FieldWrapper label={t("receipt")} required hint={t("receiptHint")}>
        {receipt ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border bg-card p-3 text-sm">
            <span className="min-w-0 break-words font-medium">{receiptLabel(receipt, df.date)}</span>
            <Button variant="outline" size="sm" onClick={() => setReceipt(null)}>
              {t("change")}
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Input
              className="h-12"
              value={searchText}
              placeholder={t("searchHint")}
              onChange={(event) => setSearchText(event.target.value)}
              disabled={!project}
            />
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border bg-card" data-testid="sample-receipts">
              {(receipts.data ?? []).map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className="min-h-12 w-full px-3 py-2 text-left text-sm hover:bg-muted/60"
                    onClick={() => {
                      setReceipt(row);
                      setLine(row.lines.length > 1 ? "" : (row.lines[0]?.id ?? ""));
                      const first = row.lines[0]?.unit;
                      setSample((current) => ({ ...current, unit: current.unit || (first ? unitName(first) : "") }));
                    }}
                  >
                    {receiptLabel(row, df.date)}
                    {row.supplier_name ? (
                      <span className="block text-xs text-muted-foreground">{row.supplier_name}</span>
                    ) : null}
                  </button>
                </li>
              ))}
              {receipts.isSuccess && (receipts.data ?? []).length === 0 && (
                <li className="px-3 py-2 text-sm text-muted-foreground">{t("noReceipts")}</li>
              )}
            </ul>
            <QueryFailedNote query={receipts} what={t("receipt")} />
          </div>
        )}
      </FieldWrapper>
      {lines.length > 1 && (
        <FieldWrapper label={t("line")} required>
          <div className="grid gap-2">
            {lines.map((row) => (
              <Button
                key={row.id}
                variant={line === row.id ? "default" : "outline"}
                className="h-12 justify-start whitespace-normal text-left"
                onClick={() => setLine(row.id)}
              >
                {[row.material_name, row.material_specification].filter(Boolean).join(" · ")}
              </Button>
            ))}
          </div>
        </FieldWrapper>
      )}
      <FieldWrapper label={t("photos")} required>
        <SamplePhotos photos={sample.photos} onChange={(photos) => setSample({ ...sample, photos })} />
      </FieldWrapper>
      <SampleFields sample={sample} onChange={setSample} />
      <LocationField
        label={t("location")}
        readyLabel={t("locationReady")}
        value={location ?? null}
        onChange={(fix) => setLocation(fix ?? undefined)}
        allowMissing
        required
      />
      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button
        className="h-12 w-full text-sm"
        requires={[
          [project, t("project")],
          [receipt, t("receipt")],
          [lines.length <= 1 || line, t("line")],
          [sample.photos.length >= 1, t("photos")],
          [location, t("location")],
        ]}
        disabled={save.isPending}
        onClick={() => {
          setError("");
          save.mutate();
        }}
      >
        {save.isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />}
        {t("save")}
      </Button>
    </div>
  );
}

/** The 现场记录 tile's icon for 「后期取样」. */
export { FlaskConical as SamplingIcon };

/** The 现场记录 tile's name for 「后期取样」. */
export function useSamplingTile(): string {
  const t = useTranslations("jb334.phone");
  return t("tile");
}

/**
 * 材料取样 (JB334, 客户 12-03 事项 12): the office's list and one sample, and
 * the phone's 「后期取样」. 「进场时取样」 goes with the delivery's own form
 * (`createReceiptWithEvidence`), and 「材料检测」 is `fileInspection`.
 */
import type { Paginated } from "@/interfaces/api";
import type { DeliverySampleDraft, MaterialSample, SampleReceiptOption } from "@/interfaces/material-sample";
import { api, toastSuccess } from "@/services/api-client";

export interface SampleListQuery {
  project?: string;
  search?: string;
  material?: string;
  spec?: string;
  supplier?: string;
  receipt_no?: string;
  receipt?: string;
  date_from?: string;
  date_to?: string;
  test_state?: string;
  page?: number;
  page_size?: number;
}

export function getMaterialSamples(query: SampleListQuery): Promise<Paginated<MaterialSample>> {
  const params = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== "" && value !== "all"),
  );
  return api.get<Paginated<MaterialSample>>("/api/material-samples/get_samples/", params);
}

export function getMaterialSample(id: string): Promise<MaterialSample> {
  return api.get<MaterialSample>(`/api/material-samples/${id}/get_sample/`);
}

/** The phone's picker: the project's deliveries, newest first. */
export function getSampleReceipts(project: string, search = ""): Promise<SampleReceiptOption[]> {
  return api.get<SampleReceiptOption[]>("/api/material-samples/sample_receipts/", {
    project,
    ...(search.trim() ? { search: search.trim() } : {}),
  });
}

/** 「后期取样」: photographs, a note and an optional quantity, saved now. */
export async function createLaterSample(form: FormData): Promise<MaterialSample> {
  const sample = await api.post<MaterialSample>("/api/material-samples/create_sample/", form);
  toastSuccess("jb334.toast.saved");
  return sample;
}

/**
 * 「进场时取样」: the samples' parts of the delivery's own multipart - one
 * `samples` JSON list and each sample's photos as `sample_photos_<n>`.
 */
export function appendDeliverySamples(data: FormData, samples: readonly DeliverySampleDraft[] | undefined): void {
  const kept = (samples ?? []).filter((sample) => sample.photos.length > 0);
  if (kept.length === 0) return;
  data.append(
    "samples",
    JSON.stringify(
      kept.map((sample) => ({
        quantity: sample.quantity.trim(),
        unit: sample.quantity.trim() ? sample.unit : "",
        note: sample.note.trim(),
        line: "1",
      })),
    ),
  );
  kept.forEach((sample, index) => {
    for (const photo of sample.photos) data.append(`sample_photos_${index}`, photo);
  });
}

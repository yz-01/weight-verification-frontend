/**
 * 材料取样 (JB334, 客户 12-03 事项 12): one sample, linked to the delivery
 * (材料进场) it was taken from, with its test reports in date order.
 */

/** 检测结果 over the sample's reports: 未检测 / 合格 / 不合格 / 部分. */
export type SampleTestState = "UNTESTED" | "PASS" | "FAIL" | "PARTIAL";

/** 进场时取样 / 后期取样. */
export type SampleSource = "AT_DELIVERY" | "LATER";

export interface SampleReport {
  id: string;
  document: string;
  document_no: string;
  inspection_no: string;
  result: "PASS" | "FAIL";
  inspector: string;
  inspected_on: string;
  report_date: string | null;
  note: string;
  confirmed_by_name: string;
  confirmed_at: string | null;
}

export interface SamplePhoto {
  id: string;
  url: string | null;
  taken_at: string | null;
}

export interface MaterialSample {
  id: string;
  sample_no: string;
  project: string;
  project_name: string;
  receipt: string;
  receipt_no: string;
  receipt_at: string;
  supplier_name: string;
  line: string | null;
  material_name: string;
  material_specification: string;
  source: SampleSource;
  quantity: string | null;
  unit: string;
  note: string;
  taken_at: string;
  taken_by_name: string;
  latitude: string | null;
  longitude: string | null;
  test_state: SampleTestState;
  reports: SampleReport[];
  photo_count: number;
  /** The list: the first photo. */
  cover_url?: string | null;
  /** The detail: every photo, watermarked. */
  photos?: SamplePhoto[];
}

/** A delivery a later sample can be taken from (the phone's picker). */
export interface SampleReceiptOption {
  id: string;
  receipt_no: string;
  material_name: string;
  material_specification: string;
  supplier_name: string;
  captured_at: string;
  lines: {
    id: string;
    position: number;
    material_name: string;
    material_specification: string;
    unit: string;
  }[];
}

/** One sample taken with the delivery (进场时取样), sent with the 材料进场 form. */
export interface DeliverySampleDraft {
  /** Photographs, from the app's camera. */
  photos: File[];
  quantity: string;
  unit: string;
  note: string;
}

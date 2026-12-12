import { appendPhotoTimes } from "@/lib/photo-meta";
import type { ListQuery } from "@/interfaces/api";
import type {
  RecyclerOption,
  WasteCategory,
  WasteOutgoingOptions,
  WasteOutgoingRecord,
  WasteOutgoingTotals,
  WasteTracking,
} from "@/interfaces/waste-outgoing";
import type { WasteDispatch } from "@/interfaces/contractor";
import { api, download, toastSuccess } from "@/services/api-client";
import {
  exportBody,
  exportQuery,
  type ExportRequest,
} from "@/services/contractor.service";

export const getWasteCategories = (query: ListQuery = {}) =>
  api.list<WasteCategory>("/api/waste-categories/get_categories/", query);

/** Categories plus the unit list, for the record form's pickers. */
/** The pickers' categories: the company list and, with a project, its own groups' (I11). */
export const getWasteOutgoingOptions = (project?: string) =>
  api.get<WasteOutgoingOptions>("/api/waste-categories/get_options/", project ? { project } : {});

export const createWasteCategory = async (payload: {
  /** Left out: the server numbers it (JB102, 「分类编号全部自动生成」). */
  code?: string;
  name: string;
  /** 中文名称 / 英文名称 (JB323): at least one. */
  name_zh?: string;
  name_en?: string;
  dispatch_type: string;
  description?: string;
  sort_order?: number;
  /** A project's own 分类组 (I11); left out - the company-wide list. */
  group?: string;
  /** Two levels (I11): the category it goes under. */
  parent?: string;
}) => {
  const row = await api.post<WasteCategory>(
    "/api/waste-categories/create_category/",
    payload,
  );
  toastSuccess("wasteOutgoing.toast.categorySaved");
  return row;
};

export const updateWasteCategory = async (
  id: string,
  payload: Partial<{
    name: string;
    name_zh: string;
    name_en: string;
    dispatch_type: string;
    description: string;
    sort_order: number;
    is_active: boolean;
  }>,
) => {
  const row = await api.patch<WasteCategory>(
    `/api/waste-categories/${id}/update_category/`,
    payload,
  );
  toastSuccess("wasteOutgoing.toast.categorySaved");
  return row;
};

/**
 * Remove a category outright.
 *
 * Refused for the seven the customer named and for any category records
 * already cite - deactivating is the supported way to retire those, because a
 * record pointing at a category the picker no longer offers reads as corrupt
 * data rather than as history.
 */
export const deleteWasteCategory = async (id: string) => {
  await api.delete(`/api/waste-categories/${id}/delete_category/`);
  toastSuccess("wasteOutgoing.toast.categoryRemoved");
};

/**
 * Hand over the waste list as it stands on screen.
 *
 * Same rule as every other export here: the filters go as query parameters
 * and the API renders the filtered queryset, so the file matches the screen
 * rather than being a second, differently scoped query.
 */
export function exportWasteOutgoingRecords(request: ExportRequest): Promise<void> {
  return download("/api/waste-outgoing/export_records/", {
    method: "POST",
    query: exportQuery(request),
    // Shared body, so the per-unit totals the screen asks for reach the PDF.
    body: exportBody(request),
    fallbackFilename: `waste-outgoing.${request.format}`,
  });
}

/** 8.2.12-B: query by date, project, recycler, category and status. */
export const getWasteOutgoingRecords = (query: ListQuery = {}) =>
  api.list<WasteOutgoingRecord>("/api/waste-outgoing/get_records/", query);

export const getWasteOutgoingRecord = (id: string) =>
  api.get<WasteOutgoingRecord>(`/api/waste-outgoing/${id}/get_record/`);

export const getWasteOutgoingTotals = (project?: string) =>
  api.get<WasteOutgoingTotals>(
    "/api/waste-outgoing/get_totals/",
    project ? ({ project } as ListQuery) : undefined,
  );

export const getWasteTracking = (id: string) =>
  api.get<WasteTracking>(`/api/waste-outgoing/${id}/get_tracking/`);

/**
 * 8.2.1: record waste leaving site.
 *
 * Multipart because the photographs are the substance of the record, not an
 * attachment to it: the server refuses a collection request that has none.
 * `client_event_id` makes the upload idempotent, so a phone that retries on a
 * flaky site connection does not file the same waste twice.
 */
export async function createWasteOutgoingRecord(input: {
  project: string;
  category: string;
  quantity?: string;
  unit?: string;
  note?: string;
  latitude?: string;
  longitude?: string;
  device_id?: string;
  client_event_id?: string;
  field_task?: string;
  pickup_address?: string;
  /** What it is, when the category is the fixed 「其他」 (I10, ID43). */
  other_name?: string;
  photos: File[];
}): Promise<WasteOutgoingRecord> {
  const data = new FormData();
  data.append("project", input.project);
  data.append("category", input.category);
  for (const key of [
    "quantity",
    "unit",
    "note",
    "latitude",
    "longitude",
    "device_id",
    "client_event_id",
    "field_task",
    "pickup_address",
  ] as const) {
    const value = input[key];
    if (value) data.append(key, value);
  }
  for (const file of input.photos) data.append("photos", file);
  // When each was taken, so a queued record is not dated at sync.
  appendPhotoTimes(data, input.photos);
  const row = await api.post<WasteOutgoingRecord>(
    "/api/waste-outgoing/create_record/",
    data,
  );
  toastSuccess("wasteOutgoing.toast.recorded");
  return row;
}

export async function addWasteOutgoingPhotos(
  id: string,
  photos: File[],
  caption = "",
): Promise<WasteOutgoingRecord> {
  const data = new FormData();
  for (const file of photos) data.append("photos", file);
  if (caption) data.append("caption", caption);
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/add_photos/`,
    data,
  );
  toastSuccess("wasteOutgoing.toast.photosAdded");
  return row;
}

/**
 * 8.2.2: raise the collection request.
 *
 * The site contact and GPS are bound by the server from the project, so this
 * sends nothing unless the clerk deliberately overrides them.
 */
export async function submitWasteCollectionRequest(
  id: string,
  overrides: { site_contact_name?: string; site_contact_phone?: string } = {},
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/submit_request/`,
    overrides,
  );
  toastSuccess("wasteOutgoing.toast.submitted");
  return row;
}

/**
 * The people this company has authorised to decide these applications - for
 * one application (`record`), only those who can open its project, the rule
 * the server holds 转交 to (JB206-4, Lucas 11-16 audit).
 */
export function getWasteOutgoingDelegateOptions(record?: string): Promise<{
  /** `role_code` names a seeded role in the reader's language (`roleLabel`). */
  results: { id: string; name: string; role: string; role_code?: string }[];
}> {
  return api.get("/api/waste-outgoing/get_delegate_options/", record ? { record } : {});
}

export async function delegateWasteOutgoingReview(
  id: string,
  user: string,
  note = "",
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/delegate_review/`,
    { user, note },
  );
  toastSuccess("wasteOutgoing.toast.handedOver");
  return row;
}

/**
 * 【提交总部审批】 (JB363, 客户 12-07 事项 22 / 23 / 26): the same application
 * becomes 「待总部审批」 and head office is told; it decides with
 * `reviewWasteOutgoingRequest`.
 */
export async function submitWasteOutgoingToHeadOffice(id: string, note = ""): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(`/api/waste-outgoing/${id}/submit_to_head_office/`, { note });
  toastSuccess("jb363.submit.done");
  return row;
}

export async function reviewWasteOutgoingRequest(
  id: string,
  decision: "APPROVED" | "RETURNED",
  note = "",
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/review_request/`,
    { decision, note },
  );
  toastSuccess(
    decision === "APPROVED"
      ? "wasteOutgoing.toast.approved"
      : "wasteOutgoing.toast.returned",
  );
  return row;
}

/** Only the recyclers this project is actually bound to. */
export const getRecyclerOptions = (id: string) =>
  api.get<{ rows: RecyclerOption[]; total: number }>(
    `/api/waste-outgoing/${id}/get_recycler_options/`,
  );

/** 8.2.2 steps 2-4: pick the bound recycler, raise the order, send it. */
export async function assignWasteRecycler(
  id: string,
  payload: {
    recycler: string;
    estimated_weight_kg?: string;
    description?: string;
    /** Left out and whatever the site recorded stands. */
    pickup_address?: string;
    /**
     * When the contractor wants it collected (T-226, D-111).
     *
     * The order is accepted the moment it is sent, so there is nobody to
     * negotiate with and the time belongs to whoever raises it. Optional: a
     * site with no preference is a real case, and inventing a date would put
     * a commitment on the order that nobody made.
     */
    collection_at?: string;
  },
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/assign_recycler/`,
    payload,
  );
  toastSuccess("wasteOutgoing.toast.ordered");
  return row;
}

/**
 * Take the order back from this recycler without killing the application
 * (T-319, D-223).
 *
 * 客户：「取消当前这家后申请退回『已批准』可重新下单给下一家，**原申请不作废**」.
 * Cancelling used to end the whole application, which meant somebody on site
 * photographed the load again.
 *
 * It does not choose the next recycler. That stays with `assignWasteRecycler`,
 * because the partnership gate lives on that path and a second route to
 * binding a recycler is a rule that will be changed in one place only.
 */
export async function reassignWasteRecycler(
  id: string,
  reason: string,
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/reassign_recycler/`,
    { reason },
  );
  toastSuccess("wasteOutgoing.toast.reassigned");
  return row;
}

/**
 * The recycler moves an accepted order's collection time (T-226, D-111).
 *
 * A proposal, not a decision. The contractor still confirms it through
 * `confirmWasteCollectionPlan` before a driver can be committed - D-111 moved
 * acceptance, not that gate.
 */
export async function proposeWasteCollectionTime(
  dispatchId: string,
  input: { collectionAt: string; note?: string },
): Promise<void> {
  await api.post(`/api/dispatches/${dispatchId}/propose_collection_time/`, {
    collection_at: input.collectionAt,
    note: input.note ?? "",
  });
  toastSuccess("incoming.toast.collectionProposed");
}

/**
 * JB407 (客户 12-12b 事项2): the yard's order window saves a collection time.
 *
 * The server decides what it means: the time already standing → nothing
 * changes; an order the site sent without a time → the yard's time is agreed
 * (派车 opens at once); a different time → a change the site confirms. The
 * order comes back as it now is, and the toast says which happened.
 * `quiet` when it runs inside 【派车】, which says its own result.
 */
export async function saveCollectionTime(
  dispatchId: string,
  input: { collectionAt: string; note?: string },
  options: { quiet?: boolean } = {},
): Promise<WasteDispatch> {
  const dispatch = await api.post<WasteDispatch>(
    `/api/dispatches/${dispatchId}/propose_collection_time/`,
    { collection_at: input.collectionAt, note: input.note ?? "" },
  );
  if (!options.quiet) {
    toastSuccess(
      dispatch.confirmed_collection_at ? "jb407.toast.timeSaved" : "incoming.toast.collectionProposed",
    );
  }
  return dispatch;
}

export async function confirmWasteCollectionPlan(
  dispatchId: string,
  input: { confirmedCollectionAt: string; note?: string },
): Promise<void> {
  await api.post(
    `/api/dispatches/${dispatchId}/confirm_collection_plan/`,
    {
      confirmed_collection_at: input.confirmedCollectionAt,
      confirmed_collection_note: input.note ?? "",
    },
  );
  toastSuccess("wasteOutgoing.toast.scheduleConfirmed");
}

export async function cancelWasteOutgoingRecord(
  id: string,
  reason: string,
): Promise<WasteOutgoingRecord> {
  const row = await api.post<WasteOutgoingRecord>(
    `/api/waste-outgoing/${id}/cancel_record/`,
    { reason },
  );
  toastSuccess("wasteOutgoing.toast.cancelled");
  return row;
}

import { ApiError } from "@/interfaces/api";
import type { AttendanceEvent } from "@/interfaces/site-operations";
import type { SafetyIncidentPayload } from "@/interfaces/site-operations";
import type { MaterialReceiptPayload } from "@/interfaces/contractor";
import type { SafetyIncident } from "@/interfaces/site-operations";
import type { TaskPositionEvent, TaskState } from "@/interfaces/recycler";
import {
  countOfflineJobs,
  deleteOfflineJob,
  getOfflineJobs,
  type HeldRainRecord,
  type OfflineJob,
  putOfflineJob,
  keptBlob,
  restoreFile,
  type StoredFile,
  storeFile,
} from "@/lib/offline-db";
import { compressPhoto } from "@/lib/photo-compression";
import { gateForRefusal } from "@/lib/platform-gate";
import { t } from "@/lib/i18n-runtime";
import { requestPersistentStorage } from "@/lib/original-photos";
import {
  PHOTO_LOST,
  refusalReason,
  type RefusalReason,
  wordRefusal,
} from "@/lib/queue-refusal";
import {
  api,
  toastOutcome,
  toastRefusal,
  toastSuccess,
  withOfflineProvenance,
  withoutErrorToasts,
  withoutSuccessToasts,
} from "@/services/api-client";
import { SUBMIT_OUTCOME_KEY } from "@/lib/upload-schedule";
import { createReceiptWithEvidence } from "@/services/contractor.service";
import {
  createDisposalRequest,
  createCategoryFieldSubmission,
  createConsultantFieldSubmission,
  createMaterialOutgoing,
  createSiteProgressRecord,
  applyEquipmentExit,
  recordEquipmentEntry,
  recordEquipmentExit,
  recordEquipmentExitHandover,
  recordEquipmentMovement,
  returnMaterialOutgoingProcessing,
} from "@/services/contractor-ops.service";
import {
  createSafetyIncident,
  postHazardMessage,
  submitSafetyRectification,
} from "@/services/site-operations.service";
import { createGateIncident } from "@/services/site-access.service";
import type { GateIncidentDetail, GateIncidentPayload } from "@/interfaces/site-access";
import { createWasteOutgoingRecord } from "@/services/waste-outgoing.service";
import { createSundryClaim } from "@/services/sundry-claim.service";
import { clockDriverLink } from "@/services/driver-clock.service";
import { uploadEquipmentHoursPhoto } from "@/services/equipment-hours.service";
import { createRainRecord } from "@/services/rain-records.service";
import { rainJobId, rainJobPayload } from "@/lib/rain-record";
import type { DeliverySampleDraft } from "@/interfaces/material-sample";
import type {
  EquipmentHoursPhotoDraft,
  EquipmentHoursUpload,
} from "@/interfaces/equipment-hours";
import {
  cleanupSettledDriverSnapshots,
  recordDriverTaskPhotoLocally,
  recordDriverTaskTransitionLocally,
} from "@/services/driver-offline.service";

export const OFFLINE_QUEUE_CHANGED = "mse:offline-queue-changed";

interface AttendanceDraft {
  project: string;
  event: AttendanceEvent;
  note?: string;
  latitude?: string;
  longitude?: string;
  locationAccuracyM?: string;
  photo?: File;
}

interface TaskTransitionDraft {
  taskId: string;
  state: TaskState;
  latitude?: string;
  longitude?: string;
  notes?: string;
  reason?: string;
}

interface TaskPositionDraft {
  taskId: string;
  eventType?: TaskPositionEvent;
  latitude: string;
  longitude: string;
  accuracyM?: string;
  originalOccurredAt?: string;
}

interface FieldTaskPhotoDraft {
  taskId: string;
  file: File;
  caption?: string;
  latitude?: string;
  longitude?: string;
  accuracyM?: string;
  deviceId?: string;
}

interface MaterialReceiptDraft {
  receipt: MaterialReceiptPayload;
  signature?: File;
  supplierSignature?: File;
  deliveryNotePhoto?: File;
  sitePhotos: File[];
  deviceId: string;
  /** JB334 「进场时取样」: sent with the delivery, filed with it. */
  samples?: DeliverySampleDraft[];
}

export type OfflineSubmission = "uploaded" | "queued";

export type SafetyRectificationSubmission = { status: "uploaded" } | { status: "queued" };

export type SafetyRectificationDraft = Omit<
  Extract<OfflineJob, { kind: "SAFETY_RECTIFICATION" }>["payload"],
  "images" | "attachments" | "incidentId"
> & { images: File[]; attachments?: File[] };

/**
 * What the server is sent for a queued rectification: the job's own copies
 * of its photos. Its files follow, one job each (``hazardFileJobs``).
 */
export function rectificationRequest(job: Extract<OfflineJob, { kind: "SAFETY_RECTIFICATION" }>) {
  const { incidentId: _incident, images, attachments: _files, ...rest } = job.payload;
  return { ...rest, images: images.map(restoreFile), attachments: [] as File[] };
}

type HazardFileJob = Extract<OfflineJob, { kind: "HAZARD_FILE" }>;

/**
 * A report's or a rectification's files as their own jobs (P-phonefix), once
 * the report itself is on the server. Each carries the id the server gives a
 * file sent inside the report - ``<report id>:<prefix>:<n>`` - so a replay,
 * or a report queued by an older version that sent its files along, adds no
 * second copy. The job ids are fixed too: queued twice, a file is one job.
 */
export function hazardFileJobs(
  ownerId: string,
  incidentId: string,
  reportEventId: string,
  prefix: "attachment" | "rectification-attachment",
  files: readonly StoredFile[],
  queuedAt: string,
): HazardFileJob[] {
  return files.map((file, index) => ({
    id: `hazard-file-job-${reportEventId}-${prefix}-${index}`,
    ownerId,
    kind: "HAZARD_FILE",
    queuedAt,
    attempts: 0,
    lastError: "",
    payload: {
      incidentId,
      client_event_id: `${reportEventId}:${prefix}:${index}`,
      file,
    },
  }));
}

async function queueHazardFiles(jobs: readonly HazardFileJob[]): Promise<void> {
  if (jobs.length === 0) return;
  for (const job of jobs) await putOfflineJob(job);
  notifyQueueChanged();
  await requestBackgroundSync();
}

/**
 * Queue a report's files after it, and say they are still on their way: the
 * phone's 「已送到办公室」. (The office form sends its files with the item and
 * never comes here - 11-19 audit JB223 F1.)
 */
async function followWithFiles(jobs: readonly HazardFileJob[]): Promise<void> {
  if (jobs.length === 0) return;
  await queueHazardFiles(jobs);
  toastOutcome("offline.filesFollow", { count: jobs.length });
}

export type SafetyIncidentSubmission =
  | { status: "uploaded"; incident: SafetyIncident }
  | { status: "queued" };

function newId(prefix: string): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${id}`;
}

/**
 * One id for one press, shared by the online attempt and the queued retry.
 *
 * A request that reached the server and lost its answer on the way back looks
 * like a dead network. If the queue then minted its own id, the replay would
 * be a second trip, not the same one (F-463).
 */
export function newClientEventId(prefix: string): string {
  return newId(prefix);
}

function isNetworkFailure(error: unknown): boolean {
  return error instanceof ApiError && error.isNetwork;
}

/**
 * A photo as the queue keeps it: at upload size (A5, A9).
 *
 * Done here, where every capture screen's photos enter the queue, rather than
 * screen by screen - so a new screen cannot forget it. The online attempt
 * sends the job's copy too, so both paths upload the small one. Signatures
 * are not photos and are stored as drawn.
 */
async function storePhoto(file: File): Promise<StoredFile> {
  // Ask the phone to keep this app's storage when space runs low, so a photo
  // waiting for the network is not cleared under it (客户 11-06). Asked
  // silently; iOS may still decline, which the bytes-in-the-record keeping
  // and the three-way read are for.
  void requestPersistentStorage();
  return storeFile(await compressPhoto(file));
}

function storePhotos(files: File[]): Promise<StoredFile[]> {
  return Promise.all(files.map(storePhoto));
}

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OFFLINE_QUEUE_CHANGED));
  }
}

async function requestBackgroundSync(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    // getRegistration, not `.ready`: `.ready` never resolves when no
    // service worker is registered (dev unregisters it), and awaiting it
    // here left every enqueue hanging with its dialog stuck on a spinner.
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) return;
    const syncRegistration = registration as ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    };
    await syncRegistration.sync?.register("mse-offline-sync");
  } catch {
    // The online listener remains the cross-browser fallback.
  }
}

/**
 * Jobs this tab has queued in the last few minutes, so the 挂号 (pending
 * slot, D-259) that submitted one can claim it and keep showing 「等待上传」
 * until that exact job has really been uploaded.
 *
 * Recorded here rather than returned from every `submit*OfflineAware`,
 * because those return `"uploaded" | "queued"` to twenty callers and the slot
 * is the only one that needs the id.
 */
const recentlyQueued: Array<{ id: string; kind: OfflineJob["kind"]; at: number }> = [];

/** The newest unclaimed job of one of these kinds queued in the last two minutes. */
export function claimQueuedJob(kinds: readonly OfflineJob["kind"][]): string | null {
  const cutoff = Date.now() - 120_000;
  for (let index = recentlyQueued.length - 1; index >= 0; index -= 1) {
    const entry = recentlyQueued[index];
    if (entry.at < cutoff) break;
    if (kinds.includes(entry.kind)) {
      recentlyQueued.splice(index, 1);
      return entry.id;
    }
  }
  return null;
}

/** Where one queued job stands, as a 挂号 chip shows it. */
export interface QueuedJobState {
  waiting: boolean;
  attempts: number;
  lastError: string;
  /** The server refused it: no longer retried by itself (A9). */
  needsAttention: boolean;
}

/** Whether a queued job is still waiting, and why it last failed if it did. */
export async function queuedJobState(ownerId: string, id: string): Promise<QueuedJobState> {
  const job = (await getOfflineJobs(ownerId)).find((entry) => entry.id === id);
  return job
    ? {
        waiting: true,
        attempts: job.attempts,
        lastError: job.lastError,
        needsAttention: Boolean(job.needsAttention),
      }
    : { waiting: false, attempts: 0, lastError: "", needsAttention: false };
}

async function enqueue(job: OfflineJob): Promise<OfflineSubmission> {
  recentlyQueued.push({ id: job.id, kind: job.kind, at: Date.now() });
  if (recentlyQueued.length > 50) recentlyQueued.shift();
  await putOfflineJob(job);
  notifyQueueChanged();
  await requestBackgroundSync();
  // Not on the server yet, whatever the screen did: 「已暂存，等待上传」.
  toastOutcome(SUBMIT_OUTCOME_KEY.queued);
  return "queued";
}

function appendAttendance(
  data: FormData,
  job: Extract<OfflineJob, { kind: "ATTENDANCE" }>,
) {
  const payload = job.payload;
  data.append("project", payload.project);
  data.append("event", payload.event);
  data.append("note", payload.note);
  data.append("client_event_id", payload.clientEventId);
  data.append("original_occurred_at", payload.originalOccurredAt);
  if (payload.latitude) data.append("latitude", payload.latitude);
  if (payload.longitude) data.append("longitude", payload.longitude);
  if (payload.locationAccuracyM) {
    data.append("location_accuracy_m", payload.locationAccuracyM);
  }
  if (payload.photo) data.append("photo", restoreFile(payload.photo));
}

/**
 * Send one queued job, carrying the moment it was created on this device.
 *
 * The stamp is set for the whole replay rather than passed to each call:
 * eleven of the fourteen job kinds reach the server through their own service
 * function, several of which build their own FormData, so an argument would
 * leave a new offline path unstamped the day it is written.
 */
async function uploadJob(job: OfflineJob): Promise<void> {
  return withOfflineProvenance(job.queuedAt, () => sendJob(job));
}

/**
 * A phone submit's online attempt: 「提交成功」 only once the server has
 * answered with the record - its photographs travel in the same request, so
 * that answer covers them too (Lucas 2026-10-09, point 4). A failure throws
 * and says nothing; the caller queues it, which says 「已暂存，等待上传」.
 */
async function submitNow<T>(send: () => Promise<T>): Promise<T> {
  const answer = await withoutSuccessToasts(send);
  toastOutcome(SUBMIT_OUTCOME_KEY.uploaded);
  return answer;
}

async function sendJob(job: OfflineJob): Promise<void> {
  if (job.kind === "ATTENDANCE") {
    const data = new FormData();
    appendAttendance(data, job);
    await api.post("/api/attendance/clock/", data, { silent: true });
    return;
  }

  if (job.kind === "TASK_TRANSITION") {
    const { taskId, originalOccurredAt, clientEventId, ...payload } =
      job.payload;
    await api.post(
      `/api/tasks/${taskId}/advance_task/`,
      {
        ...payload,
        client_event_id: clientEventId,
        original_occurred_at: originalOccurredAt,
      },
      { silent: true },
    );
    return;
  }

  if (job.kind === "TASK_PHOTO") {
    const data = new FormData();
    data.append("image", restoreFile(job.payload.file));
    data.append("kind", job.payload.kind);
    data.append("taken_at", job.payload.originalOccurredAt);
    data.append("client_event_id", job.payload.clientEventId);
    if (job.payload.latitude) data.append("latitude", job.payload.latitude);
    if (job.payload.longitude) data.append("longitude", job.payload.longitude);
    await api.post(`/api/tasks/${job.payload.taskId}/add_photo/`, data, {
      silent: true,
    });
    return;
  }

  if (job.kind === "TASK_POSITION") {
    await api.post(
      "/api/task-positions/record_position/",
      {
        task: job.payload.taskId,
        client_event_id: job.payload.clientEventId,
        event_type: job.payload.eventType,
        latitude: job.payload.latitude,
        longitude: job.payload.longitude,
        accuracy_m: job.payload.accuracyM,
        original_occurred_at: job.payload.originalOccurredAt,
      },
      { silent: true },
    );
    return;
  }

  if (job.kind === "FIELD_TASK_TRANSITION") {
    await api.post(
      `/api/field-tasks/${job.payload.taskId}/transition_task/`,
      {
        status: job.payload.status,
        note: job.payload.note,
        latitude: job.payload.latitude,
        longitude: job.payload.longitude,
        accuracy_m: job.payload.accuracyM,
        original_occurred_at: job.payload.originalOccurredAt,
        client_event_id: job.payload.clientEventId,
      },
      { silent: true },
    );
    return;
  }

  if (job.kind === "MATERIAL_RECEIPT") {
    await createReceiptWithEvidence({
      // Older queued jobs remain recoverable; the API reports a missing column.
      receipt: { ...job.payload.receipt, category: job.payload.receipt.category ?? "" },
      signature: job.payload.signature ? restoreFile(job.payload.signature) : undefined,
      supplierSignature: job.payload.supplierSignature ? restoreFile(job.payload.supplierSignature) : undefined,
      deliveryNotePhoto: job.payload.deliveryNotePhoto
        ? restoreFile(job.payload.deliveryNotePhoto)
        : undefined,
      sitePhotos: job.payload.sitePhotos.map(restoreFile),
      deviceId: job.payload.deviceId,
      samples: job.payload.samples?.map((sample) => ({ ...sample, photos: sample.photos.map(restoreFile) })),
    });
    return;
  }

  if (job.kind === "EQUIPMENT_MOVEMENT" && job.payload.apply_exit) {
    // 设备退场申请 (2026-10 I13): the same client_event_id on every retry, so
    // a resend is the same application.
    const apply = job.payload;
    await applyEquipmentExit({
      project: apply.project,
      equipment: apply.equipment,
      notes: apply.notes ?? "",
      latitude: apply.latitude,
      longitude: apply.longitude,
      accuracy_m: apply.accuracy_m,
      field_task: apply.field_task,
      original_occurred_at: apply.original_occurred_at,
      client_event_id: apply.client_event_id,
      photos: apply.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "EQUIPMENT_MOVEMENT" && job.payload.exit_handover && job.payload.movement) {
    // 现场实际退场 of an approved exit (I13): a replay of the same event is
    // answered with the exit already recorded.
    const handover = job.payload;
    await recordEquipmentExitHandover({
      movement: job.payload.movement,
      scanned_equipment: handover.scanned_equipment ?? "",
      equipment_typed: handover.equipment_typed || undefined,
      delivery_note_no: handover.delivery_note_no ?? "",
      supplier: handover.supplier,
      vehicle_plate: handover.vehicle_plate,
      latitude: handover.latitude,
      longitude: handover.longitude,
      accuracy_m: handover.accuracy_m,
      ocr_confirmed: handover.ocr_confirmed,
      ocr_proof: handover.ocr_proof,
      original_occurred_at: handover.original_occurred_at,
      client_event_id: handover.client_event_id,
      photos: handover.photos.map(restoreFile),
      delivery_note_photo: handover.delivery_note_photo
        ? restoreFile(handover.delivery_note_photo)
        : undefined,
      receiver_signature: handover.receiver_signature
        ? restoreFile(handover.receiver_signature)
        : undefined,
      supplier_signature: handover.supplier_signature
        ? restoreFile(handover.supplier_signature)
        : undefined,
    });
    return;
  }

  if (job.kind === "EQUIPMENT_MOVEMENT" && (job.payload.entry || job.payload.exit)) {
    // One movement is one machine (F3): no quantity, unit or application.
    // An entry; or a one-step exit an older build queued (Q27), which the
    // server now files as an exit application (I13). The job carries the
    // one client_event_id across every retry, so a resend is the same one.
    const entry = job.payload;
    const movement = {
      project: entry.project,
      equipment: entry.equipment || undefined,
      equipment_name: entry.equipment_name,
      registration_no: entry.registration_no,
      supplier: entry.supplier,
      delivery_note_no: entry.delivery_note_no ?? "",
      vehicle_plate: entry.vehicle_plate,
      notes: entry.notes,
      latitude: entry.latitude,
      longitude: entry.longitude,
      accuracy_m: entry.accuracy_m,
      ocr_confirmed: entry.ocr_confirmed,
      ocr_proof: entry.ocr_proof,
      field_task: entry.field_task,
      original_occurred_at: entry.original_occurred_at,
      client_event_id: entry.client_event_id,
      photos: entry.photos.map(restoreFile),
      delivery_note_photo: entry.delivery_note_photo
        ? restoreFile(entry.delivery_note_photo)
        : undefined,
      receiver_signature: entry.receiver_signature
        ? restoreFile(entry.receiver_signature)
        : undefined,
      supplier_signature: entry.supplier_signature
        ? restoreFile(entry.supplier_signature)
        : undefined,
    };
    // Both called by name, so the reachability guard sees the two routes.
    if (entry.exit) await recordEquipmentExit(movement);
    else await recordEquipmentEntry(movement);
    return;
  }

  if (job.kind === "EQUIPMENT_MOVEMENT") {
    await recordEquipmentMovement({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
      delivery_note_photo: job.payload.delivery_note_photo
        ? restoreFile(job.payload.delivery_note_photo)
        : undefined,
      receiver_signature: job.payload.receiver_signature
        ? restoreFile(job.payload.receiver_signature)
        : undefined,
      supplier_signature: job.payload.supplier_signature
        ? restoreFile(job.payload.supplier_signature)
        : undefined,
    });
    return;
  }

  if (job.kind === "SITE_PROGRESS") {
    await createSiteProgressRecord({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "MATERIAL_OUTGOING") {
    await createMaterialOutgoing({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "MATERIAL_OUTGOING_EXIT") {
    const exit = job.payload;
    await returnMaterialOutgoingProcessing(exit.outgoing, {
      photos: exit.photos.map(restoreFile),
      note: exit.note,
      latitude: exit.latitude,
      longitude: exit.longitude,
      returned_quantity: exit.returned_quantity,
      issued: exit.issued,
      site_signature: restoreFile(exit.site_signature),
      supplier_signature: restoreFile(exit.supplier_signature),
      vehicle_plate: exit.vehicle_plate,
      delivery_note_no: exit.delivery_note_no,
      supplier: exit.supplier,
      category: exit.category,
      client_event_id: exit.client_event_id,
    });
    return;
  }

  if (job.kind === "SUNDRY_CLAIM") {
    await createSundryClaim({
      ...job.payload,
      attachments: job.payload.attachments.map(restoreFile),
    });
    return;
  }

  if (job.kind === "WASTE_OUTGOING") {
    await createWasteOutgoingRecord({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "DISPOSAL_REQUEST") {
    await createDisposalRequest({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "SAFETY_INCIDENT") {
    // A report queued before X8 may still name somebody to confirm it. The
    // raiser confirms now and the server refuses anyone else, so the old
    // choice is dropped rather than losing the report.
    const { filesWithItem, ...payload } = job.payload;
    delete payload.confirmer;
    if (filesWithItem) {
      // The office's (11-19 audit JB223 F1): its files in the same request,
      // so the item never exists without them. Left empty, 发生时间 is the
      // moment the button was pressed, not a file's date (F2).
      await createSafetyIncident(
        {
          ...payload,
          occurred_at: payload.occurred_at || job.queuedAt,
          photos: job.payload.photos.map(restoreFile),
          attachments: (job.payload.attachments ?? []).map(restoreFile),
        },
        undefined,
        { dateFromPhotos: false },
      );
      return;
    }
    // The report and its photos first, so the office hears of it now; its
    // files follow as jobs of their own (P-phonefix).
    const incident = await createSafetyIncident({
      ...payload,
      photos: job.payload.photos.map(restoreFile),
      attachments: [],
    });
    await queueHazardFiles(
      hazardFileJobs(
        job.ownerId,
        incident.id,
        job.payload.client_event_id,
        "attachment",
        job.payload.attachments ?? [],
        job.queuedAt,
      ),
    );
    return;
  }

  if (job.kind === "SAFETY_RECTIFICATION") {
    await submitSafetyRectification(job.payload.incidentId, rectificationRequest(job));
    await queueHazardFiles(
      hazardFileJobs(
        job.ownerId,
        job.payload.incidentId,
        job.payload.client_event_id,
        "rectification-attachment",
        job.payload.attachments ?? [],
        job.queuedAt,
      ),
    );
    return;
  }

  if (job.kind === "HAZARD_FILE") {
    await postHazardMessage(job.payload.incidentId, {
      attachment: restoreFile(job.payload.file),
      attachment_name: job.payload.file.name,
      client_event_id: job.payload.client_event_id,
    });
    return;
  }

  if (job.kind === "CONSULTANT_SUBMISSION") {
    await createConsultantFieldSubmission({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "CATEGORY_EVIDENCE") {
    await createCategoryFieldSubmission({
      ...job.payload,
      photos: job.payload.photos.map(restoreFile),
    });
    return;
  }

  if (job.kind === "EQUIPMENT_HOURS_PHOTO") {
    await sendEquipmentHoursPhoto(job);
    return;
  }

  if (job.kind === "RAIN_RECORD") {
    await createRainRecord({
      ...job.payload,
      start_photo: restoreFile(job.payload.start_photo),
      end_photo: restoreFile(job.payload.end_photo),
    });
    return;
  }

  if (job.kind === "GATE_PHOTO") {
    const { photos, photo_meta, ...fields } = job.payload;
    await createGateIncident({
      ...fields,
      photos: photos.map((photo, index) => ({
        ...photo_meta[index],
        file: restoreFile(photo),
      })),
    });
    return;
  }

  if (job.kind === "DISPATCH_ACCEPT") {
    await api.post(
      `/api/dispatches/${job.payload.dispatchId}/accept_dispatch/`,
      {
        recycler_reference: job.payload.recyclerReference,
        proposed_collection_at: job.payload.proposedCollectionAt,
        proposed_collection_note: job.payload.proposedCollectionNote,
        client_event_id: job.payload.clientEventId,
      },
      { silent: true },
    );
    return;
  }

  if (job.kind === "DISPATCH_COLLECT") {
    await api.post(
      `/api/dispatches/${job.payload.dispatchId}/collect_dispatch/`,
      {
        recycler_reference: job.payload.recyclerReference,
        client_event_id: job.payload.clientEventId,
      },
      { silent: true },
    );
    return;
  }

  if (job.kind === "TRIP_ASSIGN") {
    await api.post(
      "/api/tasks/create_task/",
      {
        dispatch: job.payload.dispatchId || null,
        site: job.payload.site,
        vehicle: job.payload.vehicle || null,
        driver: job.payload.driver || null,
        driver_name: job.payload.driverName ?? "",
        driver_phone: job.payload.driverPhone ?? "",
        vehicle_plate: job.payload.vehiclePlate ?? "",
        scheduled_for: job.payload.scheduledFor,
        notes: job.payload.notes,
        client_event_id: job.payload.clientEventId,
      },
      { silent: true },
    );
    return;
  }

  const data = new FormData();
  data.append("image", restoreFile(job.payload.file));
  data.append("caption", job.payload.caption);
  data.append("captured_at", job.payload.capturedAt);
  data.append("client_event_id", job.payload.clientEventId);
  if (job.payload.latitude) data.append("latitude", job.payload.latitude);
  if (job.payload.longitude) data.append("longitude", job.payload.longitude);
  if (job.payload.accuracyM) data.append("accuracy_m", job.payload.accuracyM);
  if (job.payload.deviceId) data.append("device_id", job.payload.deviceId);
  await api.post(`/api/field-tasks/${job.payload.taskId}/add_photo/`, data, {
    silent: true,
  });
}

export async function submitAttendanceOfflineAware(
  ownerId: string,
  draft: AttendanceDraft,
): Promise<OfflineSubmission> {
  const now = new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "ATTENDANCE" }> = {
    id: newId("attendance-job"),
    ownerId,
    kind: "ATTENDANCE",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      project: draft.project,
      event: draft.event,
      note: draft.note ?? "",
      latitude: draft.latitude,
      longitude: draft.longitude,
      locationAccuracyM: draft.locationAccuracyM,
      originalOccurredAt: now,
      clientEventId: newId("attendance"),
      photo: draft.photo ? await storePhoto(draft.photo) : undefined,
    },
  };

  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() => uploadJob(job));
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitTaskTransitionOfflineAware(
  ownerId: string,
  draft: TaskTransitionDraft,
): Promise<OfflineSubmission> {
  const now = new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "TASK_TRANSITION" }> = {
    id: newId("task-transition-job"),
    ownerId,
    kind: "TASK_TRANSITION",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      ...draft,
      originalOccurredAt: now,
      clientEventId: newId("task-transition"),
    },
  };

  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await uploadJob(job);
      await recordDriverTaskTransitionLocally(
        ownerId,
        draft.taskId,
        draft.state,
      ).catch(() => undefined);
      await cleanupSettledDriverSnapshots(ownerId).catch(() => undefined);
      toastSuccess("tasks.toast.advanced");
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  const result = await enqueue(job);
  await recordDriverTaskTransitionLocally(
    ownerId,
    draft.taskId,
    draft.state,
  ).catch(() => undefined);
  return result;
}

export async function submitTaskPhotoOfflineAware(
  ownerId: string,
  taskId: string,
  file: File,
  kind = "LOADING",
  location: { latitude?: string; longitude?: string } = {},
): Promise<OfflineSubmission> {
  const now = new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "TASK_PHOTO" }> = {
    id: newId("task-photo-job"),
    ownerId,
    kind: "TASK_PHOTO",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      taskId,
      kind,
      originalOccurredAt: now,
      clientEventId: newId("task-photo"),
      latitude: location.latitude,
      longitude: location.longitude,
      file: await storePhoto(file),
    },
  };

  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() => uploadJob(job));
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  const result = await enqueue(job);
  await recordDriverTaskPhotoLocally(ownerId, taskId, kind).catch(
    () => undefined,
  );
  return result;
}

export async function submitTaskPositionOfflineAware(
  ownerId: string,
  draft: TaskPositionDraft,
): Promise<OfflineSubmission> {
  const occurredAt = draft.originalOccurredAt ?? new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "TASK_POSITION" }> = {
    id: newId("task-position-job"),
    ownerId,
    kind: "TASK_POSITION",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      taskId: draft.taskId,
      eventType: draft.eventType ?? "POSITION",
      latitude: draft.latitude,
      longitude: draft.longitude,
      accuracyM: draft.accuracyM,
      originalOccurredAt: occurredAt,
      clientEventId: newId("task-position"),
    },
  };

  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await uploadJob(job);
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitFieldTaskTransitionOfflineAware(
  ownerId: string,
  taskId: string,
  status: "IN_PROGRESS" | "SUBMITTED",
  location?: { latitude: string; longitude: string; accuracyM: string },
  note = "",
): Promise<OfflineSubmission> {
  const now = new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "FIELD_TASK_TRANSITION" }> = {
    id: newId("field-task-transition-job"),
    ownerId,
    kind: "FIELD_TASK_TRANSITION",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      taskId,
      status,
      note,
      latitude: location?.latitude,
      longitude: location?.longitude,
      accuracyM: location?.accuracyM,
      originalOccurredAt: now,
      clientEventId: newId("field-task-transition"),
    },
  };
  // This task's photos still in the queue go first (P-phonefix): its 提交完成
  // sent ahead of them would be refused for want of the photos the screen
  // already counted. So it waits behind them, in the same chain.
  const behindQueued = await getOfflineJobs(ownerId)
    .then((jobs) => jobs.some((waiting) => chainOf(waiting) === chainOf(job)))
    .catch(() => false);
  if (!behindQueued && typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await uploadJob(job);
      toastSuccess("contractorOps.toast.taskUpdated");
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitFieldTaskPhotoOfflineAware(
  ownerId: string,
  draft: FieldTaskPhotoDraft,
): Promise<OfflineSubmission> {
  const now = new Date().toISOString();
  const job: Extract<OfflineJob, { kind: "FIELD_TASK_PHOTO" }> = {
    id: newId("field-task-photo-job"),
    ownerId,
    kind: "FIELD_TASK_PHOTO",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      taskId: draft.taskId,
      caption: draft.caption ?? "",
      capturedAt: now,
      latitude: draft.latitude,
      longitude: draft.longitude,
      accuracyM: draft.accuracyM,
      deviceId: draft.deviceId,
      clientEventId: newId("field-task-photo"),
      file: await storePhoto(draft.file),
    },
  };
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() => uploadJob(job));
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitMaterialReceiptOfflineAware(
  ownerId: string,
  draft: MaterialReceiptDraft,
): Promise<OfflineSubmission> {
  const job: Extract<OfflineJob, { kind: "MATERIAL_RECEIPT" }> = {
    id: newId("material-receipt-job"),
    ownerId,
    kind: "MATERIAL_RECEIPT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      receipt: draft.receipt,
      signature: draft.signature ? await storeFile(draft.signature) : undefined,
      supplierSignature: draft.supplierSignature ? await storeFile(draft.supplierSignature) : undefined,
      deliveryNotePhoto: draft.deliveryNotePhoto
        ? await storePhoto(draft.deliveryNotePhoto)
        : undefined,
      sitePhotos: await storePhotos(draft.sitePhotos),
      deviceId: draft.deviceId,
      ...(draft.samples?.some((sample) => sample.photos.length > 0)
        ? {
            samples: await Promise.all(
              draft.samples
                .filter((sample) => sample.photos.length > 0)
                .map(async (sample) => ({ ...sample, photos: await storePhotos(sample.photos) })),
            ),
          }
        : {}),
    },
  };
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() => uploadJob(job));
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

async function submitCaptureJob(
  job: Extract<
    OfflineJob,
    {
      kind:
        | "EQUIPMENT_MOVEMENT"
        | "SITE_PROGRESS"
        | "MATERIAL_OUTGOING"
        | "MATERIAL_OUTGOING_EXIT"
        | "SUNDRY_CLAIM"
        | "WASTE_OUTGOING"
        | "DISPOSAL_REQUEST"
        | "SAFETY_INCIDENT"
        | "CONSULTANT_SUBMISSION"
        | "CATEGORY_EVIDENCE"
        | "GATE_PHOTO"
        | "RAIN_RECORD";
    }
  >,
): Promise<OfflineSubmission> {
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() => uploadJob(job));
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitEquipmentMovementOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "EQUIPMENT_MOVEMENT" }>["payload"],
    "photos" | "delivery_note_photo" | "receiver_signature" | "supplier_signature"
  > & {
    photos: File[];
    delivery_note_photo?: File;
    receiver_signature?: File;
    supplier_signature?: File;
  },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("equipment-movement-job"),
    ownerId,
    kind: "EQUIPMENT_MOVEMENT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      ...draft,
      photos: await storePhotos(draft.photos),
      delivery_note_photo: draft.delivery_note_photo
        ? await storePhoto(draft.delivery_note_photo)
        : undefined,
      receiver_signature: draft.receiver_signature
        ? await storeFile(draft.receiver_signature)
        : undefined,
      supplier_signature: draft.supplier_signature
        ? await storeFile(draft.supplier_signature)
        : undefined,
    },
  });
}

export async function submitSiteProgressOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "SITE_PROGRESS" }>["payload"],
    "photos"
  > & { photos: File[] },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("site-progress-job"),
    ownerId,
    kind: "SITE_PROGRESS",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, photos: await storePhotos(draft.photos) },
  });
}

/**
 * 【提交雨天记录】 (JB192): the held record's two photographs, sent together.
 *
 * Online it is sent now; with no signal it waits in the queue and goes by
 * itself (客户第 6 点: 「使用现有离线缓存功能」). Both photos go through
 * `storePhoto` like every other queued photo. The record's `client_event_id`
 * is the one made with the first photo, and the job's id is built from it,
 * so a second press, a retry or a replay is still the one record. A refusal
 * (a 4xx) is thrown to the screen, which keeps the held record and says why.
 */
export async function submitRainRecordOfflineAware(
  ownerId: string,
  record: HeldRainRecord,
  deviceId?: string,
): Promise<OfflineSubmission> {
  if (!record.end) throw new Error("The rain record has no second photo yet.");
  const [start, end] = await Promise.all([
    storePhoto(restoreFile(record.start.file)),
    storePhoto(restoreFile(record.end.file)),
  ]);
  return submitCaptureJob({
    id: rainJobId(record.clientEventId),
    ownerId,
    kind: "RAIN_RECORD",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: rainJobPayload(record, { start, end }, deviceId),
  });
}

export async function submitSundryClaimOfflineAware(
  ownerId: string,
  draft: Omit<Extract<OfflineJob, { kind: "SUNDRY_CLAIM" }>["payload"], "attachments"> & {
    attachments: File[];
  },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("sundry-claim-job"),
    ownerId,
    kind: "SUNDRY_CLAIM",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, attachments: await storePhotos(draft.attachments) },
  });
}

export async function submitMaterialOutgoingOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "MATERIAL_OUTGOING" }>["payload"],
    "photos"
  > & { photos: File[] },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("material-outgoing-job"),
    ownerId,
    kind: "MATERIAL_OUTGOING",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, photos: await storePhotos(draft.photos) },
  });
}

/**
 * 现场实际退场 of an approved return (2026-10 C9, Q29.3), online or queued.
 *
 * At the gate, where the signal often is not: the photos and both signatures
 * are stored with the job, so a send that cannot reach the server loses
 * nothing. `client_event_id` comes from the form (minted once, kept in its
 * draft) and rides the online attempt and every replay; the server answers a
 * replay of an exit it already has with that exit.
 */
export async function submitMaterialOutgoingExitOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "MATERIAL_OUTGOING_EXIT" }>["payload"],
    "photos" | "site_signature" | "supplier_signature"
  > & { photos: File[]; site_signature: File; supplier_signature: File },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("material-outgoing-exit-job"),
    ownerId,
    kind: "MATERIAL_OUTGOING_EXIT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      ...draft,
      photos: await storePhotos(draft.photos),
      // Signatures are stored as drawn, not compressed like photographs.
      site_signature: await storeFile(draft.site_signature),
      supplier_signature: await storeFile(draft.supplier_signature),
    },
  });
}

/**
 * Whether this phone already holds the actual exit of that approved machine
 * exit (2026-10 I13), or an application for that machine, waiting to go.
 */
export async function queuedEquipmentExit(
  ownerId: string,
  match: { movement?: string; equipment?: string },
): Promise<boolean> {
  return (await getOfflineJobs(ownerId)).some(
    (job) =>
      job.kind === "EQUIPMENT_MOVEMENT" &&
      ((match.movement !== undefined &&
        job.payload.exit_handover === true &&
        job.payload.movement === match.movement) ||
        (match.equipment !== undefined &&
          (job.payload.apply_exit === true || job.payload.exit === true) &&
          job.payload.equipment === match.equipment)),
  );
}

/** Whether this phone already holds an exit for that return, waiting to go. */
export async function queuedOutgoingExit(ownerId: string, outgoingId: string): Promise<boolean> {
  return (await getOfflineJobs(ownerId)).some(
    (job) => job.kind === "MATERIAL_OUTGOING_EXIT" && job.payload.outgoing === outgoingId,
  );
}

/**
 * Automatic GPS samples, sent as one batch.
 *
 * Deliberately not stamped with an offline creation time. That stamp exists to
 * separate "recorded on the spot, uploaded late" from "typed in hours after the
 * fact", and a GPS fix has no such gap: nobody back-fills a position, so its
 * occurrence time *is* its creation time and `original_occurred_at` already
 * carries it.
 */
async function uploadPositionBatch(
  jobs: Extract<OfflineJob, { kind: "TASK_POSITION" }>[],
): Promise<void> {
  if (jobs.length === 0) return;
  await api.post(
    "/api/task-positions/record_positions/",
    {
      task: jobs[0].payload.taskId,
      positions: jobs.map((job) => ({
        client_event_id: job.payload.clientEventId,
        event_type: job.payload.eventType,
        latitude: job.payload.latitude,
        longitude: job.payload.longitude,
        accuracy_m: job.payload.accuracyM,
        original_occurred_at: job.payload.originalOccurredAt,
      })),
    },
    { silent: true },
  );
}

export async function submitWasteOutgoingOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "WASTE_OUTGOING" }>["payload"],
    "photos"
  > & { photos: File[] },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("waste-outgoing-job"),
    ownerId,
    kind: "WASTE_OUTGOING",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, photos: await storePhotos(draft.photos) },
  });
}

export type GateIssueSubmission =
  | { status: "uploaded"; incident: GateIncidentDetail }
  | { status: "queued" };

async function gatePhotoJob(
  ownerId: string,
  draft: GateIncidentPayload,
): Promise<Extract<OfflineJob, { kind: "GATE_PHOTO" }>> {
  const { photos, ...fields } = draft;
  return {
    id: newId("gate-photo-job"),
    ownerId,
    kind: "GATE_PHOTO",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      ...fields,
      photos: await storePhotos(photos.map((photo) => photo.file)),
      photo_meta: photos.map(({ file, ...meta }) => {
        void file;
        return meta;
      }),
    },
  };
}

/**
 * 门岗拍照 (H12, HD5): sent now when the phone is online, queued with its
 * ``client_event_id`` otherwise, and sent once when the network is back.
 */
export async function submitGatePhotoOfflineAware(
  ownerId: string,
  draft: GateIncidentPayload,
): Promise<OfflineSubmission> {
  return submitCaptureJob(await gatePhotoJob(ownerId, draft));
}

/**
 * 「发送并沟通」 (I14, ID31): the same job, with the record handed back when
 * it reached the server, so the phone opens its conversation at once.
 * Offline it is queued like any gate photo and sent once; its people are
 * asked in when it lands, and 「沟通」 on it in the recent list opens the
 * conversation then.
 */
export async function submitGateIssueOfflineAware(
  ownerId: string,
  draft: GateIncidentPayload,
): Promise<GateIssueSubmission> {
  const job = await gatePhotoJob(ownerId, draft);
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      // The job's copies, so the online attempt sends the compressed photos.
      const { photos, photo_meta, ...fields } = job.payload;
      const incident = await submitNow(() =>
        withOfflineProvenance(job.queuedAt, () =>
          createGateIncident({
            ...fields,
            photos: photos.map((photo, index) => ({
              ...photo_meta[index],
              file: restoreFile(photo),
            })),
          }),
        ),
      );
      return { status: "uploaded", incident };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  await enqueue(job);
  return { status: "queued" };
}

export async function submitDisposalRequestOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "DISPOSAL_REQUEST" }>["payload"],
    "photos"
  > & { photos: File[] },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("disposal-request-job"),
    ownerId,
    kind: "DISPOSAL_REQUEST",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, photos: await storePhotos(draft.photos) },
  });
}

export async function submitSafetyIncidentOfflineAware(
  ownerId: string,
  draft: SafetyIncidentPayload & { client_event_id: string },
  /** An office item's sign-off PIN, checked before the upload (I29). */
  signOffPin?: string,
  /**
   * Raised on the office form (JB223; 11-19 audit F1, F2, F5): its files go
   * up inside the item's own request - a refused file is refused before the
   * item exists, and closing the browser cannot leave the item without them;
   * an empty 发生时间 is the server's now, never a file's date; and one toast
   * says it when everything is saved.
   */
  { fromOffice = false }: { fromOffice?: boolean } = {},
): Promise<SafetyIncidentSubmission> {
  const job: Extract<OfflineJob, { kind: "SAFETY_INCIDENT" }> = {
    id: newId("safety-incident-job"),
    ownerId,
    kind: "SAFETY_INCIDENT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      ...draft,
      photos: await storePhotos(draft.photos ?? []),
      attachments: await storePhotos(draft.attachments ?? []),
      ...(fromOffice ? { filesWithItem: true } : {}),
    },
  };
  if (typeof navigator !== "undefined" && navigator.onLine && fromOffice) {
    try {
      const photos = job.payload.photos.map(restoreFile);
      const attachments = (job.payload.attachments ?? []).map(restoreFile);
      const incident = await withoutSuccessToasts(() =>
        withOfflineProvenance(job.queuedAt, () =>
          createSafetyIncident({ ...draft, photos, attachments }, signOffPin, { dateFromPhotos: false }),
        ),
      );
      toastOutcome("safety.officeCreate.created", { count: photos.length + attachments.length });
      return { status: "uploaded", incident };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  } else if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      // The job's copies, so the online attempt sends the compressed photos.
      // The report and its photos only: the office hears of it at once. Its
      // files follow on their own, however slow the signal (P-phonefix).
      const incident = await submitNow(() =>
        withOfflineProvenance(job.queuedAt, () =>
          createSafetyIncident(
            {
              ...draft,
              photos: job.payload.photos.map(restoreFile),
              attachments: [],
            },
            signOffPin,
          ),
        ),
      );
      await followWithFiles(
        hazardFileJobs(
          ownerId,
          incident.id,
          draft.client_event_id,
          "attachment",
          job.payload.attachments ?? [],
          job.queuedAt,
        ),
      );
      return { status: "uploaded", incident };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  await enqueue(job);
  return { status: "queued" };
}

/**
 * 提交整改 (I37), online or queued. The draft carries ONE `client_event_id`
 * for the online attempt and every replay, so a lost answer, a retry, or a
 * queue replay can never post the fix twice. The fix and its photos go
 * first; its files wait in the same job until then and follow one job each
 * (P-phonefix), under ids derived from the fix's.
 */
export async function submitSafetyRectificationOfflineAware(
  ownerId: string,
  incidentId: string,
  draft: SafetyRectificationDraft,
): Promise<SafetyRectificationSubmission> {
  const job: Extract<OfflineJob, { kind: "SAFETY_RECTIFICATION" }> = {
    id: newId("safety-rectification-job"),
    ownerId,
    kind: "SAFETY_RECTIFICATION",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      ...draft,
      incidentId,
      images: await storePhotos(draft.images),
      attachments: await storePhotos(draft.attachments ?? []),
    },
  };
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await submitNow(() =>
        withOfflineProvenance(job.queuedAt, () => submitSafetyRectification(incidentId, rectificationRequest(job))),
      );
      await followWithFiles(
        hazardFileJobs(
          ownerId,
          incidentId,
          draft.client_event_id,
          "rectification-attachment",
          job.payload.attachments ?? [],
          job.queuedAt,
        ),
      );
      return { status: "uploaded" };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  await enqueue(job);
  return { status: "queued" };
}

function sendEquipmentHoursPhoto(
  job: Extract<OfflineJob, { kind: "EQUIPMENT_HOURS_PHOTO" }>,
): Promise<EquipmentHoursUpload> {
  const payload = job.payload;
  if (payload.driverLink) {
    // A driver's own link (J26): no account, the link's own endpoint.
    return clockDriverLink(payload.driverLink.token, {
      device: payload.driverLink.device,
      equipment: payload.equipment,
      kind: payload.kind ?? "START",
      photo: restoreFile(payload.photo),
      signature: payload.signature ? restoreFile(payload.signature) : undefined,
      capturedAt: payload.capturedAt,
      clientEventId: payload.clientEventId,
      latitude: payload.latitude,
      longitude: payload.longitude,
      locationAccuracyM: payload.locationAccuracyM,
      // JB355 扫码操作 / 预备司机: to 扫码开工 / 扫码收工.
      scanned: payload.scanned,
    });
  }
  return uploadEquipmentHoursPhoto({
    equipment: payload.equipment,
    kind: payload.kind,
    photo: restoreFile(payload.photo),
    signature: payload.signature ? restoreFile(payload.signature) : undefined,
    signatureRequired: payload.signatureRequired,
    capturedAt: payload.capturedAt,
    clientEventId: payload.clientEventId,
    latitude: payload.latitude,
    longitude: payload.longitude,
    locationAccuracyM: payload.locationAccuracyM,
    scanned: payload.scanned,
  });
}

export type EquipmentHoursSubmission =
  | { status: "uploaded"; upload: EquipmentHoursUpload }
  | { status: "queued" };

/**
 * When an equipment-hours photo was taken: the camera's moment when the
 * draft carries a readable one, never later than now (a phone clock is not
 * moved forward by a file), else now.
 */
export function equipmentHoursMoment(capturedAt: string | undefined, now: Date): string {
  const taken = capturedAt ? Date.parse(capturedAt) : Number.NaN;
  if (Number.isNaN(taken)) return now.toISOString();
  return new Date(Math.min(taken, now.getTime())).toISOString();
}

/**
 * 设备操作员工时 (2026-10 B15): one 开工 or 收工 photo of one machine.
 *
 * The moment of the photo is the shutter's (Q29.10), carried by the draft
 * from the camera and fixed here, on the phone - not when 发送 is pressed and
 * not when the queue finally reaches the server; the day's start and end are
 * counted from it. One `clientEventId` for the online attempt and every
 * replay, so a photo whose answer was lost on the way back is still one photo.
 */
export async function submitEquipmentHoursPhotoOfflineAware(
  ownerId: string,
  draft: EquipmentHoursPhotoDraft,
): Promise<EquipmentHoursSubmission> {
  const sentAt = new Date();
  const now = sentAt.toISOString();
  const job: Extract<OfflineJob, { kind: "EQUIPMENT_HOURS_PHOTO" }> = {
    id: newId("equipment-hours-job"),
    ownerId,
    kind: "EQUIPMENT_HOURS_PHOTO",
    queuedAt: now,
    attempts: 0,
    lastError: "",
    payload: {
      equipment: draft.equipment,
      equipmentLabel: draft.equipmentLabel,
      kind: draft.kind,
      capturedAt: equipmentHoursMoment(draft.capturedAt, sentAt),
      clientEventId: newId("equipment-hours"),
      latitude: draft.latitude,
      longitude: draft.longitude,
      locationAccuracyM: draft.locationAccuracyM,
      // Compressed on the way in, like every capture screen (A5, A9).
      photo: await storePhoto(draft.photo),
      // A pad's small PNG: kept as drawn.
      signature: await storeFile(draft.signature),
      signatureRequired: true,
      ...(draft.driverLink ? { driverLink: draft.driverLink } : {}),
      // JB355 扫码操作 / 预备司机: what the machine's QR said.
      ...(draft.scanned ? { scanned: draft.scanned } : {}),
    },
  };
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      const upload = await submitNow(() =>
        withOfflineProvenance(job.queuedAt, () => sendEquipmentHoursPhoto(job)),
      );
      return { status: "uploaded", upload };
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  await enqueue(job);
  return { status: "queued" };
}

export async function submitConsultantSubmissionOfflineAware(
  ownerId: string,
  draft: Omit<
    Extract<OfflineJob, { kind: "CONSULTANT_SUBMISSION" }>["payload"],
    "photos"
  > & { photos: File[] },
): Promise<OfflineSubmission> {
  return submitCaptureJob({
    id: newId("consultant-submission-job"),
    ownerId,
    kind: "CONSULTANT_SUBMISSION",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: { ...draft, photos: await storePhotos(draft.photos) },
  });
}

interface DispatchAcceptDraft {
  dispatchId: string;
  dispatchNo: string;
  recyclerReference: string;
  proposedCollectionAt: string;
  proposedCollectionNote?: string;
}

interface DispatchCollectDraft {
  dispatchId: string;
  dispatchNo: string;
  recyclerReference: string;
}

interface TripAssignDraft {
  dispatchId: string;
  dispatchNo: string;
  site: string;
  vehicle?: string;
  driver?: string;
  driverName?: string;
  driverPhone?: string;
  vehiclePlate?: string;
  scheduledFor?: string | null;
  notes?: string;
  /** The id the online attempt already used, when there was one. */
  clientEventId?: string;
}

/** The order a recycler action belongs to, or null for every other kind. */
function dispatchOf(job: OfflineJob): string | null {
  if (
    job.kind === "DISPATCH_ACCEPT" ||
    job.kind === "DISPATCH_COLLECT" ||
    job.kind === "TRIP_ASSIGN"
  ) {
    return job.payload.dispatchId || null;
  }
  return null;
}

/** Whether a waiting job already does what this one would. */
function sameAction(waiting: OfflineJob, job: OfflineJob): boolean {
  if (waiting.kind !== job.kind || waiting.ownerId !== job.ownerId) return false;
  if (waiting.kind === "TRIP_ASSIGN" && job.kind === "TRIP_ASSIGN") {
    if (waiting.payload.dispatchId || job.payload.dispatchId) {
      return waiting.payload.dispatchId === job.payload.dispatchId;
    }
    // A trip with no order behind it is the same trip when it is the same
    // lorry, driver, yard and time.
    return (
      waiting.payload.site === job.payload.site &&
      waiting.payload.vehicle === job.payload.vehicle &&
      waiting.payload.driver === job.payload.driver &&
      (waiting.payload.vehiclePlate ?? "") === (job.payload.vehiclePlate ?? "") &&
      (waiting.payload.driverPhone ?? "") === (job.payload.driverPhone ?? "") &&
      waiting.payload.scheduledFor === job.payload.scheduledFor
    );
  }
  const order = dispatchOf(job);
  return order !== null && order === dispatchOf(waiting);
}

/**
 * A second press of the same button folds into the job already waiting.
 *
 * Each press used to mint its own `client_event_id`, so accepting one order
 * twice while offline queued two acceptances; the server refused the second
 * and the yard saw a failure it had not caused (F-463). The first job is the
 * one that will be sent - also when the network is back, so an online press
 * does not race the queue with a new id.
 */
async function alreadyWaiting(job: OfflineJob): Promise<boolean> {
  try {
    const waiting = await getOfflineJobs(job.ownerId);
    if (!waiting.some((other) => sameAction(other, job))) return false;
  } catch {
    // No IndexedDB (private browsing): nothing can be waiting in it.
    return false;
  }
  toastSuccess("offline.alreadyQueued");
  return true;
}

export async function submitDispatchAcceptOfflineAware(
  ownerId: string,
  draft: DispatchAcceptDraft,
): Promise<OfflineSubmission> {
  const job: Extract<OfflineJob, { kind: "DISPATCH_ACCEPT" }> = {
    id: newId("dispatch-accept-job"),
    ownerId,
    kind: "DISPATCH_ACCEPT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      dispatchId: draft.dispatchId,
      dispatchNo: draft.dispatchNo,
      recyclerReference: draft.recyclerReference,
      proposedCollectionAt: draft.proposedCollectionAt,
      proposedCollectionNote: draft.proposedCollectionNote ?? "",
      clientEventId: newId("dispatch-accept"),
    },
  };

  if (await alreadyWaiting(job)) return "queued";
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await uploadJob(job);
      toastSuccess("incoming.toast.accepted");
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

export async function submitDispatchCollectOfflineAware(
  ownerId: string,
  draft: DispatchCollectDraft,
): Promise<OfflineSubmission> {
  const job: Extract<OfflineJob, { kind: "DISPATCH_COLLECT" }> = {
    id: newId("dispatch-collect-job"),
    ownerId,
    kind: "DISPATCH_COLLECT",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      dispatchId: draft.dispatchId,
      dispatchNo: draft.dispatchNo,
      recyclerReference: draft.recyclerReference,
      clientEventId: newId("dispatch-collect"),
    },
  };

  if (await alreadyWaiting(job)) return "queued";
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      await uploadJob(job);
      toastSuccess("incoming.toast.collected");
      return "uploaded";
    } catch (error) {
      if (!isNetworkFailure(error)) throw error;
    }
  }
  return enqueue(job);
}

function buildTripAssignJob(
  ownerId: string,
  draft: TripAssignDraft,
): Extract<OfflineJob, { kind: "TRIP_ASSIGN" }> {
  return {
    id: newId("trip-assign-job"),
    ownerId,
    kind: "TRIP_ASSIGN",
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: "",
    payload: {
      dispatchId: draft.dispatchId,
      dispatchNo: draft.dispatchNo,
      site: draft.site,
      vehicle: draft.vehicle ?? "",
      driver: draft.driver ?? "",
      driverName: draft.driverName ?? "",
      driverPhone: draft.driverPhone ?? "",
      vehiclePlate: draft.vehiclePlate ?? "",
      scheduledFor: draft.scheduledFor ?? null,
      notes: draft.notes ?? "",
      clientEventId: draft.clientEventId ?? newId("trip-assign"),
    },
  };
}

/** Queue an assignment without trying the network first — for callers that
 * already saw the network fail and have their own online path. */
export async function enqueueTripAssign(
  ownerId: string,
  draft: TripAssignDraft,
): Promise<OfflineSubmission> {
  const job = buildTripAssignJob(ownerId, draft);
  if (await alreadyWaiting(job)) return "queued";
  return enqueue(job);
}

/**
 * Where one queued action stands (AC-049: 待同步 / 同步中 / 成功 / 失败原因).
 *
 * - `waiting`: not tried yet.
 * - `retrying`: tried and not through - no signal, timed out, or a server
 *   error - and the queue keeps trying by itself (A9).
 * - `failed`: the server refused it (4xx). Sending the same thing again
 *   cannot succeed, so it is no longer retried by itself: 「需要处理」.
 * - `held`: the dependency rule made visible - an earlier step for the same
 *   order or trip has not gone through, so this one is not sent yet.
 */
export type OfflineQueueState = "waiting" | "syncing" | "retrying" | "failed" | "held";

/** What the queue holds, shaped for the status popover — no blobs attached. */
export interface OfflineQueueEntry {
  id: string;
  kind: OfflineJob["kind"];
  reference: string;
  queuedAt: string;
  attempts: number;
  lastError: string;
  state: OfflineQueueState;
  /** A message key saying, in plain words, what the refusal means. */
  hint: string | null;
  /**
   * Why the server refused it, in the worker's words (JB98) - for a refused
   * entry only. Worked out when shown, so it follows the phone's language.
   */
  reason: RefusalReason | null;
}

/**
 * What `lastError` holds when there was no answer from the server at all.
 *
 * Stored as a word, not as a sentence, because it is shown later in whatever
 * language the phone is in then; `queueErrorKey` turns it into the message.
 */
export const QUEUE_ERROR_NETWORK = "network";
export const QUEUE_ERROR_TIMEOUT = "timeout";
/** The upload hung and was stopped by the watchdog (JB106). */
export const QUEUE_ERROR_STALLED = "stalled";
/** The session ran out: nothing goes until the worker signs in again (JB106). */
export const QUEUE_ERROR_SIGNED_OUT = "signed_out";
/** The server answered with its own fault, ``server:<status>`` (JB106). */
export const QUEUE_ERROR_SERVER = "server";
/**
 * 系统维护 (JB211): nothing goes until it ends; the record waits on the phone
 * and goes by itself afterwards.
 */
export const QUEUE_ERROR_MAINTENANCE = "maintenance";
/** 强制更新 (JB211): goes once the app has been reloaded onto the new version. */
export const QUEUE_ERROR_UPDATE = "update_required";

/** The message key for a stored no-answer reason, or null for the server's own words. */
export function queueErrorKey(lastError: string): string | null {
  if (lastError === QUEUE_ERROR_NETWORK) return "offline.reason.network";
  if (lastError === QUEUE_ERROR_TIMEOUT) return "offline.reason.timeout";
  if (lastError === QUEUE_ERROR_STALLED) return "offline.reason.stalled";
  if (lastError === QUEUE_ERROR_SIGNED_OUT) return "offline.reason.signedOut";
  if (lastError === QUEUE_ERROR_MAINTENANCE) return "offline.reason.maintenance";
  if (lastError === QUEUE_ERROR_UPDATE) return "offline.reason.updateRequired";
  if (lastError.startsWith(`${QUEUE_ERROR_SERVER}:`)) return "offline.reason.server";
  return null;
}

/**
 * The platform keeps every customer out for now (JB211): 系统维护 or an
 * outdated app. Not this record's fault, and nothing else would go either -
 * the pass stops, says why on the record, and the record goes later.
 */
export function platformGateHold(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const gate = gateForRefusal(error.status, error.code);
  if (gate === "maintenance") return QUEUE_ERROR_MAINTENANCE;
  if (gate === "update") return QUEUE_ERROR_UPDATE;
  return null;
}

/**
 * Why a record that still goes by itself has not gone yet, in the worker's
 * words (JB106, 客户 11-05: 「上传失败必须显示原因，并提供重试功能」), or ""
 * when it has not been tried. The server's status rides with a server fault.
 */
export function waitingReason(
  lastError: string,
  translate: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (!lastError) return "";
  const key = queueErrorKey(lastError);
  if (key === "offline.reason.server") {
    return translate(key, { status: lastError.slice(QUEUE_ERROR_SERVER.length + 1) });
  }
  return key ? translate(key) : translate("offline.reason.unknown");
}

/**
 * A refusal: the server answered and said no.
 *
 * 401 is not one (the session ran out; the pass stops and the job is not
 * blamed), nor 408 / 429 (the server asks to be tried again later), nor 426
 * (JB211 强制更新: the app reloads onto the new version and sends it then -
 * without this the record would be marked 「需要处理」 for nothing). Anything
 * that is not an `ApiError` is a fault in the job itself and would fail the
 * same way every time.
 */
export function isRefusal(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return (
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401 &&
    error.status !== 408 &&
    error.status !== 426 &&
    error.status !== 429
  );
}

/** An action that reached the server during this session. */
export interface SyncedQueueEntry {
  id: string;
  ownerId: string;
  kind: OfflineJob["kind"];
  reference: string;
  syncedAt: string;
}

let syncingJobId: string | null = null;
const recentlySynced: SyncedQueueEntry[] = [];

function setSyncing(id: string | null): void {
  syncingJobId = id;
  notifyQueueChanged();
}

function recordSynced(job: OfflineJob): void {
  recentlySynced.unshift({
    id: job.id,
    ownerId: job.ownerId,
    kind: job.kind,
    reference: jobReference(job),
    syncedAt: new Date().toISOString(),
  });
  if (recentlySynced.length > 20) recentlySynced.length = 20;
}

/** The actions synced since this page loaded, newest first. */
export function getRecentlySynced(ownerId: string): SyncedQueueEntry[] {
  return recentlySynced.filter((entry) => entry.ownerId === ownerId);
}

/**
 * What a refusal means for someone who did the work offline (AC-050).
 *
 * The server's own sentence says what is wrong with the request now; it
 * cannot say that the reason is something that happened while this device was
 * away. These do, and say what to do next. Generic over every job kind: a
 * lost permission means the same thing on a receipt as on a trip.
 */
export function conflictHint(status?: number, code?: string): string | null {
  if (!status) return null;
  if (status === 403) return "offline.conflict.forbidden";
  if (status === 404) return "offline.conflict.gone";
  if (status === 409 && code === "task_already_running") {
    return "offline.conflict.alreadyAssigned";
  }
  if (status === 409) return "offline.conflict.changed";
  if (status === 400) return "offline.conflict.invalid";
  return "offline.conflict.server";
}

/**
 * The chain a job belongs to, when its steps must reach the server in order.
 *
 * A recycler order (accept -> roster -> collect), a driver's trip (each
 * state, photo and GPS point) and a site task (start -> submit) are
 * sequences: sending a later step after an earlier one failed would act on a
 * state the server has not reached. Everything else - a delivery, a site
 * photo, a clean-out - stands alone, and one of them failing must not keep
 * the next one on the phone (A9).
 */
function chainOf(job: OfflineJob): string | null {
  const order = dispatchOf(job);
  if (order) return `order:${order}`;
  if (
    job.kind === "TASK_TRANSITION" ||
    job.kind === "TASK_PHOTO" ||
    job.kind === "TASK_POSITION"
  ) {
    return `trip:${job.payload.taskId}`;
  }
  if (job.kind === "FIELD_TASK_TRANSITION" || job.kind === "FIELD_TASK_PHOTO") {
    return `field-task:${job.payload.taskId}`;
  }
  return null;
}

function jobReference(job: OfflineJob): string {
  if (job.kind === "MATERIAL_OUTGOING_EXIT") return job.payload.reference_no;
  const payload = job.payload as { dispatchNo?: string; taskId?: string };
  return payload.dispatchNo ?? payload.taskId ?? "";
}

export async function getOfflineQueueEntries(
  ownerId: string,
): Promise<OfflineQueueEntry[]> {
  const jobs = await getOfflineJobs(ownerId);
  const failedChains = new Set<string>();
  return jobs.map((job) => {
    const chain = chainOf(job);
    const state: OfflineQueueState =
      job.id === syncingJobId
        ? "syncing"
        : chain && failedChains.has(chain)
          ? "held"
          : job.needsAttention
            ? "failed"
            : job.attempts > 0
              ? "retrying"
              : "waiting";
    if (chain && (state === "failed" || state === "retrying" || state === "held")) {
      failedChains.add(chain);
    }
    return {
      id: job.id,
      kind: job.kind,
      reference: jobReference(job),
      queuedAt: job.queuedAt,
      attempts: job.attempts,
      lastError: job.lastError,
      state,
      hint:
        state === "failed" || state === "retrying"
          ? conflictHint(job.lastErrorStatus, job.lastErrorCode)
          : null,
      reason: job.needsAttention ? refusalOf(job) : null,
    };
    // Worked out oldest first (a chain holds what follows it), shown newest
    // on top like every list (Lucas 2026-10-23).
  }).reverse();
}

/**
 * Which payload keys a queued entry may show, and the label each maps to.
 *
 * An allow-list, not a walk of everything: a payload also holds project and
 * category *ids*, device ids and coordinates, and a worker reading a UUID
 * where "Mixed waste" belongs learns nothing. Every value on the right is a
 * key the catalogue already has (`mySubmissions.field.*`, checked against all
 * four languages by `core.tests.test_submission_labels`), so nothing here can
 * render as a key path.
 *
 * `severity` is deliberately absent: it is stored as `HIGH`, and a raw code on
 * screen is the defect F-225 recorded.
 */
const QUEUED_FIELD_LABELS: Record<string, string> = {
  material_name: "material_name",
  material_specification: "specification",
  quantity: "quantity",
  vehicle_plate: "vehicle_plate",
  delivery_note_no: "delivery_note_no",
  received_by_name: "received_by_name",
  notes: "note",
  note: "note",
  title: "title",
  description: "description",
  percent_complete: "percent_complete",
  pickup_address: "pickup_address",
  work_location: "work_location",
  instructions: "instructions",
  equipmentLabel: "equipment_name",
};

/** What a queued submission looks like when opened, read off this phone. */
export interface QueuedSubmissionDetail {
  kind: OfflineJob["kind"];
  queuedAt: string;
  attempts: number;
  /** The server's own refusal, stored since F-230 and now shown. */
  lastError: string;
  /** The server refused it: it will not go again by itself (A9). */
  refused: boolean;
  fields: { key: string; value: string; unit?: string }[];
  /** The photographs as taken - still on the phone, never uploaded. */
  photos: Blob[];
}

function isStoredFile(value: unknown): value is StoredFile {
  if (typeof value !== "object" || value === null) return false;
  const kept = value as { blob?: unknown; bytes?: unknown };
  // As bytes since 客户 11-06; a Blob before that.
  return kept.bytes instanceof ArrayBuffer || kept.blob instanceof Blob;
}

/**
 * What a queued payload has to show, pulled out of the shape it is stored in.
 *
 * Separate from the IndexedDB read on purpose: this is the part that can be
 * wrong - which keys surface, which stay hidden, whether a quantity keeps its
 * unit - and it is the part a test can reach. The repository has no IndexedDB
 * test environment and this was not worth adding a dependency for, so the
 * seam moved instead.
 *
 * Two levels deep because a receipt nests its own fields under
 * `payload.receipt` while every other kind is flat; a third level would start
 * reaching into things that are not this screen's business.
 */
export function summariseQueuedPayload(payload: unknown): {
  fields: QueuedSubmissionDetail["fields"];
  photos: Blob[];
} {
  const fields: QueuedSubmissionDetail["fields"] = [];
  const photos: Blob[] = [];
  const units: Record<string, string> = {};

  const visit = (node: Record<string, unknown>, depth: number) => {
    for (const [key, value] of Object.entries(node)) {
      if (isStoredFile(value)) {
        photos.push(keptBlob(value));
      } else if (Array.isArray(value)) {
        for (const item of value) if (isStoredFile(item)) photos.push(keptBlob(item));
      } else if (typeof value === "object" && value !== null && depth < 2) {
        visit(value as Record<string, unknown>, depth + 1);
      } else if (key === "unit" && typeof value === "string" && value) {
        units.quantity = value;
      } else if (
        QUEUED_FIELD_LABELS[key] &&
        (typeof value === "string" || typeof value === "number") &&
        String(value).trim()
      ) {
        fields.push({
          key: QUEUED_FIELD_LABELS[key],
          value: String(value).trim(),
        });
      }
    }
  };
  if (typeof payload === "object" && payload !== null) {
    visit(payload as Record<string, unknown>, 0);
  }

  for (const field of fields) {
    if (units[field.key]) field.unit = units[field.key];
  }
  return { fields, photos };
}

/**
 * One queued submission, opened (T-210).
 *
 * The list shape deliberately carries no blobs, so this reads the job again
 * rather than widening that.
 *
 * Returns null when the job has already gone out, which is the common race:
 * the worker taps a row at the moment sync drains it.
 */
export async function getQueuedSubmissionDetail(
  ownerId: string,
  jobId: string,
): Promise<QueuedSubmissionDetail | null> {
  const job = (await getOfflineJobs(ownerId)).find((row) => row.id === jobId);
  if (!job) return null;

  const { fields, photos } = summariseQueuedPayload(job.payload);
  return {
    kind: job.kind,
    queuedAt: job.queuedAt,
    attempts: job.attempts,
    lastError: job.lastError,
    refused: Boolean(job.needsAttention),
    fields,
    photos,
  };
}

/**
 * Drop one queued action the user has decided not to send.
 *
 * Only the user drops jobs — sync never discards silently, because a queued
 * action is a record of work someone did on the yard floor.
 */
export async function discardOfflineJob(id: string): Promise<void> {
  await deleteOfflineJob(id);
  notifyQueueChanged();
}

export interface FlushResult {
  synced: number;
  remaining: number;
}

/** The pass in progress, so a second trigger joins it instead of sending twice. */
let flushInFlight: Promise<FlushResult> | null = null;

/**
 * The pass in progress, if any - so 「同步原图」 (H5 三.3, WP1) can wait for
 * the application photos instead of competing with them for the signal.
 */
export function offlineFlushInFlight(): Promise<FlushResult> | null {
  return flushInFlight;
}

/**
 * Send what is waiting, oldest first.
 *
 * The online event, the minute timer, the service worker's sync and the
 * 立即重试 button can all fire together; without the lock two passes read the
 * same list and uploaded the same record twice. A second call while a pass
 * runs gets that pass's result.
 *
 * `includeRefused`: also send the jobs the server refused (「需要处理」).
 * Only the worker's own 立即重试 press asks for that - after fixing what was
 * wrong, or when the office says the permission is back.
 */
export function flushOfflineJobs(
  ownerId: string,
  options: { includeRefused?: boolean; only?: string } = {},
): Promise<FlushResult> {
  if (flushInFlight) return flushInFlight;
  // A pass that never ends must not hold the lock for good (JB106): past
  // `PASS_STALL_MS` the next trigger starts afresh. The record it was on
  // keeps its turn; the server knows a record sent twice by its event id.
  const pass = withinTime(
    runFlush(ownerId, options.includeRefused ?? false, options.only),
    PASS_STALL_MS,
  );
  const current = pass.finally(() => {
    if (flushInFlight === current) flushInFlight = null;
  });
  flushInFlight = current;
  return current;
}

/**
 * 「重试」 on one refused record, pressed by the worker in the 「已暂存」
 * popover (JB98, 客户 11-05 事项 1). Waits for a pass already running, then
 * sends that record alone - the rest keep their own turn.
 */
export async function retryOfflineJob(ownerId: string, id: string): Promise<FlushResult> {
  const running = flushInFlight;
  if (running) {
    // The worker pressed 「立即上传」 / 「重试」: a pass that has hung is not
    // waited out (JB106). The server knows a record sent twice by its event id.
    await Promise.race([
      running.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, MANUAL_WAIT_MS)),
    ]);
    if (flushInFlight === running) flushInFlight = null;
  }
  return flushOfflineJobs(ownerId, { includeRefused: true, only: id });
}

/** A kept photo or file this phone can no longer read (JB98). */
class StoredFileLost extends Error {
  readonly code = PHOTO_LOST;
}

/**
 * How long one record may take to go before the pass gives up on it for now
 * (JB106, 客户 11-05: 「之前暂存的1条记录仍然无法自动上传」). A photo read
 * from IndexedDB or an upload that never answers used to hold the pass - and
 * with it the lock - for good: every later pass joined the hung one, so the
 * record said 「等待上传」 forever while new photos, sent directly, went.
 */
export const JOB_STALL_MS = 4 * 60_000;
/**
 * How long one way of reading a kept photo may take (see `readKeptBytes`).
 * Three ways are tried, so a photo that is truly gone is said after 30 s.
 */
export const READ_STALL_MS = 10_000;

function readWithFileReader(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject(new Error("unreadable"));
    reader.onerror = () => reject(reader.error ?? new Error("unreadable"));
    reader.readAsArrayBuffer(blob);
  });
}

/** The photo as the phone can still show it, drawn again into a new JPEG. */
async function redrawPhoto(blob: Blob): Promise<ArrayBuffer> {
  if (typeof document === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
    throw new Error("no screen to draw on");
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("unreadable"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context || !canvas.width || !canvas.height) throw new Error("unreadable");
    // White under it first (JB172): a JPEG has no see-through, so a signature
    // kept as ink on nothing would be redrawn as ink on black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!drawn) throw new Error("unreadable");
    return await drawn.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A kept photo's bytes, by whichever way the phone still answers (客户 11-06:
 * 「有什么方法让旧的也可以上传吗？」).
 *
 * After iOS has been at its storage, one way of reading a kept photo may hang
 * while another still works, and a photo the phone can still show can always
 * be drawn again. So: the plain read, then a FileReader, then the picture
 * redrawn - each given `READ_STALL_MS`. Only when none of them answers is the
 * photo gone (``StoredFileLost``): 上传失败, delete it and take it again.
 */
export async function readKeptBytes(blob: Blob): Promise<{ bytes: ArrayBuffer; type?: string }> {
  const ways: Array<[() => Promise<ArrayBuffer>, string | undefined]> = [
    [() => blob.arrayBuffer(), undefined],
    [() => readWithFileReader(blob), undefined],
    ...(blob.type.startsWith("image/") || blob.type === ""
      ? ([[() => redrawPhoto(blob), "image/jpeg"]] as Array<[() => Promise<ArrayBuffer>, string]>)
      : []),
  ];
  for (const [read, type] of ways) {
    try {
      const bytes = await withinTime(read(), READ_STALL_MS);
      if (bytes.byteLength > 0) return { bytes, type };
    } catch {
      // the next way
    }
  }
  throw new StoredFileLost(PHOTO_LOST);
}
/** How long a whole pass may hold the lock before the next one may start. */
export const PASS_STALL_MS = 10 * 60_000;
/** How long a worker's own press waits for a pass already running. */
export const MANUAL_WAIT_MS = 15_000;

class UploadStalled extends Error {
  readonly code = QUEUE_ERROR_STALLED;
}

/** ``work``, or an ``UploadStalled`` once ``ms`` have gone by without it. */
export function withinTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stalled = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new UploadStalled("The upload did not finish.")), ms);
  });
  return Promise.race([work, stalled]).finally(() => clearTimeout(timer));
}

/**
 * The job with every kept file read into memory before it is sent (JB98).
 *
 * A photo kept in IndexedDB is a reference to bytes the browser holds on
 * disk. After the phone has closed the app - the morning's photo, sent that
 * evening - iOS Safari can hand back a reference whose bytes are gone, and
 * the upload then carries an empty file the server refuses (「Validation
 * failed.」, 客户 11-05 事项 1). Reading the bytes first sends what is really
 * there, and a photo that is truly gone is said as such - delete it and take
 * it again - instead of as a refusal nobody can act on.
 */
export async function withFilesInMemory<T>(value: T, depth = 0): Promise<T> {
  if (isStoredFile(value)) {
    // A photo whose bytes iOS has cleared may never answer a read at all
    // rather than fail it (客户 11-06: 「我手上手机断断网缓存到现在还上传不了」,
    // a gate photo queued 11-04 stuck at 「正在上传…」, every pass, for good).
    // Every way the phone may still answer is tried; a photo none of them
    // reads is said as gone - 上传失败, delete it and take it again.
    // Kept as bytes (since 11-06): nothing to read from disk.
    if (value.bytes) {
      if (value.bytes.byteLength === 0) throw new StoredFileLost(PHOTO_LOST);
      return value;
    }
    const { bytes, type } = await readKeptBytes(value.blob ?? new Blob([]));
    return { ...value, ...(type ? { type } : {}), blob: undefined, bytes };
  }
  if (depth > 3 || typeof value !== "object" || value === null || value instanceof Blob) {
    return value;
  }
  if (Array.isArray(value)) {
    return (await Promise.all(value.map((item) => withFilesInMemory(item, depth + 1)))) as T;
  }
  const entries = await Promise.all(
    Object.entries(value).map(
      async ([key, item]) => [key, await withFilesInMemory(item, depth + 1)] as const,
    ),
  );
  return Object.fromEntries(entries) as T;
}

/** Why a refused job was refused: as kept, or read from its status and code. */
function refusalOf(job: OfflineJob): RefusalReason {
  return (
    job.lastErrorReason ??
    refusalReason({ status: job.lastErrorStatus, code: job.lastErrorCode }, inCatalogue)
  );
}

function inCatalogue(key: string): boolean {
  return t(key) !== key;
}

/**
 * The reason a refusal is kept with (JB98).
 *
 * The catalogue's wording for its code, or for the fields it named; the
 * server's own sentence only when it said something specific - never the
 * bare 「Validation failed.」 or 「请检查标红的字段」, which on a record sent from
 * the queue has no red field to point at.
 */
function refusalFrom(error: unknown): RefusalReason {
  const fields = error instanceof ApiError ? Object.keys(error.errors ?? {}) : [];
  const reason = refusalReason(
    {
      status: error instanceof ApiError ? error.status : undefined,
      code:
        error instanceof ApiError || error instanceof StoredFileLost ? error.code : undefined,
      fields,
    },
    inCatalogue,
  );
  const specific =
    error instanceof ApiError &&
    fields.length === 0 &&
    !reason.key.startsWith("errors.api.") &&
    error.message !== "" &&
    error.message !== "Validation failed." &&
    error.message !== t("errors.api.validation_failed") &&
    error.message !== t("errors.generic");
  return specific ? { ...reason, text: error.message } : reason;
}

async function runFlush(
  ownerId: string,
  includeRefused: boolean,
  only?: string,
): Promise<FlushResult> {
  const jobs = await getOfflineJobs(ownerId);
  let synced = 0;
  let refused = 0;
  // Chains whose earlier step did not go through in this pass. Their later
  // steps wait: collecting a load whose acceptance failed, or rostering a
  // trip for it, would act on an order in a state nobody on the yard has
  // seen (F-463). Records that stand alone are never held.
  const heldChains = new Set<string>();

  for (let index = 0; index < jobs.length; index += 1) {
    const job = jobs[index];
    if (only !== undefined && job.id !== only) continue;
    const chain = chainOf(job);
    if (chain && heldChains.has(chain)) continue;
    if (job.needsAttention && !includeRefused) {
      if (chain) heldChains.add(chain);
      continue;
    }
    const positions: Extract<OfflineJob, { kind: "TASK_POSITION" }>[] = [];
    if (job.kind === "TASK_POSITION") {
      for (
        let cursor = index;
        cursor < jobs.length && positions.length < 200;
        cursor += 1
      ) {
        const candidate = jobs[cursor];
        if (
          candidate.kind !== "TASK_POSITION" ||
          candidate.payload.taskId !== job.payload.taskId
        ) {
          break;
        }
        positions.push(candidate);
      }
    }
    setSyncing(job.id);
    try {
      if (positions.length > 0) {
        await uploadPositionBatch(positions);
        await Promise.all(
          positions.map((position) => deleteOfflineJob(position.id)),
        );
        synced += positions.length;
      } else {
        // Quiet: the pass says what it sent, and what was refused, in one
        // line each at the end.
        // Read and sent within `JOB_STALL_MS`, or set aside for the next
        // pass with 「上传卡住」 (JB106).
        await withinTime(
          (async () => {
            const ready = await withFilesInMemory(job);
            await withoutErrorToasts(() => withoutSuccessToasts(() => uploadJob(ready)));
          })(),
          JOB_STALL_MS,
        );
        await deleteOfflineJob(job.id);
        recordSynced(job);
        synced += 1;
      }
    } catch (error) {
      // The session ran out: nothing will go through until the worker signs
      // in again, and that is not this job's fault.
      if (error instanceof ApiError && error.isUnauthorized) {
        // Said on the record, so 「等待上传」 tells the worker why (JB106).
        await putOfflineJob({ ...job, lastError: QUEUE_ERROR_SIGNED_OUT });
        setSyncing(null);
        break;
      }
      // 系统维护 or 强制更新 (JB211): the same - every record waits, none is
      // blamed, and the next pass after it sends them.
      const held = platformGateHold(error);
      if (held) {
        await putOfflineJob({ ...job, lastError: held });
        setSyncing(null);
        break;
      }
      if (chain) heldChains.add(chain);
      // Every failure is counted and kept with its reason (A9). A network
      // error used to stop the pass without either, so the record said
      // 「等待上传」 forever and everything queued behind it waited too.
      const stalled = error instanceof UploadStalled;
      const noAnswer = isNetworkFailure(error);
      const needsAttention = !noAnswer && !stalled && isRefusal(error);
      const reason = needsAttention ? refusalFrom(error) : undefined;
      // A refusal is kept as a sentence in the worker's language, never the
      // server's 「Validation failed.」 (JB98): every screen that shows
      // `lastError` - 我提交过的, the slot chips, the technical page - reads it.
      let lastError: string;
      if (stalled) {
        lastError = QUEUE_ERROR_STALLED;
      } else if (noAnswer) {
        lastError =
          (error as ApiError).code === QUEUE_ERROR_TIMEOUT ? QUEUE_ERROR_TIMEOUT : QUEUE_ERROR_NETWORK;
      } else if (reason) {
        lastError = wordRefusal(reason, t);
        refused += 1;
      } else if (error instanceof ApiError) {
        // The server's own fault (5xx), or asked to wait (408 / 429): it goes
        // again by itself, and says so with the status (JB106).
        lastError = `${QUEUE_ERROR_SERVER}:${error.status}`;
      } else {
        lastError = error instanceof Error ? error.message : String(error);
      }
      const failedJobs: OfflineJob[] = positions.length > 0 ? positions : [job];
      await Promise.all(
        failedJobs.map((failedJob) =>
          putOfflineJob({
            ...failedJob,
            attempts: failedJob.attempts + 1,
            lastError,
            lastErrorStatus: error instanceof ApiError ? error.status : undefined,
            lastErrorCode:
              error instanceof ApiError || error instanceof StoredFileLost ? error.code : undefined,
            lastErrorReason: reason,
            needsAttention,
          }),
        ),
      );
    }
    setSyncing(null);
    index += Math.max(positions.length - 1, 0);
  }

  const remaining = await countOfflineJobs(ownerId);
  await cleanupSettledDriverSnapshots(ownerId).catch(() => undefined);
  notifyQueueChanged();
  if (synced > 0) toastOutcome("offline.synced", { count: synced });
  // One line for what was refused, pointing at where it can be read and
  // retried or deleted - not the server's sentence per record (JB98).
  // A driver's clock link (`driverQueueOwner`) has no upload sign at the top;
  // it lists its refused records on the page itself (JB204-2, Lucas 11-16
  // audit), so the line says where to look there.
  const refusedKey = ownerId.startsWith("driver-link:")
    ? "offline.status.refusedToastOnPage"
    : "offline.status.refusedToast";
  if (refused > 0) toastRefusal(refusedKey, { count: refused });
  return { synced, remaining };
}

export async function getOfflineQueueSummary(ownerId: string): Promise<{
  /** Every record still on this phone, refused ones included. */
  pending: number;
  /** Refused by the server: 「上传失败」, waiting for the worker (JB98). */
  failed: number;
}> {
  const jobs = await getOfflineJobs(ownerId);
  return {
    pending: jobs.length,
    // 「需要处理」 only: a record still retrying by itself needs nobody yet.
    failed: jobs.filter((job) => job.needsAttention).length,
  };
}

export { countOfflineJobs };

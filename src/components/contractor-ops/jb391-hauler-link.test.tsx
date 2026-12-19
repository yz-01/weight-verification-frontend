/**
 * JB391 (客户 12-09 第二批): the outside hauler's link on a phone.
 *
 * 「后台已经收到地磅单照片，手机端却仍然提示缺少照片，导致提交按钮无法使用」
 * 「重新通过 Safari 打开原有链接后…之前填写的车牌号码及实际重量也消失了」
 * 「每次新的清运任务必须由司机自行填写手机号码，不自动沿用上一次填写的号码，无须验证码」
 * 「每条外部链接必须自动关联当次清运任务所指定的供应商名称，不可固定为同一家供应商」
 * 「目前手机端的外部链接也无法撤除」
 *
 * Rendered to static markup (no DOM); the wiring read from the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { DisposalEvidence, DisposalEvidenceKind, DisposalTrip } from "@/interfaces/contractor-ops";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => true }),
}));

const {
  currentLoad,
  haulerSlots,
  haulerSubmitters,
  haulerSupplier,
  readHaulerDraft,
  writeHaulerDraft,
  revokeLinkShown,
  haulerMayRemove,
  clearLegacyHaulerPhone,
  HAULER_DRAFT_PREFIX,
  LEGACY_HAULER_PHONE_KEY,
} = await import("@/components/contractor-ops/site-disposal-workspaces");

const source = readFileSync(
  path.join(process.cwd(), "src/components/contractor-ops/site-disposal-workspaces.tsx"),
  "utf8",
);
const camera = readFileSync(path.join(process.cwd(), "src/components/shared/field-camera.tsx"), "utf8");
const service = readFileSync(path.join(process.cwd(), "src/services/contractor-ops.service.ts"), "utf8");

function shot(id: string, kind: DisposalEvidenceKind, trip = "t1", phone = "", company = ""): DisposalEvidence {
  return {
    id,
    kind,
    image: `https://files.test/${id}.jpg`,
    watermarked: `https://files.test/${id}-wm.jpg`,
    note: "",
    captured_at: "2026-12-09T08:49:43Z",
    uploaded_at: "2026-12-09T08:49:43Z",
    latitude: "3.1140500",
    longitude: "101.7288530",
    accuracy_m: null,
    device_id: "",
    client_event_id: "",
    submitted_by_name: null,
    submitter_phone: phone,
    submitter_company: company,
    trip,
  };
}

/** A phone's storage, in memory. */
function memoryStore(seed: Record<string, string> = {}) {
  const items = new Map(Object.entries(seed));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("the photos the server holds are the photos the phone shows", () => {
  it("counts the 地磅单 / 处理收据 photo on the lorry being sent (后台图 A: proof + 3 receipts + Gate Pass)", () => {
    const task = {
      evidence: [
        shot("p", "DISPOSAL_PROOF"),
        shot("r1", "DISPOSAL_RECEIPT"),
        shot("r2", "DISPOSAL_RECEIPT"),
        shot("r3", "DISPOSAL_RECEIPT"),
        shot("g", "GATE_PASS"),
      ],
      trips: [{ id: "t1", seq: 1, status: "PLANNED" as const }],
    };
    const load = currentLoad(task);
    expect(load.photos.map((item) => item.id)).toEqual(["p", "r1", "r2", "r3"]);
    const slots = haulerSlots(load.photos);
    expect(slots.site_photo).toHaveLength(1);
    expect(slots.receipt_photo).toHaveLength(3);
  });

  it("reads the task again after every photo, answered or not, and after a refused submission", () => {
    const uploads = source.slice(source.indexOf("const upload = async"), source.indexOf("const load = currentLoad(current"));
    expect(uploads.match(/finally \{\s*(\/\/[^\n]*\n\s*)*await taskQuery\.refetch\(\);/g)).toHaveLength(3); // photo, exit photo, delete
    expect(uploads).not.toMatch(/client_event_id: crypto\.randomUUID\(\) \}\);\s*await taskQuery\.refetch\(\);/);
    expect(source).toMatch(/onError: \(reason\) => \{\s*setError\(reasonText\(reason, t\("error\.action"\)\)\);[\s\S]{0,120}void taskQuery\.refetch\(\);/);
  });

  it("draws a stored picture it cannot read from the original, never a blank frame", () => {
    expect(camera).toContain("fallbackUrl?: string;");
    expect(camera).toContain("[blobUrl, storedPreviewUrl, fallbackUrl].find((url) => url && !unreadable.includes(url))");
    expect(camera).toContain("onError={() => setUnreadable(");
    expect(source.match(/fallbackUrl=\{last\?\.image \|\| undefined\}/g)).toHaveLength(2);
  });
});

describe("what the driver typed is kept for this task only", () => {
  it("keeps the number, plate and weight across a reopen of the same task", () => {
    const store = memoryStore();
    writeHaulerDraft("task-1", { phone: "0192222223", plate: "MMT123", weight: "2430", note: "", trip: "t1" }, store);
    expect(readHaulerDraft("task-1", store)).toEqual({ phone: "0192222223", plate: "MMT123", weight: "2430", note: "", trip: "t1" });
    expect(store.items.has(`${HAULER_DRAFT_PREFIX}task-1`)).toBe(true);
  });

  it("starts a new task empty - no number carried from the last one, and JB382's shared number is gone", () => {
    const store = memoryStore({ [LEGACY_HAULER_PHONE_KEY]: "0192222223" });
    expect(readHaulerDraft("task-2", store).phone).toBe("");
    writeHaulerDraft("task-1", { phone: "0192469666", plate: "", weight: "", note: "", trip: "" }, store);
    expect(readHaulerDraft("task-2", store)).toEqual({ phone: "", plate: "", weight: "", note: "", trip: "" });
    expect(store.items.has(LEGACY_HAULER_PHONE_KEY)).toBe(false);
    expect(source).not.toContain("getItem(LEGACY_HAULER_PHONE_KEY");
  });

  it("is read by task id, and the weight only for the lorry it was typed for", () => {
    expect(source).toContain("const kept = draft && draft.id === taskId ? draft : { ...readHaulerDraft(taskId), id: taskId };");
    expect(source).toContain("const weight = kept.trip === loadId ? kept.weight : \"\";");
    expect(source).toContain("onChange={(e) => keep({ phone: e.target.value })}");
    expect(source).toContain("onChange={(e) => keep({ plate: e.target.value })}");
    expect(source).toContain("onChange={(e) => keep({ weight: e.target.value })}");
  });

  it("survives a broken or private store", () => {
    expect(readHaulerDraft("task-1", null)).toEqual({ phone: "", plate: "", weight: "", note: "", trip: "" });
    expect(readHaulerDraft("task-1", memoryStore({ [`${HAULER_DRAFT_PREFIX}task-1`]: "{not json" }))).toEqual({ phone: "", plate: "", weight: "", note: "", trip: "" });
    expect(() => writeHaulerDraft("task-1", { phone: "1", plate: "", weight: "", note: "", trip: "" }, {
      getItem: () => null,
      setItem: () => { throw new Error("quota"); },
      removeItem: () => undefined,
    })).not.toThrow();
  });
});

describe("the supplier is this task's", () => {
  it("names the task's supplier, never the builder company", () => {
    expect(haulerSupplier({ supplier_name: "JKK", collector_company_name: "Old Co" })).toBe("JKK");
    expect(haulerSupplier({ collector_company_name: "Typed Co" })).toBe("Typed Co");
    expect(haulerSupplier({ supplier_name: "", collector_company_name: "" })).toBe("");
    expect(source).not.toContain("current.collector_company_name || current.company_name");
    expect(source).toContain('w391("phone.hint", { company: haulerSupplier(current) })');
  });
});

describe("the office reads who sent the lorry", () => {
  it("puts the number the lorry was sent with first, then the photos' numbers", () => {
    const trip = {
      submitter_phone: "+60192469666",
      evidence: [shot("p", "DISPOSAL_PROOF", "t1", "+60192222223", "JKK"), shot("r", "DISPOSAL_RECEIPT", "t1", "+60192222223", "JKK")],
    } as unknown as DisposalTrip;
    expect(haulerSubmitters(trip, "JKK")).toEqual([
      { phone: "+60192469666", company: "JKK" },
      { phone: "+60192222223", company: "JKK" },
    ]);
  });
});

describe("【停用链接】", () => {
  it("is offered while the link works, to whoever manages disposals", () => {
    expect(revokeLinkShown({ assignment_type: "EXTERNAL", external_link_is_valid: true }, true)).toBe(true);
    expect(revokeLinkShown({ assignment_type: "EXTERNAL", external_link_is_valid: false }, true)).toBe(false);
    expect(revokeLinkShown({ assignment_type: "EXTERNAL", external_link_is_valid: true }, false)).toBe(false);
    expect(revokeLinkShown({ assignment_type: "INTERNAL", external_link_is_valid: true }, true)).toBe(false);
    expect(service).toContain("/api/site-disposals/${id}/revoke_external_link/");
    expect(source).toContain('case "revoking":');
  });
});

describe("words", () => {
  it("are in all four languages, with 你 and no 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb391.phone.hint).toContain("{company}");
      expect(messages.jb391.phone.hintNoCompany).toBeTruthy();
      expect(messages.jb391.revoke.button).toBeTruthy();
      expect(messages.jb391.revoke.done).toBeTruthy();
      expect(messages.jb391.timelineEvent.EXTERNAL_LINK_REVOKED).toBeTruthy();
      expect(messages.errors.api.disposal_lorry_photos_full).toBeTruthy();
      expect(messages.errors.api.disposal_link_already_off).toBeTruthy();
      expect(messages.audit.operation.revoke_external_link).toBeTruthy();
    }
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify(messages.jb391)).not.toContain("您");
      expect(messages.errors.api.disposal_lorry_photos_full).not.toContain("您");
    }
    // 「无须验证码」 and 「不自动沿用上一次填写的号码」, said on the page.
    expect(zh.jb391.phone.hint).toContain("不用验证码");
    expect(zh.jb391.phone.hint).toContain("每个新的清运任务都要重新填写");
    expect(zh.jb391.phone.hint).not.toContain("下次会记住");
  });
});

describe("the driver deletes a photo of the lorry not yet sent (Lucas 12-09: B)", () => {
  it("offers the delete only on his link photos of the current lorry", () => {
    expect(haulerMayRemove({ trip: "t1", submitter_phone: "+60192222223" }, "t1")).toBe(true);
    expect(haulerMayRemove({ trip: "t0", submitter_phone: "+60192222223" }, "t1")).toBe(false);
    expect(haulerMayRemove({ trip: "t1", submitter_phone: "" }, "t1")).toBe(false);
    expect(haulerMayRemove({ trip: null, submitter_phone: "+60192222223" }, "t1")).toBe(false);
    expect(haulerMayRemove({ trip: "t1", submitter_phone: "+60192222223" }, null)).toBe(false);
  });

  it("asks once, sends remove_evidence, and reads the task again whatever the answer", () => {
    expect(service).toContain('operation: "remove_evidence"');
    const remove = source.slice(source.indexOf("const removePhoto = async"), source.indexOf("// JB285: 车辆出场 / Gate Pass from the outside company's phone."));
    expect(remove).toContain("removeExternalDisposalEvidence(token, { evidence: item.id, submitter_phone: phone.trim() })");
    expect(remove).toMatch(/finally \{\s*await taskQuery\.refetch\(\);/);
    // The tile's ✕ opens the question; only the dialog's button deletes.
    expect(source).toContain("onClear={last && haulerMayRemove(last, load.current?.id) && phoneOk && !removeBusy ? () => setRemoving(last) : undefined}");
    // JB439: not once the 出门条 locked the lorry's exit photos.
    expect(source).toContain("onClear={last && onRemove && !locked && mayRemove?.(last) ? () => onRemove(last) : undefined}");
    expect(source).toContain('data-hauler-remove-confirm disabled={removeBusy} disabledReason={removeBusy ? w391("remove.busy") : undefined} onClick={() => void removePhoto(removing)}');
    expect(source.match(/removePhoto\(/g)).toHaveLength(1);
  });

  it("has its words in four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb391.remove.title).toBeTruthy();
      expect(messages.jb391.remove.confirm).toBeTruthy();
      expect(messages.jb391.timelineEvent.EVIDENCE_WITHDRAWN).toBeTruthy();
      expect(messages.errors.api.disposal_link_photo_lorry_sent).toBeTruthy();
      expect(messages.errors.api.disposal_link_photo_not_from_link).toBeTruthy();
      expect(messages.audit.operation.external_withdraw_evidence).toBeTruthy();
    }
    expect(zh.jb391.timelineEvent.EVIDENCE_WITHDRAWN).toBe("清运商删除了一张照片");
  });
});

describe("客户再追加 (12-09, two companies): nothing of one task is read on another", () => {
  const sw = readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8");
  const linkPage = readFileSync(path.join(process.cwd(), "src/app/disposal-task/[token]/page.tsx"), "utf8");
  const workspace = source.slice(source.indexOf("export function ExternalDisposalWorkspace"), source.indexOf("/** The 车辆出场 / Gate Pass photographs already taken"));

  it("two jobs both numbered DISP-PRJ-0001-001, opened one after the other in one browser, keep apart", () => {
    // 图 1: GCC's job (supplier JKK) typed 0192469666; then wwe con's job (AAA) opened.
    const store = memoryStore({ [LEGACY_HAULER_PHONE_KEY]: "0192469666" });
    const gcc = "6f1c2a8e-0000-4000-8000-000000000001";
    const wwe = "6f1c2a8e-0000-4000-8000-000000000002";
    writeHaulerDraft(gcc, { phone: "0192469666", plate: "MMT123", weight: "2430", note: "tip A", trip: "t-gcc" }, store);
    expect(readHaulerDraft(wwe, store)).toEqual({ phone: "", plate: "", weight: "", note: "", trip: "" });
    expect(readHaulerDraft(gcc, store).note).toBe("tip A");
    // Kept by the job's id (a UUID), never by its number, which two companies share.
    expect([...store.items.keys()].sort()).toEqual([`${HAULER_DRAFT_PREFIX}${gcc}`]);
    expect(workspace).toContain("const taskId = current?.id ?? \"\";");
    expect(workspace).not.toMatch(/HAULER_DRAFT_PREFIX \+ [a-z.]*reference_no/);
  });

  it("clears JB382's shared number as soon as any link opens, without typing", () => {
    const store = memoryStore({ [LEGACY_HAULER_PHONE_KEY]: "0192469666" });
    clearLegacyHaulerPhone(store);
    expect(store.items.has(LEGACY_HAULER_PHONE_KEY)).toBe(false);
    expect(workspace).toContain("useEffect(() => clearLegacyHaulerPhone(), []);");
  });

  it("keeps no other copy: the answers are cached per link, nothing in sessionStorage or IndexedDB", () => {
    expect(workspace).toContain('const taskKey = ["external-disposal", token];');
    expect(workspace).not.toMatch(/sessionStorage|indexedDB|localStorage/);
    expect(linkPage).not.toMatch(/sessionStorage|indexedDB|localStorage/);
    // The service worker keeps neither the link page nor any API answer.
    expect(sw).not.toContain("/disposal-task");
    expect(sw).toContain('url.origin !== self.location.origin || url.pathname.startsWith("/api/")');
  });

  it("keeps the 备注 with the task's lorry and clears it once the lorry is sent", () => {
    expect(workspace).toContain('const note = kept.trip === loadId ? kept.note : "";');
    expect(workspace).toContain("onChange={(e) => keep({ note: e.target.value })}");
    expect(workspace).toContain('keep({ weight: "", note: "" });');
    expect(workspace).toMatch(/submitExternalDisposalTask\(token, \{[^}]*note,/);
    expect(workspace).not.toContain("setNote(");
  });
});

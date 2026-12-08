import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

import en from "@/messages/en.json";
import { publishTranslator } from "@/lib/i18n-runtime";
import { api, moduleOffRead } from "./api-client";

/**
 * JB383 (客户 12-07 事项 36, 图39): 「目前系统在没有点击任何操作按钮的情况下，自动
 * 弹出…“你们公司没有开通这个模块”…正常浏览已开通的模块时，不应该出现此提示」.
 *
 * A 垃圾清运 record window read its 顾问审批记录 block from 顾问申请, which the
 * company does not have; the refusal toasted. Two layers: the blocks of a
 * closed module are not read at all, and a read refused for that reason says
 * nothing. A button pressed (a write) still says why.
 */

function refuse(code: string) {
  globalThis.fetch = vi.fn(async () =>
    new Response(
      JSON.stringify({ success: false, message: "Your company does not have this module.", code, errors: {} }),
      { status: 403, headers: { "Content-Type": "application/json" } },
    ),
  ) as unknown as typeof fetch;
}

async function swallow(promise: Promise<unknown>) {
  try {
    await promise;
  } catch {
    // Every case fails on purpose; the assertion is about the toast.
  }
}

describe("a read refused for a closed module pops nothing up", () => {
  beforeEach(() => {
    publishTranslator("en", en as unknown as Record<string, unknown>);
    toastError.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is silent for a GET refused company_module_switched_off", async () => {
    refuse("company_module_switched_off");
    await swallow(api.get("/api/consultant-applications/record_approvals/"));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("still speaks up when a button (a write) is refused for the module", async () => {
    refuse("company_module_switched_off");
    await swallow(api.post("/api/consultant-applications/create_application/", {}));
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("still speaks up for any other refused read", async () => {
    refuse("permission_denied");
    await swallow(api.get("/api/projects/get_projects/"));
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("moduleOffRead only matches a GET with that code", () => {
    expect(moduleOffRead("GET", "company_module_switched_off")).toBe(true);
    expect(moduleOffRead(undefined, "company_module_switched_off")).toBe(true);
    expect(moduleOffRead("POST", "company_module_switched_off")).toBe(false);
    expect(moduleOffRead("GET", "permission_denied")).toBe(false);
  });
});

const SRC = path.resolve(__dirname, "..");
const read = (file: string) => readFileSync(path.join(SRC, file), "utf8");

/** The parts of enabled pages that read another module, gated by that module. */
const GATED: ReadonlyArray<[string, string]> = [
  ["components/shared/record-consultant-approvals.tsx", "consultant_applications"],
  ["components/receipts/consultant-approvals-panel.tsx", "consultant_applications"],
  ["components/shared/record-filed-documents.tsx", "documents"],
  ["components/projects/view-project.tsx", "material_receipts"],
  ["components/suppliers/supplier-return-badge.tsx", "material_outgoing"],
  // employer-company-field.tsx is not here: since JB379 it reads
  // field-access get_employer_options (劳务分包商), which no module switches off.
];

describe("a page never reads a module the company does not have", () => {
  it.each(GATED)("%s skips its read when %s is off", (file, key) => {
    const text = read(file);
    expect(text).toContain("companyModulesOff(user)");
    expect(text).toContain(`.has("${key}")`);
  });
});

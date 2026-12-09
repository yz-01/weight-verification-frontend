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
import { getSiteLocationPolicy } from "./site-access.service";

/**
 * JB386 (客户 12-09 事项 3, 图1): 「新注册的测试账号，无论是电脑后台还是手机端…
 * 频繁出现红色错误提示：「你没有权限做这件事。」甚至尚未执行相关操作，系统就自动弹出
 * 这个提示」.
 *
 * Every phone page runs the location tracker, which reads the company's
 * location policy in the background. For a company without 现场定位 the server
 * answered permission_denied (fixed there: now company_module_switched_off,
 * `core.tests.test_jb386_new_signup_reads`), and the read toasted on every
 * screen. The tracker has its own fallback (a minute), so its read is quiet
 * whatever the refusal. The office's 现场定位 page still says why.
 */

function refuse(code: string) {
  globalThis.fetch = vi.fn(async () =>
    new Response(
      JSON.stringify({ success: false, message: "You do not have permission.", code, errors: {} }),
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

describe("the phone's background policy read pops nothing up", () => {
  beforeEach(() => {
    publishTranslator("en", en as unknown as Record<string, unknown>);
    toastError.mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is quiet when asked to be, for any refusal", async () => {
    refuse("permission_denied");
    await swallow(getSiteLocationPolicy({ silent: true }));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("still speaks up when the office page reads it", async () => {
    refuse("permission_denied");
    await swallow(getSiteLocationPolicy());
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

const read = (file: string) => readFileSync(path.join(process.cwd(), "src", file), "utf8");

describe("the tracker asks quietly", () => {
  it("field-location-tracker reads the policy with silent: true", () => {
    const text = read("components/field-staff/field-location-tracker.tsx");
    expect(text).toContain("getSiteLocationPolicy({ silent: true })");
    expect(text).not.toMatch(/getSiteLocationPolicy\(\)/);
  });

  it("the office page does not hand react-query's context to the read", () => {
    const text = read("components/site-operations/field-staff-gps.tsx");
    expect(text).not.toMatch(/queryFn:\s*getSiteLocationPolicy\b/);
  });
});

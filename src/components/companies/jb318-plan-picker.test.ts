/**
 * JB318 (客户 11-30 事项 8, 图 11): 「新增客户公司」 showed 「出了点问题。」 at the
 * top of the page on every refresh.
 *
 * The page's one request of its own is the package picker (`get_plans`), and
 * the server answered it 500 for a commission rate of 1,000 or more (fixed in
 * the backend, ``companies.tests.test_jb318_plan_lists``). Whatever the reason
 * a list cannot be read, the page now says it where it matters - under the
 * 套餐 field, 「无法载入套餐列表…请重试」 with 【重试】 - not as a bare red line
 * that names nothing; the rest of the form works as before.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import zh from "@/messages/zh.json";

type Page = { count: number; next: null; previous: null; results: never[] };
const list = vi.fn<(...args: unknown[]) => Promise<Page>>(async () => ({ count: 0, next: null, previous: null, results: [] }));
vi.mock("@/services/api-client", async (original) => ({
  ...(await original<typeof import("@/services/api-client")>()),
  api: { list },
}));

const { getPlanPickerOptions } = await import("@/services/companies.service");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("the 新增公司 package picker", () => {
  afterEach(() => list.mockClear());

  it("reads the packages quietly: a failure is said under the field", async () => {
    await getPlanPickerOptions();
    expect(list).toHaveBeenCalledWith(
      "/api/subscription-plans/get_plans/",
      { for_picker: 1, current_plan: undefined, page_size: 100 },
      { silent: true },
    );
  });

  it("keeps the company's own package in the edit picker", async () => {
    await getPlanPickerOptions("plan-1");
    expect(list.mock.calls[0][1]).toMatchObject({ current_plan: "plan-1" });
  });

  it("has the line under the 套餐 field, with 重试", () => {
    const form = read("src/components/companies/create-company.tsx");
    expect(form).toContain('<QueryFailedNote query={plansQuery} what={t("companies.what.plans")} />');
    expect(zh.common.loadFailed.replace("{what}", zh.companies.what.plans)).toBe(
      "无法载入套餐列表，所以这里显示的不是实际情况。请重试。",
    );
    expect(zh.common.retry).toBeTruthy();
  });
});

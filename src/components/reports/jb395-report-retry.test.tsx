/**
 * JB395 (Lucas 12-09): 「还有这里为什么我按重新生成会跳转去材料成本报表，不能直接
 * 重新生成吗，弄成可以直接重新生成」.
 *
 * 【重新导出】 on a 「没有做成」 row sends the export request the job kept
 * again, from 报表历史记录 - the same address, query, body and project, naming
 * the job (`retry_of`) - instead of opening the report page. A job from
 * before kept none and still opens its page.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { ContractorReportJob } from "@/interfaces/contractor-report";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, refresh: () => {} }),
}));
// The project chosen now differs from the one the report was made for.
vi.mock("@/lib/project-context", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getActiveProjectId: () => "project-now",
}));

const { ApiError } = await import("@/interfaces/api");
const { REPORT_QUEUED, captureDownload } = await import("@/services/api-client");
const { retryContractorReportJob } = await import("@/services/contractor-report.service");
const { replayOf, reportPageOf } = await import("@/components/reports/report-jobs");

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const replay = {
  path: "/api/receipts/export_receipts/",
  query: { project: "p-1", date_from: "2026-12-01", date_to: "2026-12-09" },
  body: { format: "pdf", title: "材料成本报表", report_type: "material_cost", complete_evidence: true },
  project: "p-1",
};

function job(patch: Partial<ContractorReportJob> = {}): ContractorReportJob {
  return {
    id: "j-9",
    report_type: "material_report",
    title: "材料成本报表",
    date_from: "2026-12-01",
    date_to: "2026-12-09",
    record_count: 59,
    status: "FAILED",
    failure: "interrupted",
    return_to: "/reports/material-cost",
    replay,
    created_at: "2026-12-09T06:43:00Z",
    ...patch,
  };
}

describe("重新导出 makes the same report again (JB395)", () => {
  it("replays a job that kept its request; a job from before opens its page", () => {
    expect(replayOf(job())).toEqual(replay);
    expect(replayOf(job({ replay: null }))).toBeNull();
    expect(replayOf(job({ replay: undefined }))).toBeNull();
    expect(replayOf(job({ replay: { ...replay, path: "https://elsewhere/x" } }))).toBeNull();
    expect(reportPageOf(job({ replay: null }))).toBe("/reports/material-cost");
  });

  it("sends the very request again, with its project and the job it stands in for", async () => {
    const sent: Request[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(new Request(input, init));
      return new Response(JSON.stringify({ success: true, data: { background: true, job: "j-10", record_count: 59 } }), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const failure = await captureDownload(() => retryContractorReportJob({ id: "j-9", replay })).catch(
      (error: unknown) => error,
    );
    // Big: 「准备中」, said once by the download itself.
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as InstanceType<typeof ApiError>).code).toBe(REPORT_QUEUED);
    expect(toast.success).toHaveBeenCalledTimes(1);

    const [request] = sent;
    const url = new URL(request.url);
    expect(request.method).toBe("POST");
    expect(url.pathname).toBe("/api/receipts/export_receipts/");
    expect(Object.fromEntries(url.searchParams)).toEqual(replay.query);
    expect(request.headers.get("X-MSE-Project")).toBe("p-1");
    expect(await request.json()).toEqual({ ...replay.body, retry_of: "j-9" });
  });

  it("keeps a small one in the history instead of saving it to the computer", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
        status: 200,
        headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="r.pdf"' },
      }),
    ) as unknown as typeof fetch;
    const file = await captureDownload(() => retryContractorReportJob({ id: "j-9", replay }));
    expect(file.name).toBe("r.pdf");
  });

  it("the button replays when it can and opens the page only when it cannot", () => {
    const source = readFileSync(join(__dirname, "report-jobs.tsx"), "utf8");
    expect(source).toContain("onClick={() => void again(job)}");
    expect(source).not.toContain("onClick={() => router.push(reportPageOf(job))}");
    expect(source).toMatch(/if \(!replay\) \{\s*router\.push\(reportPageOf\(job\)\);\s*return;/);
    expect(source).toMatch(/captureDownload\(\(\) => retryContractorReportJob\(\{ id: job\.id, replay \}\)\)/);
  });

  it("has its words in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const words = (messages as unknown as Record<string, Record<string, string>>).jb395;
      for (const key of ["made", "failed", "busy"]) expect(words[key]).toBeTruthy();
    }
    expect(zh.jb395.made).not.toContain("您");
  });
});

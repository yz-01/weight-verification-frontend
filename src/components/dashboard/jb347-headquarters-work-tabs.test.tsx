/**
 * JB347 (P9 crawl, Lucas 12-04 「不能有空壳功能和不能用的功能」): the head-office
 * page's 总部工作 tabs. A QS reads the page but holds neither field_task.view /
 * approval.view nor safety.view, and 总部任务 / 逾期整改 opened on 「没有载入成功」
 * every time - the server refuses those lists to him. A tab is now offered
 * only to who may read what it lists, as the server decides.
 *
 * Rendered to static markup (the runner has no DOM).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import messages from "@/messages/zh.json";

let held = new Set<string>();
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u1" }, can: (code: string) => held.has(code) }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));

const { HeadquartersWork } = await import("@/components/dashboard/headquarters-work");

function tabs(codes: string[], initialTab?: "approvals" | "tasks" | "announcements" | "overdue") {
  held = new Set(codes);
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={messages} timeZone="Asia/Kuala_Lumpur">
        <HeadquartersWork initialTab={initialTab} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  const labels = [...html.matchAll(/role="tab"[^>]*aria-selected="(true|false)"[^>]*>(?:<svg.*?<\/svg>)?([^<]+)</g)].map(
    (m) => (m[1] === "true" ? `*${m[2]}` : m[2]),
  );
  return labels;
}

describe("总部工作 tabs follow what the reader may read", () => {
  it("head office with every right sees all four", () => {
    expect(tabs(["field_task.view", "approval.view", "safety.view"])).toEqual([
      "*待审批",
      "总部任务",
      "公告",
      "逾期整改",
    ]);
  });

  it("a QS (no task, approval or safety reading) is not offered 总部任务 or 逾期整改", () => {
    expect(tabs(["claim.view", "report.view"])).toEqual(["*待审批", "公告"]);
  });

  it("总部任务 needs field_task.view or approval.view, as the server's get_tasks", () => {
    expect(tabs(["approval.view"])).toContain("总部任务");
    expect(tabs(["field_task.view"])).toContain("总部任务");
  });

  it("a link that asks for a tab the reader cannot open lands on 待审批", () => {
    expect(tabs(["claim.view"], "overdue")[0]).toBe("*待审批");
  });
});

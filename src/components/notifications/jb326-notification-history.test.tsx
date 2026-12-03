/**
 * JB326 (客户 12-03 事项 4): 通知中心的历史记录.
 *
 * 「请检查通知中心的历史记录功能。目前通知点开查看后就会消失，无法再次查询。…所有已读、
 * 已处理及历史通知都应该保留，并支持按日期、类别及关键词搜索，方便日后追溯。」
 *
 * The office centre gets 「待处理 / 历史记录」 (the default and the red dot stay
 * D-206's); the phone's bell gets 「待处理 / 历史」, read-only. Rendered to static
 * markup (no DOM); the wiring is read in the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", is_field_staff: true, company_preferences: { date_format: "YYYY-MM-DD", time_format: "24H" } },
    can: () => true,
  }),
}));

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const { NoticeHistoryList } = await import("@/components/notifications/notice-history-list");

type Row = import("@/interfaces/platform-ops").NotificationRow;

const ROWS = [
  {
    id: "n-1",
    kind: "SUNDRY_CLAIM_SUBMITTED",
    kind_label: "杂费报销待审核",
    title: "杂费报销待审核",
    message: "CLM-PRJ-0002-2612-01",
    data: {},
    event: null,
    subject_kind: "SUNDRY_CLAIM",
    subject_id: "c-1",
    card: "ACTION",
    state: "PENDING",
    resolved_at: null,
    is_outstanding: true,
    created_at: "2026-12-03T05:00:00Z",
    group: "CLAIM",
    group_label: "报销与结算",
    is_removed: false,
    history_state: "PENDING",
  },
  {
    id: "n-2",
    kind: "record.message",
    kind_label: "事项沟通",
    title: "MR-002 有新消息",
    message: "请看",
    data: {},
    event: null,
    subject_kind: "MATERIAL_REQUEST",
    subject_id: "m-1",
    card: "NOTICE",
    state: "PENDING",
    resolved_at: null,
    is_outstanding: true,
    created_at: "2026-11-20T05:00:00Z",
    group: "CHAT",
    group_label: "沟通",
    is_removed: true,
    history_state: "REMOVED",
  },
  {
    id: "n-3",
    kind: "MATERIAL_REQUEST_SUBMITTED",
    kind_label: "MR 待审批",
    title: "MR 待审批",
    message: "MR-003",
    data: {},
    event: null,
    subject_kind: "MATERIAL_REQUEST",
    subject_id: "m-3",
    card: "ACTION",
    state: "DONE",
    resolved_at: "2026-11-02T05:00:00Z",
    is_outstanding: false,
    created_at: "2026-11-01T05:00:00Z",
    group: "MATERIAL",
    group_label: "材料",
    is_removed: false,
    history_state: "DONE",
  },
] as unknown as Row[];

function renderHistory() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(["notifications", "phone-history", "", "", "", "", 30], { count: 3, results: ROWS });
  qc.setQueryData(["notifications", "history-groups"], [
    { code: "CHAT", label: "沟通", count: 1 },
    { code: "MATERIAL", label: "材料", count: 1 },
    { code: "CLAIM", label: "报销与结算", count: 1 },
  ]);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <NoticeHistoryList onOpen={() => undefined} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("JB326 notification history", () => {
  it("the phone's 历史 lists every notice with its state, date and category", () => {
    const html = renderHistory();
    const words = text(html);
    expect(words).toContain("杂费报销待审核");
    expect(words).toContain("待处理");
    expect(words).toContain("已移除");
    expect(words).toContain("确认完成");
    expect(words).toContain("报销与结算");
    expect(words).toContain("2026");
    // Newest first, as the server sends them.
    expect(words.indexOf("杂费报销待审核")).toBeLessThan(words.indexOf("MR 待审批"));
    // Keyword, category and dates.
    expect(html).toContain(zh.jb326.phoneSearch);
    expect(html).toContain('data-slot="notice-history-group"');
    expect(html).toContain('type="date"');
    // Read-only: one button per notice (it opens it), nothing to confirm or remove.
    expect(html.match(/<button/g)?.length).toBe(3);
  });

  it("the office centre has 待处理 / 历史记录 and asks the server for the history", () => {
    const centre = read("src/components/notifications/notifications.tsx");
    expect(centre).toContain('data-slot="notification-history-tab"');
    expect(centre).toContain('history: "1"');
    expect(centre).toContain('data-slot="history-date-from"');
    expect(centre).toContain('data-slot="history-date-to"');
    expect(centre).toContain('data-slot="history-group"');
    expect(centre).toContain('key: history ? "history_state" : "state"');
    // The default view and the bell stay what is still waiting (D-206).
    const bell = read("src/components/notifications/notification-button.tsx");
    expect(bell).toContain('state: "PENDING"');
    expect(bell).toContain("<NoticeHistoryList");
    expect(bell).toContain('data-slot="phone-notice-history-tab"');
    const service = read("src/services/platform-ops.service.ts");
    expect(service).toContain('"/api/notifications/get_history_groups/"');
  });

  it("the words, in four languages, say 你", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys((zh as Record<string, unknown>).jb326).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys((other as Record<string, unknown>).jb326).sort()).toEqual(zhKeys);
    }
    expect(JSON.stringify(zh.jb326)).not.toContain("您");
    expect(JSON.stringify(zhTW.jb326)).not.toContain("您");
  });
});

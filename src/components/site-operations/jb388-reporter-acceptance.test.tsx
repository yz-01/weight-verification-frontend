/**
 * JB388 (客户 12-09 事项 5): the reporter's phone closes the loop.
 *
 * 「目前适配版的隐患整改流程中，整改人的手机端已有「提交整改」拍照按钮。
 * 原发起人的手机端缺少「整改后拍照」及「确认整改完成」按钮，请修复并完善最终验收流程。
 * 确认完成后，两个手机端与总部后台同步显示「已完成」，所有沟通及照片记录保留在同一条整改事项中。」
 *
 * The page's half (the server's is ``site_operations.tests.test_jb388_reporter_acceptance``):
 * once the item waits for him (``can_confirm``), the one who confirms it sees
 * 【整改后拍照】 and 【确认整改完成】 in its room and on its card; while it is
 * still 待处理 he reads when they come (图5 had nothing). The rectifier keeps
 * his 【提交整改】 and never gets the two. Static markup (no DOM) or source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SafetyIncident } from "@/interfaces/site-operations";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const reader = vi.hoisted(() => ({ id: "ongong" }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/field-staff",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  CURRENT_USER_KEY: ["auth", "me"],
  useAuth: () => ({
    user: { id: reader.id, company: "c1", portal: "MSE_TRACE", is_field_staff: true },
    can: () => true,
    refresh: vi.fn(),
  }),
}));
// The room's talk is its own component, tested on its own.
vi.mock("@/components/site-operations/hazard-conversation", () => ({
  HazardConversationPanel: () => null,
}));

const { FieldHazardsPanel } = await import("@/components/site-operations/field-hazards");
const { waitsForRectifier } = await import("@/components/site-operations/safety");

// 图4 / 图5: ong ong raised it and confirms it; test fixes it.
const ITEM = {
  id: "h1",
  incident_no: "SI-PRJ-0001-001",
  title: "Rooftop need subcontractor will do water proving",
  record_type: "HAZARD",
  status: "ASSIGNED",
  responsible_person: "test",
  responsible_person_name: "test",
  confirmer: "ongong",
  confirmer_name: "ong ong",
  created_by: "ongong",
  can_confirm: false,
  review_note: "",
} as unknown as SafetyIncident;

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function room(as: string, item: Partial<SafetyIncident>) {
  reader.id = as;
  const incident = { ...ITEM, ...item } as SafetyIncident;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["safety", "field-hazard", incident.id], incident);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <FieldHazardsPanel hazard={incident} onBack={() => undefined} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("the reporter's phone, in the item's room", () => {
  it("waiting for his 验收: 【整改后拍照】 and 【确认整改完成】", () => {
    const html = room("ongong", { status: "RECTIFICATION_SUBMITTED", can_confirm: true });
    expect(html).toContain('data-testid="hazard-acceptance-actions"');
    expect(text(html)).toContain("整改后拍照");
    expect(text(html)).toContain("确认整改完成");
    expect(text(html)).toContain(zh.taskFlow.stage.AWAITING);
    expect(text(html)).not.toContain(zh.safetyRectification.action.submit);
  });

  it("still 待处理 (图5): no buttons yet, and a line saying when they come", () => {
    const html = room("ongong", { status: "ASSIGNED", can_confirm: false });
    expect(html).not.toContain('data-testid="hazard-acceptance-actions"');
    expect(text(html)).toContain(zh.jb388.waitHint);
  });

  it("the rectifier (图4) keeps 【提交整改】 and never gets the two", () => {
    const before = text(room("test", { status: "ASSIGNED", can_confirm: false }));
    expect(before).toContain(zh.safetyRectification.action.submit);
    expect(before).not.toContain(zh.jb388.waitHint);
    const after = room("test", { status: "RECTIFICATION_SUBMITTED", can_confirm: false });
    expect(after).not.toContain('data-testid="hazard-acceptance-actions"');
    expect(text(after)).not.toContain("确认整改完成");
  });

  it("someone only told about it (mike chong) gets neither", () => {
    const html = room("mike", { status: "RECTIFICATION_SUBMITTED", can_confirm: false });
    expect(html).not.toContain('data-testid="hazard-acceptance-actions"');
    expect(text(html)).not.toContain(zh.jb388.waitHint);
  });

  it("confirmed: 已完成, and nothing left to press", () => {
    const html = text(room("ongong", { status: "VERIFIED", can_confirm: false }));
    expect(html).toContain(zh.taskFlow.stage.DONE);
    expect(html).not.toContain("确认整改完成");
    expect(html).not.toContain("整改后拍照");
  });
});

describe("who reads the 「等整改人提交」 line", () => {
  it("only the one who confirms it, while it waits for its 整改人", () => {
    expect(waitsForRectifier(ITEM, "ongong")).toBe(true);
    expect(waitsForRectifier({ ...ITEM, status: "RETURNED" } as SafetyIncident, "ongong")).toBe(true);
    expect(waitsForRectifier(ITEM, "test")).toBe(false);
    expect(waitsForRectifier(ITEM, "mike")).toBe(false);
    expect(waitsForRectifier({ ...ITEM, status: "RECTIFICATION_SUBMITTED" } as SafetyIncident, "ongong")).toBe(false);
    expect(waitsForRectifier({ ...ITEM, record_type: "PERMIT" } as SafetyIncident, "ongong")).toBe(false);
    // An older item with no stored confirmer: its raiser.
    expect(waitsForRectifier({ ...ITEM, confirmer: null } as SafetyIncident, "ongong")).toBe(true);
  });
});

describe("the phone's list card and the two presses", () => {
  const safety = read("src/components/site-operations/safety.tsx");
  const service = read("src/services/site-operations.service.ts");

  it("the card (图5) shows both buttons from the server's can_confirm, a permit keeps 批准", () => {
    expect(safety).toMatch(
      /incident\.can_confirm && \(\s*isPermit\(incident\) \?[\s\S]{0,300}ehs\.permit\.approve[\s\S]{0,600}hazard-acceptance-actions[\s\S]{0,300}jb388\.takePhotos[\s\S]{0,200}jb388\.confirm/,
    );
    expect(safety).toMatch(/!incident\.can_confirm && waitsForRectifier\(incident, user\?\.id\)[\s\S]{0,200}jb388\.waitHint/);
  });

  it("【整改后拍照】 saves on the same item; 【确认整改完成】 is the existing 验收", () => {
    expect(service).toContain("`/api/safety-incidents/${id}/add_acceptance_photos/`");
    expect(safety).toMatch(/export function HazardAcceptancePhotoDialog[\s\S]{0,1200}addHazardAcceptancePhotos\(incident\.id/);
    // The phone's confirm press reads as the button that opened it.
    expect(safety).toMatch(/user\?\.is_field_staff \? tj\("confirm"\)/);
    expect(safety).toMatch(/reviewSafetyRectification\(incident\.id, \{ decision: "VERIFIED", note \}\)/);
  });
});

describe("the words", () => {
  it("are in four languages, plain, 你 never 您", () => {
    const keys = Object.keys(zh.jb388).sort();
    for (const messages of [zhTW, en, ms]) {
      expect(Object.keys(messages.jb388).sort()).toEqual(keys);
      expect(messages.errors.api.hazard_acceptance_photo_required).toBeTruthy();
      expect(messages.audit.operation.hazard_acceptance_photos).toBeTruthy();
    }
    expect(zh.jb388.takePhotos).toBe("整改后拍照");
    expect(zh.jb388.confirm).toBe("确认整改完成");
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify(messages.jb388)).not.toContain("您");
    }
  });
});

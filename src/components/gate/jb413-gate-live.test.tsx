/**
 * JB413 地磅门口 (客户 12-14 图10 「实时称重过程（自动上传云端）·数据每2秒自动上传」):
 * the weight on the deck right now, 重量稳定 / 重量变动中, 通讯状态, and each
 * camera's latest picture - no video, no typing. Server side:
 * weighing.tests.test_jb413_ticket_gate.GateLiveTests.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { GateLive } from "@/interfaces/weigh-ticket";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Yard Boss", is_platform_staff: false, company_preferences: { time_format: "24H" } },
    can: () => true,
  }),
}));

const { GateLiveBody, GATE_LIVE_POLL_MS } = await import("@/components/gate/gate-live-panel");

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(data: GateLive) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <GateLiveBody data={data} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const LIVE: GateLive = {
  scale: { id: "s-1", code: "SCALE-001", name: "Bridge 1" },
  reading: { weight_kg: "12580.000", unit: "kg", at: "2026-12-14T02:23:41Z", stable: true },
  online: true,
  last_heard_at: "2026-12-14T02:23:41Z",
  has_gateway: true,
  cameras: [
    { key: "c-1", view: "FRONT", photo: { url: "https://cdn.example/front.jpg", captured_at: "2026-12-14T02:23:40Z" } },
    { key: "c-2", view: "REAR", photo: null },
  ],
};

describe("地磅门口 live panel", () => {
  it("the weight big, 重量稳定, 通讯状态 正常, and each camera's latest picture", () => {
    const html = render(LIVE);
    for (const words of ["12,580", "kg", "重量稳定", "通讯状态", "正常", "车头摄像头", "https://cdn.example/front.jpg", "车尾摄像头", "还没有照片"]) {
      expect(html, words).toContain(words);
    }
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<video");
  });

  it("a moving load and a silent indicator say so plainly", () => {
    const html = render({ ...LIVE, reading: { ...LIVE.reading!, stable: false }, online: false });
    expect(html).toContain("重量变动中");
    expect(html).toContain("断线（最后收到");
    const never = render({ ...LIVE, reading: null, online: false, last_heard_at: null, cameras: [] });
    expect(never).toContain("还没有收到地磅读数");
    expect(never).toContain("断线（还没有收到过地磅读数）");
    expect(never).toContain("未接摄像头");
  });

  it("polled every 2 seconds, on the gate console above the 「请 … 开上地磅」 banner", () => {
    expect(GATE_LIVE_POLL_MS).toBe(2000);
    const gate = read("src/components/gate/gate-console.tsx");
    expect(gate).toContain('{scaleId !== "" && <GateLivePanel scaleId={scaleId} />}');
    expect(gate.indexOf("<GateLivePanel")).toBeLessThan(gate.indexOf("data-gate-banner"));
    expect(read("src/services/weigh-ticket.service.ts")).toContain('"/api/weigh-sessions/gate_live/"');
  });
});

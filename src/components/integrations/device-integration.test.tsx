/**
 * 外部设备接入 / Device Integration (JB69, client 10-29: 「把它写进菜单里」).
 *
 * In the 系统 section of the menu for whoever sees 系统集成; one card per
 * device kind - 已接入 with its devices, 可以接入, 等启用 for the drone - and a
 * link to the existing 系统集成 settings rather than a second copy.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { DeviceOverviewKind } from "@/interfaces/integration";
import { visibleNavigation } from "@/lib/navigation";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

// Who reads the page: MSE or a recycler holds integration.manage; a
// contractor no longer does (JB99).
const reader = vi.hoisted(() => ({ manages: true }));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: (code: string) => code !== "integration.manage" || reader.manages }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/device-integration",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const get = vi.hoisted(() => vi.fn());
vi.mock("@/services/api-client", () => ({
  api: { get, post: vi.fn(), list: vi.fn(), delete: vi.fn(), patch: vi.fn(), put: vi.fn() },
  toastSuccess: vi.fn(),
  download: vi.fn(),
}));

const { DeviceIntegration, kindNoteKey } = await import(
  "@/components/integrations/device-integration"
);
const { getDeviceOverview } = await import("@/services/integration.service");

const ROWS: DeviceOverviewKind[] = [
  {
    kind: "WEIGHBRIDGE",
    state: "CONNECTED",
    devices: [
      { id: "g1", device_id: "GW-1", last_seen_at: "2026-10-29T01:00:00Z", is_active: true, where: "Bridge 1" },
    ],
  },
  { kind: "CCTV", state: "AVAILABLE", devices: [] },
  { kind: "DRONE", state: "WAITING", devices: [] },
];

function render() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["device-overview"], ROWS);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <DeviceIntegration />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("the page", () => {
  it("says each kind's state plainly, the drone waiting", () => {
    const html = render();
    expect(html).toContain("外部设备接入");
    expect(html).toContain("地磅");
    expect(html).toContain("已接入");
    expect(html).toContain("GW-1");
    expect(html).toContain("Bridge 1");
    expect(html).toContain("最后上线");
    expect(html).toContain("可以接入");
    expect(html).toContain("等启用");
    expect(html).toContain("等贵司启用时，告诉我们无人机品牌和管理平台，我们再接入");
  });

  it("links to the existing 系统集成 settings", () => {
    expect(render()).toMatch(/href="\/integrations"[^>]*>.*打开系统集成设定/);
  });

  it("is an introduction only for a contractor (JB99, 客户 11-05 事项 4 第 10 点)", () => {
    reader.manages = false;
    try {
      const html = render();
      // The kinds are still there to read...
      expect(html).toContain("已接入");
      expect(html).toContain("GW-1");
      // ...with nothing to set up or change, and MSE named as who connects.
      expect(html).not.toContain('href="/integrations"');
      expect(html).not.toContain("打开系统集成设定");
      expect(html).not.toContain("<button");
      expect(html).toContain("设备由 MSE 统一接入和设定");
      expect(html).toContain("可以接入：请联系 MSE，由 MSE 帮你接入。");
      expect(kindNoteKey(ROWS[1], false)).toBe("availableByMse");
    } finally {
      reader.manages = true;
    }
  });

  it("notes only a kind without devices", () => {
    expect(kindNoteKey(ROWS[0])).toBeNull();
    expect(kindNoteKey(ROWS[1])).toBe("available");
    expect(kindNoteKey(ROWS[2])).toBe("droneWaiting");
  });
});

describe("the request", () => {
  it("reads the overview endpoint", async () => {
    get.mockResolvedValueOnce({ kinds: ROWS });
    await expect(getDeviceOverview()).resolves.toEqual(ROWS);
    expect(get).toHaveBeenCalledWith("/api/integrations/get_device_overview/", undefined);
  });
});

describe("the menu", () => {
  it("is the only one of the technical pages left in a contractor's menu (JB99)", () => {
    const every = ["company_settings", "integrations", "users", "roles"];
    const held = ["company_settings.manage", "integration.view", "integration.manage", "external_access.manage", "department.view"];
    const hrefs = visibleNavigation("MSE_TRACE", every, held)
      .flatMap((group) => group.items)
      .flatMap((item) => [item.href, ...(item.children ?? []).map((child) => child.href)]);
    expect(hrefs).toContain("/device-integration");
    expect(hrefs).toContain("/company-settings");
    expect(hrefs).toContain("/departments-trades");
    for (const gone of ["/integrations", "/external-access", "/technical"]) expect(hrefs).not.toContain(gone);
    // JB409 (客户 12-12b 事项4 「回收商后台的通讯协议、网关及所有地磅技术配置
    // 资料，请全部隐藏」): neither page is in a recycler's menu, whatever it holds.
    const yard = visibleNavigation("MSE_SCRAP", every, held)
      .flatMap((group) => group.items)
      .flatMap((item) => [item.href, ...(item.children ?? []).map((child) => child.href)]);
    expect(yard).not.toContain("/integrations");
    expect(yard).not.toContain("/device-integration");
  });

  it("is in 系统 for whoever has 系统集成 in the builder's portal (not the recycler's, JB409)", () => {
    const system = visibleNavigation("MSE_TRACE", ["integrations"]).find((group) => group.key === "system");
    expect(system?.items.some((item) => item.href === "/device-integration")).toBe(true);
    const without = visibleNavigation("MSE_TRACE", ["company_settings"]).flatMap((group) => group.items);
    expect(without.some((item) => item.href === "/device-integration")).toBe(false);
    const yard = visibleNavigation("MSE_SCRAP", ["integrations"]).flatMap((group) => group.items);
    expect(yard.some((item) => item.href === "/device-integration")).toBe(false);
  });

  it("is named the same in all four languages as the page title", () => {
    const names = { zh: "外部设备接入", "zh-TW": "外部設備接入", en: "Device Integration", ms: "Integrasi Peranti" };
    for (const [messages, lang] of [[zh, "zh"], [zhTW, "zh-TW"], [en, "en"], [ms, "ms"]] as const) {
      expect(messages.nav.submodule.deviceIntegration).toBe(names[lang]);
      expect(messages.integrations.deviceOverview.title).toBe(names[lang]);
      expect(messages.integrations.deviceOverview.state.WAITING).toBeTruthy();
    }
  });
});


describe("JB409 (客户 12-12b 事项4): hidden from a recycler", () => {
  it("公司设置 has no card to 系统集成 any more", () => {
    const settings = readFileSync(
      path.join(process.cwd(), "src/components/recycler-business/recycler-company-settings-workspace.tsx"),
      "utf8",
    );
    expect(settings).not.toContain('href: "/integrations"');
  });

  it("the server's refusal reads in four languages, 你 never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.errors.api as Record<string, string>).recycler_device_setup_hidden).toBeTruthy();
    }
    expect(zh.errors.api.recycler_device_setup_hidden).toContain("MSE");
    expect(zh.errors.api.recycler_device_setup_hidden).not.toContain("您");
  });
});

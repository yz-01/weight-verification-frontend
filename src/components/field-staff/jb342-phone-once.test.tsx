/**
 * JB342–JB345 (客户 12-03 事项 20–23): the phone installs once, keeps ringing
 * across project moves, carries the MSE Trace icon, and a held number says who
 * holds it. The frontend half (spec_P1 H2).
 *
 * 事项 20: 「所有建筑商统一使用 MSE Trace 正式图标，建筑公司的 Logo 只在系统内部显示。
 * 每部手机只需安装一次，无论员工切换项目还是被调派到其他项目，都不需要重新安装图标、
 * 重新登录或重新授权通知。安装完成后，从主屏幕进入系统，必须自动隐藏「加到主屏幕」的
 * 提示，避免重复安装。」
 * 事项 21: 「WhatsApp 登录链接已经正确显示 MSE Trace 正式图标，添加到手机主屏幕后却变成
 * 建筑公司的 Logo。请检查 PWA Manifest、Apple Touch Icon 及应用身份配置是否一致」
 * 事项 22 (图 28 / 图 29): the number 「仍被 asa 占用」 in English, and 「请删掉这个图标」.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/interfaces/api";
import { APP_ICONS, APPLE_TOUCH_ICON, FIELD_APP_ID, ROOT_APP_ID } from "@/lib/app-identity";
import { BRANDING_BOOTSTRAP_SCRIPT, FIELD_BRANDING_KEY, STANDARD_BRANDING_KEY } from "@/lib/branding";
import { fieldAlertsAdvice, fieldAlertsPutAway, localDay, type FieldAlertsInput } from "@/lib/field-alerts";
import {
  FIELD_BOOTSTRAP_COOKIE,
  fieldSignInPath,
  iphonePageBanner,
  mobileSubscriberDigits,
  readyPageView,
  showInstallBanner,
  signInReasonCode,
  signInWaitsForOffice,
} from "@/lib/field-install";
import { publishTranslator } from "@/lib/i18n-runtime";

const TOKEN = "jsC_VZY1C-xi_XN8xJQ4xiFkICa2tF3xRfZqTuRqMMqC4tUG1trVwQ";
const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;
const src = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8").replace(/\r\n/g, "\n");

// --- module stand-ins for rendering the screens without a browser ---------
const search = { value: new URLSearchParams() };
const auth = {
  value: {
    user: null as unknown,
    isLoading: false,
    setUser: () => undefined,
    refresh: async () => undefined,
  },
};
vi.mock("next/navigation", () => ({
  useSearchParams: () => search.value,
  usePathname: () => "/trace/field-login",
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
}));
vi.mock("@/components/providers/auth-provider", () => ({ useAuth: () => auth.value }));
vi.mock("@/components/platform-status/maintenance-banner", () => ({ MaintenanceBanner: () => null }));
vi.mock("@/components/platform-status/contact-mse", () => ({ ContactMse: () => null }));
vi.mock("@/hooks/use-platform-status", () => ({ usePlatformStatus: () => ({ data: undefined }) }));
vi.mock("@/lib/branding-server", () => ({
  // A company with its own logo: none of it may reach the Home Screen.
  getPublicBranding: async () => ({
    name: "MSE Constructor",
    short_name: "MSEConstructor",
    company_id: "c-1",
    icon_url: "https://ap-south-1.linodeobjects.com/weight-verification/logo.png",
    revision: "r1",
    language: "zh",
  }),
}));

function render(node: React.ReactNode, locale: keyof typeof CATALOGUES = "zh") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={CATALOGUES[locale]} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const text = (html: string) => html.replace(/<[^>]*>/g, " ");

beforeEach(() => {
  search.value = new URLSearchParams();
  auth.value = { user: null, isLoading: false, setUser: () => undefined, refresh: async () => undefined };
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const SLOW = 60_000;

// --- A: one app identity ---------------------------------------------------
describe("A: the MSE Trace icon on every home screen (事项 21)", () => {
  async function fieldManifest(query: string, cookie?: string) {
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/field-manifest.webmanifest/route");
    const request = new NextRequest(`https://app.example/field-manifest.webmanifest${query}`, {
      headers: cookie ? { cookie: `${FIELD_BOOTSTRAP_COOKIE}=${cookie}` } : {},
    });
    return (await (await GET(request)).json()) as Record<string, unknown> & {
      icons: { src: string; purpose: string; sizes: string }[];
    };
  }

  it.each([
    ["a hand-off", `?bootstrap=${TOKEN}`, undefined, `/field-pwa-bootstrap?token=${TOKEN}&next=%2Ffield-staff`],
    ["an invitation", `?invitation=${"i".repeat(40)}`, undefined, `/trace/field-activate?token=${"i".repeat(40)}`],
    ["the cookie copy", "", TOKEN, `/field-pwa-bootstrap?token=${TOKEN}&next=%2Ffield-staff`],
    ["nothing", "", undefined, "/trace/field-login"],
  ])("field manifest with %s: MSE Trace name, fixed id, official icons, start_url kept", { timeout: SLOW }, async (_, query, cookie, start) => {
    const body = await fieldManifest(query, cookie);
    expect(body.name).toBe("MSE Trace");
    expect(body.short_name).toBe("MSE Trace");
    expect(body.id).toBe(FIELD_APP_ID);
    expect(body.id).toBe("/field-staff");
    expect(body.start_url).toBe(start);
    expect(body.display).toBe("standalone");
    expect(body.scope).toBe("/");
    expect(body.icons.map((icon) => icon.src)).toEqual([
      "/mse-icon-192.png",
      "/mse-icon-512.png",
      "/mse-icon-maskable-512.png",
    ]);
    expect(JSON.stringify(body)).not.toMatch(/brand-icon|MSE ?Constructor|linodeobjects/);
    expect(body.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("the root manifest is MSE Trace's whatever ?company= says", async () => {
    const { GET } = await import("@/app/manifest.webmanifest/route");
    const body = (await (await GET(new Request("https://app.example/manifest.webmanifest?company=c-1&brand=x"))).json()) as Record<string, unknown>;
    expect(body.name).toBe("MSE Trace");
    expect(body.short_name).toBe("MSE Trace");
    expect(body.id).toBe(ROOT_APP_ID);
    expect(body.icons).toEqual(APP_ICONS);
    expect(JSON.stringify(body)).not.toContain("brand-icon");
  });

  it("the driver manifest (recycler side) is left as it was", () => {
    const driver = src("app/driver-manifest.webmanifest/route.ts");
    expect(driver).toContain("iconPath(192, { company, revision: branding.icon_url })");
    expect(driver).toContain("`${branding.name} Driver`");
  });

  it("the pages an icon is added from: apple-touch-icon and iPhone title are MSE Trace", async () => {
    const activate = await import("@/app/(auth)/trace/field-activate/page");
    const ready = await import("@/app/(auth)/trace/field-ready/page");
    for (const metadata of [
      await activate.generateMetadata({ searchParams: Promise.resolve({ token: "i".repeat(40) }) }),
      await ready.generateMetadata({ searchParams: Promise.resolve({ bootstrap: TOKEN }) }),
    ]) {
      expect(metadata.appleWebApp).toMatchObject({ capable: true, title: "MSE Trace" });
      const icons = metadata.icons as { apple: { url: string }[]; icon: { url: string }[] };
      expect(icons.apple[0].url).toBe(APPLE_TOUCH_ICON);
      expect(icons.icon[0].url).toBe("/mse-icon-192.png");
      expect(JSON.stringify(metadata.icons)).not.toContain("brand-icon");
    }
    const layout = src("app/layout.tsx");
    expect(layout).toMatch(/rel="apple-touch-icon"\s+href="\/mse-icon-180\.png"/);
    expect(layout).toMatch(/appleWebApp: \{\s*capable: true,\s*statusBarStyle: "default",\s*title: "MSE Trace",/);
  });

  it("the 180 px icon file exists and is public (the phone fetches it with no session)", async () => {
    expect(readdirSync(path.join(process.cwd(), "public"))).toEqual(
      expect.arrayContaining(["mse-icon-180.png", "mse-icon-maskable-512.png"]),
    );
    const { NextRequest } = await import("next/server");
    const { proxy } = await import("@/proxy");
    for (const file of ["/mse-icon-180.png", "/mse-icon-maskable-512.png", "/mse-icon-192.png"]) {
      expect(proxy(new NextRequest(`https://trace.example${file}`)).headers.get("location")).toBeNull();
    }
  });

  it("nothing rewrites the favicon or the apple-touch-icon to the company's (bootstrap script)", () => {
    for (const [pathname, key] of [
      ["/field-staff", FIELD_BRANDING_KEY],
      ["/trace/field-ready", FIELD_BRANDING_KEY],
      ["/dashboard", STANDARD_BRANDING_KEY],
    ] as const) {
      const links = {
        icon: { href: "https://app.example/mse-icon-192.png" },
        "apple-touch-icon": { href: "https://app.example/mse-icon-180.png" },
      };
      const document = {
        title: "",
        head: {
          querySelector: (selector: string) =>
            selector.includes('"icon"') ? links.icon : selector.includes("apple-touch-icon") ? links["apple-touch-icon"] : null,
        },
      };
      const storage = new Map<string, string>([[key, JSON.stringify({ name: "MSE Constructor", icon_url: "https://cdn/logo.png", revision: "r1", company_id: "c-1" })]]);
      vi.stubGlobal("document", document);
      vi.stubGlobal("location", { pathname, origin: "https://app.example" });
      vi.stubGlobal("localStorage", { getItem: (name: string) => storage.get(name) ?? null });
      // The script exactly as the layout puts it in <head>.
      new Function(BRANDING_BOOTSTRAP_SCRIPT)();
      expect(document.title).toBe("MSE Constructor");
      expect(links.icon.href).toBe("https://app.example/mse-icon-192.png");
      expect(links["apple-touch-icon"].href).toBe("https://app.example/mse-icon-180.png");
      vi.unstubAllGlobals();
    }
  });

  it("BrandingSync only rewrites icons and the manifest for the driver pages", () => {
    const sync = src("components/providers/branding-sync.tsx");
    expect(sync).toMatch(/if \(driverLinks\) \{\s*replaceLink\("icon"/);
    expect(sync).not.toContain("/manifest.webmanifest${company");
    expect(sync.match(/replaceLink\("apple-touch-icon"/g)).toHaveLength(1);
  });

  it("the company logo stays inside the app", () => {
    expect(src("components/field-staff/field-staff-shell.tsx")).toContain("<BrandIcon");
  });
});

// --- D4: the one sign-in screen ---------------------------------------------
describe("D4: one sign-in screen in the icon (事项 20, 图 29)", () => {
  it("asks for the phone number and the PIN, in one plain screen", { timeout: SLOW }, async () => {
    const { FieldAccess } = await import("@/components/field-staff/field-access");
    const html = render(<FieldAccess />);
    expect(html).toContain('data-testid="field-sign-in"');
    expect(html).toContain('id="field-phone"');
    expect(html).toContain("+60");
    expect(html).toContain('id="field-pin"');
    expect(text(html)).toContain("请输入你的手机号码和 6 位 PIN 登录。");
    expect(text(html)).toContain("登录");
    expect(text(html)).not.toMatch(/删掉|删除它|再加到主屏幕|新链接重新/);
  });

  it.each(["zh", "zh-TW", "en", "ms"] as const)("%s: the same screen, no forbidden words", { timeout: SLOW }, async (locale) => {
    const { FieldAccess } = await import("@/components/field-staff/field-access");
    const html = render(<FieldAccess />, locale);
    expect(html).toContain('id="field-phone"');
    expect(html).toContain('id="field-pin"');
    expect(text(html)).not.toMatch(/删掉|刪掉|Delete this icon|Padam ikon/);
  });

  it("停用 is a wait: the office's words and 再试一次, nothing to type", { timeout: SLOW }, async () => {
    search.value = new URLSearchParams({ why: "field_account_stopped" });
    const { FieldAccess } = await import("@/components/field-staff/field-access");
    const html = render(<FieldAccess />);
    expect(html).toContain('data-testid="field-sign-in-stopped"');
    expect(text(html)).toContain("这个账号已被办公室停用，请联系办公室。");
    expect(text(html)).toContain("再试一次");
    expect(html).not.toContain('id="field-pin"');
    expect(html).not.toContain('id="field-phone"');
  });

  it.each([
    "field_account_removed",
    "field_link_replaced",
    "field_office_signed_out",
    "field_pin_expired",
    "field_pwa_bootstrap_invalid",
    "field_place_signed_out",
    "field_removed_from_project",
  ])("%s: phone number and PIN, never a dead end", { timeout: SLOW }, async (code) => {
    search.value = new URLSearchParams({ why: code });
    expect(signInWaitsForOffice(code)).toBe(false);
    const { FieldAccess } = await import("@/components/field-staff/field-access");
    const html = render(<FieldAccess />);
    expect(html).toContain(`data-refusal="${code}"`);
    expect(html).toContain('id="field-phone"');
    expect(html).toContain('id="field-pin"');
    for (const messages of Object.values(CATALOGUES)) {
      const words = (messages.errors.api as Record<string, string>)[code];
      expect(words).toBeTruthy();
      expect(words).not.toMatch(/删掉|刪掉|再加到|新链接重新|新連結重新|Delete this icon|Padam ikon|Home Screen again/i);
    }
    // Each says to type the phone number (or wait for the office's PIN).
    expect((zh.errors.api as Record<string, string>)[code]).toMatch(/手机号码/);
  });

  it("the activation link stays PIN only - the link knows the person", () => {
    const access = src("components/field-staff/field-access.tsx");
    expect(access).toMatch(/\{!token && \(\s*<FieldWrapper label=\{t\("phone"\)\} required>/);
    expect(access).toContain("await activateFieldDevice({");
  });

  it("tries the stored hand-off once, silently, before the boxes - and sends context", () => {
    const access = src("components/field-staff/field-access.tsx");
    expect(access).toContain("if (token || why) return;");
    expect(access).toContain('context: isStandaloneApp() ? "standalone" : "browser",');
    expect(access).toContain("phone: `+60${phone}`");
    expect(access).toContain("context: signInContext,");
    // JB342 I.2: inside the icon every sign-in says standalone.
    const bootstrap = src("components/field-staff/field-pwa-bootstrap.tsx");
    expect(bootstrap).toContain('context: "standalone",');
  });

  it("the icon's start page sends a refusal there once, with the reason; no network stays to retry", () => {
    const bootstrap = src("components/field-staff/field-pwa-bootstrap.tsx");
    expect(bootstrap).toContain("if (stored && stored !== token) {\n          replacePage(fieldSignInPath({ next }));");
    expect(bootstrap).toContain("replacePage(fieldSignInPath({ why: (cause as ApiError).code, next }));");
    expect(bootstrap).toContain("setOffline(true)");
    expect(fieldSignInPath({ why: "field_account_removed", next: "/field-staff" })).toBe(
      "/trace/field-login?why=field_account_removed&next=%2Ffield-staff",
    );
    expect(signInReasonCode("javascript:" + "void(0)")).toBeNull();
  });

  it("the phone box takes a Malaysian number as the office types it", () => {
    expect(mobileSubscriberDigits("+60 19-966 6558")).toBe("199666558");
    expect(mobileSubscriberDigits("019-9666558")).toBe("199666558");
    expect(mobileSubscriberDigits("199666558")).toBe("199666558");
  });

  it("the fresh hand-off from the PIN is stored", () => {
    const access = src("components/field-staff/field-access.tsx");
    expect(access).toContain("const bootstrapToken = result.pwa_bootstrap?.token ?? result.pwa_bootstrap_token;");
    expect(access).toContain("if (bootstrapToken) setFieldBootstrapToken(bootstrapToken);");
  });
});

describe("the forbidden words are gone (D4)", () => {
  const FORBIDDEN = /删掉这个图标|再加到主屏幕|用新链接重新登录|刪掉這個圖示|再加到主畫面|用新連結重新登入/;

  it.each(Object.entries(CATALOGUES))("%s message file", (_, messages) => {
    expect(JSON.stringify(messages)).not.toMatch(FORBIDDEN);
    // Nor the old steps that said the same in other words.
    expect(messages.fieldAccess).not.toHaveProperty("unboundAppStep1");
    expect(messages.fieldAccess).not.toHaveProperty("desktopExpired");
    expect(JSON.stringify(messages.pushTest)).not.toMatch(/删掉|刪掉|delete the MSE Trace icon|padam ikon/i);
  });

  it("no screen's source carries them", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return walk(full);
        return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
      });
    const hits = walk(path.join(process.cwd(), "src")).filter((file) => FORBIDDEN.test(readFileSync(file, "utf8")));
    expect(hits).toEqual([]);
  });
});

// --- B2: waiting screen -----------------------------------------------------
describe("B2: no project - the phone waits, signed in", () => {
  it("waits only when the server says field_projects is empty", async () => {
    const { fieldWaitsForProject } = await import("@/components/field-staff/field-no-project");
    expect(fieldWaitsForProject({ is_field_staff: true, field_projects: [] })).toBe(true);
    expect(fieldWaitsForProject({ is_field_staff: true, field_projects: [{ id: "p", code: "PRJ-1", name: "A" }] })).toBe(false);
    // A server before JB342, and office accounts, never wait.
    expect(fieldWaitsForProject({ is_field_staff: true })).toBe(false);
    expect(fieldWaitsForProject({ is_field_staff: false, field_projects: null })).toBe(false);
    expect(fieldWaitsForProject(null)).toBe(false);
  });

  it("says it plainly and carries on by itself", async () => {
    const { FieldNoProject } = await import("@/components/field-staff/field-no-project");
    const html = render(<FieldNoProject />);
    expect(text(html)).toContain("你现在没有被安排到任何项目。办公室把你加到新项目后，这里会自动继续，不用重新登录。");
    const shell = src("components/field-staff/field-staff-shell.tsx");
    expect(shell).toContain("const waiting = fieldWaitsForProject(user);");
    expect(shell).toContain("{waiting ? <FieldNoProject /> : children}");
    // Nothing to locate on no project: the location gate's sheet must not
    // cover the waiting screen (walk 12-03). The project-bound prompts (rain,
    // records, clock-in) live in the pages, which the waiting screen replaces.
    expect(shell).toContain("{!waiting && <FieldLocationTracker />}");
    expect(shell.match(/<FieldLocationTracker \/>/g)).toHaveLength(1);
    for (const messages of Object.values(CATALOGUES)) {
      expect(messages.jb342.waiting.body).toBeTruthy();
    }
  });
});

// --- D6: the notifications card ---------------------------------------------
describe("D6: notifications are never silently off", () => {
  const app: FieldAlertsInput = {
    environment: "ios-safari",
    standalone: true,
    samsungBrowser: false,
    pushSupported: true,
    pushConfigured: true,
    permission: "default",
    subscribed: false,
  };
  const today = localDay(new Date(2026, 11, 3));

  it("not allowed yet in the app: 打开通知, which cannot be put away", () => {
    expect(fieldAlertsAdvice(app)).toEqual(["turn-on"]);
    expect(fieldAlertsPutAway("turn-on", "1", today)).toBe(false);
    expect(fieldAlertsPutAway("turn-on", today, today)).toBe(false);
    const hint = src("components/field-staff/field-alerts-hint.tsx");
    // The 打开通知 card has one big button and no 知道了.
    const card = hint.slice(hint.indexOf('item === "turn-on" ? ('), hint.indexOf(') : item === "denied" ? ('));
    expect(card).toContain('size="lg"');
    expect(card).not.toContain("dismiss");
  });

  it("refused on the phone: a red card, folded for today only, never hidden for good", () => {
    expect(fieldAlertsAdvice({ ...app, permission: "denied" })).toEqual(["denied"]);
    expect(fieldAlertsPutAway("denied", today, today)).toBe(true);
    expect(fieldAlertsPutAway("denied", "2026-12-02", today)).toBe(false);
    // An old 知道了 ("1") no longer hides it.
    expect(fieldAlertsPutAway("denied", "1", today)).toBe(false);
    expect(today).toBe("2026-12-03");
    const hint = src("components/field-staff/field-alerts-hint.tsx");
    expect(hint).toContain('(item) => item === "denied" || !fieldAlertsPutAway(item, storedPutAway(item), today)');
    expect(hint).toContain('data-folded="true"');
    expect(zh.jb342.alerts.deniedIphone).toBe("iPhone：设置 › 通知 › MSE Trace › 允许通知");
    expect(zh.jb342.alerts.deniedAndroid).toBe("Android：长按 MSE Trace 图标 › 应用信息 › 通知 › 打开");
  });

  it("allowed and registered: nothing", () => {
    expect(fieldAlertsAdvice({ ...app, permission: "granted", subscribed: true })).toEqual([]);
  });

  it("the test notification stays (JB156)", () => {
    expect(src("components/field-staff/field-alerts-hint.tsx")).toContain("<PushTestButton");
  });
});

// --- E: install prompts -----------------------------------------------------
describe("E / I.3: no install prompt inside the app; a Safari page says it cannot ring", () => {
  it("inside the installed app: nothing, whatever the account", () => {
    for (const hasHomeScreenApp of [true, false]) {
      expect(iphonePageBanner({ environment: "ios-safari", standalone: true, hasHomeScreenApp })).toBeNull();
      expect(showInstallBanner({ environment: "ios-safari", standalone: true, hasHomeScreenApp })).toBe(false);
    }
    expect(
      fieldAlertsAdvice({
        environment: "android",
        standalone: true,
        samsungBrowser: true,
        pushSupported: true,
        pushConfigured: true,
        permission: "granted",
        subscribed: true,
      }),
    ).toEqual([]);
  });

  it("a Safari page (normal or private) with the app already on the phone: open the icon, no install button", () => {
    expect(iphonePageBanner({ environment: "ios-safari", standalone: false, hasHomeScreenApp: true })).toBe("open-icon");
    expect(zh.jb342.banner.openIcon).toBe(
      "现在是在 Safari 网页里，网页（包括无痕模式）收不到通知和声音。请关掉网页，从主屏幕的 MSE Trace 图标打开。",
    );
    const banner = src("components/field-staff/field-install-banner.tsx");
    const openIcon = banner.slice(banner.indexOf('if (kind === "open-icon") {'), banner.indexOf("return (\n    <div", banner.indexOf('if (kind === "open-icon") {') + 40));
    expect(openIcon).toContain('words("openIcon")');
    expect(openIcon).not.toContain("<Button");
  });

  it("a Safari page without the app: the install banner, as before", () => {
    expect(iphonePageBanner({ environment: "ios-safari", standalone: false, hasHomeScreenApp: false })).toBe("install");
    expect(iphonePageBanner({ environment: "android", standalone: false, hasHomeScreenApp: false })).toBeNull();
  });

  it("the ready page waits for who is signed in, then leads with 「已经装好」 or the steps (walk 12-03)", () => {
    // The order: the tab's session is known only after hydration, then the
    // server's answer; only then is a version chosen - never the steps first.
    expect(readyPageView({ sessionHere: null, meLoading: false, hasHomeScreenApp: false })).toBe("loading");
    expect(readyPageView({ sessionHere: true, meLoading: true, hasHomeScreenApp: false })).toBe("loading");
    expect(readyPageView({ sessionHere: true, meLoading: false, hasHomeScreenApp: true })).toBe("installed");
    expect(readyPageView({ sessionHere: true, meLoading: false, hasHomeScreenApp: false })).toBe("steps");
    // No field session in this tab: nothing to ask (the page sends it on).
    expect(readyPageView({ sessionHere: false, meLoading: false, hasHomeScreenApp: false })).toBe("steps");
  });

  it("the ready page asks the server itself - the session provider does not on sign-in screens", { timeout: SLOW }, async () => {
    // The provider skips /me on the exchange screens, /trace/field-ready among them.
    expect(src("components/providers/auth-provider.tsx")).toMatch(/"\/trace\/field-ready",\s*"\/field-pwa-bootstrap",\s*\]\.includes\(pathname\)/);
    const ready = src("components/field-staff/field-install-ready.tsx");
    expect(ready).toContain("queryFn: getMe,");
    expect(ready).toContain("enabled: sessionHere === true,");
    expect(ready).toContain("me.data?.has_home_screen_app === true");
    expect(ready).toContain('if (view === "loading") {');
    expect(ready).toContain('if (view === "installed" && !anotherPhone) {');
    expect(ready).toContain('{words("installed")}');
    expect(ready).toContain('{words("anotherPhone")}');
    // First paint (server and hydration) is the wait, not the install steps,
    // even with an account the provider says has the app.
    auth.value = { ...auth.value, user: { has_home_screen_app: true } };
    const { FieldInstallReady } = await import("@/components/field-staff/field-install-ready");
    const html = render(<FieldInstallReady token={TOKEN} />);
    expect(html).not.toContain("ios-install-steps");
    expect(text(html)).not.toContain("手机已准备好");
    expect(html).toContain("animate-spin");
  });

  it("I.4: the 通知 panel says how this page was opened", async () => {
    const { openedFrom } = await import("@/components/field-staff/opened-from-line");
    expect(openedFrom({ standalone: true, environment: "ios-safari" })).toBe("icon");
    expect(openedFrom({ standalone: false, environment: "ios-safari" })).toBe("iphone-page");
    expect(openedFrom({ standalone: false, environment: "android" })).toBe("page");
    expect(zh.jb342.openedFrom.icon).toBe("现在打开方式：主屏幕图标 ✓");
    expect(zh.jb342.openedFrom["iphone-page"]).toBe("现在打开方式：网页（收不到通知）");
    expect(src("components/notifications/notification-button.tsx")).toContain(
      "{user?.is_field_staff && <OpenedFromLine",
    );
  });
});

// --- F: the number refusal --------------------------------------------------
describe("F: a held number says who and where, in the reader's language (事项 22, 图 28)", () => {
  const REFUSAL = {
    success: false,
    message: "This mobile number already belongs to an active identity: asa. One number can have only one active identity - stop the old one first, then create the new one.",
    code: "phone_identity_in_use",
    values: { name: "asa", kind: "driver_link", project: "PRJ-0003 · PUTRA_MAS", link_id: "link-1", may_stop: true },
    errors: { phone: [{ code: "phone_identity_in_use", message: "This mobile number already belongs to an active identity: asa." }] },
  };

  async function refused(body: unknown) {
    const { api } = await import("@/services/api-client");
    globalThis.fetch = vi.fn(
      async () => new Response(JSON.stringify(body), { status: 409, headers: { "Content-Type": "application/json" } }),
    ) as unknown as typeof fetch;
    return api
      .post("/api/field-access/create_invitation/", {}, { silent: true })
      .then(() => {
        throw new Error("expected a refusal");
      })
      .catch((error: unknown) => error as ApiError);
  }

  it("the phone box gets the translated sentence, not the server's English", { timeout: SLOW }, async () => {
    publishTranslator("zh", zh as unknown as Record<string, unknown>);
    const error = await refused(REFUSAL);
    const expected =
      "这个号码现在用在司机打卡链接「asa」上（PRJ-0003 · PUTRA_MAS）。一个号码同时只能用在一个地方，先停用那个链接再加。";
    expect(error.message).toBe(expected);
    expect(error.fieldError("phone")).toBe(expected);
    expect(error.values).toMatchObject({ link_id: "link-1", may_stop: true });
  });

  it("a plain-string field entry (an older server) is translated too; no project, no brackets", { timeout: SLOW }, async () => {
    publishTranslator("zh", zh as unknown as Record<string, unknown>);
    const error = await refused({
      ...REFUSAL,
      values: { name: "asa", kind: "field", project: "", link_id: null, may_stop: false },
      errors: { phone: ["This mobile number already belongs to an active identity: asa."] },
    });
    expect(error.fieldError("phone")).toBe(
      "这个号码现在是现场人员「asa」的账号。一个号码同时只能用在一个地方，请先把他移出项目或删除，再加。",
    );
  });

  it.each(["en", "ms", "zh-TW"] as const)("%s reads in its own language", { timeout: SLOW }, async (locale) => {
    publishTranslator(locale, CATALOGUES[locale] as unknown as Record<string, unknown>);
    const error = await refused(REFUSAL);
    expect(error.fieldError("phone")).toContain("asa");
    expect(error.fieldError("phone")).toContain("PRJ-0003 · PUTRA_MAS");
    expect(error.fieldError("phone")).not.toContain("active identity: asa.");
  });

  it("who holds it, and whether the reader may stop the link", async () => {
    const { numberHolder } = await import("@/components/field-staff/number-held-note");
    const error = new ApiError("x", 409, {}, "phone_identity_in_use", REFUSAL.values as never);
    expect(numberHolder(error)).toEqual({
      name: "asa",
      kind: "driver_link",
      project: "PRJ-0003 · PUTRA_MAS",
      linkId: "link-1",
      mayStop: true,
    });
    expect(numberHolder(new ApiError("x", 409, {}, "phone_identity_in_use", { name: "asa", kind: "field", may_stop: false } as never))?.mayStop).toBe(false);
    expect(numberHolder(new ApiError("x", 409, {}, "phone_in_use"))).toBeNull();
  });

  it("the stop button says 「停用这个司机打卡链接」, asks, stops, then saves again", async () => {
    const { StopDriverLinkButton } = await import("@/components/field-staff/number-held-note");
    const html = render(
      <StopDriverLinkButton
        holder={{ name: "asa", kind: "driver_link", project: "", linkId: "link-1", mayStop: true }}
        onStopped={() => undefined}
      />,
    );
    expect(text(html)).toContain("停用这个司机打卡链接");
    const none = render(
      <StopDriverLinkButton
        holder={{ name: "asa", kind: "field", project: "", linkId: null, mayStop: false }}
        onStopped={() => undefined}
      />,
    );
    expect(none).toBe("");
    const note = src("components/field-staff/number-held-note.tsx");
    expect(note).toContain('mutationFn: () => stopDriverLink(holder.linkId ?? "")');
    expect(note).toContain("onStopped();");
  });

  it("both modes of the dialog show it under the phone box, with the button", () => {
    const dialog = src("components/field-staff/field-access-management.tsx");
    expect(dialog.match(/error=\{phoneError\}/g)).toHaveLength(2);
    expect(dialog.match(/<StopDriverLinkButton holder=\{holder\} onStopped=\{\(\) => create\.mutate\(\)\} \/>/g)).toHaveLength(2);
  });

  it("every other place that can meet it: 添加人员 and the driver links", () => {
    expect(src("components/projects/view-project.tsx")).toContain(
      "<StopDriverLinkButton holder={holder} onStopped={() => assignment.mutate(selected)} />",
    );
    const links = src("components/equipment-hours/driver-clock-links.tsx");
    expect(links).toContain("<StopDriverLinkButton holder={holder} onStopped={() => make.mutate()} />");
    expect(links).toContain("holder={reissueHolder}");
  });
});

// --- B5 + G: the office -----------------------------------------------------
describe("B5 / G: the office sees that the phone carries on, and who will hear", () => {
  it("after 换项目 / 重新生成登录链接 the dialog says the phone follows by itself", () => {
    expect(zh.jb342.office.autoMoves).toBe(
      "他手机上的 MSE Trace 会自动换到新项目，不用重新发链接、不用重新安装。新链接只在换新手机时才需要。",
    );
    const dialog = src("components/field-staff/field-access-management.tsx");
    expect(dialog).toContain("result?.phone_signed_in ??");
    expect(dialog).toContain('{moved ? follows("autoMoves") : follows("keepsWorking")}');
    // The link and PIN stay below, as the secondary part.
    expect(dialog).toContain("value={result.activation_url}");
    expect(zh.fieldAccessAdmin.existingHelp).not.toMatch(/解绑|注销所有旧登录/);
  });

  it("移出项目 no longer says the phone is signed out", () => {
    expect(zh.projects.team.removePhoneDescription).toContain("不会被登出");
  });

  it("each person shows 手机通知: 已开 / 未开 / 没送到", () => {
    expect([zh.jb342.push.on, zh.jb342.push.off, zh.jb342.push.failing]).toEqual(["已开", "未开", "没送到"]);
    const list = src("components/field-staff/field-staff-management.tsx");
    expect(list).toContain('data-push-state={person.push.state}');
    expect(list).toContain("pushWords(person.push.state)");
  });

  it("every new word is in all four languages", () => {
    const shape = (value: unknown): unknown =>
      value && typeof value === "object"
        ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]))
        : typeof value;
    for (const messages of [zhTW, en, ms]) {
      expect(shape(messages.jb342)).toEqual(shape(zh.jb342));
      expect(shape(messages.jb344)).toEqual(shape(zh.jb344));
    }
    expect(JSON.stringify(zh.jb342) + JSON.stringify(zh.jb344)).not.toContain("您");
  });
});

// --- J6: the phone's number is the icon's number ---------------------------
describe("J6: the red dot, the 首页 number and the icon badge are one number (连续五至六条却只显示 1)", () => {
  const summary = {
    total: 1,
    action: 1,
    today: 1,
    earlier: 0,
    by_kind: {},
    conversations: 1,
    conversations_today: 1,
    notices: 0,
    notices_today: 0,
  };

  it("a phone account counts each unread chat message, as the push badge does", async () => {
    const { fieldBellCount } = await import("@/lib/conversation-notices");
    // Six chat messages in one conversation plus one task: the server says 7.
    expect(fieldBellCount({ ...summary, phone_total: 7 })).toEqual({ total: 7, today: 2, earlier: 5 });
    // Opened: the server's number drops, and so does the dot.
    expect(fieldBellCount({ ...summary, conversations: 0, conversations_today: 0, phone_total: 1 })?.total).toBe(1);
    expect(fieldBellCount({ ...summary, phone_total: 0 })).toEqual({ total: 0, today: 0, earlier: 0 });
    // An older server (no phone_total) and office accounts (null): as before.
    expect(fieldBellCount(summary)?.total).toBe(2);
    expect(fieldBellCount({ ...summary, phone_total: null })?.total).toBe(2);
  });

  it("the bell, the icon badge and 首页 all read that number", () => {
    const bell = src("components/notifications/notification-button.tsx");
    expect(bell).toContain("const counted = user?.is_field_staff ? fieldBellCount(countQuery.data) : countQuery.data;");
    expect(bell).toContain("if (countQuery.isSuccess) setAppBadgeCount(count);");
    expect(src("components/field-staff/field-staff-workspace.tsx")).toContain(
      "const homeCount = fieldBellCount(bellCount.data)?.total ?? 0;",
    );
    expect(src("lib/conversation-notices.ts")).toContain('if (typeof summary.phone_total === "number") {');
  });
});

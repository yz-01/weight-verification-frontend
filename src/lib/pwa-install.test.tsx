/**
 * JB342 J1–J4 (客户 12-03 事项 20, fourth message): on his iPhone 「加入主画面」
 * never went away, three identical icons each opened inside Safari with the
 * company logo, nothing rang, and going to the background and back reloaded
 * the page; only after dozens of tries did one open as the real app.
 *
 * - J1: the classic apple-mobile-web-app-capable meta is in every page's head.
 * - J2: every field page's manifest link is right in the SERVER's head (from
 *   its own address, else the tab's cookie); nothing swaps or reloads it; the
 *   manifest route answers without asking the backend.
 * - J3: every start_url stays inside scope "/", same origin.
 * - J4: the service worker never keeps the sign-in pages or the manifests,
 *   updates with skipWaiting + clients.claim and never reloads a page; the
 *   release check no longer reloads the phone app when it comes back.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FIELD_BOOTSTRAP_COOKIE, fieldManifestStartUrl } from "@/lib/field-install";

const TOKEN = "jsC_VZY1C-xi_XN8xJQ4xiFkICa2tF3xRfZqTuRqMMqC4tUG1trVwQ";
const OTHER = "b".repeat(40);
const src = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

const cookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
  }),
}));
vi.mock("@/components/field-staff/field-staff-shell", () => ({
  FieldStaffShell: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/components/field-staff/field-access", () => ({ FieldAccess: () => null }));
vi.mock("@/components/field-staff/field-staff-workspace", () => ({ FieldStaffWorkspace: () => null }));
vi.mock("@/components/incident-reporting/incident-reporting", () => ({ IncidentReporting: () => null }));
vi.mock("@/components/field-staff/field-install-ready", () => ({ FieldInstallReady: () => null }));
vi.mock("@/components/field-staff/field-pwa-bootstrap", () => ({ FieldPwaBootstrap: () => null }));
vi.mock("@/lib/branding-server", () => ({
  getPublicBranding: async () => ({ name: "MSE Constructor", short_name: "MSEConstructor", company_id: "c-1", icon_url: "x" }),
}));

const SLOW = 60_000;
beforeEach(() => cookieJar.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("J1: the classic capable meta, on every page", () => {
  it("is a literal tag in the root layout's head, next to the MSE apple-touch-icon", () => {
    const layout = src("src/app/layout.tsx");
    const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
    expect(head).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(head).toMatch(/rel="apple-touch-icon"\s+href="\/mse-icon-180\.png"/);
    // Next's own tag and title stay too.
    expect(layout).toMatch(/appleWebApp: \{\s*capable: true,/);
  });
});

describe("J2: the field manifest link comes from the server, on every field page", () => {
  const field = (token: string) => `/field-manifest.webmanifest?bootstrap=${token}`;

  it("ready page: the address's hand-off; with none, the tab's - never the root manifest", { timeout: SLOW }, async () => {
    const { generateMetadata } = await import("@/app/(auth)/trace/field-ready/page");
    expect((await generateMetadata({ searchParams: Promise.resolve({ bootstrap: TOKEN }) })).manifest).toBe(field(TOKEN));
    cookieJar.set(FIELD_BOOTSTRAP_COOKIE, OTHER);
    expect((await generateMetadata({ searchParams: Promise.resolve({}) })).manifest).toBe(field(OTHER));
    cookieJar.clear();
    expect((await generateMetadata({ searchParams: Promise.resolve({}) })).manifest).toBe("/field-manifest.webmanifest");
  });

  it("activation link: the invitation", { timeout: SLOW }, async () => {
    const { generateMetadata } = await import("@/app/(auth)/trace/field-activate/page");
    const invitation = "i".repeat(40);
    expect((await generateMetadata({ searchParams: Promise.resolve({ token: invitation }) })).manifest).toBe(
      `/field-manifest.webmanifest?invitation=${invitation}`,
    );
  });

  it("sign-in screen: the address's hand-off first, then the cookie", { timeout: SLOW }, async () => {
    const { generateMetadata } = await import("@/app/(auth)/trace/field-login/page");
    cookieJar.set(FIELD_BOOTSTRAP_COOKIE, OTHER);
    expect((await generateMetadata({ searchParams: Promise.resolve({ bootstrap: TOKEN }) })).manifest).toBe(field(TOKEN));
    expect((await generateMetadata({ searchParams: Promise.resolve({}) })).manifest).toBe(field(OTHER));
    expect((await generateMetadata({ searchParams: Promise.resolve({ bootstrap: "x<y" }) })).manifest).toBe(field(OTHER));
  });

  it("the icon's start page: its own token", { timeout: SLOW }, async () => {
    const { generateMetadata } = await import("@/app/(auth)/field-pwa-bootstrap/page");
    expect((await generateMetadata({ searchParams: Promise.resolve({ token: TOKEN }) })).manifest).toBe(field(TOKEN));
  });

  it("the workspace and its pages: the address's hand-off, else the cookie", { timeout: SLOW }, async () => {
    const workspace = await import("@/app/(field-staff)/field-staff/page");
    const incidents = await import("@/app/(field-staff)/field-staff/incidents/page");
    const layout = await import("@/app/(field-staff)/layout");
    for (const page of [workspace, incidents]) {
      expect((await page.generateMetadata({ searchParams: Promise.resolve({ bootstrap: TOKEN }) })).manifest).toBe(field(TOKEN));
    }
    cookieJar.set(FIELD_BOOTSTRAP_COOKIE, OTHER);
    expect((await workspace.generateMetadata({ searchParams: Promise.resolve({}) })).manifest).toBe(field(OTHER));
    expect((await layout.generateMetadata()).manifest).toBe(field(OTHER));
  });

  it("nothing swaps the link or reloads the page in the browser", () => {
    const patcher = src("src/components/field-staff/field-manifest-token.tsx");
    expect(patcher).not.toContain("location.reload");
    expect(patcher).not.toContain("link.href");
    expect(patcher).not.toContain('rel="manifest"');
    expect(src("src/lib/field-install.ts")).not.toContain("export function manifestReloadNeeded");
    expect(src("src/components/providers/branding-sync.tsx")).not.toContain("/manifest.webmanifest${company");
  });

  it("the field manifest route asks nothing of the backend and answers at once", { timeout: SLOW }, async () => {
    const route = src("src/app/field-manifest.webmanifest/route.ts");
    expect(route).not.toContain("getPublicBranding");
    expect(route).not.toContain("branding-server");
    const fetchSpy = vi.fn(async () => {
      throw new Error("the manifest must not fetch");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const { NextRequest } = await import("next/server");
    const { GET } = await import("@/app/field-manifest.webmanifest/route");
    const body = (await (await GET(new NextRequest(`https://app.example/field-manifest.webmanifest?bootstrap=${TOKEN}`))).json()) as Record<string, unknown>;
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(body.name).toBe("MSE Trace");
    expect(body.start_url).toBe(`/field-pwa-bootstrap?token=${TOKEN}&next=%2Ffield-staff`);
    expect(src("src/app/manifest.webmanifest/route.ts")).not.toContain("getPublicBranding");
  });
});

describe("J3: start_url and scope never leave the app", () => {
  it.each([
    ["a hand-off", new URLSearchParams({ bootstrap: TOKEN }), undefined],
    ["an invitation", new URLSearchParams({ invitation: "i".repeat(40) }), undefined],
    ["the cookie", new URLSearchParams(), TOKEN],
    ["nothing", new URLSearchParams(), undefined],
  ])("start_url from %s is same-origin and inside scope /", (_, search, cookie) => {
    const start = fieldManifestStartUrl(search, cookie);
    expect(start.startsWith("/")).toBe(true);
    expect(start.startsWith("//")).toBe(false);
    expect(new URL(start, "https://app.example").origin).toBe("https://app.example");
  });

  it("every hop of a first open is a relative, same-tab address", () => {
    for (const file of [
      "src/components/field-staff/field-pwa-bootstrap.tsx",
      "src/components/field-staff/field-access.tsx",
      "src/components/field-staff/field-install-ready.tsx",
    ]) {
      const text = src(file);
      expect(text).not.toMatch(/window\.open\(/);
      expect(text).not.toMatch(/location\.(href|assign|replace)\s*[=(]\s*["'`]https?:/);
    }
    // `next` is only ever a same-origin path.
    expect(src("src/lib/portal.ts")).toContain('!path.startsWith("/") || path.startsWith("//")');
  });
});

describe("J4: the service worker and the background reload", () => {
  const sw = src("public/sw.js");

  it("never keeps the sign-in pages or the manifests", () => {
    for (const page of ["/trace/field-login", "/trace/field-activate", "/trace/field-ready", "/field-pwa-bootstrap"]) {
      expect(sw).toContain(`"${page}"`);
    }
    expect(sw).toContain("if (NEVER_CACHED_PAGES.includes(pathname)) return false;");
    expect(sw).toMatch(/url\.pathname === "\/field-manifest\.webmanifest"[\s\S]*?fetch\(request, \{ cache: "no-store" \}\)/);
  });

  it("navigations go to the network first; a kept page is only for no network", () => {
    expect(sw).toMatch(/if \(request\.mode === "navigate"\) \{[\s\S]*?fetch\(request, \{ cache: "no-store" \}\)[\s\S]*?\.catch\(/);
  });

  it("updates with skipWaiting + clients.claim, and never reloads a page itself", () => {
    expect(sw).toContain("self.skipWaiting()");
    expect(sw).toContain("self.clients.claim()");
    expect(sw).not.toContain("location.reload");
    const registration = src("src/components/providers/service-worker-registration.tsx");
    expect(registration).not.toContain("controllerchange");
    expect(registration).not.toContain("location.reload");
  });

  it("the location wake-up restarts the GPS only, never the page", () => {
    expect(src("src/lib/location-wake.ts")).not.toContain("reload");
  });

  it("coming back to the phone app no longer reloads it for a new release", async () => {
    const { deferReleaseReload } = await import("@/components/providers/navigation-recovery");
    expect(deferReleaseReload({ standalone: true, fieldPage: false })).toBe(true);
    expect(deferReleaseReload({ standalone: false, fieldPage: true })).toBe(true);
    expect(deferReleaseReload({ standalone: false, fieldPage: false })).toBe(false);
    const recovery = src("src/components/providers/navigation-recovery.tsx");
    expect(recovery).toContain("releaseWaiting.current = true;");
    // The new release loads on the worker's next page change instead.
    expect(recovery).toContain("if (releaseWaiting.current && !isPageLeaving()) window.location.reload();");
  });
});

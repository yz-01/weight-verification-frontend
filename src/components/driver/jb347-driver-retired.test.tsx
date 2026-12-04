/**
 * JB347 (Lucas 12-04 「不能有空壳功能和不能用的功能」, via the coordinator):
 * drivers no longer sign in (the server refuses them, DRIVER_LOGIN_RETIRED),
 * so the old driver app at /driver, /driver/jobs, /driver/[id],
 * /driver/notifications, /driver/profile and /driver/settings could not be
 * used by anybody. Every one of those addresses now shows one plain page:
 * 「司机不用登录，请用办公室发给你的任务链接打开。」. The trip link
 * (/driver-task/<token>) and its components are untouched.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/driver",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => false }),
}));

const { DriverRetired } = await import("@/components/driver/driver-retired");

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

function pages(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...pages(full));
    else if (name === "page.tsx") out.push(full);
  }
  return out;
}

describe("the old driver app's pages", () => {
  const driverPages = pages(path.join(ROOT, "src/app/(driver)/driver"));

  it("are all six still there, so an old bookmark lands on words, not a 404", () => {
    expect(driverPages).toHaveLength(6);
  });

  it("each show only the retired page", () => {
    for (const file of driverPages) {
      const code = readFileSync(file, "utf8");
      expect(code, file).toContain("<DriverRetired />");
      expect(code, file).not.toMatch(/Driver(Dashboard|Tasks|Task|Profile|Settings|Notifications)\b/);
    }
  });

  it("sit in a layout with no driver shell or sign-in check", () => {
    const layout = read("src/app/(driver)/layout.tsx");
    expect(layout).not.toContain("DriverShell");
    expect(layout).not.toContain("driver-manifest");
  });

  it("say the sentence, in all four languages", () => {
    expect(zh.jb347.driverRetired.body).toBe("司机不用登录，请用办公室发给你的任务链接打开。");
    for (const messages of [zhTW, en, ms]) {
      expect(messages.jb347.driverRetired.body.length).toBeGreaterThan(10);
      expect(messages.jb347.driverRetired.title.length).toBeGreaterThan(3);
    }
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <DriverRetired />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("司机不用登录，请用办公室发给你的任务链接打开。");
  });

  it("left the trip link and what it uses in place, and removed what nothing used", () => {
    expect(read("src/app/driver-task/[token]/page.tsx")).toContain("driver-task-link");
    expect(existsSync(path.join(ROOT, "src/components/driver/driver-task.tsx"))).toBe(true);
    expect(read("src/components/driver/driver-shell.tsx")).toContain("export function DriverLoading");
    for (const gone of ["driver-dashboard", "driver-tasks", "driver-profile", "driver-settings", "driver-notifications", "driver-install-prompt", "driver-live-tracker"]) {
      expect(existsSync(path.join(ROOT, `src/components/driver/${gone}.tsx`)), gone).toBe(false);
    }
  });
});

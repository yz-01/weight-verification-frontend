/**
 * JB362 (客户 12-07 事项 15: 「图23这个是昨天的还没有切换到另外一个项目之前」, with
 * 事项 14 and 图22): before the switch the phone was the full-screen app,
 * after it a browser page with its bars. An iPhone opens every WhatsApp link
 * in Safari, never in the Home Screen icon - and the icon he already has
 * carries on by itself after a move (JB342) or a deleted account's new one on
 * the same number (JB344). So every way a link lands in a phone's browser
 * says, in big words, 「请从主屏幕的 MSE Trace 图标打开」 and how; a new person
 * is told that an icon already on the phone signs in with this number + PIN.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";
import { OpenFromIcon, OpenIconSteps } from "@/components/field-staff/open-from-icon";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APPLE_TOUCH_ICON } from "@/lib/app-identity";
import { linkTapLanding, type InstallEnvironment } from "@/lib/field-install";

const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;
const src = (file: string) =>
  readFileSync(path.join(process.cwd(), "src", file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) => html.replace(/<[^>]*>/g, " ");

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

describe("tapping the link again: a phone's browser is sent to the icon it already has", () => {
  const PHONES: InstallEnvironment[] = ["ios-safari", "ios-chrome", "ios-other", "ios-in-app", "android"];

  it("a phone's browser tab, the account's phone has the icon: the open-the-icon page", () => {
    for (const environment of PHONES) {
      expect(linkTapLanding({ standalone: false, environment, hasHomeScreenApp: true })).toBe("open-icon");
    }
  });

  it("everything else goes straight to work, as before (Lucas 10-23: no PIN again)", () => {
    for (const environment of PHONES) {
      // No icon for this account yet: the workspace, whose banner offers 加到主屏幕.
      expect(linkTapLanding({ standalone: false, environment, hasHomeScreenApp: false })).toBe("workspace");
      // Inside the icon itself: nothing to say.
      expect(linkTapLanding({ standalone: true, environment, hasHomeScreenApp: true })).toBe("workspace");
    }
    // A computer.
    for (const environment of ["desktop-chromium", "other"] as InstallEnvironment[]) {
      expect(linkTapLanding({ standalone: false, environment, hasHomeScreenApp: true })).toBe("workspace");
    }
  });

  it("the link page asks the server, then shows the page or opens the workspace - never a PIN", () => {
    const access = src("components/field-staff/field-access.tsx");
    const effect = access.slice(access.indexOf("const [openIconPage, setOpenIconPage]"), access.indexOf("Try the hand-off this storage keeps"));
    expect(effect).toContain("activationLinkSignedIn(");
    expect(effect).toContain("getMe()");
    expect(effect).toContain("me.has_home_screen_app === true");
    expect(effect).toMatch(/if \(landing === "open-icon"\) setOpenIconPage\(true\);\s*else replacePage\(workspace\);/);
    // The server could not say: straight to work, as before.
    expect(effect).toMatch(/\.catch\(\(\) => \{\s*if \(!abandoned\) replacePage\(workspace\);/);
    // No phone browser (the icon, a computer): no server call at all.
    expect(effect).toMatch(/linkTapLanding\(\{ standalone, environment, hasHomeScreenApp: true \}\) === "workspace"\) \{\s*replacePage\(workspace\);/);
    const page = access.slice(access.indexOf("if (openIconPage) {"), access.indexOf('if (view === "opening") {'));
    expect(page).toContain("<OpenFromIcon>");
    expect(page).toContain('{t("useInBrowser")}');
    expect(page).toContain('replacePage(next ?? "/field-staff")');
  });
});

describe("「请从主屏幕的 MSE Trace 图标打开」: big words, the icon's picture, and how", () => {
  it("renders the big title, the icon he is looking for and 【用主屏幕图标打开】", () => {
    const html = render(<OpenFromIcon body={zh.jb342.ready.installed} />);
    expect(html).toContain('data-testid="field-open-icon"');
    expect(html).toMatch(/<h1 class="[^"]*text-2xl[^"]*">请从主屏幕的 MSE Trace 图标打开<\/h1>/);
    expect(html).toContain(`src="${APPLE_TOUCH_ICON}"`);
    expect(text(html)).toContain("你的手机已经装好 MSE Trace。");
    expect(html).toMatch(/data-testid="open-icon-how"[^>]*>.*用主屏幕图标打开/);
    // The three steps open with the button (one tap, not a wall of text first).
    expect(html).not.toContain("open-icon-steps");
  });

  it("the steps: close the page, the Home Screen, tap the icon - signed in, no PIN", () => {
    expect(zh.jb361.openIcon).toEqual({
      title: "请从主屏幕的 MSE Trace 图标打开",
      how: "用主屏幕图标打开",
      step1: "关掉这个网页，回到手机的主屏幕。",
      step2: "找到这个 MSE Trace 图标。",
      step3: "点一下就打开。已经登录好了，不用再输入 PIN。",
    });
    const steps = src("components/field-staff/open-from-icon.tsx");
    expect(steps).toContain('const steps = [words("step1"), words("step2"), words("step3")];');
    expect(steps).toContain('aria-expanded={open}');
    expect(steps).toContain('data-testid="open-icon-steps"');
    // The icon's picture sits next to 「找到这个 MSE Trace 图标」.
    expect(steps).toContain("{index === 1 ? <MseIcon");
  });

  it("the compact steps (in the Safari page's banner) render the same button", () => {
    const html = render(<OpenIconSteps compact />, "en");
    expect(text(html)).toContain("Open with the Home Screen icon");
  });

  it("speaks every language", () => {
    for (const [locale, messages] of Object.entries(CATALOGUES)) {
      const html = render(<OpenFromIcon />, locale as keyof typeof CATALOGUES);
      expect(text(html), locale).toContain(messages.jb361.openIcon.title);
      expect(text(html), locale).toContain(messages.jb361.openIcon.how);
    }
  });
});

describe("the ready page after the PIN (JB342 E2 kept)", () => {
  const ready = src("components/field-staff/field-install-ready.tsx");

  it("「已经装好」: the big words and how, with 这是另一部手机？ and 先用网页版 as the small ways on", () => {
    const installed = ready.slice(ready.indexOf('if (view === "installed" && !anotherPhone) {'), ready.indexOf("return (\n    <main", ready.indexOf('if (view === "installed" && !anotherPhone) {')));
    expect(installed).toContain('<OpenFromIcon body={words("installed")}>');
    expect(installed).toContain('{words("anotherPhone")}');
    expect(installed).toContain('{t("useInBrowser")}');
    expect(installed).toContain("replacePage(workspace)");
    expect(installed).toContain('data-testid="field-ready-installed"');
  });

  it("a new person on a phone: the big words, an icon already there signs in with his number + PIN, else add it once", () => {
    const block = ready.slice(ready.indexOf("{isHandheldEnvironment(environment) && ("), ready.indexOf('<div className="grid w-full max-w-sm gap-3">', ready.indexOf("{isHandheldEnvironment(environment) && (")));
    expect(block).toContain('data-testid="field-ready-new-person"');
    expect(block).toContain('{openIcon("title")}');
    expect(block).toContain('{newPerson("haveIcon")}');
    expect(block).toContain('{newPerson("noIcon")}');
    // ... before the steps and the buttons, after the title.
    expect(ready.indexOf('data-testid="field-ready-new-person"')).toBeGreaterThan(ready.indexOf('{t("readyBody")}'));
    expect(ready.indexOf('data-testid="field-ready-new-person"')).toBeLessThan(ready.indexOf("<IosSafariSteps t={t} />"));
    expect(zh.jb361.newPerson).toEqual({
      haveIcon: "手机上已经有 MSE Trace 图标：打开它，如果叫你登录，就输入你的手机号码和 PIN，不用再加一个。",
      noIcon: "还没有图标：照下面的步骤加一次，以后都从这个图标打开。",
    });
  });
});

describe("the Safari page in the workspace (account with the icon)", () => {
  it("keeps its words and adds the steps - still nothing that installs a second icon", () => {
    const banner = src("components/field-staff/field-install-banner.tsx");
    const openIcon = banner.slice(banner.indexOf('if (kind === "open-icon") {'), banner.indexOf("const open = async () => {"));
    expect(openIcon).toContain('words("openIcon")');
    expect(openIcon).toContain("<OpenIconSteps compact />");
    expect(openIcon).not.toContain("createFieldPwaBootstrap");
    expect(openIcon).not.toContain("installBannerAction");
    expect(openIcon).not.toContain("fieldReadyPath");
  });
});

describe("the words", () => {
  it("are in all four languages under the same keys", () => {
    const keys = (messages: { jb361: Record<string, Record<string, string>> }) =>
      Object.entries(messages.jb361).flatMap(([group, words]) => Object.keys(words).map((key) => `${group}.${key}`)).sort();
    const reference = keys(zh);
    expect(reference).toEqual([
      "newPerson.haveIcon",
      "newPerson.noIcon",
      "openIcon.how",
      "openIcon.step1",
      "openIcon.step2",
      "openIcon.step3",
      "openIcon.title",
    ]);
    for (const [locale, messages] of Object.entries(CATALOGUES)) {
      expect(keys(messages), locale).toEqual(reference);
      for (const value of Object.values(messages.jb361).flatMap((group) => Object.values(group))) {
        expect(value.trim(), locale).not.toBe("");
      }
    }
  });

  it("say 你, never 您, and never ask to delete or re-add the icon (JB342 D4)", () => {
    const all = JSON.stringify([zh.jb361, zhTW.jb361]);
    expect(all).not.toContain("您");
    expect(all).not.toMatch(/删掉这个图标|再加到主屏幕|用新链接重新登录|刪掉這個圖示|再加到主畫面|用新連結重新登入/);
  });
});

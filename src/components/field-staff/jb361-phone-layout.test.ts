/**
 * JB361 (客户 12-07 事项 14): 「昨天手机端可以正常全屏显示，今天出现浏览器导航栏，顶部及
 * 底部功能按键位置偏移，部分页面内容被遮挡。请检查是否因近期系统更新影响了原有的全屏显示、
 * 页面高度及手机安全区域适配。请统一检查整个手机端，恢复原有正常的显示效果，避免系统更新
 * 影响已经正常运行的页面及功能。」
 *
 * The guard the client asked for in its last sentence: the phone app's frame
 * is right both in the Home Screen app (full screen, notch and home indicator
 * cleared) and inside Safari / Chrome (their bars own the edges - nothing
 * padded twice, nothing hidden behind them, heights from `dvh` / the visible
 * viewport), the bottom bar steps aside for the keyboard, and the head of
 * every phone page still carries the apple-capable meta and the field
 * manifest (the JB342 J1 / J2 guard in `src/lib/pwa-install.test.tsx` stays).
 *
 * The runner has no DOM: the before-paint script and the frame follower run
 * here against small stand-ins for `window` / `document`; the rest is read
 * from the source.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  FIELD_VIEWPORT_BOOTSTRAP_SCRIPT,
  bringsUpKeyboard,
  coveredViewport,
  followFieldViewport,
  isFieldAppPath,
  keyboardLikelyOpen,
  type FrameDocument,
  type FrameWindow,
} from "@/lib/field-viewport";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

const PLAIN_VIEWPORT = "width=device-width, initial-scale=1";

// --- stand-ins ---------------------------------------------------------------

function fakeRoot() {
  const attributes = new Map<string, string>();
  const properties = new Map<string, string>();
  return {
    attributes,
    properties,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
    getAttribute: (name: string) => attributes.get(name) ?? null,
    hasAttribute: (name: string) => attributes.has(name),
    style: {
      setProperty: (name: string, value: string) => void properties.set(name, value),
      removeProperty: (name: string) => void properties.delete(name),
    },
  };
}

function fakeMeta(content: string) {
  const meta = {
    content,
    getAttribute: (name: string) => (name === "content" ? meta.content : null),
    setAttribute: (name: string, value: string) => {
      if (name === "content") meta.content = value;
    },
  };
  return meta;
}

function fakeTarget() {
  const listeners = new Map<string, Set<() => void>>();
  return {
    listeners,
    addEventListener: (type: string, listener: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: () => void) => void listeners.get(type)?.delete(listener),
    fire: (type: string) => listeners.get(type)?.forEach((listener) => listener()),
    count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

/** Runs the before-paint script as the browser would, against stand-ins. */
function runBootstrap(input: {
  standalone?: boolean;
  displayMode?: "standalone" | "fullscreen" | "browser";
  pathname: string;
  viewport?: string | null;
}) {
  const root = fakeRoot();
  const meta = input.viewport === null ? null : fakeMeta(input.viewport ?? PLAIN_VIEWPORT);
  const window = {
    navigator: input.standalone === undefined ? {} : { standalone: input.standalone },
    matchMedia(query: string) {
      // Called on `window` itself: an unbound matchMedia throws in WebKit.
      if (this !== window) throw new TypeError("Illegal invocation");
      return { matches: query === `(display-mode: ${input.displayMode ?? "browser"})` };
    },
    location: { pathname: input.pathname },
  };
  const document = {
    documentElement: root,
    querySelector: (selector: string) => (selector === 'meta[name="viewport"]' ? meta : null),
  };
  new Function("window", "document", FIELD_VIEWPORT_BOOTSTRAP_SCRIPT)(window, document);
  return { root, meta };
}

function phoneFrame(input: { standalone: boolean; width?: number; height?: number; viewport?: string }) {
  const root = fakeRoot();
  const meta = fakeMeta(input.viewport ?? PLAIN_VIEWPORT);
  const visual = Object.assign(fakeTarget(), { height: input.height ?? 844, offsetTop: 0 });
  const winEvents = fakeTarget();
  const docEvents = fakeTarget();
  const frames: FrameRequestCallback[] = [];
  const win = {
    innerWidth: input.width ?? 390,
    innerHeight: input.height ?? 844,
    visualViewport: visual,
    addEventListener: winEvents.addEventListener,
    removeEventListener: winEvents.removeEventListener,
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    cancelAnimationFrame: () => undefined,
  };
  const doc = {
    documentElement: root,
    activeElement: null as Element | null,
    querySelector: (selector: string) => (selector === 'meta[name="viewport"]' ? meta : null),
    addEventListener: docEvents.addEventListener,
    removeEventListener: docEvents.removeEventListener,
  };
  const stop = followFieldViewport(
    win as unknown as FrameWindow,
    doc as unknown as FrameDocument,
    input.standalone,
  );
  const flush = () => {
    while (frames.length) frames.shift()!(0);
  };
  return { root, meta, visual, win, doc, winEvents, docEvents, stop, flush };
}

const textBox = { tagName: "INPUT", type: "text" } as unknown as Element;

// --- the Home Screen app vs a browser tab -------------------------------------

describe("full screen from the icon: viewport-fit=cover only there, before the first paint", () => {
  it("the root viewport itself never says cover - a browser tab keeps its own frame", () => {
    const layout = read("src/app/layout.tsx");
    const viewport = layout.slice(layout.indexOf("export const viewport"), layout.indexOf("export default"));
    expect(viewport).not.toMatch(/viewportFit|viewport-fit/);
  });

  it("the script is the first thing in <body>, before the other start-up scripts", () => {
    const layout = read("src/app/layout.tsx");
    const body = layout.slice(layout.indexOf('<body className="flex min-h-full flex-col">'));
    expect(body.indexOf("data-mse-field-viewport")).toBeGreaterThan(-1);
    expect(body).toContain("__html: FIELD_VIEWPORT_BOOTSTRAP_SCRIPT");
    expect(body.indexOf("data-mse-field-viewport")).toBeLessThan(body.indexOf("data-mse-field-install-bootstrap"));
    expect(body.indexOf("data-mse-field-viewport")).toBeLessThan(body.indexOf("data-mse-branding-bootstrap"));
  });

  it.each(["/field-staff", "/field-staff/incidents", "/field-staff/device", "/field-pwa-bootstrap", "/trace/field-login", "/trace/field-ready", "/trace/field-activate"])(
    "iPhone Home Screen app on %s: data-standalone and viewport-fit=cover",
    (pathname) => {
      const { root, meta } = runBootstrap({ standalone: true, pathname });
      expect(root.hasAttribute("data-standalone")).toBe(true);
      expect(meta!.content).toBe(`${PLAIN_VIEWPORT}, viewport-fit=cover`);
    },
  );

  it("Android's installed app (display-mode standalone) gets the same", () => {
    const { root, meta } = runBootstrap({ displayMode: "standalone", pathname: "/field-staff" });
    expect(root.hasAttribute("data-standalone")).toBe(true);
    expect(meta!.content).toContain("viewport-fit=cover");
  });

  it("a Safari / Chrome tab is left exactly as it was - nothing to pad twice", () => {
    for (const pathname of ["/field-staff", "/trace/field-login", "/dashboard"]) {
      const { root, meta } = runBootstrap({ standalone: false, displayMode: "browser", pathname });
      expect(root.hasAttribute("data-standalone")).toBe(false);
      expect(meta!.content).toBe(PLAIN_VIEWPORT);
    }
  });

  it("an office page in an installed app is marked but not covered (only the phone app is)", () => {
    const { root, meta } = runBootstrap({ standalone: true, pathname: "/dashboard" });
    expect(root.hasAttribute("data-standalone")).toBe(true);
    expect(meta!.content).toBe(PLAIN_VIEWPORT);
  });

  it("never adds a second viewport-fit, and survives a page without a viewport tag", () => {
    const { meta } = runBootstrap({ standalone: true, pathname: "/field-staff", viewport: "width=device-width, viewport-fit=auto" });
    expect(meta!.content).toBe("width=device-width, viewport-fit=auto");
    expect(() => runBootstrap({ standalone: true, pathname: "/field-staff", viewport: null })).not.toThrow();
    expect(coveredViewport(`${PLAIN_VIEWPORT}, viewport-fit=cover`)).toBe(`${PLAIN_VIEWPORT}, viewport-fit=cover`);
    expect(coveredViewport(`${PLAIN_VIEWPORT}, `)).toBe(`${PLAIN_VIEWPORT}, viewport-fit=cover`);
  });

  it("the phone app's pages are the field pages - and only they", () => {
    for (const yes of ["/field-staff", "/field-staff/device", "/field-pwa-bootstrap", "/trace/field-ready"]) {
      expect(isFieldAppPath(yes)).toBe(true);
    }
    for (const no of ["/", "/dashboard", "/trace/login", "/field-staffing", "/equipment-clock/abc"]) {
      expect(isFieldAppPath(no)).toBe(false);
    }
  });
});

describe("safe areas: real only in the Home Screen app, 0 in a browser tab and under the keyboard", () => {
  const css = read("src/app/globals.css");
  const start = css.indexOf("/* JB361");
  const block = css.slice(start, css.indexOf("@custom-variant keyboard", start) + 80);

  it("the variables default to 0", () => {
    expect(block).toMatch(/:root \{\n  --mse-safe-top: 0px;\n  --mse-safe-right: 0px;\n  --mse-safe-bottom: 0px;\n  --mse-safe-left: 0px;\n\}/);
  });

  it("become the device's insets only in standalone (media query or data-standalone)", () => {
    const media = block.slice(block.indexOf("@media (display-mode: standalone)"), block.indexOf(":root[data-standalone]"));
    const marked = block.slice(block.indexOf(":root[data-standalone]"), block.indexOf(":root[data-keyboard]"));
    for (const part of [media, marked]) {
      for (const side of ["top", "right", "bottom", "left"]) {
        expect(part).toContain(`--mse-safe-${side}: env(safe-area-inset-${side}, 0px);`);
      }
    }
    // Nowhere else in the block.
    expect(block.match(/env\(safe-area-inset-/g)).toHaveLength(8);
  });

  it("the keyboard puts the bottom one to 0, after the standalone rules (same weight, later wins)", () => {
    expect(block).toMatch(/:root\[data-keyboard\] \{\n  --mse-safe-bottom: 0px;\n\}/);
    expect(block.indexOf(":root[data-keyboard]")).toBeGreaterThan(block.indexOf(":root[data-standalone]"));
    expect(css).toContain("@custom-variant keyboard (&:where([data-keyboard] *));");
  });
});

// --- every phone page -----------------------------------------------------------

const walk = (dir: string): string[] =>
  readdirSync(path.join(process.cwd(), dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) return walk(rel);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [rel] : [];
  });

const PHONE_FILES = [
  ...walk("src/components/field-staff"),
  ...walk("src/app/(field-staff)"),
  ...walk("src/app/(auth)/trace").filter((file) => file.includes("/field-")),
  ...walk("src/app/(auth)/field-pwa-bootstrap"),
  ...walk("src/app/equipment-clock"),
  ...walk("src/app/driver-task"),
  ...walk("src/app/disposal-task"),
  ...walk("src/app/worker-location"),
  "src/components/shared/record-conversation.tsx",
  "src/components/shared/field-camera.tsx",
  "src/components/equipment-hours/driver-clock-link.tsx",
  "src/components/driver/driver-task-link.tsx",
  "src/components/site-workers/worker-location-link.tsx",
];

describe("every phone page: dynamic heights, safe areas through the variables only", () => {
  it("covers the pages the client checks (首页 / 人员进场 / 现场记录 / 沟通 / sign-in / driver links)", () => {
    for (const file of [
      "src/components/field-staff/field-staff-shell.tsx",
      "src/components/field-staff/field-staff-workspace.tsx",
      "src/components/field-staff/field-records-panel.tsx",
      "src/components/field-staff/field-talk-panel.tsx",
      "src/components/field-staff/field-access.tsx",
      "src/components/field-staff/field-install-ready.tsx",
      "src/app/(auth)/trace/field-login/page.tsx",
      "src/app/equipment-clock/[token]/page.tsx",
    ]) {
      expect(PHONE_FILES).toContain(file);
    }
  });

  it("no 100vh / h-screen: the height a browser's bars leave is dvh or the visible viewport", () => {
    const staticHeight = /\b100vh\b|(?:^|[\s"'`[(])(?:min-|max-)?h-screen\b|\d(?:\.\d+)?vh\b/;
    const hits = PHONE_FILES.filter((file) => staticHeight.test(read(file)));
    expect(hits).toEqual([]);
  });

  it("no env(safe-area-inset-*) directly: only the --mse-safe-* variables (never padded twice in a tab)", () => {
    const hits = PHONE_FILES.filter((file) => read(file).includes("env(safe-area-inset"));
    expect(hits).toEqual([]);
  });

  it("the top bar: sticky under a browser's address bar, the notch cleared only in the app", () => {
    const shell = read("src/components/field-staff/field-staff-shell.tsx");
    expect(shell).toMatch(/<header className="sticky top-0 [^"]*pt-\[var\(--mse-safe-top\)\]/);
    expect(shell).toContain('<div className="min-h-dvh min-w-0 overflow-x-clip bg-background">');
    expect(shell).toContain("<FieldViewport />");
  });

  it("the bottom bar: fixed right above the browser's toolbar or the home indicator, away while typing", () => {
    const workspace = read("src/components/field-staff/field-staff-workspace.tsx");
    const nav = workspace.slice(workspace.indexOf("<nav"), workspace.indexOf(">", workspace.indexOf("className=", workspace.indexOf("<nav"))));
    expect(nav).toContain("data-field-nav");
    expect(nav).toContain("fixed inset-x-0 bottom-0");
    expect(nav).toContain("pb-[max(var(--mse-safe-bottom),0.5rem)]");
    expect(nav).toContain("keyboard:hidden");
    // The page leaves room under its last card for that bar.
    expect(workspace).toContain("min-h-[calc(100dvh-4rem)]");
    expect(workspace).toContain("pb-[calc(6.5rem+var(--mse-safe-bottom))]");
  });

  it("沟通: the chat room is the visible part of the page - box on the keyboard, title in view", () => {
    const talk = read("src/components/field-staff/field-talk-panel.tsx");
    const room = talk.slice(talk.indexOf("<section", talk.indexOf('target.kind === "DIRECT"')), talk.indexOf("data-talk-room") + 20);
    expect(room).toContain("top-[var(--mse-vvt,0px)]");
    expect(room).toContain("h-[var(--mse-vvh,100dvh)]");
    expect(room).not.toContain("inset-0");
    expect(talk).toContain("pt-[calc(0.75rem+var(--mse-safe-top))]");
    expect(talk).toContain("keyboard:bottom-2");
    const conversation = read("src/components/shared/record-conversation.tsx");
    expect(conversation).toContain("pb-[calc(0.75rem+var(--mse-safe-bottom))]");
    // The room shrinks for the keyboard: the newest message stays in view.
    const scroll = conversation.slice(conversation.indexOf("function ChatScroll"), conversation.indexOf("<div ref={box}", conversation.indexOf("function ChatScroll")));
    expect(scroll).toContain("new ResizeObserver(() => {\n      if (atNewest.current) node.scrollTop = node.scrollHeight;");
    expect(scroll).toContain("observer.disconnect();");
  });

  it("通知: the bell's panel is never taller than the room below the bell", () => {
    const bell = read("src/components/notifications/notification-button.tsx");
    const panel = bell.slice(bell.indexOf("<PopoverContent"), bell.indexOf(">", bell.indexOf("className=", bell.indexOf("<PopoverContent"))));
    expect(panel).toContain("max-h-[var(--radix-popover-content-available-height)]");
    expect(panel).toContain("overflow-y-auto");
    expect(panel).not.toContain("overflow-hidden");
  });
});

describe("the head of every phone page: apple-capable meta and the field manifest (JB342 J1 / J2 kept)", () => {
  it("the classic capable meta is in the root head, so on every page", () => {
    const layout = read("src/app/layout.tsx");
    const head = layout.slice(layout.indexOf("<head>"), layout.indexOf("</head>"));
    expect(head).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
  });

  it("every phone sign-in page names the field manifest itself", () => {
    const pages = [
      ...walk("src/app/(auth)/trace").filter((file) => file.includes("/field-") && file.endsWith("page.tsx")),
      ...walk("src/app/(auth)/field-pwa-bootstrap").filter((file) => file.endsWith("page.tsx")),
    ];
    expect(pages.length).toBeGreaterThanOrEqual(4);
    for (const page of pages) {
      expect(read(page), page).toMatch(/field-manifest\.webmanifest|fieldManifestFromCookie/);
    }
  });

  it("every workspace page gets it from the field layout, and none names another manifest", () => {
    expect(read("src/app/(field-staff)/layout.tsx")).toContain("manifest: await fieldManifestFromCookie()");
    for (const page of walk("src/app/(field-staff)").filter((file) => file.endsWith("page.tsx"))) {
      const source = read(page);
      if (source.includes("manifest:")) expect(source, page).toContain("fieldManifestFromCookie");
    }
  });
});

// --- the keyboard and the visible viewport ---------------------------------------

describe("the keyboard: the bottom bar steps aside, the chat room follows what is visible", () => {
  it("which boxes bring the keyboard (or a picker) up", () => {
    const element = (tagName: string, extra: Record<string, unknown> = {}) =>
      ({ tagName, ...extra }) as unknown as Element;
    for (const type of ["text", "tel", "number", "search", "date", "email", ""]) {
      expect(bringsUpKeyboard(element("INPUT", { type }))).toBe(true);
    }
    for (const type of ["checkbox", "radio", "button", "submit", "file", "range", "hidden"]) {
      expect(bringsUpKeyboard(element("INPUT", { type }))).toBe(false);
    }
    expect(bringsUpKeyboard(element("TEXTAREA"))).toBe(true);
    expect(bringsUpKeyboard(element("SELECT"))).toBe(true);
    expect(bringsUpKeyboard(element("DIV", { isContentEditable: true }))).toBe(true);
    expect(bringsUpKeyboard(element("BUTTON"))).toBe(false);
    expect(bringsUpKeyboard(null)).toBe(false);
  });

  it("a keyboard shrinks the visible page by a third or more; a toolbar folding by a tenth", () => {
    expect(keyboardLikelyOpen({ typing: true, visibleHeight: 500, pageHeight: 844, tallest: 0 })).toBe(true);
    expect(keyboardLikelyOpen({ typing: true, visibleHeight: 760, pageHeight: 844, tallest: 0 })).toBe(false);
    expect(keyboardLikelyOpen({ typing: false, visibleHeight: 400, pageHeight: 844, tallest: 0 })).toBe(false);
    // A browser that shrinks the page itself: the tallest height seen counts.
    expect(keyboardLikelyOpen({ typing: true, visibleHeight: 480, pageHeight: 480, tallest: 844 })).toBe(true);
  });

  it("follows a real sequence: tap a box, the keyboard comes, scrolls, goes away", () => {
    const phone = phoneFrame({ standalone: false });
    expect(phone.root.properties.get("--mse-vvh")).toBe("844px");
    expect(phone.root.properties.get("--mse-vvt")).toBe("0px");
    expect(phone.root.hasAttribute("data-keyboard")).toBe(false);

    phone.doc.activeElement = textBox; // the worker taps 备注
    phone.docEvents.fire("focusin");
    phone.flush();
    expect(phone.root.hasAttribute("data-keyboard")).toBe(false); // not up yet
    Object.assign(phone.visual, { height: 470, offsetTop: 0 });
    phone.visual.fire("resize");
    expect(phone.root.hasAttribute("data-keyboard")).toBe(true);
    expect(phone.root.properties.get("--mse-vvh")).toBe("470px");

    Object.assign(phone.visual, { offsetTop: 210 }); // iOS pans to the box
    phone.visual.fire("scroll");
    expect(phone.root.properties.get("--mse-vvt")).toBe("210px");

    phone.doc.activeElement = null; // 完成
    phone.docEvents.fire("focusout");
    Object.assign(phone.visual, { height: 844, offsetTop: 0 });
    phone.flush();
    expect(phone.root.hasAttribute("data-keyboard")).toBe(false);
    expect(phone.root.properties.get("--mse-vvh")).toBe("844px");
  });

  it("Safari's toolbar folding while nobody types is not a keyboard", () => {
    const phone = phoneFrame({ standalone: false, height: 664 });
    Object.assign(phone.visual, { height: 740 }); // bars folded: more room
    phone.visual.fire("resize");
    Object.assign(phone.visual, { height: 664 });
    phone.visual.fire("resize");
    expect(phone.root.hasAttribute("data-keyboard")).toBe(false);
  });

  it("in the Home Screen app it also keeps the frame (data-standalone, cover) after a soft navigation", () => {
    const app = phoneFrame({ standalone: true });
    expect(app.root.hasAttribute("data-standalone")).toBe(true);
    expect(app.meta.content).toBe(`${PLAIN_VIEWPORT}, viewport-fit=cover`);
    const tab = phoneFrame({ standalone: false });
    expect(tab.root.hasAttribute("data-standalone")).toBe(false);
    expect(tab.meta.content).toBe(PLAIN_VIEWPORT);
  });

  it("leaving the field app takes every listener and mark away again", () => {
    const phone = phoneFrame({ standalone: false });
    phone.doc.activeElement = textBox;
    Object.assign(phone.visual, { height: 400 });
    phone.visual.fire("resize");
    expect(phone.root.hasAttribute("data-keyboard")).toBe(true);
    phone.stop();
    expect(phone.visual.count() + phone.winEvents.count() + phone.docEvents.count()).toBe(0);
    expect(phone.root.hasAttribute("data-keyboard")).toBe(false);
    expect(phone.root.properties.size).toBe(0);
  });

  it("the shell mounts the follower with the real window and document", () => {
    const component = read("src/components/field-staff/field-viewport.tsx");
    expect(component).toContain("useEffect(() => followFieldViewport(window, document, isStandaloneApp()), []);");
  });
});

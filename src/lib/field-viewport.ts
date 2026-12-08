/**
 * The phone app's frame in both ways it is opened (JB361, 客户 12-07 事项 14:
 * 「昨天手机端可以正常全屏显示，今天出现浏览器导航栏，顶部及底部功能按键位置偏移，
 * 部分页面内容被遮挡。请检查是否因近期系统更新影响了原有的全屏显示、页面高度及手机
 * 安全区域适配」).
 *
 * Nothing in the 12-04 releases changed the frame (see status_I 「原因」): 图22 is
 * a browser view with its own bars, 图23 the Home Screen app. Both must be
 * right:
 *
 * - **The Home Screen app (standalone).** Full screen; the bars clear the
 *   notch and the home indicator. iOS reports the safe areas only when the
 *   viewport says `viewport-fit=cover`, and without them the bottom bar's
 *   words sat on the home indicator (图23). So the full-screen field app - and
 *   only it - gets `viewport-fit=cover` before its first paint, and
 *   `data-standalone` on <html>, which is what turns the `--mse-safe-*`
 *   variables (globals.css) into the real insets.
 * - **A browser tab (Safari, Chrome, a chat app's own browser).** The
 *   browser's bars own the edges: the viewport stays as it is, the
 *   `--mse-safe-*` variables stay 0, so nothing is padded twice; heights come
 *   from `dvh` / the visual viewport, never `100vh`, so the bottom bar sits
 *   right above the browser's toolbar and nothing hides behind it.
 * - **The keyboard.** While a box is being typed in, the phone's own bottom
 *   bar steps aside (`data-keyboard`, the `keyboard:` variant): on an iPhone
 *   a fixed bar otherwise floats over the form or hides the box being typed.
 */

/** The pages of the phone (field) app - its sign-in pages included. */
export const FIELD_APP_PATHS = /^\/(?:field-staff(?:\/|$)|field-pwa-bootstrap(?:\/|$)|trace\/field-)/;

export function isFieldAppPath(pathname: string): boolean {
  return FIELD_APP_PATHS.test(pathname);
}

/** The viewport's `content` with `viewport-fit=cover` added once. */
export function coveredViewport(content: string): string {
  if (/viewport-fit\s*=/.test(content)) return content;
  return content.trim() ? `${content.replace(/[\s,]+$/, "")}, viewport-fit=cover` : "viewport-fit=cover";
}

/**
 * Runs in the page before the first paint (root layout, top of <body>): in
 * the Home Screen app, `data-standalone` on <html>; on the field app's pages
 * there, `viewport-fit=cover` too. A browser tab is left exactly as it was.
 */
export const FIELD_VIEWPORT_BOOTSTRAP_SCRIPT = `(function(){try{var w=window,n=w.navigator;var s=n.standalone===true||(typeof w.matchMedia==="function"&&(w.matchMedia("(display-mode: standalone)").matches||w.matchMedia("(display-mode: fullscreen)").matches));if(!s)return;var r=document.documentElement;r.setAttribute("data-standalone","");if(!${FIELD_APP_PATHS.toString()}.test(w.location.pathname))return;var v=document.querySelector('meta[name="viewport"]');if(!v)return;var c=v.getAttribute("content")||"";if(/viewport-fit\\s*=/.test(c))return;v.setAttribute("content",c.replace(/[\\s,]+$/,"")+(c.trim()?", ":"")+"viewport-fit=cover");}catch(e){}})();`;

/**
 * The same for a page reached without a full load (the field shell mounting
 * after a soft navigation). Only ever in the Home Screen app.
 */
export function markStandaloneFrame(root: HTMLElement, viewport: HTMLMetaElement | null): void {
  root.setAttribute("data-standalone", "");
  if (!viewport) return;
  const content = viewport.getAttribute("content") ?? "";
  const covered = coveredViewport(content);
  if (covered !== content) viewport.setAttribute("content", covered);
}

const NOT_TYPED = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

/** Whether this element, focused, brings up the phone's keyboard (or a picker). */
export function bringsUpKeyboard(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") return !NOT_TYPED.has(((element as HTMLInputElement).type || "text").toLowerCase());
  return (element as HTMLElement).isContentEditable === true;
}

/**
 * Whether the keyboard is up: a box is focused and the visible part of the
 * page has shrunk well below the page's full height. A browser toolbar
 * folding away changes the height by a tenth or so; a keyboard by a third or
 * more. `tallest` is the tallest visible height seen with no keyboard, for
 * browsers that shrink the page itself rather than only the visible part.
 */
export function keyboardLikelyOpen(input: {
  typing: boolean;
  visibleHeight: number;
  pageHeight: number;
  tallest: number;
}): boolean {
  if (!input.typing) return false;
  const full = Math.max(input.pageHeight, input.tallest);
  return full > 0 && input.visibleHeight < full * 0.75;
}

/** The part of `window` / `document` the frame follows (a fake in tests). */
export interface FrameWindow {
  innerWidth: number;
  innerHeight: number;
  visualViewport?: (EventTarget & { height: number; offsetTop: number }) | null;
  addEventListener: Window["addEventListener"];
  removeEventListener: Window["removeEventListener"];
  requestAnimationFrame: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame: (handle: number) => void;
}
export interface FrameDocument {
  documentElement: HTMLElement;
  activeElement: Element | null;
  querySelector: Document["querySelector"];
  addEventListener: Document["addEventListener"];
  removeEventListener: Document["removeEventListener"];
}

/**
 * Follow the phone's frame while the field app is open (`FieldViewport`):
 *
 * - in the Home Screen app, `data-standalone` + `viewport-fit=cover`, also
 *   after a soft navigation (the before-paint script covers full loads);
 * - `--mse-vvh` / `--mse-vvt`: the visible part of the page, which the
 *   full-screen chat room is sized to - its box right above the keyboard,
 *   its title in view, nothing behind a browser's bars;
 * - `data-keyboard` on <html> while the keyboard is up (`keyboard:hidden`,
 *   bottom safe area 0).
 *
 * Returns the clean-up, which takes all of it away again.
 */
export function followFieldViewport(win: FrameWindow, doc: FrameDocument, standalone: boolean): () => void {
  const root = doc.documentElement;
  if (standalone) markStandaloneFrame(root, doc.querySelector<HTMLMetaElement>('meta[name="viewport"]'));
  const visual = win.visualViewport ?? null;
  let tallest = 0;
  let width = win.innerWidth;
  let frame = 0;
  const update = () => {
    frame = 0;
    // Turned on its side: the heights seen before no longer apply.
    if (Math.abs(win.innerWidth - width) > 80) {
      tallest = 0;
      width = win.innerWidth;
    }
    const visibleHeight = visual?.height ?? win.innerHeight;
    root.style.setProperty("--mse-vvh", `${Math.round(visibleHeight)}px`);
    root.style.setProperty("--mse-vvt", `${Math.round(visual?.offsetTop ?? 0)}px`);
    const open = keyboardLikelyOpen({
      typing: bringsUpKeyboard(doc.activeElement),
      visibleHeight,
      pageHeight: win.innerHeight,
      tallest,
    });
    if (!open) tallest = Math.max(tallest, visibleHeight);
    if (open) root.setAttribute("data-keyboard", "");
    else root.removeAttribute("data-keyboard");
  };
  // Focus has not moved yet while `focusout` runs: read it on the next frame.
  const soon = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  update();
  visual?.addEventListener("resize", update);
  visual?.addEventListener("scroll", update);
  win.addEventListener("resize", update);
  win.addEventListener("orientationchange", soon);
  doc.addEventListener("focusin", soon);
  doc.addEventListener("focusout", soon);
  return () => {
    if (frame) win.cancelAnimationFrame(frame);
    visual?.removeEventListener("resize", update);
    visual?.removeEventListener("scroll", update);
    win.removeEventListener("resize", update);
    win.removeEventListener("orientationchange", soon);
    doc.removeEventListener("focusin", soon);
    doc.removeEventListener("focusout", soon);
    root.style.removeProperty("--mse-vvh");
    root.style.removeProperty("--mse-vvt");
    root.removeAttribute("data-keyboard");
  };
}

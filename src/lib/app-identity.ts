/**
 * The one identity every home-screen install of MSE Trace carries (JB343,
 * 客户 12-03 事项 20 / 21).
 *
 * 「所有建筑商统一使用 MSE Trace 正式图标，建筑公司的 Logo 只在系统内部显示」
 * - 「WhatsApp 登录链接已经正确显示 MSE Trace 正式图标，添加到手机主屏幕后却
 * 变成建筑公司的 Logo」.
 *
 * This reverses JB79 (the company-branded icon) and JB164 (the install name
 * in the company's language): the name, the icons and the app id are the
 * same for every company and every language. A fixed id also means Android
 * sees one MSE Trace app per phone, never one per company or per move.
 *
 * The company's logo stays INSIDE the app (headers, sign-in card, PDFs),
 * drawn from `/brand-icon/...`; nothing that reaches the Home Screen points
 * there any more.
 */
export const APP_NAME = "MSE Trace";

/** The field (phone) app's fixed id: one app per phone. */
export const FIELD_APP_ID = "/field-staff";

/** The office / root app's fixed id, whatever `?company=` says. */
export const ROOT_APP_ID = "/mse-trace";

/** The iPhone home-screen picture: corners filled, iOS rounds it itself. */
export const APPLE_TOUCH_ICON = "/mse-icon-180.png";

/** The browser tab's picture. */
export const FAVICON = "/mse-icon-192.png";

/** The manifest's icons: the official MSE Trace pictures, nothing else. */
export const APP_ICONS = [
  { src: "/mse-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
  { src: "/mse-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
  // Corners filled, the mark well inside the safe zone, for Android's shapes.
  { src: "/mse-icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
] as const;

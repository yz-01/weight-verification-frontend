import { cookies } from "next/headers";

import { FIELD_BOOTSTRAP_COOKIE, fieldManifestHref, validBootstrap } from "@/lib/field-install";

/**
 * The manifest link a field page is rendered with: the token-carrying one
 * when the page's own address holds a hand-off (`?bootstrap=` / the icon's
 * `?token=`), else when this browser tab holds one (its cookie), else the
 * plain one.
 *
 * Rendered by the server on purpose, and never changed in the browser
 * afterwards (JB342 J2, 客户 12-03 事项 20: 「为什么同一个操作会有不同结果」).
 * iPhone Safari installs from the manifest it loaded for the page and keeps
 * it; a link rewritten later - or a page reloaded to fix it - was a race
 * with the worker's tap on 「添加到主屏幕」 (Lucas 2026-10-23).
 */
export async function fieldManifestFromCookie(addressToken?: string | string[] | null): Promise<string> {
  const fromAddress = validBootstrap(typeof addressToken === "string" ? addressToken : null);
  if (fromAddress) return fieldManifestHref(fromAddress);
  const store = await cookies();
  return fieldManifestHref(store.get(FIELD_BOOTSTRAP_COOKIE)?.value);
}

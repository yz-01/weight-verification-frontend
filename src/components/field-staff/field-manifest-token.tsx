"use client";

import { useEffect } from "react";

import { syncFieldBootstrapCookie } from "@/lib/auth-token";

/** Fired by `setFieldBootstrapToken` when this tab gets a new hand-off. */
const FIELD_BOOTSTRAP_EVENT = "mse:field-bootstrap";

/**
 * Keep the tab's hand-off in its first-party cookie, so the server renders
 * every field page's manifest link with it (`fieldManifestFromCookie`).
 *
 * That is all it does now (JB342 J2, 客户 12-03 事项 20 - 「为什么同一个操作会有
 * 不同结果」). It used to rewrite the manifest link in the browser and, once
 * per tab, reload the page so the server would render it again. Both raced
 * the worker's tap on 「添加到主屏幕」: iPhone Safari installs from the manifest
 * it loaded for the page, so an icon added before the swap or during the
 * reload was not the field app. The link is now right in the server's HTML
 * from the start - from the page's own address or this cookie - and nothing
 * on the page changes it or reloads it.
 */
export function FieldManifestToken() {
  useEffect(() => {
    syncFieldBootstrapCookie();
    window.addEventListener(FIELD_BOOTSTRAP_EVENT, syncFieldBootstrapCookie);
    return () => window.removeEventListener(FIELD_BOOTSTRAP_EVENT, syncFieldBootstrapCookie);
  }, []);

  return null;
}

import type { Metadata } from "next";

import { FieldInstallReady } from "@/components/field-staff/field-install-ready";
import { APP_NAME, APPLE_TOUCH_ICON, FAVICON } from "@/lib/app-identity";
import { getPublicBranding } from "@/lib/branding-server";
import { fieldManifestFromCookie } from "@/lib/field-manifest-server";
import { safeReturnPath } from "@/lib/portal";

type Search = Promise<{
  bootstrap?: string | string[];
  next?: string | string[];
}>;

function bootstrapValue(value: string | string[] | undefined): string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{20,200}$/.test(value)
    ? value
    : "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const token = bootstrapValue((await searchParams).bootstrap);
  const branding = await getPublicBranding({ bootstrap: token });
  return {
    title: branding.name,
    applicationName: branding.name,
    referrer: "no-referrer",
    // Always the field manifest, from the server (JB342 J2): with no hand-off
    // in the address, the tab's own (its cookie) - never the root one, whose
    // start_url "/" is not the field app.
    manifest: token
      ? `/field-manifest.webmanifest?bootstrap=${encodeURIComponent(token)}`
      : await fieldManifestFromCookie(),
    // JB343 (客户 12-03 事项 21): the page the icon is added from gives the
    // Home Screen MSE Trace's name and picture, never the company's.
    icons: {
      icon: [{ url: FAVICON, sizes: "192x192", type: "image/png" }],
      apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: APP_NAME,
    },
  };
}

export default async function FieldReadyPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const search = await searchParams;
  const token = bootstrapValue(search.bootstrap);
  return <FieldInstallReady token={token} next={safeReturnPath(search.next)} />;
}

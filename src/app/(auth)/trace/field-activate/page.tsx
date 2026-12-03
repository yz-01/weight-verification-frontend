import type { Metadata } from "next";
import { Suspense } from "react";

import { FieldAccess } from "@/components/field-staff/field-access";
import { APP_NAME, APPLE_TOUCH_ICON, FAVICON } from "@/lib/app-identity";
import { getPublicBranding } from "@/lib/branding-server";

type Search = Promise<{ token?: string | string[] }>;

function invitationValue(value: string | string[] | undefined): string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{20,200}$/.test(value)
    ? value
    : "";
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Search;
}): Promise<Metadata> {
  const token = invitationValue((await searchParams).token);
  const branding = await getPublicBranding({ invitation: token });
  return {
    title: branding.name,
    applicationName: branding.name,
    referrer: "no-referrer",
    // Added to the Home Screen from here (before the PIN), the app must open
    // on this same link - not on "/" - since it cannot see Safari's storage.
    manifest: token
      ? `/field-manifest.webmanifest?invitation=${encodeURIComponent(token)}`
      : "/field-manifest.webmanifest",
    // JB343 (客户 12-03 事项 21): what reaches the Home Screen is MSE Trace's
    // - the iPhone's icon name and picture - never the company's.
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: APP_NAME,
    },
    icons: {
      icon: [{ url: FAVICON, sizes: "192x192", type: "image/png" }],
      apple: [{ url: APPLE_TOUCH_ICON, sizes: "180x180", type: "image/png" }],
    },
  };
}

export default function FieldActivatePage() {
  return (
    <Suspense>
      <FieldAccess />
    </Suspense>
  );
}

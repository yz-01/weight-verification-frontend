import type { Metadata } from "next";

import { FieldStaffWorkspace } from "@/components/field-staff/field-staff-workspace";
import { fieldManifestFromCookie } from "@/lib/field-manifest-server";

/**
 * The workspace's manifest link, from the hand-off in its own address (a
 * Safari tab keeps it there, `FieldWorkspaceAddress`) or the tab's cookie -
 * rendered by the server, so 「添加到主屏幕」 from here always makes the field
 * app (JB342 J2).
 */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ bootstrap?: string | string[] }>;
}): Promise<Metadata> {
  return {
    manifest: await fieldManifestFromCookie((await searchParams).bootstrap),
    referrer: "strict-origin-when-cross-origin",
  };
}

export default function FieldStaffPage() {
  return <FieldStaffWorkspace />;
}

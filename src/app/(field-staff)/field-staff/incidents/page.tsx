import type { Metadata } from "next";

import { IncidentReporting } from "@/components/incident-reporting/incident-reporting";
import { fieldManifestFromCookie } from "@/lib/field-manifest-server";

/** As the workspace: the manifest link carries the address's hand-off (JB342 J2). */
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

export default function FieldStaffIncidentsPage() {
  return <IncidentReporting />;
}

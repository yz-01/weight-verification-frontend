import type { Metadata } from "next";
import { Suspense } from "react";

import { FieldAccess } from "@/components/field-staff/field-access";
import { fieldManifestFromCookie } from "@/lib/field-manifest-server";

// Installing from the sign-in screen itself must also produce a field app -
// one that signs itself in when this page's address (`?bootstrap=`) or this
// Safari tab (its cookie) holds a hand-off. Rendered by the server (JB342 J2).
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ bootstrap?: string | string[] }>;
}): Promise<Metadata> {
  return { manifest: await fieldManifestFromCookie((await searchParams).bootstrap) };
}

export default function FieldLoginPage() {
  return (
    <Suspense>
      <FieldAccess />
    </Suspense>
  );
}

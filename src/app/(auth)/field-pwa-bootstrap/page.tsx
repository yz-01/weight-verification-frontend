import type { Metadata } from "next";

import { FieldPwaBootstrap } from "@/components/field-staff/field-pwa-bootstrap";
import { fieldManifestFromCookie } from "@/lib/field-manifest-server";
import { safeReturnPath } from "@/lib/portal";

type Search = Promise<{
  token?: string | string[];
  next?: string | string[];
}>;

/**
 * The icon's start page names the field manifest with its own hand-off, from
 * the server (JB342 J2): the same app, whatever page iOS reads it from.
 */
export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return {
    referrer: "no-referrer",
    manifest: await fieldManifestFromCookie((await searchParams).token),
  };
}

export default async function FieldPwaBootstrapPage({
  searchParams,
}: {
  searchParams: Search;
}) {
  const search = await searchParams;
  const value = search.token;
  const token = typeof value === "string" ? value : "";
  return <FieldPwaBootstrap token={token} next={safeReturnPath(search.next)} />;
}

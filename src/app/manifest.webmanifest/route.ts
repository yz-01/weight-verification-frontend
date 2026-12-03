import { NextResponse } from "next/server";

import { APP_ICONS, APP_NAME, ROOT_APP_ID } from "@/lib/app-identity";

/**
 * The office / root app's manifest: MSE Trace's name, icons and a fixed id,
 * whatever `?company=` says (JB343, 客户 12-03 事项 21). A company's logo is
 * shown inside the app, never on the Home Screen.
 */
export async function GET(request: Request) {
  const revision = new URL(request.url).searchParams.get("brand");
  return NextResponse.json(
    {
      name: APP_NAME,
      short_name: APP_NAME,
      id: ROOT_APP_ID,
      description: "Verified weight and traceable site operations",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#f3f6fa",
      theme_color: "#0e7490",
      orientation: "any",
      icons: APP_ICONS,
    },
    {
      headers: {
        "Cache-Control": revision
          ? "public, max-age=31536000, immutable"
          : "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
        "Content-Type": "application/manifest+json",
      },
    },
  );
}

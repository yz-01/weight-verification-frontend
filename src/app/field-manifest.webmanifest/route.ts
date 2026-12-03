import { NextResponse, type NextRequest } from "next/server";

import { APP_ICONS, APP_NAME, FIELD_APP_ID } from "@/lib/app-identity";
import { getPublicBranding } from "@/lib/branding-server";
import { LOCALE_COOKIE } from "@/i18n/config";
import { fieldManifestDescription, fieldManifestLocale } from "@/lib/field-manifest-words";
import {
  FIELD_BOOTSTRAP_COOKIE,
  fieldManifestStartUrl,
  MANIFEST_TOKEN,
} from "@/lib/field-install";

export async function GET(request: NextRequest) {
  const search = new URL(request.url).searchParams;
  // A link with no hand-off falls back to the browser's own cookie copy (sent
  // only when the manifest link asks for credentials, or the browser sends
  // them anyway). The page itself is normally rendered with the token in the
  // link already - see the field layout.
  const cookieValue = request.cookies.get(FIELD_BOOTSTRAP_COOKIE)?.value ?? "";
  const cookieToken =
    !search.get("invitation") && MANIFEST_TOKEN.test(cookieValue) ? cookieValue : "";
  const value = search.get("bootstrap") ?? "";
  const token = MANIFEST_TOKEN.test(value) ? value : cookieToken;
  const invitationValue = search.get("invitation") ?? "";
  const invitation = MANIFEST_TOKEN.test(invitationValue) ? invitationValue : "";
  // Only for the language of the (unseen) description: the name and the
  // icons are MSE Trace's for every company (JB343).
  const branding = await getPublicBranding(
    token ? { bootstrap: token } : { invitation },
  );
  const startUrl = fieldManifestStartUrl(search, cookieToken);
  const description = await fieldManifestDescription(
    fieldManifestLocale({
      companyLanguage: (branding as { language?: string | null }).language,
      cookie: request.cookies.get(LOCALE_COOKIE)?.value,
      acceptLanguage: request.headers.get("accept-language"),
    }),
  );
  return NextResponse.json(
    {
      // JB343 (客户 12-03 事项 20 / 21): 「所有建筑商统一使用 MSE Trace 正式图标」 -
      // one name, one id, one set of icons for every company and language.
      name: APP_NAME,
      short_name: APP_NAME,
      id: FIELD_APP_ID,
      description,
      // The hand-off stays: it is what signs a fresh iPhone icon in.
      start_url: startUrl,
      scope: "/",
      display: "standalone",
      background_color: "#f3f6fa",
      theme_color: "#0e7490",
      orientation: "any",
      icons: APP_ICONS,
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/manifest+json",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}

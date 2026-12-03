"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { useAuth } from "@/components/providers/auth-provider";
import {
  BUILTIN_BRANDING,
  cacheBranding,
  clearStandardBrandingForCompany,
  getCachedBranding,
  versionedBrandIconUrl,
} from "@/lib/branding";
import { isFieldSessionPath } from "@/lib/auth-token";
import { isDriverOnlyAccount } from "@/lib/navigation";

function replaceLink(rel: string, href: string, sizes?: string) {
  // The manifest link is written by route metadata, so it carries no branding
  // attribute; the icons are literal tags in the root layout and do.
  const selector =
    rel === "manifest"
      ? 'link[rel="manifest"]'
      : `link[data-mse-branding="${rel}"]`;
  const link = document.head.querySelector<HTMLLinkElement>(selector);
  if (!link) return;

  if (link.href !== new URL(href, window.location.href).href) link.href = href;
  if (sizes) link.sizes = sizes;
}

export function BrandingSync() {
  const { user } = useAuth();
  const pathname = usePathname();
  const fieldSession = isFieldSessionPath(pathname);
  const driverSession = pathname === "/driver" || pathname.startsWith("/driver/");
  const driverAccount = Boolean(
    user &&
      isDriverOnlyAccount(user.portal, user.permissions, user.is_superuser),
  );
  const driverBranding = driverSession || driverAccount;
  const fieldBrandingFromLink =
    pathname === "/trace/field-activate" ||
    pathname === "/trace/field-ready" ||
    pathname === "/field-pwa-bootstrap";
  const branding =
    user?.branding ??
    getCachedBranding(fieldSession, driverBranding) ??
    BUILTIN_BRANDING;
  const company = branding.company_id;
  const name = branding.name;
  const icon = versionedBrandIconUrl(branding);

  useEffect(() => {
    if (user?.branding) {
      if (driverAccount) {
        clearStandardBrandingForCompany(user.branding.company_id);
      }
      cacheBranding(user.branding, fieldSession, driverBranding);
    }
  }, [driverAccount, driverBranding, fieldSession, user?.branding]);

  useEffect(() => {
    // These pages resolve the tenant from a one-time invitation/bootstrap
    // token in their server metadata. Do not replace that company icon with
    // the unauthenticated platform fallback during hydration.
    if (fieldBrandingFromLink && !user?.branding) return;

    // JB343 (客户 12-03 事项 21): 「所有建筑商统一使用 MSE Trace 正式图标，建筑公司
    // 的 Logo 只在系统内部显示」. The favicon, the apple-touch-icon and the
    // manifest link stay MSE Trace's as the page was rendered; only the tab's
    // title follows the company. The recycler's driver pages keep their own
    // company manifest and icon, as before (that side is unchanged).
    const driverLinks = driverBranding
      ? {
          icon,
          manifest: `/driver-manifest.webmanifest${company ? `?company=${encodeURIComponent(company)}` : ""}`,
        }
      : null;

    const applyBranding = () => {
      if (driverLinks) {
        replaceLink("icon", driverLinks.icon, "any");
        replaceLink("apple-touch-icon", driverLinks.icon, "180x180");
        replaceLink("manifest", driverLinks.manifest);
      }
      if (document.title !== name) document.title = name;
    };

    applyBranding();

    // Route metadata can be committed after React effects and replace the
    // tenant tab branding. Observe only the document head and restore it when
    // that happens; normal application renders and API calls are untouched.
    let animationFrame: number | null = null;
    const observer = new MutationObserver(() => {
      if (animationFrame !== null) return;
      animationFrame = window.requestAnimationFrame(() => {
        animationFrame = null;
        applyBranding();
      });
    });
    observer.observe(document.head, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
    };
  }, [
    company,
    driverBranding,
    fieldBrandingFromLink,
    icon,
    name,
    user?.branding,
  ]);

  return null;
}

"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef } from "react";

import { isFieldSessionPath, isStandaloneApp } from "@/lib/auth-token";
import { isPageLeaving } from "@/lib/portal";

/**
 * Whether a new release waits for the worker's next page change instead of
 * reloading the screen he is looking at (JB342 J4, 客户 12-03 事项 20: 「切换到
 * 后台再回来，页面就重新加载」). Coming back to the app fires `focus`, and the
 * release check then reloaded the page under him - on a day of releases,
 * every time. In the home-screen app and on the phone's pages the new
 * release is picked up on the next tap that changes the page instead.
 */
export function deferReleaseReload(input: { standalone: boolean; fieldPage: boolean }): boolean {
  return input.standalone || input.fieldPage;
}

const RECOVERY_COOLDOWN_MS = 30_000;
/**
 * How often an open, visible tab asks whether a new release is out.
 *
 * Nobody waits on this: it only reloads a tab onto a new release, and coming
 * back to the tab (`focus`) or a chunk from the old release failing to load
 * still does that at once. Two minutes rather than 30 s (FABLE_PERF_1008 #10).
 */
export const DEPLOYMENT_CHECK_MS = 120_000;
const RECOVERY_KEY = "mse-navigation-recovery-at";

/**
 * Recover only when an open browser still references files from an older
 * deployment. Normal navigation is left entirely to the App Router.
 */
export function NavigationRecovery({ deploymentId }: { deploymentId: string }) {
  const checkingVersion = useRef(false);
  const pathname = usePathname();
  // A new release found while the phone app was in use (`deferReleaseReload`).
  const releaseWaiting = useRef(false);
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    // The worker has just tapped to another page: load it on the new release.
    if (releaseWaiting.current && !isPageLeaving()) window.location.reload();
  }, [pathname]);
  const checkDeployment = useCallback(async () => {
    if (checkingVersion.current || deploymentId === "development") return;
    checkingVersion.current = true;
    try {
      const response = await fetch("/api/app-version", { cache: "no-store" });
      if (!response.ok) return;
      const current = (await response.json()) as { deploymentId?: string };
      if (current.deploymentId && current.deploymentId !== deploymentId) {
        if (
          deferReleaseReload({
            standalone: isStandaloneApp(),
            fieldPage: isFieldSessionPath(window.location.pathname),
          })
        ) {
          releaseWaiting.current = true;
          return;
        }
        window.location.reload();
      }
    } catch {
      // Being offline is not a reason to interrupt the current screen.
    } finally {
      checkingVersion.current = false;
    }
  }, [deploymentId]);

  useEffect(() => {
    const recoverFromVersionError = (reason: unknown) => {
      const message =
        reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason ?? "");
      if (!isVersionSkewError(message)) return;
      reloadAfterVersionSkew();
    };

    const onError = (event: ErrorEvent) => {
      const resource = event.target;
      if (
        resource instanceof HTMLScriptElement &&
        resource.src.includes("/_next/static/")
      ) {
        recoverFromVersionError("Failed to load Next.js script");
        return;
      }
      recoverFromVersionError(event.error ?? event.message);
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      recoverFromVersionError(event.reason);
    };

    window.addEventListener("error", onError, true);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("focus", checkDeployment);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkDeployment();
    }, DEPLOYMENT_CHECK_MS);
    void checkDeployment();
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("error", onError, true);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("focus", checkDeployment);
    };
  }, [checkDeployment]);

  return null;
}

function isVersionSkewError(message: string): boolean {
  return /ChunkLoadError|Loading chunk|dynamically imported module|module script|Failed to load Next\.js script|RSC payload/i.test(
    message,
  );
}

/**
 * Reload to pick up the current deployment's files, at most once every 30 s
 * per tab so a file that is truly gone cannot cause a reload loop. Also used
 * by `IntlProvider` when the translation file fails to load, which happens
 * before this component has mounted.
 */
export function reloadAfterVersionSkew(): void {
  // A full page load is already under way: the "missing" file is one that
  // load cancelled, and reloading now would bring back the page being left.
  if (isPageLeaving()) return;
  const lastRecovery = Number(window.sessionStorage.getItem(RECOVERY_KEY) ?? 0);
  if (Date.now() - lastRecovery < RECOVERY_COOLDOWN_MS) return;
  window.sessionStorage.setItem(RECOVERY_KEY, String(Date.now()));
  window.location.reload();
}

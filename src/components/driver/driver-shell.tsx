"use client";

import { Loader2, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

/**
 * The driver task link's loading and failure states.
 *
 * JB347: the old driver app's shell (a signed-in console for drivers) is gone
 * with the app itself - drivers no longer sign in, every /driver page says so
 * (`driver-retired.tsx`). What stays is used by the trip link (`driver-task`).
 */

/** Shown while a driver's own data loads. */
export function DriverLoading() {
  return (
    <div className="flex justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

/**
 * A driver on a weak signal is the normal case, not the exception, so a failed
 * load offers the obvious remedy rather than only an apology.
 */
export function DriverError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations();
  return (
    <div className="surface-panel rounded-xl px-4 py-12 text-center sm:px-6">
      <p className="text-sm font-medium text-foreground">
        {t("errors.network")}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {t("errors.networkBody")}
      </p>
      <Button
        size="lg"
        className="mt-6"
        onClick={onRetry}
      >
        <RefreshCw className="h-4 w-4" />
        {t("common.retry")}
      </Button>
    </div>
  );
}

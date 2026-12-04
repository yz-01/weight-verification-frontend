"use client";

import { Truck } from "lucide-react";
import { useTranslations } from "next-intl";

import { LanguageSwitcher } from "@/components/layout/language-switcher";

/**
 * Every old 司机 App address (/driver, /driver/jobs, /driver/[id], …) - JB347
 * (Lucas 12-04 「不能有空壳功能和不能用的功能」).
 *
 * Drivers no longer sign in (`DRIVER_LOGIN_RETIRED`): each trip has its own
 * link (/driver-task/<token>) and a machine its clock-in link
 * (/equipment-clock/<token>). The old app's pages could not be reached by
 * anybody any more, so each of them now says that one thing plainly instead
 * of a dashboard nobody can sign in to.
 */
export function DriverRetired() {
  const t = useTranslations("jb347.driverRetired");
  return (
    <main
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-6 text-center"
      data-driver-retired=""
    >
      <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
        <Truck className="size-7" />
      </span>
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <p className="text-base leading-7 text-muted-foreground">{t("body")}</p>
      <LanguageSwitcher />
    </main>
  );
}

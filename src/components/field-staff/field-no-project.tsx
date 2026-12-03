"use client";

import { Hourglass, Loader2, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import type { CurrentUser } from "@/interfaces/auth";

/**
 * Whether this phone account is on no open project now (JB342 B2): the
 * server says `field_projects: []`. A server before JB342 sends nothing, and
 * then the pages show as before.
 */
export function fieldWaitsForProject(user: Pick<CurrentUser, "is_field_staff" | "field_projects"> | null): boolean {
  return Boolean(
    user?.is_field_staff && Array.isArray(user.field_projects) && user.field_projects.length === 0,
  );
}

/**
 * The phone's waiting screen after 移出项目 from the last project (JB342 B2,
 * 客户 12-03 事项 20: 「无论员工切换项目还是被调派到其他项目，都不需要重新安装
 * 图标、重新登录或重新授权通知」).
 *
 * The phone stays signed in - same icon, same notifications - and sees and
 * hears nothing of the old project (JB245). When the office puts the person
 * on a project again, the next answer from the server (every minute, and
 * whenever the app comes to the front) shows the pages by itself; the button
 * only asks at once.
 */
export function FieldNoProject() {
  const t = useTranslations("jb342.waiting");
  const { refresh } = useAuth();
  const [checking, setChecking] = useState(false);

  return (
    <section
      className="surface-panel mx-auto grid max-w-md gap-4 rounded-xl p-6 text-center"
      data-testid="field-no-project"
    >
      <Hourglass className="mx-auto size-12 text-primary" />
      <h1 className="text-xl font-bold leading-tight">{t("title")}</h1>
      <p className="text-base leading-7">{t("body")}</p>
      <Button
        size="lg"
        variant="outline"
        className="h-12 text-base"
        disabled={checking}
        disabledReason={checking ? t("checking") : undefined}
        onClick={() => {
          setChecking(true);
          void refresh().finally(() => setChecking(false));
        }}
      >
        {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        {t("check")}
      </Button>
    </section>
  );
}

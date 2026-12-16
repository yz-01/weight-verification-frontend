"use client";

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * 客户试用阶段（Pilot Programme） (JB433, 客户 12-17 事项 11: 「请在注册及登录页面明确
 * 显示以下声明：本系统目前处于客户试用阶段（Pilot Programme），部分功能仍在持续优化与
 * 完善。」). The client's fixed wording, the one copy for every sign-in and
 * sign-up page. Two short lines, so the form stays in view on a phone.
 */
export function PilotNotice() {
  const t = useTranslations("auth");
  return (
    <p
      role="note"
      data-testid="pilot-notice"
      className="mb-4 flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-foreground"
    >
      <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">{t("pilotNotice")}</span>
    </p>
  );
}

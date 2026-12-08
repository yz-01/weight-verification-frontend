"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";

import { AuthCard } from "@/components/auth/auth-card";
import { TERMS_VERSION } from "@/lib/terms-version";

/**
 * 使用条款及隐私声明 (JB357, 客户 12-07 事项 10 第 10 点 「正式上线前，请完善使用条款
 * 及隐私声明，提供英文及马来文版本，并保留客户同意时间及条款版本记录」).
 *
 * Two parts in short sentences, in the reader's language (中文 / 繁體 / English
 * / Bahasa Melayu - the switch is in the card's header), with the version the
 * sign-up records beside the tick (`TERMS_VERSION`). Nothing here promises
 * what the product does not do: the trial as JB339 / JB358 run it, the data
 * as the tenant isolation keeps it, PDPA named for the personal data.
 */
export const TERMS_SECTIONS = {
  terms: ["use", "account", "trial", "paid", "fairUse", "service", "changes"],
  privacy: ["data", "privacy", "pdpa", "access", "keep", "contact"],
} as const;

/** Every point, in page order (`jb357.terms.points.<key>`). */
export const TERMS_POINTS = [...TERMS_SECTIONS.terms, ...TERMS_SECTIONS.privacy] as const;

export function SignupTerms() {
  const t = useTranslations("jb357.terms");
  return (
    <AuthCard
      title={t("title")}
      subtitle={t("version", { version: TERMS_VERSION })}
      footer={
        <Link href="/trace/signup" className="font-medium text-primary hover:underline">
          {t("back")}
        </Link>
      }
    >
      <div className="space-y-6 text-sm leading-6 text-foreground" data-signup-terms data-terms-version={TERMS_VERSION}>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">{t("termsTitle")}</h2>
          <ol className="list-decimal space-y-3 pl-5">
            {TERMS_SECTIONS.terms.map((point) => (
              <li key={point}>{t(`points.${point}`)}</li>
            ))}
          </ol>
        </section>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">{t("privacyTitle")}</h2>
          <ol className="list-decimal space-y-3 pl-5" start={TERMS_SECTIONS.terms.length + 1}>
            {TERMS_SECTIONS.privacy.map((point) => (
              <li key={point}>{t(`points.${point}`)}</li>
            ))}
          </ol>
        </section>
      </div>
    </AuthCard>
  );
}

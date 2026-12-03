"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";

import { AuthCard } from "@/components/auth/auth-card";

/** The points of 「使用条款及隐私说明」, in order (`jb339.terms.<key>`). */
export const TERMS_POINTS = ["use", "account", "data", "privacy", "trial", "contact"] as const;

/**
 * 「我同意使用条款及隐私说明」 (JB339): a plain page in short sentences - what the
 * account is for, whose data it is, what MSE does with the contact details,
 * and how the free trial ends.
 */
export function SignupTerms() {
  const t = useTranslations("jb339.terms");
  return (
    <AuthCard
      title={t("title")}
      subtitle={t("subtitle")}
      footer={
        <Link href="/trace/signup" className="font-medium text-primary hover:underline">
          {t("back")}
        </Link>
      }
    >
      <ol className="list-decimal space-y-3 pl-5 text-sm leading-6 text-foreground" data-signup-terms>
        {TERMS_POINTS.map((point) => (
          <li key={point}>{t(`points.${point}`)}</li>
        ))}
      </ol>
    </AuthCard>
  );
}

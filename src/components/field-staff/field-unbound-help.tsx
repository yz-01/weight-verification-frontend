"use client";

import { Copy, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useInstallIconTags } from "@/components/field-staff/install-icons";
import { Button } from "@/components/ui/button";

/**
 * A chat app's own browser (WhatsApp, WeChat, Facebook…): signing in there
 * signs in only that chat app, and it never rings. Said plainly, with the
 * link to copy into Safari.
 *
 * Until JB342 this box also told an iPhone home-screen icon to delete itself
 * and be added again (「这个主屏幕图标还没绑定」, 「这是已经删除的旧账号的图标」).
 * That advice is gone for good (客户 12-03 事项 20): the icon signs in where it
 * is, with the phone number and the PIN on the same screen.
 */
export function FieldInAppHelp() {
  const t = useTranslations("fieldAccess");
  const icons = useInstallIconTags();
  const [copied, setCopied] = useState(false);

  return (
    <div
      className="rounded-lg border border-warning/40 bg-warning/15 p-3 text-sm"
      data-unbound-reason="in-app"
    >
      <p className="flex items-center gap-2 font-semibold">
        <Smartphone className="size-4 shrink-0" />
        {t("unboundInAppTitle")}
      </p>
      <p className="mt-1 leading-6">{t.rich("unboundInAppBody", icons)}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="mt-2"
        onClick={() => {
          void navigator.clipboard
            ?.writeText(window.location.href)
            .then(() => setCopied(true))
            .catch(() => setCopied(false));
        }}
      >
        <Copy />
        {copied ? t("copied") : t("copyLink")}
      </Button>
    </div>
  );
}

"use client";

import { Check, Loader2, LogIn, Trash2, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  forgetAccount,
  keptSession,
  knownAccounts,
  type KnownAccount,
} from "@/lib/known-accounts";
import {
  keepCurrentSession,
  signInPathFor,
  switchToAccount,
} from "@/services/account-switch.service";

/**
 * 「切换账号」 (JB339, 客户 12-03 事项 17): the office accounts that signed in on
 * this computer (at most five). Choosing one switches at once while its session
 * is still good, or asks for its password; 「添加账号」 signs in another without
 * losing this one's place; 「从这台电脑移除」 forgets one - for a shared PC.
 */
export function SwitchAccountDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("jb339.switch");
  const { user } = useAuth();
  const router = useRouter();
  const [accounts, setAccounts] = useState<KnownAccount[]>(() => knownAccounts());
  const [busy, setBusy] = useState<string | null>(null);

  if (user === null) return null;
  const current = user;

  async function choose(account: KnownAccount) {
    if (account.id === current.id) {
      onOpenChange(false);
      return;
    }
    setBusy(account.id);
    const outcome = await switchToAccount(account, current);
    if (outcome === "switched") {
      // A full load: every list, project choice and notice belongs to the
      // account now in use, never the one before it.
      window.location.assign("/dashboard");
      return;
    }
    setBusy(null);
    keepCurrentSession(current);
    onOpenChange(false);
    router.push(signInPathFor(account.email));
  }

  function add() {
    keepCurrentSession(current);
    onOpenChange(false);
    router.push(signInPathFor());
  }

  function remove(account: KnownAccount) {
    forgetAccount(account.id);
    setAccounts(knownAccounts());
  }

  const listed = accounts.some((account) => account.id === current.id)
    ? accounts
    : [
        {
          id: current.id,
          email: current.email,
          name: current.full_name,
          company: current.company_name ?? null,
          lastUsedAt: 0,
        },
        ...accounts,
      ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-lg border" data-switch-accounts>
          {listed.map((account) => {
            const isCurrent = account.id === current.id;
            return (
              <li key={account.id} className="flex items-center gap-2 px-3 py-2.5">
                <button
                  type="button"
                  className="flex min-h-11 min-w-0 flex-1 flex-col items-start text-left disabled:cursor-default"
                  onClick={() => void choose(account)}
                  disabled={busy !== null}
                >
                  <span className="flex w-full items-center gap-1.5 truncate text-sm font-medium text-foreground">
                    {account.name}
                    {isCurrent && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 text-[0.6875rem] font-medium text-primary">
                        <Check className="size-3" />
                        {t("current")}
                      </span>
                    )}
                  </span>
                  <span className="w-full truncate text-xs text-muted-foreground">{account.email}</span>
                  {account.company && (
                    <span className="w-full truncate text-xs text-muted-foreground">{account.company}</span>
                  )}
                  {!isCurrent && (
                    <span className="text-[0.6875rem] text-muted-foreground">
                      {keptSession(account.id) ? t("oneTap") : t("needsPassword")}
                    </span>
                  )}
                </button>
                {busy === account.id ? (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                ) : !isCurrent ? (
                  <LogIn className="size-4 text-muted-foreground" aria-hidden />
                ) : null}
                {!isCurrent && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    title={t("remove")}
                    aria-label={t("remove")}
                    onClick={() => remove(account)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        <Button type="button" variant="outline" onClick={add} disabled={busy !== null}>
          <UserPlus className="size-4" />
          {t("add")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("sharedPcNote")}</p>
      </DialogContent>
    </Dialog>
  );
}

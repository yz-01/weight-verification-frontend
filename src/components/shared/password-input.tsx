"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ComponentProps } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A password box with an eye that shows or hides what was typed (JB357,
 * 客户 12-07 事项 10 第 9 点 「登录密码、新密码及确认密码输入栏均应提供眼睛图标，
 * 方便客户查看自己输入的密码，避免反复输错」).
 *
 * The one every password box uses: the three sign-in pages (/trace, /scrap,
 * /admin), sign-up, 重设密码 and the invitation's set-password, 修改密码,
 * 更换登录邮箱. Hidden by default; the eye says what it does next.
 */
export function PasswordInput({ className, ...props }: Omit<ComponentProps<"input">, "type">) {
  const t = useTranslations("jb357.password");
  const [shown, setShown] = useState(false);
  return (
    <div className="relative" data-slot="password-input">
      <Input {...props} type={shown ? "text" : "password"} className={cn("pr-11", className)} />
      <button
        type="button"
        onClick={() => setShown((current) => !current)}
        aria-label={shown ? t("hide") : t("show")}
        aria-pressed={shown}
        title={shown ? t("hide") : t("show")}
        data-password-eye
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

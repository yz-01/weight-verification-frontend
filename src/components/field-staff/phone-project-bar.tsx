"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { phoneProjects, setPhoneProject } from "@/lib/phone-project";
import { cn } from "@/lib/utils";

/**
 * 「现在的项目」 (JB435, 客户 12-17): one phone, several projects. Always on
 * screen, because what is recorded goes to this project; asked for once, when
 * the phone has no choice yet. A phone on one project does not have it.
 */
export function PhoneProjectBar() {
  const t = useTranslations("jb435");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const projects = phoneProjects(user);
  if (!user || projects.length === 0) return null;
  const current = user.active_project;
  const choose = (id: string) => {
    setPhoneProject(user.id, id);
    setOpen(false);
    void queryClient.invalidateQueries();
  };
  return (
    <>
      <button
        type="button"
        data-testid="phone-project-bar"
        className="mx-auto flex min-h-12 w-full max-w-2xl items-center gap-3 border-t border-sidebar-border bg-primary/10 px-4 py-2 text-left"
        onClick={() => setOpen(true)}
      >
        <Building2 className="size-5 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">{t("now")}</span>
          <span className="block truncate text-base font-semibold">
            {current ? current.project_name : t("choose")}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary">
          {t("switch")}
          <ChevronsUpDown className="size-4" />
        </span>
      </button>
      <Dialog open={open || !current} onOpenChange={setOpen}>
        <DialogContent showCloseButton={Boolean(current)} className="max-w-[calc(100%-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("help")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {projects.map((project) => {
              const on = project.id === current?.project_id;
              return (
                <button
                  key={project.id}
                  type="button"
                  aria-pressed={on}
                  data-testid="phone-project-option"
                  className={cn(
                    "flex min-h-14 items-center gap-3 rounded-lg border px-4 py-3 text-left",
                    on ? "border-primary bg-primary/10" : "hover:bg-muted/40",
                  )}
                  onClick={() => choose(project.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-base font-semibold">{project.name}</span>
                    <span className="block text-xs text-muted-foreground">{project.code}</span>
                  </span>
                  {on && <Check className="size-5 shrink-0 text-primary" />}
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

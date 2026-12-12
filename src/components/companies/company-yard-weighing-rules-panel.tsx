"use client";

/**
 * 回收场称重规则 on MSE Admin's company page (JB409, Lucas 12-12 answered B).
 *
 * 客户 12-12b 事项 4 took the three weighing rules off the recycler's own
 * 回收场 form (「所有地磅技术配置资料，请全部隐藏」); MSE sets them here, one
 * yard at a time. The server lets only MSE change them and keeps an audit row
 * with each old → new value (`/api/sites/<id>/update_weighing_rules/`).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PencilLine, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/interfaces/api";
import type { CompanyDetail } from "@/interfaces/company";
import type { RecyclingSite } from "@/interfaces/weighing";
import { updateSiteWeighingRules } from "@/services/weigh-ticket.service";
import { getSites } from "@/services/weighing.service";

export function CompanyYardWeighingRulesPanel({ company }: { company: CompanyDetail }) {
  const t = useTranslations("jb409.yardRules");
  const sites = useQuery({
    queryKey: ["sites", "weighing-rules", company.id],
    queryFn: () => getSites({ company: company.id, page_size: 100 }),
    enabled: company.type === "RECYCLER",
  });
  const [editing, setEditing] = useState<RecyclingSite | null>(null);
  if (company.type !== "RECYCLER") return null;
  const rows = sites.data?.results ?? [];
  return (
    <section id="company-yard-weighing-rules" className="scroll-mt-20 space-y-3 border-t p-4 sm:p-6" data-jb409-yard-rules>
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
          <li>{t("help.twoPass")}</li>
          <li>{t("help.storedTare")}</li>
          <li>{t("help.requiresDispatch")}</li>
          <li>{t("help.window")}</li>
        </ul>
      </div>
      <QueryFailedNote query={sites} what={t("what")} />
      {sites.isSuccess && rows.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
      <ul className="space-y-2">
        {rows.map((site) => (
          <li key={site.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2">
            <div className="min-w-0 space-y-0.5">
              <p className="font-medium">
                {site.code} · {site.name}
              </p>
              <p className="text-sm text-muted-foreground">
                {t(`mode.${site.weighing_mode}`)} · {site.requires_dispatch ? t("dispatch.true") : t("dispatch.false")} ·{" "}
                {t("windowValue", { hours: site.pairing_window_hours })}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => setEditing(site)}>
              <PencilLine className="h-4 w-4" />
              {t("edit")}
            </Button>
          </li>
        ))}
      </ul>
      {editing && <RulesDialog site={editing} companyId={company.id} onClose={() => setEditing(null)} />}
    </section>
  );
}

function RulesDialog({ site, companyId, onClose }: { site: RecyclingSite; companyId: string; onClose: () => void }) {
  const t = useTranslations("jb409.yardRules");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [mode, setMode] = useState(site.weighing_mode);
  const [requiresDispatch, setRequiresDispatch] = useState(site.requires_dispatch);
  const [hours, setHours] = useState(String(site.pairing_window_hours));
  const save = useMutation({
    mutationFn: () =>
      updateSiteWeighingRules(site.id, {
        weighing_mode: mode,
        requires_dispatch: requiresDispatch,
        pairing_window_hours: Number(hours),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sites", "weighing-rules", companyId] });
      onClose();
    },
  });
  const fieldError = (field: string) => (save.error instanceof ApiError ? save.error.fieldError(field) : undefined);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("dialogTitle", { site: site.name })}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <FieldWrapper label={t("field.mode")} required hint={mode === "TWO_PASS" ? t("help.twoPass") : t("help.storedTare")} error={fieldError("weighing_mode")}>
            <select className="native-control" value={mode} onChange={(event) => setMode(event.target.value as RecyclingSite["weighing_mode"])}>
              <option value="TWO_PASS">{t("mode.TWO_PASS")}</option>
              <option value="STORED_TARE">{t("mode.STORED_TARE")}</option>
            </select>
          </FieldWrapper>
          <FieldWrapper label={t("field.dispatch")} required hint={t("help.requiresDispatch")} error={fieldError("requires_dispatch")}>
            <select
              className="native-control"
              value={requiresDispatch ? "true" : "false"}
              onChange={(event) => setRequiresDispatch(event.target.value === "true")}
            >
              <option value="true">{t("dispatch.true")}</option>
              <option value="false">{t("dispatch.false")}</option>
            </select>
          </FieldWrapper>
          <FieldWrapper label={t("field.window")} required hint={t("help.window")} error={fieldError("pairing_window_hours")}>
            <Input type="number" min="1" inputMode="numeric" value={hours} onChange={(event) => setHours(event.target.value)} />
          </FieldWrapper>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button size="sm" requires={[[hours, t("field.window")]]} disabled={save.isPending} onClick={() => save.mutate()}>
            <Save className="h-4 w-4" />
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

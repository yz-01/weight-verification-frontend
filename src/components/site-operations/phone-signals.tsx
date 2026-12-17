"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { QueryFailedNote } from "@/components/shared/page-primitives";
import { useDateFormat } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getPhoneSignals } from "@/services/field-staff-gps.service";

/**
 * 「为什么没有显示」 (JB434, 客户 12-17): every phone on this project that is not
 * on site, and why - no position received, or one too vague to decide. The
 * client saw only 「0 人在场」 and set the fence again.
 */
export function PhoneSignals({ project }: { project?: string }) {
  const t = useTranslations("jb434");
  const dates = useDateFormat();
  const signals = useQuery({
    queryKey: ["field-staff-gps", "signals", project || "all"],
    queryFn: () => getPhoneSignals(project || undefined),
    refetchInterval: 30_000,
  });
  const rows = signals.data?.results ?? [];
  if (signals.isError) return <QueryFailedNote query={signals} what={t("title")} />;
  if (rows.length === 0) return null;
  return (
    <div className="rounded-lg border border-panel-border bg-muted/30 p-3" data-testid="phone-signals">
      <p className="text-sm font-semibold">{t("title")}</p>
      <ul className="mt-1.5 max-h-56 space-y-1.5 overflow-y-auto">
        {rows.map((row) => (
          <li key={`${row.project_id}-${row.user_id}`} className="text-sm leading-6" data-signal={row.state}>
            <span className="font-medium">{row.full_name}</span>
            {!project && <span className="text-muted-foreground"> · {row.project_name}</span>}
            <span
              className={cn(
                "ml-2",
                row.state === "vague" || row.state === "silent" ? "text-warning" : "text-muted-foreground",
              )}
            >
              {row.state === "silent"
                ? t("silent", { at: row.last_reading_at ? dates.dateTime(row.last_reading_at) : "" })
                : row.state === "vague"
                  ? row.accuracy_m
                    ? t("vague", { accuracy: Math.ceil(Number(row.accuracy_m)) })
                    : t("vagueUnknown")
                  : t(row.state)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">{t("note")}</p>
    </div>
  );
}

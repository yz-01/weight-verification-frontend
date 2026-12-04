"use client";

/**
 * 项目现场费用总览 › 人工费用 › 【查看明细】 (JB346, 客户 12-03 事项 24 「确保数据准确」).
 *
 * The card counts the days inside its dates of the 人工结算单 that are 已核对
 * or 已结算. The 人工月结单 list has no dates and shows whole months, so it
 * could never add up to the card. This lists exactly the days the card adds
 * (`counted_days`, the same server function), with their total, a line that
 * says what is listed, and a button back to every 人工月结单.
 */

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDateFormat } from "@/lib/dates";
import { getCountedLabourDays } from "@/services/labour.service";

export function CountedLabourDays({
  project,
  dateFrom,
  dateTo,
  onShowAll,
}: {
  project: string | null;
  dateFrom: string;
  dateTo: string;
  onShowAll: () => void;
}) {
  const t = useTranslations("jb346");
  const t295 = useTranslations("jb295");
  const df = useDateFormat();
  const query = useQuery({
    queryKey: ["labour", "counted-days", project, dateFrom, dateTo],
    queryFn: () => getCountedLabourDays({ project, date_from: dateFrom, date_to: dateTo }),
  });
  const data = query.data;
  return (
    <section className="space-y-3 rounded-xl border border-panel-border p-4" data-slot="labour-counted-days">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm">
          {t("countedExplain", {
            from: df.date(dateFrom),
            to: df.date(dateTo),
            count: data?.count ?? 0,
            total: data?.total ?? "—",
          })}
        </p>
        <Button size="sm" variant="outline" onClick={onShowAll} data-slot="labour-counted-show-all">
          {t("countedShowAll")}
        </Button>
      </div>
      <QueryFailedNote query={query} what={t("countedWhat")} />
      {data && data.rows.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-sm">
            <TableHeader>
              <TableRow>
                <TableHead>{t295("col.date")}</TableHead>
                <TableHead>{t295("col.person")}</TableHead>
                <TableHead>{t("countedStatement")}</TableHead>
                <TableHead className="text-right">{t295("col.normalHours")}</TableHead>
                <TableHead className="text-right">{t295("col.overtimeHours")}</TableHead>
                <TableHead className="text-right">{t295("col.dayAmount")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={`${row.statement}-${row.person_key}-${row.date}`}>
                  <TableCell className="tabular">{df.date(row.date)}</TableCell>
                  <TableCell>{row.person_name}</TableCell>
                  <TableCell>
                    {row.statement_no} · {t295(`state.${row.state}`)}
                  </TableCell>
                  <TableCell className="tabular text-right">{row.normal_hours ?? "—"}</TableCell>
                  <TableCell className="tabular text-right">{row.overtime_hours ?? "—"}</TableCell>
                  <TableCell className="tabular text-right">{row.day_amount ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : data ? (
        <p className="text-sm text-muted-foreground">{t("countedNone")}</p>
      ) : null}
    </section>
  );
}

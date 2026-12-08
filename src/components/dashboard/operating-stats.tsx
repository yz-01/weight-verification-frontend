"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { OperatingStats, OperatingStatsRow } from "@/interfaces/platform-ops";
import { useDateFormat } from "@/lib/dates";
import { getOperatingStats } from "@/services/platform-ops.service";

/** 业务类型 in the order the page lists them; "" is 「未设定」. */
export const STATS_BUSINESS_LINES = ["CONSTRUCTION", "PROPERTY", ""] as const;

/** The message key of a 业务类型 ("" is 「未设定」). */
export function businessLineKey(line: string): string {
  return `jb385.line.${line || "none"}`;
}

/**
 * MSE 总后台 · 运营统计 (JB385, 客户 12-09 事项 2: 「注册客户总数及业务类型。实际
 * 活跃客户数量。客户最后使用时间。手机端实际使用人数。试用开始及到期时间。已付费及
 * 未付费客户数量。」). The figures on the dashboard; with `full`
 * (仪表板 › 运营统计) every customer too, newest first, a row opening the
 * company. The rules are written on the page as the server counts them.
 */
export function OperatingStatsPanel({ full = false }: { full?: boolean }) {
  const t = useTranslations("jb385.stats");
  const stats = useQuery({
    queryKey: ["platform-ops", "operating-stats"],
    queryFn: getOperatingStats,
    refetchInterval: 60_000,
  });

  return (
    <section className="space-y-3" aria-labelledby="admin-operating-stats-title" data-operating-stats>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="admin-operating-stats-title" className="text-base font-semibold">
          {t("title")}
        </h2>
        {!full && (
          <Link href="/dashboard/operating" className="text-sm font-medium text-primary hover:underline">
            {t("everyCustomer")}
          </Link>
        )}
      </div>
      {stats.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-28 rounded-xl" />
          ))}
        </div>
      ) : stats.data ? (
        <OperatingStatsBody data={stats.data} full={full} />
      ) : (
        <QueryFailedNote query={stats} what={t("title")} />
      )}
    </section>
  );
}

export function OperatingStatsBody({ data, full }: { data: OperatingStats; full: boolean }) {
  const t = useTranslations("jb385.stats");
  const root = useTranslations();
  const { totals } = data;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground" data-operating-rule>
        {t("rule", { days: data.active_days })}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Tile label={t("customers")} value={totals.customers} id="customers">
          <ul className="mt-2 space-y-0.5 text-sm text-muted-foreground">
            {STATS_BUSINESS_LINES.map((line) => (
              <li key={line || "none"} className="flex justify-between gap-2" data-by-line={line || "none"}>
                <span>{root(businessLineKey(line))}</span>
                <span className="tabular-nums">{totals.by_business_line[line] ?? 0}</span>
              </li>
            ))}
          </ul>
        </Tile>
        <Tile label={t("active")} value={totals.active} id="active" />
        <Tile label={t("phoneUsers")} value={totals.phone_users} id="phone-users" />
        <Tile label={t("onTrial")} value={totals.on_trial} id="on-trial" />
        <Tile label={t("paid")} value={totals.paid} id="paid">
          <p className="mt-2 text-sm text-muted-foreground" data-unpaid>
            {t("unpaid")} <span className="tabular-nums">{totals.unpaid}</span>
          </p>
        </Tile>
      </div>
      {full && <CustomerTable rows={data.companies} />}
    </div>
  );
}

function Tile({
  label,
  value,
  id,
  children,
}: {
  label: string;
  value: number;
  id: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-h-28 surface-panel rounded-xl p-4" data-stat={id}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{value}</p>
      {children}
    </div>
  );
}

function CustomerTable({ rows }: { rows: OperatingStatsRow[] }) {
  const t = useTranslations("jb385.stats");
  const root = useTranslations();
  const df = useDateFormat();
  const router = useRouter();
  const empty = root("common.emptyValue");
  if (rows.length === 0) {
    return <p className="border-y py-8 text-center text-sm text-muted-foreground">{t("none")}</p>;
  }
  return (
    <Table data-operating-customers>
      <TableHeader>
        <TableRow>
          <TableHead>{t("col.customer")}</TableHead>
          <TableHead>{t("col.businessLine")}</TableHead>
          <TableHead>{t("col.lastUsed")}</TableHead>
          <TableHead>{t("col.phoneUsers")}</TableHead>
          <TableHead>{t("col.trialStart")}</TableHead>
          <TableHead>{t("col.trialEnd")}</TableHead>
          <TableHead>{t("col.paid")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow
            key={row.id}
            className="cursor-pointer"
            onClick={() => router.push(`/companies/${row.id}`)}
            data-customer={row.code}
          >
            <TableCell>
              <Link
                href={`/companies/${row.id}`}
                className="font-medium text-foreground hover:underline"
                onClick={(event) => event.stopPropagation()}
              >
                {row.name}
              </Link>
              <span className="block text-xs text-muted-foreground tabular-nums">{row.code}</span>
            </TableCell>
            <TableCell>{root(businessLineKey(row.business_line))}</TableCell>
            <TableCell>
              <span className="block">{row.last_used_at ? df.dateTime(row.last_used_at) : t("neverUsed")}</span>
              <StatusBadge
                label={row.active ? t("isActive") : t("notActive")}
                tone={row.active ? "positive" : "neutral"}
              />
            </TableCell>
            <TableCell className="tabular-nums">{row.phone_users}</TableCell>
            <TableCell>{row.trial_started_on ? df.date(row.trial_started_on) : empty}</TableCell>
            <TableCell>{row.trial_ends_on ? df.date(row.trial_ends_on) : empty}</TableCell>
            <TableCell>
              <StatusBadge label={row.paid ? t("paid") : t("unpaid")} tone={row.paid ? "positive" : "warning"} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

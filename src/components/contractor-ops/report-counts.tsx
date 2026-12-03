"use client";

/**
 * The counts above a report's records (JB330, 客户 12-03 事项 8 「报表中心：支持
 * 按设备、检验结果及日期筛选、统计和导出」): 设备检验's 合格 / 不合格 / 30 天内到期 /
 * 已过期 over the rows the filters left. The exported file prints the same
 * counts (the server's ``inspection_counts`` summary).
 */

import { useTranslations } from "next-intl";

export function InspectionCounts({
  counts,
}: {
  counts: { total: number; pass: number; fail: number; expiring: number; expired: number };
}) {
  const t = useTranslations("jb330.counts");
  const items: [string, number][] = [
    [t("total"), counts.total],
    [t("pass"), counts.pass],
    [t("fail"), counts.fail],
    [t("expiring"), counts.expiring],
    [t("expired"), counts.expired],
  ];
  return (
    <section className="surface-panel rounded-xl px-4 py-3 text-sm sm:px-6" data-slot="inspection-counts">
      <p className="font-semibold">{t("title")}</p>
      <dl className="mt-1 flex flex-wrap gap-x-6 gap-y-1">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

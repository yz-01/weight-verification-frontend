"use client";

/**
 * 「测试」 on a 地磅单 / 结算单 born from MSE's 测试称重 (JB365, 客户 12-07
 * 事项 18). `long` adds 「（不计入佣金账单）」 where the money is shown.
 */

import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/shared/page-primitives";

export function TestChip({ isTest, long = false }: { isTest?: boolean; long?: boolean }) {
  const words = useTranslations("jb365.chip");
  if (!isTest) return null;
  return <span data-test-chip=""><StatusBadge label={words(long ? "long" : "short")} tone="warning" /></span>;
}

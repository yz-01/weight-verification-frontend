"use client";

/**
 * The difference beside 「已收 x / 批准 y」 (JB349, 客户 12-07 事项 2: 「保留实际收货数量
 * 及超量、不足的差额」): the MR's 收货情况 on the office detail and the phone's
 * 关联申请 rows say it the same way. Over the tolerance is a warning; the
 * rest is a plain note.
 */

import { useTranslations } from "next-intl";

import { differenceWords, type ToleranceLine } from "@/lib/mr-tolerance";

/** `(line) => {kind, text} | null` in the reader's language. */
export function useExecutionDifference() {
  const t = useTranslations("jb349");
  return (line: ToleranceLine) => differenceWords(line, (key, values) => t(key, values));
}

/** The words as a small span, or nothing when the line has none. */
export function ExecutionDifference({ line }: { line: ToleranceLine }) {
  const difference = useExecutionDifference()(line);
  if (!difference) return null;
  return (
    <span
      className={
        difference.kind === "overBeyond"
          ? "ml-1.5 text-xs font-medium text-warning"
          : "ml-1.5 text-xs font-normal text-muted-foreground"
      }
      data-slot="execution-difference"
      data-difference={difference.kind}
    >
      · {difference.text}
    </span>
  );
}

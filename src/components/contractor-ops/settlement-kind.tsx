"use client";

/**
 * Which of the two settlements a screen is (JB440, 客户 2027-01-01 事项 2).
 *
 * 「垃圾清运属于支出，废料回收通常属于收入，两者应该独立结算、独立统计……两者沿用现有
 * 的未核对、准备结算、结算完毕流程，但金额独立计算、结算编号独立、历史记录独立归档。」
 *
 * One flow, one set of screens: 垃圾清运结算 (every screen's default) and
 * 废料处理结算. The screens read their words through `useSettlementWords`,
 * which takes 废料处理's own (`scrapSettlement.<namespace>.<key>`) where it has
 * one and the shared word otherwise.
 */

import { useTranslations } from "next-intl";
import { createContext, useContext, useMemo } from "react";

import type { DisposalClearanceKind } from "@/interfaces/contractor-ops";

const SettlementKind = createContext<DisposalClearanceKind>("GARBAGE");

export const SettlementKindProvider = SettlementKind.Provider;

export const useSettlementKind = (): DisposalClearanceKind => useContext(SettlementKind);

type Words = ReturnType<typeof useTranslations>;

/** `useTranslations(namespace)` in the words of the settlement shown, or of `kind` when given. */
export function useSettlementWords(namespace: string, kind?: DisposalClearanceKind): Words {
  const shown = useSettlementKind();
  const shared = useTranslations(namespace);
  const scrap = useTranslations("scrapSettlement");
  const isScrap = (kind ?? shown) === "SCRAP";
  // One function for as long as the words stay: the lists build columns from it.
  return useMemo(() => {
    if (!isScrap) return shared;
    const own = (key: string) => `${namespace}.${key}`;
    const words = (key: string, values?: Parameters<Words>[1]) =>
      scrap.has(own(key)) ? scrap(own(key), values) : shared(key, values);
    return Object.assign(words, { has: (key: string) => scrap.has(own(key)) || shared.has(key) }) as unknown as Words;
  }, [isScrap, namespace, scrap, shared]);
}

"use client";

import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ClearanceStatsBar } from "@/components/contractor-ops/clearance-stats-bar";
import { DISPATCH_STATE_TONE } from "@/components/dispatches/dispatches";
import { ViewDispatch } from "@/components/dispatches/view-dispatch";
import { useAuth } from "@/components/providers/auth-provider";
import { LoadFailed, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useClearSearchParam } from "@/hooks/use-url-selection";
import { useDateFormat } from "@/lib/dates";
import { getDispatch, getDispatchSummary, getDispatches } from "@/services/contractor.service";

/*
 * JB405 (客户 12-12 事项 8): 「请取消「废料订单」栏目及相关名称。…废料订单与环保材料
 * 处理属于同一业务流程，无需重复设置。请统一归入现有…流程，相关通知、页面跳转、业务
 * 记录及报表同步调整，保留原有业务资料及数据关联。」
 *
 * A builder's 废料订单 page is gone; what it offered is on 环保材料出场申请:
 *
 * - each order is its application's 回收订单 (【追踪】 → 回收订单详情, and from
 *   there 【查看回收订单】 opens the whole order: status, timeline, driver,
 *   weighbridge, settlement, payments, 扣杂, its PDF and export);
 * - the order's own statistics line - 笔数 / 车次 / 过磅, never added to 垃圾清运
 *   (11-23b: 「与工地清运及废料处理业务分开管理和统计」) - with 「ESG 统计」 at
 *   its right end (JB249);
 * - the orders made directly before applications existed (read-only since
 *   2026-10-09, no application to open them from) under 「以前的订单」;
 * - an old link or notice (`/dispatches/<id>` → `?dispatch=<id>`) opens the
 *   order's application, or an old order itself.
 */

/** The whole order in its own window, over 环保材料出场申请. */
export function RecyclingOrderWindow({ id, onClose }: { id: string; onClose: () => void }) {
  return <ViewDispatch id={id} presentation="dialog" onClose={onClose} />;
}

/**
 * `?dispatch=<order>`: the order's application opens (`openRecord`); an order
 * with none - made directly before applications, or one this reader cannot
 * load - opens in its own window, which says what is wrong if it cannot load.
 * The parameter comes out once handled, so the same link works again later.
 */
export function useLinkedRecyclingOrder(openRecord: (recordId: string) => void) {
  const linkedId = useSearchParams().get("dispatch");
  const clear = useClearSearchParam("dispatch");
  const [orderId, setOrderId] = useState<string | null>(null);
  const linked = useQuery({
    queryKey: ["waste-outgoing", "linked-order", linkedId],
    queryFn: () => getDispatch(linkedId as string),
    enabled: Boolean(linkedId),
    retry: false,
  });
  const handled = useRef("");
  useEffect(() => {
    if (!linkedId) handled.current = "";
  }, [linkedId]);
  useEffect(() => {
    const order = linked.data;
    if (!linkedId || handled.current === linkedId) return;
    if (!order && !linked.isError) return;
    if (order && order.id !== linkedId) return;
    const timer = window.setTimeout(() => {
      handled.current = linkedId;
      clear();
      if (order?.source_record_id) openRecord(order.source_record_id);
      else setOrderId(linkedId);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [clear, linked.data, linked.isError, linkedId, openRecord]);
  return [orderId, setOrderId] as const;
}

/** 「回收订单：N 笔 · N 车次 · 过磅 N kg」 and 「ESG 统计」, for those who may see orders. */
export function RecyclingOrderStats({ project }: { project: string }) {
  const t = useTranslations("wasteClearance");
  const { can } = useAuth();
  const filters = project ? { project } : {};
  const summary = useQuery({
    queryKey: ["dispatches", "summary", "waste-orders", filters],
    queryFn: () => getDispatchSummary(filters),
    enabled: can("dispatch.view"),
  });
  if (!can("dispatch.view")) return null;
  const figures = summary.data?.clearance_totals;
  return (
    <>
      <QueryFailedNote query={summary} what={t("kind.dispatch")} />
      <ClearanceStatsBar>
        {figures && (
          <p data-recycling-order-totals="">
            {t("totals.dispatches", {
              records: figures.records,
              trips: figures.trips,
              weight: figures.weighed_kg,
            })}
          </p>
        )}
      </ClearanceStatsBar>
    </>
  );
}

/**
 * 「以前的订单（N）」: shown only while there are any. Opens the list of orders
 * made directly before applications existed; a row opens the order.
 */
export function OldRecyclingOrders({ onOpen }: { onOpen: (orderId: string) => void }) {
  const t = useTranslations("jb405");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const count = useQuery({
    queryKey: ["dispatches", "legacy", "count"],
    queryFn: () => getDispatches({ legacy: "1", page_size: 1 }),
    enabled: can("dispatch.view"),
  });
  const rows = useQuery({
    queryKey: ["dispatches", "legacy", "list"],
    queryFn: () => getDispatches({ legacy: "1", page_size: 100 }),
    enabled: open,
  });
  const total = count.data?.count ?? 0;
  if (!can("dispatch.view")) return null;
  // Could not count them: say so, rather than hiding the button in silence.
  if (count.isError) return <QueryFailedNote query={count} what={t("oldOrders.title")} />;
  if (total === 0) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-old-recycling-orders="">
        <History className="size-4" />
        {t("oldOrders.button", { count: total })}
      </Button>
      {open && (
        <Dialog open onOpenChange={(next) => !next && setOpen(false)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{t("oldOrders.title")}</DialogTitle>
              <DialogDescription>{t("oldOrders.help")}</DialogDescription>
            </DialogHeader>
            {rows.isError ? (
              <LoadFailed onRetry={() => void rows.refetch()} />
            ) : rows.isLoading ? (
              <Skeleton className="h-32 w-full" />
            ) : (
              <ul className="divide-y rounded-lg border">
                {(rows.data?.results ?? []).map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50"
                      onClick={() => {
                        setOpen(false);
                        onOpen(row.id);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium">{row.dispatch_no}</span>
                        <span className="block text-xs text-muted-foreground">
                          {[row.project_name, row.created_at ? df.dateTime(row.created_at) : ""]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      <StatusBadge
                        label={tRoot(`dispatches.state.${row.state}`)}
                        tone={DISPATCH_STATE_TONE[row.state]}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

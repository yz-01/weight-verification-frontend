"use client";

/**
 * 总部大屏's 【费用日期】 (JB422, 客户 12-14b 事项 7 二: 「支持按项目切换、费用日期
 * 筛选」). The wall plays by itself (项目 one after the other, JB291 一), so the
 * project is switched by the loop and by 大屏展示设定; the cost dates are
 * chosen here: 开始 / 结束日期, or 【项目开始至今】 (the default). Kept in this
 * browser, so the wall keeps them after a reload; the button sits with the
 * corner buttons and hides with them.
 */

import { CalendarRange } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState, useSyncExternalStore } from "react";

import { WallControl } from "@/components/dashboard/wall-screen";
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

export interface WallCostRange {
  from: string;
  to: string;
}

export const WALL_COST_RANGE_KEY = "mse.wall.cost-range";
const EMPTY: WallCostRange = { from: "", to: "" };
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: WallCostRange = EMPTY;

/** The stored range; empty dates read as 「项目开始至今」. */
export function readWallCostRange(raw: string | null): WallCostRange {
  if (!raw) return EMPTY;
  try {
    const value = JSON.parse(raw) as Partial<WallCostRange>;
    const day = (text: unknown) => (typeof text === "string" && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : "");
    const range = { from: day(value.from), to: day(value.to) };
    return range.from && range.to && range.from > range.to ? EMPTY : range;
  } catch {
    return EMPTY;
  }
}

function snapshot(): WallCostRange {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(WALL_COST_RANGE_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = readWallCostRange(raw);
  }
  return cached;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useWallCostRange(): [WallCostRange, (range: WallCostRange) => void] {
  const range = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const save = useCallback((next: WallCostRange) => {
    window.localStorage.setItem(WALL_COST_RANGE_KEY, JSON.stringify(next));
    listeners.forEach((listener) => listener());
  }, []);
  return [range, save];
}

export function WallCostRangeButton({ range, onChange }: { range: WallCostRange; onChange: (range: WallCostRange) => void }) {
  const w = useTranslations("jb422");
  const t259 = useTranslations("jb259");
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WallCostRange>(range);
  const wrong = Boolean(draft.from && draft.to && draft.from > draft.to);
  return (
    <>
      <WallControl
        onClick={() => {
          setDraft(range);
          setOpen(true);
        }}
        data-wall-cost-range
      >
        <CalendarRange className="size-[1.4rem]" aria-hidden />
        {w("wallCostDates")}
      </WallControl>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{w("wallCostDates")}</DialogTitle>
            <DialogDescription>{w("wallCostDatesHelp")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              {t259("filter.dateFrom")}
              <Input type="date" value={draft.from} max={draft.to || undefined} onChange={(event) => setDraft((old) => ({ ...old, from: event.target.value }))} />
            </label>
            <label className="grid gap-1 text-sm">
              {t259("filter.dateTo")}
              <Input type="date" value={draft.to} min={draft.from || undefined} onChange={(event) => setDraft((old) => ({ ...old, to: event.target.value }))} />
            </label>
          </div>
          {wrong ? <p className="text-sm text-destructive" role="alert">{w("costRangeWrong")}</p> : null}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onChange(EMPTY);
                setOpen(false);
              }}
            >
              {w("costWhole")}
            </Button>
            <Button
              type="button"
              disabled={wrong}
              disabledReason={w("costRangeWrong")}
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              {w("wallCostApply")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

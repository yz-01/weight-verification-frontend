"use client";

/**
 * JB326 (客户 12-03 事项 4) 「历史」 on the phone's bell: every notice of this
 * worker - waiting, confirmed, closed, removed - newest first, read-only.
 * A keyword (title, message or record number) and a 类别 narrow it; a row
 * opens what it is about, as the waiting list does.
 *
 * 「所有已读、已处理及历史通知都应该保留，并支持按日期、类别及关键词搜索，方便日后追溯。」
 */

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { NotificationRow } from "@/interfaces/platform-ops";
import { useDateFormat } from "@/lib/dates";
import { getNotificationHistoryGroups, getNotifications } from "@/services/platform-ops.service";

const STEP = 30;

export function NoticeHistoryList({ onOpen }: { onOpen: (notification: NotificationRow) => void }) {
  const t = useTranslations();
  const t326 = useTranslations("jb326");
  const df = useDateFormat();
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [shown, setShown] = useState(STEP);
  // query-failure: without its categories the filter offers 「全部类别」 only; the list itself says when it fails
  const groups = useQuery({
    queryKey: ["notifications", "history-groups"],
    queryFn: getNotificationHistoryGroups,
  });
  const list = useQuery({
    queryKey: ["notifications", "phone-history", search.trim(), group, dateFrom, dateTo, shown],
    queryFn: () =>
      getNotifications(
        {
          history: "1",
          search: search.trim() || undefined,
          group: group || undefined,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          sort_by: "created_at",
          sort_order: "desc",
          page_size: shown,
        },
        { silent: true },
      ),
  });
  const rows = list.data?.results ?? [];
  return (
    <div className="space-y-2 px-4 py-3" data-slot="notice-history">
      <Input
        type="search"
        value={search}
        placeholder={t326("phoneSearch")}
        aria-label={t326("phoneSearch")}
        onChange={(event) => {
          setSearch(event.target.value);
          setShown(STEP);
        }}
      />
      <select
        className="h-10 w-full rounded-md border bg-background px-2 text-sm"
        value={group}
        aria-label={t326("group")}
        onChange={(event) => {
          setGroup(event.target.value);
          setShown(STEP);
        }}
        data-slot="notice-history-group"
      >
        <option value="">{t326("allGroups")}</option>
        {(groups.data ?? []).map((each) => (
          <option key={each.code} value={each.code}>
            {each.label}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-0.5 text-xs text-muted-foreground">
          <span>{t326("dateFrom")}</span>
          <Input
            type="date"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              setShown(STEP);
            }}
          />
        </label>
        <label className="space-y-0.5 text-xs text-muted-foreground">
          <span>{t326("dateTo")}</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              setShown(STEP);
            }}
          />
        </label>
      </div>
      {list.isError ? (
        <p className="py-6 text-center text-sm text-destructive">{t("notifications.listFailed")}</p>
      ) : rows.length === 0 && !list.isLoading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t326("empty")}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                className="flex w-full flex-col items-start gap-0.5 py-2.5 text-left"
                onClick={() => onOpen(row)}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{row.title}</span>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-2xs text-muted-foreground">
                    {row.is_removed ? t326("removed") : t(`notifications.state.${row.state}`)}
                  </span>
                </span>
                <span className="line-clamp-2 text-xs leading-5 text-muted-foreground">{row.message}</span>
                <span className="text-2xs text-muted-foreground">
                  {df.dateTime(row.created_at)}
                  {row.group_label ? ` · ${row.group_label}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(list.data?.count ?? 0) > rows.length ? (
        <Button variant="outline" className="w-full" onClick={() => setShown((value) => value + STEP)}>
          {t326("more")}
        </Button>
      ) : null}
    </div>
  );
}

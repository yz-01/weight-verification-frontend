"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { clickOpensRow } from "@/components/shared/inside-row-control";
import { LoadFailed } from "@/components/shared/page-primitives";
import { PhotoLink } from "@/components/shared/photo-link";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AdminReportFilters, ClearanceRecord } from "@/interfaces/admin-report";
import { NOT_LIVE } from "@/lib/live-refresh";
import { getClearanceRecords } from "@/services/admin-report.service";

/** The statuses a clearance job can show (`DisposalRequestStatus`). */
export const CLEARANCE_STATUSES = [
  "REQUESTED",
  "PENDING_HQ",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "AWAITING_CONFIRMATION",
  "RETURNED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
] as const;

/**
 * 垃圾清运报表 / 废料处理报表's records (JB437, 客户 12-18: 「支持原始记录及相关证据
 * 追溯」). Every company's figures; a company that has not opened 「允许 MSE 查看」
 * shows its trips and weight only (「保持原有公司数据隔离及授权机制」). A row opens its
 * lorries and photographs.
 */
export function ClearanceRecords({ filters }: { filters: AdminReportFilters }) {
  const t = useTranslations("jb437");
  const common = useTranslations("common");
  const format = useFormatter();
  const [open, setOpen] = useState<ClearanceRecord | null>(null);
  const records = useQuery({
    queryKey: ["admin-reports", "clearance", filters],
    queryFn: () => getClearanceRecords(filters),
    meta: NOT_LIVE,
  });
  const rows = records.data?.results ?? [];
  const kg = (value: string | null) =>
    value === null ? "—" : `${format.number(Number(value), { maximumFractionDigits: 2 })} kg`;
  const status = (value: string) =>
    (CLEARANCE_STATUSES as readonly string[]).includes(value) ? t(`status.${value}`) : value;

  return (
    <section className="surface-panel rounded-xl" data-testid="clearance-records">
      <div className="border-b border-panel-border px-4 py-3">
        <h2 className="panel-title">{t("records")}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{t("recordsHelp")}</p>
      </div>
      {records.isError ? (
        <LoadFailed what={t("records")} onRetry={() => void records.refetch()} className="p-4" />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("column.reference_no")}</TableHead>
                <TableHead>{t("column.company_name")}</TableHead>
                <TableHead>{t("column.state")}</TableHead>
                <TableHead>{t("column.project_name")}</TableHead>
                <TableHead>{t("column.created_at")}</TableHead>
                <TableHead>{t("column.status")}</TableHead>
                <TableHead className="text-right">{t("column.trip_total")}</TableHead>
                <TableHead className="text-right">{t("column.weight_kg")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.id}
                  className="cursor-pointer align-top"
                  data-closed={row.platform_closed ? "true" : "false"}
                  onClick={(event) => {
                    if (clickOpensRow(event)) setOpen(row);
                  }}
                >
                  <TableCell className="font-medium">
                    {row.platform_closed ? (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <Lock className="size-3.5" />
                        {t("hidden")}
                      </span>
                    ) : (
                      row.reference_no
                    )}
                  </TableCell>
                  <TableCell>{row.company_name}</TableCell>
                  <TableCell>{row.state || "—"}</TableCell>
                  <TableCell>{row.project_name ?? "—"}</TableCell>
                  <TableCell className="tabular-nums">{row.created_at}</TableCell>
                  <TableCell>{status(row.status)}</TableCell>
                  <TableCell className="text-right tabular-nums">{row.trip_total}</TableCell>
                  <TableCell className="text-right tabular-nums">{kg(row.weight_kg)}</TableCell>
                </TableRow>
              ))}
              {records.isLoading && (
                <TableRow>
                  <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                    {common("loading")}
                  </TableCell>
                </TableRow>
              )}
              {!records.isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                    {t("empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {open && (
        <Dialog open onOpenChange={(next) => !next && setOpen(null)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{open.platform_closed ? open.company_name : open.reference_no}</DialogTitle>
              <DialogDescription>
                {[open.company_name, open.project_name, open.created_at].filter(Boolean).join(" · ")}
              </DialogDescription>
            </DialogHeader>
            {open.platform_closed ? (
              <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">
                <Lock className="mt-0.5 size-4 shrink-0" />
                {t("closedHelp")}
              </p>
            ) : (
              <div className="space-y-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("trip.seq")}</TableHead>
                      <TableHead>{t("trip.plate")}</TableHead>
                      <TableHead>{t("trip.do")}</TableHead>
                      <TableHead className="text-right">{t("trip.weight")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(open.trips ?? []).map((trip) => (
                      <TableRow key={trip.seq}>
                        <TableCell>{t("trip.number", { seq: trip.seq })}</TableCell>
                        <TableCell>{trip.vehicle_plate || "—"}</TableCell>
                        <TableCell>{trip.do_no || "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{kg(trip.weight_kg)}</TableCell>
                      </TableRow>
                    ))}
                    {(open.trips ?? []).length === 0 && (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground">
                          {t("noTrips", { trips: open.trip_total, weight: kg(open.weight_kg) })}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <div>
                  <p className="mb-2 text-sm font-semibold">{t("photos", { count: open.photos?.length ?? 0 })}</p>
                  {(open.photos ?? []).length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t("noPhotos")}</p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {(open.photos ?? []).map((photo, index) => (
                        <PhotoLink
                          key={photo.url}
                          href={photo.url}
                          image
                          label={open.reference_no ?? ""}
                          photos={(open.photos ?? []).map((item) => ({ url: item.url, label: open.reference_no ?? "" }))}
                          index={index}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={photo.url} alt="" className="aspect-square w-full rounded-md object-cover" />
                        </PhotoLink>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

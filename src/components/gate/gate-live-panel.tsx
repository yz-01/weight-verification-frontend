"use client";

/**
 * 地磅门口 · 实时称重 (JB413, 客户 12-14 图10 「实时称重过程（自动上传云端）·
 * 数据每2秒自动上传」).
 *
 * What the weighbridge reads right now - the indicator's latest reading as a
 * big number, 「重量稳定 / 重量变动中」, whether the indicator is still heard
 * (「正常 / 断线（最后收到 …）」) - and beside it each camera's latest picture
 * with its time. Polled every 2 seconds; nothing here is typed or pulled from a
 * device (the indicator and the cameras push, the platform only reads). No
 * video: a camera that sent nothing yet says so calmly.
 */

import { useQuery } from "@tanstack/react-query";
import { Camera, Gauge } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { PhotoLink } from "@/components/shared/photo-link";
import type { GateLive } from "@/interfaces/weigh-ticket";
import { useDateFormat } from "@/lib/dates";
import { getGateLive } from "@/services/weigh-ticket.service";

export const GATE_LIVE_POLL_MS = 2000;

export function GateLivePanel({ scaleId }: { scaleId: string }) {
  const t = useTranslations();
  const live = useQuery({
    queryKey: ["gate-live", scaleId],
    queryFn: () => getGateLive(scaleId),
    enabled: scaleId !== "",
    refetchInterval: GATE_LIVE_POLL_MS,
  });
  return (
    <section className="surface-panel space-y-3 rounded-xl p-4 sm:p-5" data-jb413-gate-live>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="panel-title">{t("jb413.gate.title")}</h3>
        <p className="text-xs text-muted-foreground">{t("jb413.gate.hint")}</p>
      </div>
      {live.isError && !live.data ? (
        <LoadFailed onRetry={() => void live.refetch()} />
      ) : live.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : live.data ? (
        <GateLiveBody data={live.data} />
      ) : null}
    </section>
  );
}

export function GateLiveBody({ data }: { data: GateLive }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const reading = data.reading;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="space-y-2 rounded-lg border p-4" data-jb413-live-weight>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Gauge className="size-4" />
          {t("jb413.gate.weight")}
        </p>
        {reading ? (
          <>
            <p className="tabular text-5xl font-semibold leading-none text-foreground">
              {formatter.number(Number(reading.weight_kg), { maximumFractionDigits: 0 })}
              <span className="ml-2 text-xl font-medium text-muted-foreground">kg</span>
            </p>
            <StatusBadge
              label={reading.stable ? t("jb413.gate.stable") : t("jb413.gate.moving")}
              tone={reading.stable ? "positive" : "warning"}
            />
          </>
        ) : (
          <p className="text-base text-muted-foreground">{t("jb413.gate.noReading")}</p>
        )}
        <p className="text-sm" data-jb413-live-comm>
          <span className="text-muted-foreground">{t("jb413.gate.comm")}：</span>
          {data.online ? (
            <span className="font-medium text-success">● {t("jb413.gate.online")}</span>
          ) : (
            <span className="font-medium text-warning">
              ●{" "}
              {data.last_heard_at
                ? t("jb413.gate.offline", { time: df.precise(data.last_heard_at) })
                : t("jb413.gate.offlineNever")}
            </span>
          )}
        </p>
      </div>
      <div className="space-y-2" data-jb413-live-cameras>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Camera className="size-4" />
          {t("jb413.gate.cameras")}
        </p>
        {data.cameras.length === 0 ? (
          <div className="flex min-h-24 items-center justify-center rounded-lg border border-dashed bg-muted/40 text-sm text-muted-foreground">
            {t("jb413.gate.noCamera")}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {data.cameras.map((camera) => {
              const label = t(`jb413.gate.camera.${camera.view}`);
              return (
                <figure key={camera.key} className="min-w-0 space-y-1" data-jb413-live-camera={camera.view}>
                  {camera.photo?.url ? (
                    <PhotoLink href={camera.photo.url} label={label} image>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a camera's signed link, not a static asset */}
                      <img
                        src={camera.photo.url}
                        alt={label}
                        className="aspect-video w-full rounded-lg bg-muted object-cover ring-1 ring-panel-border"
                      />
                    </PhotoLink>
                  ) : (
                    <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed bg-muted/40 text-xs text-muted-foreground">
                      {t("jb413.gate.noPhotoYet")}
                    </div>
                  )}
                  <figcaption className="truncate text-xs text-muted-foreground">
                    {label}
                    {camera.photo ? ` · ${df.precise(camera.photo.captured_at)}` : ""}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

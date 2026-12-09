"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { History, LocateFixed, MapPinned, RefreshCw, UserRound } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { LocationMap, type LocationMapZone } from "@/components/shared/location-map";
import { FieldWrapper, FilterBar, ListHeader, LoadFailed, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { useOnProjectChange, usePageProject, useProjectBoxShown } from "@/components/providers/current-project-provider";
import { LocationDenialSteps } from "@/components/field-staff/location-denial-help";
import { WorkforcePresencePanel } from "@/components/site-operations/workforce-presence-panel";
import { OnSiteMap, useOnSitePositions } from "@/components/site-operations/on-site-map";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError } from "@/interfaces/api";
import type { Project } from "@/interfaces/contractor";
import type { FieldStaffPosition } from "@/interfaces/site-operations";
import type { SiteGeofence } from "@/interfaces/site-access";
import { useDateFormat } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getProjects } from "@/services/contractor.service";
import {
  getFieldStaffLastPositions,
  getFieldStaffRouteHistory,
  recordFieldStaffPosition,
  stopFieldStaffLocationSharing,
} from "@/services/field-staff-gps.service";
import { getSiteGeofences, getSiteLocationPolicy } from "@/services/site-access.service";

/**
 * What office sharing does when the project changes under it - the top bar
 * moved, which the page's own handlers never see (B13 audit #5): stop on the
 * project it was posting to, so that project's presence closes, and start
 * again on the new one (not on 全部项目, which is no project to post to).
 * Null while not sharing, or when the project did not change.
 */
export function sharingHandOver(
  sharedTo: string | null,
  next: string,
): { stop: string; start: boolean } | null {
  if (sharedTo === null || sharedTo === next) return null;
  return { stop: sharedTo, start: Boolean(next) };
}

export function FieldStaffGps({
  managedAutomatically = false,
}: {
  managedAutomatically?: boolean;
}) {
  const t = useTranslations();
  const dates = useDateFormat();
  const { can, user } = useAuth();
  const searchParams = useSearchParams();
  const requestedProjectId = searchParams.get("project") ?? "";
  const requestedUserId = searchParams.get("user") ?? "";
  const queryClient = useQueryClient();
  const [tab, setTab] = useState(requestedUserId ? "history" : "live");
  // In the office both tabs are on the top bar's 「当前项目」 (B13); the
  // field app's Location tab keeps its own choice.
  const [projectId, setProjectId] = usePageProject(requestedProjectId);
  const projectBoxShown = useProjectBoxShown("filter");
  const [sharing, setSharing] = useState(false);
  const [sharingError, setSharingError] = useState("");
  /**
   * Whether sharing stopped because the phone refused, rather than
   * because it could not get a fix. Only the refusal has a switch the
   * reader can move, and only then are the settings steps any use.
   */
  const [sharingRefused, setSharingRefused] = useState(false);
  const [historyProjectId, setHistoryProjectId] = usePageProject(requestedProjectId);
  const [historySelection, setHistorySelection] = useState(
    requestedProjectId && requestedUserId
      ? `${requestedProjectId}:${requestedUserId}`
      : "",
  );
  // A person picked on one project is not on the next one's list.
  useOnProjectChange(historyProjectId, () => setHistorySelection(""));
  const watchId = useRef<number | null>(null);
  const lastSentAt = useRef(0);
  /** The project this browser's positions are going to, while sharing. */
  const sharedTo = useRef<string | null>(null);

  /**
   * Whether this reader may watch other people's positions.
   *
   * The field app puts this same screen on a worker's Location tab, and none
   * of the queries below used to check first - so a role without the
   * permission fired all of them anyway and got a red "you do not have
   * permission to perform this action" over a page that otherwise looked
   * fine, with no clue which of six calls it came from (2026-09-05).
   *
   * Not firing is also the honest answer: a worker who may not watch the
   * workforce should see the part that is theirs - whether their own phone is
   * sharing - and nothing where the roster would be.
   */
  const mayWatch = can("field_position.view");

  /**
   * Whether the location policy may be read at all.
   *
   * This one is not gated on `mayWatch`, because the endpoint deliberately
   * accepts three different permissions: a worker reads the policy to know
   * whether their own phone should be sharing, a manager to draw the fences,
   * a settings reader to edit them. Gating it on the watch permission alone
   * would refuse the worker their own half of the screen.
   *
   * It does have to be gated on *something*, though. The menu entry for this
   * screen is gated by the subscription feature and by no permission at all,
   * so a role holding none of the three could open it, fire this one
   * ungated call, and get a red "you do not have permission to perform this
   * action" - the last surviving source of the toast in the user's report,
   * after the other six calls were gated (2026-09-05).
   */
  const mayReadPolicy =
    mayWatch || can("field_position.submit") || can("company_settings.view");

  const projects = useQuery({
    queryKey: ["projects", "field-gps-options"],
    queryFn: () => getProjects({ page_size: 100 }),
    enabled: mayWatch,
  });
  // 实时: the people on site now (open 进场), at their newest point inside
  // the fence - the same rows the map below draws (2026-10-10).
  const live = useOnSitePositions(projectId, mayWatch);
  const record = useMutation({
    mutationFn: recordFieldStaffPosition,
    onSuccess: () => {
      setSharingError("");
      void queryClient.invalidateQueries({ queryKey: ["field-staff-gps"] });
    },
    onError: (error) => {
      stopWatcher();
      setSharingError(
        error instanceof ApiError ? error.message : t("errors.generic"),
      );
    },
  });
  const geofences = useQuery({
    queryKey: ["site-geofences", "gps-map"],
    queryFn: () => getSiteGeofences({ page_size: 200, is_active: true }),
    enabled: mayWatch,
  });
  const locationPolicy = useQuery({
    queryKey: ["site-location-policy"],
    queryFn: () => getSiteLocationPolicy(),
    enabled: mayReadPolicy,
  });
  const lastPositions = useQuery({
    queryKey: ["field-staff-gps", "last", historyProjectId],
    queryFn: () =>
      getFieldStaffLastPositions({
        page_size: 100,
        ...(historyProjectId ? { project: historyProjectId } : {}),
      }),
    enabled: mayWatch,
  });
  // Whichever list this tab shows, the refresh button waits on that one.
  const refreshing = tab === "live" ? live.isFetching : lastPositions.isFetching;
  const lastRows = useMemo(
    () => lastPositions.data?.results ?? [],
    [lastPositions.data?.results],
  );
  const selectedLastPosition = useMemo(
    () =>
      historySelection
        ? lastRows.find(
            (position) =>
              `${position.project}:${position.user}` === historySelection,
          )
        : lastRows[0],
    [historySelection, lastRows],
  );
  const history = useQuery({
    queryKey: [
      "field-staff-gps",
      "history",
      selectedLastPosition?.project,
      selectedLastPosition?.user,
    ],
    queryFn: () =>
      getFieldStaffRouteHistory(selectedLastPosition!.project, {
        user: selectedLastPosition!.user,
        page_size: 100,
        sort_by: "original_occurred_at",
        sort_order: "asc",
      }),
    enabled: mayWatch && Boolean(selectedLastPosition),
  });
  const stop = useMutation({
    mutationFn: stopFieldStaffLocationSharing,
    onSuccess: () => {
      setSharingError("");
      void queryClient.invalidateQueries({ queryKey: ["field-staff-gps"] });
    },
    onError: (error) => {
      setSharingError(
        error instanceof ApiError ? error.message : t("errors.generic"),
      );
    },
  });

  const selectedHistoryProject = useMemo(
    () => projects.data?.results.find((project) => project.id === historyProjectId),
    [historyProjectId, projects.data?.results],
  );
  const historyPositions = useMemo(
    () => history.data?.results ?? [],
    [history.data?.results],
  );
  const historyMarkers = useMemo(
    () =>
      lastRows.filter(hasVisibleCoordinates).map((position) => ({
        id: `${position.project}:${position.user}`,
        latitude: Number(position.latitude),
        longitude: Number(position.longitude),
        label: position.user_name,
        detail: `${position.project_name} · ${dates.dateTime(position.original_occurred_at)}`,
        tone:
          position.geofence_result === "OUTSIDE"
            ? ("danger" as const)
            : position.event_type === "SHARING_STOPPED" || position.is_stale
              ? ("warning" as const)
              : ("positive" as const),
        stale: position.event_type === "SHARING_STOPPED" || position.is_stale,
        icon: "person" as const,
      })),
    [dates, lastRows],
  );
  const historyPaths = useMemo(() => {
    if (!selectedLastPosition) return [];
    const points = historyPositions
      .filter((position) => position.event_type !== "SHARING_STOPPED" && hasVisibleCoordinates(position))
      .map(
        (position) =>
          [Number(position.latitude), Number(position.longitude)] as [number, number],
      );
    return points.length > 1
      ? [{
          id: `${selectedLastPosition.project}:${selectedLastPosition.user}`,
          points,
          label: selectedLastPosition.user_name,
        }]
      : [];
  }, [historyPositions, selectedLastPosition]);
  const historyZones = useMemo(
    () =>
      buildZones(
        geofences.data?.results ?? [],
        projects.data?.results ?? [],
        lastRows,
        historyProjectId,
      ),
    [
      geofences.data?.results,
      historyProjectId,
      lastRows,
      projects.data?.results,
    ],
  );
  const historyCenter = useMemo<[number, number] | undefined>(() => {
    if (selectedHistoryProject?.latitude && selectedHistoryProject.longitude) {
      return [
        Number(selectedHistoryProject.latitude),
        Number(selectedHistoryProject.longitude),
      ];
    }
    if (selectedLastPosition && hasVisibleCoordinates(selectedLastPosition)) {
      return [
        Number(selectedLastPosition.latitude),
        Number(selectedLastPosition.longitude),
      ];
    }
    return undefined;
  }, [selectedHistoryProject, selectedLastPosition]);

  useEffect(() => {
    return () => {
      if (watchId.current !== null) {
        navigator.geolocation.clearWatch(watchId.current);
      }
    };
  }, []);

  function stopWatcher() {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
    sharedTo.current = null;
    setSharing(false);
  }

  function stopSharing() {
    // The project the positions went to, not the one on screen now: they
    // differ once the top bar has moved, and on 全部项目 there is none.
    const project = sharedTo.current ?? projectId;
    stopWatcher();
    if (!project || !user) return;
    stop.mutate({
      project,
      client_event_id: `${user.id}-stop-${Date.now()}`,
    });
  }

  // The top bar moved while sharing: close the old project, open the new.
  const followProject = useEffectEvent((next: string) => {
    const handOver = sharingHandOver(sharedTo.current, next);
    if (!handOver) return;
    stopSharing();
    if (handOver.start) startSharing();
  });
  useEffect(() => {
    followProject(projectId);
  }, [projectId]);

  function startSharing() {
    setSharingError("");
    setSharingRefused(false);
    if (!projectId || !user) return;
    if (!navigator.geolocation) {
      setSharingError(t("siteGps.error.unsupported"));
      return;
    }
    stopWatcher();
    setSharing(true);
    sharedTo.current = projectId;
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const now = Date.now();
        const interval = (locationPolicy.data?.location_update_interval_seconds ?? 60) * 1000;
        if (now - lastSentAt.current < interval) return;
        lastSentAt.current = now;
        record.mutate({
          project: projectId,
          latitude: position.coords.latitude.toFixed(7),
          longitude: position.coords.longitude.toFixed(7),
          accuracy_m: position.coords.accuracy.toFixed(2),
          original_occurred_at: new Date(position.timestamp).toISOString(),
          client_event_id: `${user.id}-${position.timestamp}`,
        });
      },
      (error) => {
        stopWatcher();
        const denied = error.code === error.PERMISSION_DENIED;
        const key = denied
          ? "permissionDenied"
          : error.code === error.POSITION_UNAVAILABLE
            ? "unavailable"
            : "timeout";
        setSharingError(t(`siteGps.error.${key}`));
        setSharingRefused(denied);
      },
      {
        enableHighAccuracy: true,
        maximumAge: (locationPolicy.data?.location_update_interval_seconds ?? 60) * 1000,
        timeout: 15_000,
      },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* An empty roster and a refused roster look identical, and the reader
          is the one person who cannot tell them apart. Whoever holds no watch
          permission gets told that, once, instead of a screen of blank tabs
          that reads as a system with nothing in it. */}
      {!mayWatch && (
        <p
          role="status"
          className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm text-muted-foreground"
        >
          {t("siteGps.watchNotPermitted")}
        </p>
      )}
      {/* 15.2.3 asks for the headcount before it asks for the map. */}
      {can("field_position.view") && (
        <WorkforcePresencePanel projectId={tab === "live" ? projectId : historyProjectId} />
      )}
      <ListHeader
        title={t("siteGps.title")}
        subtitle={
          tab === "live"
            ? live.isError
              ? t("common.emptyValue")
              : t("onSiteMap.count", { count: live.data?.count ?? 0 })
            : lastPositions.isError
              ? t("common.emptyValue")
              : t("siteGps.historyCount", { count: lastPositions.data?.count ?? 0 })
        }
        action={
          <Button
            variant="outline"
            disabled={refreshing}
            onClick={() => {
              if (tab === "live") {
                void live.refetch();
              } else {
                void lastPositions.refetch();
                if (selectedLastPosition) void history.refetch();
              }
            }}
          >
            <RefreshCw
              className={cn(
                "h-4 w-4",
                (tab === "live" ? live.isFetching : lastPositions.isFetching) &&
                  "animate-spin",
              )}
            />
            {t("common.refresh")}
          </Button>
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="line">
          <TabsTrigger value="live">
            <MapPinned />
            {t("siteGps.tabs.live")}
          </TabsTrigger>
          <TabsTrigger value="history">
            <History />
            {t("siteGps.tabs.history")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="live" className="space-y-4 pt-2">
          <FilterBar>
            {projectBoxShown && (
            <FieldWrapper
              label={t("siteGps.project")}
              required={!managedAutomatically && can("field_position.submit")}
              className="w-full sm:w-70"
            >
              <ProjectPicker
                value={projectId || "all"}
                onValueChange={(value) => {
                  if (sharing) stopSharing();
                  setProjectId(value === "all" ? "" : value);
                }}
                allowAll
                allLabel={t("siteGps.allProjects")}
                placeholder={t("siteGps.project")}
                className="w-full"
              />
            </FieldWrapper>
            )}
            {managedAutomatically ? (
              <div className="flex min-h-10 min-w-0 flex-1 items-center gap-3 rounded-lg border border-success/25 bg-success/5 px-3 py-2">
                <LocateFixed className="size-4 shrink-0 text-success" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t("siteGps.autoSharing")}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("siteGps.autoSharingBody")}
                  </p>
                </div>
              </div>
            ) : can("field_position.submit") && (
              <Button
                variant={sharing ? "destructive" : "default"}
                requires={[[projectId, t("siteGps.project")]]}
                disabled={record.isPending || stop.isPending}
                onClick={sharing ? stopSharing : startSharing}
              >
                {sharing ? (
                  <RefreshCw className="h-4 w-4" />
                ) : (
                  <LocateFixed className="h-4 w-4" />
                )}
                {sharing ? t("siteGps.stopSharing") : t("siteGps.startSharing")}
              </Button>
            )}
            {!managedAutomatically && sharing && (
              <StatusBadge label={t("siteGps.sharing")} tone="positive" />
            )}
            {sharingError && (
              <p role="alert" className="w-full text-sm text-destructive">
                {sharingError}
              </p>
            )}
            {/* One sentence is not enough when the answer is a switch in the
                phone's own settings, and the path there differs by phone and
                by browser. Same guidance the field app shows. */}
            {sharingRefused && <LocationDenialSteps className="w-full" />}
            <QueryFailedNote className="w-full" query={locationPolicy} what={t("siteGps.what.locationPolicy")} />
          </FilterBar>

          {mayWatch && <OnSiteMap project={projectId} />}
        </TabsContent>

        <TabsContent value="history" className="space-y-4 pt-2">
          {projectBoxShown && (
          <FilterBar>
            <ProjectPicker
              value={historyProjectId || "all"}
              onValueChange={(value) => {
                setHistoryProjectId(value === "all" ? "" : value);
                setHistorySelection("");
              }}
              allowAll
              allLabel={t("siteGps.allProjects")}
              placeholder={t("siteGps.project")}
              className="w-full sm:w-70"
            />
          </FilterBar>
          )}

          <MapSection
            title={t("siteGps.historyMap")}
            note={t("siteGps.historyNote", { count: historyPositions.length })}
          >
            <LocationMap
              center={historyCenter}
              radiusM={historyZones.length ? null : selectedHistoryProject?.geofence_radius_m}
              markers={historyMarkers}
              paths={historyPaths}
              zones={historyZones}
              preserveViewOnDataUpdate
              // JB111: one project's map stays on its site.
              lockToSite={Boolean(historyProjectId)}
              fitBoundsKey={`history:${historyProjectId || "all"}:${
                selectedLastPosition?.user ?? "all"
              }`}
            />
            <QueryFailedNote query={history} what={t("siteGps.what.route")} />
            <QueryFailedNote query={projects} what={t("siteGps.what.projects")} />
            <QueryFailedNote query={geofences} what={t("siteGps.what.geofences")} />
          </MapSection>

          <section className="surface-panel space-y-3 rounded-xl p-4 sm:p-6">
            <h2 className="panel-title">
              {t("siteGps.lastPositions")}
            </h2>
            <div className="divide-y rounded-lg border">
              {lastPositions.isError ? (
                <LoadFailed className="m-3" what={t("siteGps.what.lastPositions")} onRetry={() => lastPositions.refetch()} />
              ) : lastRows.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-muted-foreground">
                  {t("siteGps.historyEmpty")}
                </p>
              ) : (
                lastRows.map((position) => {
                  const key = `${position.project}:${position.user}`;
                  return (
                    <HistoryPositionRow
                      key={key}
                      active={selectedLastPosition !== undefined &&
                        selectedLastPosition.project === position.project &&
                        selectedLastPosition.user === position.user}
                      position={position}
                      onSelect={() => setHistorySelection(key)}
                    />
                  );
                })
              )}
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function buildZones(
  geofences: SiteGeofence[],
  projects: Project[],
  positions: FieldStaffPosition[],
  projectId: string,
): LocationMapZone[] {
  const rows = geofences.filter(
    (row) => row.is_active && (!projectId || row.project === projectId),
  );
  const zones: LocationMapZone[] = [];
  const projectsWithZones = new Set<string>();
  rows.forEach((row) => {
    if (row.shape === "POLYGON") {
      const points = row.polygon.filter(isValidPoint);
      if (points.length < 3) return;
      zones.push({
        id: row.id,
        label: `${row.project_name} · ${row.name}`,
        points,
      });
      projectsWithZones.add(row.project);
      return;
    }
    const latitude = Number(row.latitude);
    const longitude = Number(row.longitude);
    const radiusM = Number(row.radius_m);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(radiusM) ||
      radiusM <= 0
    ) {
      return;
    }
    zones.push({
      id: row.id,
      label: `${row.project_name} · ${row.name}`,
      center: [latitude, longitude],
      radiusM,
    });
    projectsWithZones.add(row.project);
  });

  const legacy = new Map<string, LocationMapZone>();
  projects.forEach((project) => {
    if (
      projectsWithZones.has(project.id) ||
      (projectId && project.id !== projectId)
    ) {
      return;
    }
    const latitude = Number(project.latitude);
    const longitude = Number(project.longitude);
    const radiusM = Number(project.geofence_radius_m);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(radiusM) ||
      radiusM <= 0
    ) {
      return;
    }
    legacy.set(project.id, {
      id: `project-${project.id}`,
      center: [latitude, longitude],
      radiusM,
      label: project.name,
    });
  });
  positions.forEach((position) => {
    if (
      projectsWithZones.has(position.project) ||
      legacy.has(position.project) ||
      (projectId && position.project !== projectId) ||
      !position.project_latitude ||
      !position.project_longitude ||
      !position.project_geofence_radius_m
    ) return;
    legacy.set(position.project, {
      id: `legacy-${position.project}`,
      center: [Number(position.project_latitude), Number(position.project_longitude)],
      radiusM: position.project_geofence_radius_m,
      label: position.project_name,
    });
  });
  return [...zones, ...legacy.values()];
}

function isValidPoint(point: [number, number]): boolean {
  return Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function hasVisibleCoordinates(
  position: FieldStaffPosition,
): position is FieldStaffPosition & { latitude: string; longitude: string } {
  return position.latitude !== null && position.longitude !== null;
}

function MapSection({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <section className="surface-panel space-y-3 rounded-xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="panel-title">{title}</h2>
        <span className="text-xs text-muted-foreground">{note}</span>
      </div>
      {children}
    </section>
  );
}

function HistoryPositionRow({
  position,
  active,
  onSelect,
}: {
  position: FieldStaffPosition;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations();
  const dates = useDateFormat();
  const sharingStatus =
    position.event_type === "SHARING_STOPPED"
      ? "stopped"
      : position.is_stale
        ? "expired"
        : "live";
  const sharingTone =
    sharingStatus === "live"
      ? "positive"
      : sharingStatus === "stopped"
        ? "warning"
        : "neutral";
  const distance = position.distance_to_project_m
    ? Math.round(Number(position.distance_to_project_m)).toLocaleString()
    : null;

  return (
    // One person, one line (J34-8, 图 7: 「尽量利用空间，可以把它缩小成一半」):
    // name · project · last update · distance, then 围栏内 / 外 and the state.
    // The coordinates are on the map and in the person's detail, not here.
    <button
      type="button"
      aria-pressed={active}
      data-position-row
      className={cn(
        "flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 text-left transition-colors",
        active ? "bg-primary/8" : "hover:bg-muted/50",
      )}
      onClick={onSelect}
    >
      <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 max-w-48 truncate text-sm font-medium">{position.user_name}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {[
          position.project_code,
          t("siteGps.lastSeen", { value: dates.precise(position.original_occurred_at) }),
          distance !== null ? t("siteGps.distance", { value: distance }) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        <StatusBadge
          label={t(`siteGps.geofence.${position.geofence_result}`)}
          tone={
            position.geofence_result === "INSIDE"
              ? "positive"
              : position.geofence_result === "OUTSIDE"
                ? "danger"
                : "neutral"
          }
        />
        <StatusBadge
          label={t(`siteGps.status.${sharingStatus}`)}
          tone={sharingTone}
        />
      </span>
    </button>
  );
}

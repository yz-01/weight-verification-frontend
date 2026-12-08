/**
 * The client's 进场 / 离场 rule, the phone's half (JB376, 客户 12-07 事项 29).
 *
 * 「采用 W3C Geolocation API 的 watchPosition() 持续定位机制，设置 enableHighAccuracy:
 * true、maximumAge: 0，结合 coords.accuracy 定位误差范围及 Geofence Hysteresis（电子围栏
 * 滞回算法）进行进出场判断。只有连续3次有效定位的误差范围完全处于围栏内或围栏外，才确认进场
 * 或离场。定位不确定时，保持原有状态。」
 *
 * The server decides (`site_operations/hysteresis.py`, `presence.apply_readings`):
 * every reading the phone takes is sent and judged there, so every device and
 * tab agrees. These are the same pure functions, line for line, for what the
 * phone says before the answer comes back, and both are held to one set of
 * test vectors (`geofence-hysteresis.vectors.json`, the backend's twin).
 *
 * A reading is the point and its error circle (`coords.accuracy` metres). It
 * is inside a fence when the whole circle is inside, outside when the whole
 * circle is outside, uncertain otherwise.
 */

export type ReadingKind = "inside" | "outside" | "uncertain";
export type ReadingProblem = "no_accuracy" | "inaccurate" | "stale" | "clock";

export type Fence =
  | { shape: "CIRCLE"; latitude: number; longitude: number; radius_m: number }
  | { shape: "POLYGON"; points: Array<[number, number]> };

export const EARTH_RADIUS_M = 6_371_008.8;
/** A reading that reaches the server this much later (or earlier) decides nothing. */
export const STALE_AFTER_MS = 2 * 60_000;

const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Great-circle metres between two WGS84 points. */
export function haversineM(latA: number, lngA: number, latB: number, lngB: number): number {
  const phiA = rad(latA);
  const phiB = rad(latB);
  const dPhi = phiB - phiA;
  const dLambda = rad(lngB) - rad(lngA);
  const h = Math.sin(dPhi / 2) ** 2 + Math.cos(phiA) * Math.cos(phiB) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

/** Ray casting, as the server tests a polygon. */
export function pointInPolygon(lat: number, lng: number, points: Array<[number, number]>): boolean {
  let inside = false;
  let previous = points.length - 1;
  for (let index = 0; index < points.length; index += 1) {
    const [yi, xi] = points[index];
    const [yj, xj] = points[previous];
    if (yi > lat !== yj > lat) {
      const boundaryX = ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
      if (lng < boundaryX) inside = !inside;
    }
    previous = index;
  }
  return inside;
}

/** Metres from the point to the nearest side (flat projection around it). */
export function polygonEdgeM(lat: number, lng: number, points: Array<[number, number]>): number {
  const lat0 = rad(lat);
  const corners = points.map(([pointLat, pointLng]) => [
    rad(pointLng - lng) * Math.cos(lat0) * EARTH_RADIUS_M,
    rad(pointLat - lat) * EARTH_RADIUS_M,
  ]);
  let nearest: number | null = null;
  corners.forEach(([ax, ay], index) => {
    const [bx, by] = corners[(index + 1) % corners.length];
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const distance = Math.sqrt(cx * cx + cy * cy);
    if (nearest === null || distance < nearest) nearest = distance;
  });
  return nearest ?? 0;
}

export function classifyCircle(
  centreLat: number,
  centreLng: number,
  radiusM: number,
  lat: number,
  lng: number,
  accuracyM: number,
): ReadingKind {
  const distance = haversineM(centreLat, centreLng, lat, lng);
  if (distance + accuracyM <= radiusM) return "inside";
  if (distance - accuracyM >= radiusM) return "outside";
  return "uncertain";
}

export function classifyPolygon(
  points: Array<[number, number]>,
  lat: number,
  lng: number,
  accuracyM: number,
): ReadingKind {
  if (points.length < 3) return "uncertain";
  const edge = polygonEdgeM(lat, lng, points);
  const within = pointInPolygon(lat, lng, points);
  if (within && edge >= accuracyM) return "inside";
  if (!within && edge >= accuracyM) return "outside";
  return "uncertain";
}

export function classifyFence(fence: Fence, lat: number, lng: number, accuracyM: number): ReadingKind {
  return fence.shape === "CIRCLE"
    ? classifyCircle(fence.latitude, fence.longitude, fence.radius_m, lat, lng, accuracyM)
    : classifyPolygon(fence.points, lat, lng, accuracyM);
}

/** A reading against all of a project's fences; `null` with no fence. */
export function classifyProject(
  fences: Fence[],
  lat: number,
  lng: number,
  accuracyM: number,
): ReadingKind | null {
  if (!fences.length) return null;
  const results = fences.map((fence) => classifyFence(fence, lat, lng, accuracyM));
  if (results.includes("inside")) return "inside";
  if (results.every((result) => result === "outside")) return "outside";
  return "uncertain";
}

/** Why a reading decides nothing, or `null` when it may decide. */
export function readingProblem(
  accuracyM: number | null | undefined,
  recordedAt: number,
  now: number,
  capM: number,
): ReadingProblem | null {
  if (accuracyM === null || accuracyM === undefined || Number.isNaN(accuracyM)) return "no_accuracy";
  if (accuracyM > capM) return "inaccurate";
  if (recordedAt < now - STALE_AFTER_MS) return "stale";
  if (recordedAt > now + STALE_AFTER_MS) return "clock";
  return null;
}

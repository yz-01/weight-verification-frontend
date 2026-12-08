/**
 * JB376 (客户 12-07 事项 29): the phone's twin of the server's rule, held to the
 * same vectors (`geofence-hysteresis.vectors.json` = the backend's
 * `site_operations/tests/geofence_vectors.json`; a backend test checks the two
 * files are identical).
 */
import { describe, expect, it } from "vitest";

import vectors from "./geofence-hysteresis.vectors.json";
import {
  EARTH_RADIUS_M,
  type Fence,
  classifyProject,
  haversineM,
  readingProblem,
} from "./geofence-hysteresis";

const FENCES = vectors.fences as unknown as Record<string, Fence>;

describe("JB376 shared vectors", () => {
  it("uses the server's earth radius", () => {
    expect(EARTH_RADIUS_M).toBe(vectors.earth_radius_m);
  });

  it.each(vectors.classify.map((entry) => [entry.name, entry] as const))("%s", (_name, entry) => {
    const fences = entry.fences.map((name) => FENCES[name]);
    const { latitude, longitude, accuracy } = entry.reading;
    expect(classifyProject(fences, latitude, longitude, accuracy)).toBe(entry.expected);
  });

  it("covers all three kinds", () => {
    expect(new Set(vectors.classify.map((entry) => entry.expected))).toEqual(
      new Set(["inside", "outside", "uncertain"]),
    );
  });

  it("measures distance with the haversine formula", () => {
    for (const row of vectors.distances) {
      const [fromLat, fromLng] = row.from;
      const [toLat, toLng] = row.to;
      expect(Math.abs(haversineM(fromLat, fromLng, toLat, toLng) - row.metres)).toBeLessThan(0.05);
    }
  });

  it.each(vectors.validity.map((entry) => [entry.name, entry] as const))("validity: %s", (_name, entry) => {
    const now = Date.parse("2026-12-07T08:00:00Z");
    expect(readingProblem(entry.accuracy, now + entry.age_seconds * 1000, now, entry.cap)).toBe(entry.expected);
  });

  it("knows no fence when there is none", () => {
    expect(classifyProject([], 3.1, 101.7, 5)).toBeNull();
  });
});

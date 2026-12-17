import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { requestLocation } from "@/lib/field-location";
import { pushReading, readingFrom, resetPresenceReadings, usableReading } from "@/lib/presence-readings";

/**
 * JB434 (客户 12-17 图 4): 「Getting a location took too long. Try again.」 on the
 * clock-in form, 提交 locked, while the app behind it had a position.
 */

type Ask = { ok: PositionCallback; fail: PositionErrorCallback; options?: PositionOptions };
let asks: Ask[] = [];

const fix = (accuracy: number, at = Date.now()) =>
  ({ coords: { latitude: 3.115156, longitude: 101.729868, accuracy }, timestamp: at }) as GeolocationPosition;
const failure = (code: number) =>
  ({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: "" }) as GeolocationPositionError;
const track = (accuracy: number, age = 0) => {
  const position = fix(accuracy, Date.now() - age);
  pushReading(readingFrom(position.coords, position.timestamp));
};

beforeEach(() => {
  vi.useFakeTimers();
  asks = [];
  resetPresenceReadings();
  vi.stubGlobal("navigator", {
    userAgent: "iPhone",
    geolocation: {
      getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback, options?: PositionOptions) =>
        asks.push({ ok, fail, options }),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("JB434: a form's position", () => {
  it("is the tracker's, at once, when that is seconds old and sure enough", async () => {
    track(35, 20_000);
    await expect(requestLocation()).resolves.toMatchObject({ accuracy: "35.00" });
    expect(asks).toHaveLength(0);
  });

  it("is never an old or a vague one of the tracker's", () => {
    track(35, 31_000);
    expect(usableReading()).toBeNull();
    track(115);
    expect(usableReading()).toBeNull();
    void requestLocation().catch(() => undefined);
    expect(asks).toHaveLength(1);
  });

  it("is whatever the tracker hears while the phone is still looking", async () => {
    const outcome = requestLocation();
    await vi.advanceTimersByTimeAsync(8_000);
    track(40);
    await expect(outcome).resolves.toMatchObject({ accuracy: "40.00" });
  });

  it("is the phone's quick position when the precise one times out", async () => {
    const outcome = requestLocation();
    await vi.advanceTimersByTimeAsync(0);
    asks[0].fail(failure(3));
    await vi.advanceTimersByTimeAsync(0);
    expect(asks[1].options).toMatchObject({ enableHighAccuracy: false });
    asks[1].ok(fix(65));
    await expect(outcome).resolves.toMatchObject({ accuracy: "65.00" });
  });

  it("still says time-out when the phone gives nothing at all", async () => {
    const outcome = requestLocation();
    const refused = expect(outcome).rejects.toMatchObject({ problem: "timeout" });
    await vi.advanceTimersByTimeAsync(0);
    asks[0].fail(failure(3));
    await vi.advanceTimersByTimeAsync(0);
    asks[1].fail(failure(2));
    await refused;
  });

  it("does not ask a second time after a refusal", async () => {
    const outcome = requestLocation();
    const refused = expect(outcome).rejects.toMatchObject({ problem: "denied" });
    await vi.advanceTimersByTimeAsync(0);
    asks[0].fail(failure(1));
    await refused;
    expect(asks).toHaveLength(1);
  });
});

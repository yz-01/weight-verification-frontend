import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { FROZEN_GAP_MS, WAKE_TICK_MS, installLocationWake, type WakeReason } from "./location-wake";

/**
 * JB321 (客户 11-30 事项 11): 「即使重新打开手机端系统，位置也不会自动更新，必须在
 * 系统内进行任意操作后，才会重新定位…不能依赖用户手动操作才触发定位」.
 */
class Target {
  visibilityState = "visible";
  private listeners = new Map<string, Set<(event: Event) => void>>();
  addEventListener(type: string, listener: (event: Event) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(listener);
  }
  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener);
  }
  fire(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ type } as Event);
  }
  count() {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
}

function setup(lastFix = 0) {
  const doc = new Target();
  const win = new Target();
  let clock = 1_000_000;
  let fixAt = lastFix;
  let tick: (() => void) | null = null;
  let cleared = false;
  const wakes: WakeReason[] = [];
  let sleeps = 0;
  const remove = installLocationWake({
    doc,
    win,
    onWake: (reason) => wakes.push(reason),
    onSleep: () => {
      sleeps += 1;
    },
    lastFixAt: () => fixAt,
    intervalMs: () => 60_000,
    now: () => clock,
    setIntervalFn: (callback) => {
      tick = callback;
      return 1;
    },
    clearIntervalFn: () => {
      cleared = true;
    },
  });
  return {
    doc,
    win,
    wakes,
    remove,
    sleeps: () => sleeps,
    cleared: () => cleared,
    advance(ms: number) {
      clock += ms;
    },
    setFix(at: number) {
      fixAt = at;
    },
    now: () => clock,
    tick: () => tick?.(),
  };
}

describe("the phone app locates again by itself (JB321)", () => {
  it("coming back to the page locates at once, by any of the browser's signals", () => {
    for (const [target, type, reason] of [
      ["doc", "visibilitychange", "visible"],
      ["win", "pageshow", "pageshow"],
      ["win", "online", "online"],
      ["doc", "resume", "resume"],
    ] as const) {
      const run = setup();
      run[target].fire(type);
      expect(run.wakes).toEqual([reason]);
    }
  });

  it("unlocking with no event at all is noticed by the gap the freeze left", () => {
    const run = setup();
    run.setFix(run.now());
    run.advance(WAKE_TICK_MS);
    run.tick();
    expect(run.wakes).toEqual([]);
    run.advance(FROZEN_GAP_MS + 1);
    run.tick();
    expect(run.wakes).toEqual(["frozen-gap"]);
  });

  it("a still phone whose watch went quiet is asked for a fresh fix once per interval", () => {
    const run = setup();
    run.setFix(run.now());
    for (let i = 0; i < 4; i += 1) {
      run.advance(WAKE_TICK_MS);
      run.tick();
    }
    expect(run.wakes).toEqual(["stale-fix"]);
    for (let i = 0; i < 2; i += 1) {
      run.advance(WAKE_TICK_MS);
      run.tick();
    }
    expect(run.wakes).toEqual(["stale-fix"]);
  });

  it("hidden, frozen or leaving stops the watch; nothing is asked while hidden", () => {
    const run = setup();
    run.doc.visibilityState = "hidden";
    run.doc.fire("visibilitychange");
    run.doc.fire("freeze");
    run.win.fire("pagehide");
    expect(run.sleeps()).toBe(3);
    run.advance(FROZEN_GAP_MS * 2);
    run.tick();
    run.win.fire("pageshow");
    expect(run.wakes).toEqual([]);
  });

  it("signals arriving together give one fix, and focus only asks when the fix is stale", () => {
    const run = setup();
    run.setFix(run.now());
    run.win.fire("focus");
    expect(run.wakes).toEqual([]);
    run.doc.fire("visibilitychange");
    run.win.fire("pageshow");
    expect(run.wakes).toEqual(["visible"]);
    run.advance(70_000);
    run.win.fire("focus");
    expect(run.wakes).toEqual(["visible", "focus"]);
  });

  it("removes every listener and the clock", () => {
    const run = setup();
    expect(run.doc.count() + run.win.count()).toBe(7);
    run.remove();
    expect(run.doc.count() + run.win.count()).toBe(0);
    expect(run.cleared()).toBe(true);
  });
});

describe("the tracker uses it and no longer re-sends an old position as new", () => {
  const tracker = readFileSync(
    path.join(process.cwd(), "src", "components", "field-staff", "field-location-tracker.tsx"),
    "utf8",
  );
  it("installs the wake helper and asks for a fresh fix on the heartbeat", () => {
    expect(tracker).toContain("installLocationWake({");
    // JB376: the watchdog's 「stale-fix」 asks for a fresh fix; coming back
    // also restarts the watch. Without a fresh fix nothing is sent - an old
    // position is never stamped 「now」 again.
    expect(tracker).toMatch(/onWake: \(reason\) => \{[\s\S]*?if \(reason !== "stale-fix"\) start\(true\);\s*freshFix\(\);/);
    expect(tracker).not.toContain("heartbeat ? now : position.timestamp");
    expect(tracker).toContain("pushReading(readingFrom(position.coords, position.timestamp))");
  });
  it("a frozen upload does not block later reports", () => {
    expect(tracker).toContain("if (sending.current && now - sendStartedAt.current < 30_000) return;");
  });
  it("a time-out retries by itself; a refusal still waits for the worker", () => {
    expect(tracker).toContain('if (state !== "unavailable") return;');
  });
  it("the 人员名单 location link wakes the same way", () => {
    const link = readFileSync(
      path.join(process.cwd(), "src", "components", "site-workers", "worker-location-link.tsx"),
      "utf8",
    );
    expect(link).toContain("installLocationWake({");
    expect(link).not.toContain('document.addEventListener("visibilitychange"');
  });
});

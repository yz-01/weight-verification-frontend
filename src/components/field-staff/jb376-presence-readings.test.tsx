/**
 * JB376 (客户 12-07 事项 29) + JB351 (事项 4) + JB321 (11-30 事项 11), the phone's part.
 *
 * 「采用 W3C Geolocation API 的 watchPosition() 持续定位机制，设置 enableHighAccuracy:
 * true、maximumAge: 0，结合 coords.accuracy…只有连续3次有效定位的误差范围完全处于围栏内
 * 或围栏外，才确认进场或离场。定位不确定时，保持原有状态。」
 *
 * The server judges (backend `site_operations.tests.test_jb376_hysteresis`).
 * Here: every reading - the tracker's and every form's - waits and is sent,
 * none dropped; the watch is the one the client named and restarts on coming
 * back without a tap; the phone says where it stands in plain words, with the
 * last accuracy; a refused report is shown, not swallowed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { createTranslator } from "next-intl";
import { beforeEach, describe, expect, it } from "vitest";

import { accuracyLine, presenceLine } from "@/components/field-staff/field-presence-status";
import {
  KEEP_FOR_MS,
  MAX_WAITING,
  pushReading,
  putBack,
  readingFrom,
  resetPresenceReadings,
  takeReadings,
  waitingCount,
} from "@/lib/presence-readings";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import type { PresenceAnswer } from "@/services/field-staff-gps.service";

const CATALOGUES = { zh, "zh-TW": zhTW, en, ms } as const;

function source(file: string) {
  return readFileSync(path.join(process.cwd(), "src", file), "utf8");
}

function answer(overrides: Partial<PresenceAnswer> = {}): PresenceAnswer {
  return {
    matched: false,
    position: null,
    presence: null,
    state: "outside",
    project_id: "p1",
    project_name: "OIL & GAS",
    since: null,
    confirmed_entry_id: null,
    confirmed_exit_id: null,
    streak: { kind: null, count: 0 },
    needed: 3,
    accuracy_cap_m: 100,
    last_result: "outside",
    last_problem: null,
    last_accuracy_m: "8.40",
    judged: 1,
    ...overrides,
  };
}

const time = () => "07:12";

describe("every reading waits and is sent - none dropped", () => {
  beforeEach(() => resetPresenceReadings());

  it("rounds a fix to what the server keeps, with its own time and accuracy", () => {
    const reading = readingFrom({ latitude: 3.097047412345, longitude: 101.72911851234, accuracy: 8.456 }, Date.parse("2026-12-07T08:00:00Z"));
    expect(reading).toMatchObject({ latitude: "3.0970474", longitude: "101.7291185", accuracy: "8.46", recorded_at: "2026-12-07T08:00:00.000Z" });
    expect(readingFrom({ latitude: 3, longitude: 101, accuracy: null }, 0).accuracy).toBeNull();
  });

  it("sends them oldest first, keeps them through a failed send, and drops only the stale", () => {
    const now = Date.parse("2026-12-07T08:00:00Z");
    pushReading(readingFrom({ latitude: 3.1, longitude: 101.7, accuracy: 5 }, now - 5_000));
    pushReading(readingFrom({ latitude: 3.1, longitude: 101.7, accuracy: 5 }, now - 10_000));
    pushReading(readingFrom({ latitude: 3.1, longitude: 101.7, accuracy: 5 }, now - KEEP_FOR_MS - 1_000));
    const taken = takeReadings(now);
    expect(taken.map((reading) => Date.parse(reading.recorded_at))).toEqual([now - 10_000, now - 5_000]);
    expect(waitingCount()).toBe(0);
    putBack(taken, now);
    expect(waitingCount()).toBe(2);
  });

  it("keeps one copy of a fix two callers pushed, and at most a report's worth", () => {
    const fix = readingFrom({ latitude: 3.1, longitude: 101.7, accuracy: 5 }, 1_000);
    pushReading(fix);
    pushReading({ ...fix, client_event_id: "other" });
    expect(waitingCount()).toBe(1);
    for (let index = 0; index < MAX_WAITING + 20; index += 1) {
      pushReading(readingFrom({ latitude: 3.1, longitude: 101.7, accuracy: 5 }, 10_000 + index));
    }
    expect(waitingCount()).toBe(MAX_WAITING);
  });

  it("a form's fix (材料进场 and the rest) is a reading too", () => {
    const location = source("lib/field-location.ts");
    expect(location).toContain("pushReading(readingFrom(position.coords, position.timestamp));");
  });
});

describe("the watch the client named, restarted without a tap", () => {
  const tracker = source("components/field-staff/field-location-tracker.tsx");

  it("watchPosition with enableHighAccuracy: true and maximumAge: 0, every reading queued", () => {
    expect(tracker).toContain("export const WATCH_OPTIONS: PositionOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 };");
    expect(tracker).toMatch(/navigator\.geolocation\.watchPosition\(\s*\(position\) => \{[\s\S]*?pushReading\(readingFrom\(position\.coords, position\.timestamp\)\);[\s\S]*?WATCH_OPTIONS,/);
    // No throttle drops a reading any more: the old 「one a minute」 check is gone.
    expect(tracker).not.toContain("now - lastSentAt.current < intervalMs.current");
  });

  it("sends every few seconds, and at once after opening or coming back", () => {
    expect(tracker).toContain("export const SEND_EVERY_MS = 10_000;");
    expect(tracker).toMatch(/onWake: \(reason\) => \{\s*[\s\S]*?sendAtOnce\.current = true;/);
    expect(tracker).toContain("sendPresenceReadings(readings)");
  });

  it("a refused report is shown on the status line, not swallowed", () => {
    // JB392: a module the company does not have is the one refusal that stops
    // quietly (checked first); every other refusal is still put back and shown.
    expect(tracker).toMatch(/catch \(sendError\) \{[\s\S]*?company_module_switched_off[\s\S]*?putBack\(readings\);[\s\S]*?setPresenceStatus\(\{\s*error:/);
  });

  it("walk W2-01: a project with no fence never blocks the phone, and the sheet keeps its buttons", () => {
    // The sheet's own ✕ is left out with the dialog's switch - the CSS that
    // hid every button (【重新检查定位】 too) is gone.
    expect(tracker).toContain("showCloseButton={false}");
    expect(tracker).not.toContain("[&>button]:hidden");
    // No fenced project: active, with the one line - no 「unavailable」 sheet.
    expect(tracker).not.toMatch(/if \(!answer\.project_id\) \{\s*setError\(t\("error\.noProject"\)\);\s*setState\("unavailable"\)/);
    const status = source("components/field-staff/field-presence-status.tsx");
    expect(status).toContain("if (answer && !answer.project_id && !error) {");
    expect(status).toContain('{t("noFence")}');
    const t = createTranslator({ locale: "zh", messages: zh, namespace: "jb376.status" });
    expect(t("noFence")).toBe("这个项目还没有设定工地位置，进出场暂时不会自动记录。");
  });

  it("the status line is on every page of the phone app, under the header", () => {
    const shell = source("components/field-staff/field-staff-shell.tsx");
    expect(shell).toContain("<FieldPresenceStatus />");
    expect(shell.indexOf("<FieldPresenceStatus />")).toBeGreaterThan(shell.indexOf("</header>"));
  });
});

describe("where the phone stands, in plain words", () => {
  it("在工地内（已进场 07:12） / 在工地外 / 定位不准，暂时保持…", () => {
    const t = createTranslator({ locale: "zh", messages: zh, namespace: "jb376.status" });
    const say = (value: PresenceAnswer) => {
      const line = presenceLine(value, time);
      return t(line.key, line.values);
    };
    expect(say(answer({ state: "inside", since: "2026-12-04T07:12:00+08:00", last_result: "inside" }))).toBe("在工地内（已进场 07:12）");
    expect(say(answer())).toBe("在工地外");
    expect(say(answer({ state: "inside", last_result: "uncertain" }))).toBe("定位不准，暂时保持在场");
    expect(say(answer({ last_result: "invalid", last_problem: "inaccurate" }))).toBe("定位不准，暂时保持在工地外");
    expect(say(answer({ last_result: "inside", streak: { kind: "inside", count: 2 } }))).toBe("正在确认进场（2/3）");
    expect(say(answer({ state: "inside", last_result: "outside", streak: { kind: "outside", count: 1 } }))).toBe("正在确认离场（1/3）");
  });

  it("says the last accuracy, and why a reading did not count", () => {
    const t = createTranslator({ locale: "zh", messages: zh, namespace: "jb376.status" });
    const say = (value: PresenceAnswer) => {
      const line = accuracyLine(value);
      return line ? t(line.key, line.values) : "";
    };
    expect(say(answer())).toBe("定位误差约 8 米");
    expect(say(answer({ last_result: "invalid", last_problem: "inaccurate", last_accuracy_m: "1500.00" }))).toContain("定位误差约 1500 米，超过 100 米，这次不算");
    expect(say(answer({ last_result: "invalid", last_problem: "no_accuracy", last_accuracy_m: null }))).toBe("手机没有给出定位误差，这次不算。");
  });

  it.each(Object.entries(CATALOGUES))("%s has every line, with 你 never 您", (locale, messages) => {
    const t = createTranslator({ locale, messages, namespace: "jb376.status" });
    const keys = [
      ["inside", { time: "07:12" }], ["outside", {}], ["uncertainIn", {}], ["uncertainOut", {}],
      ["confirmingEntry", { count: 2, needed: 3 }], ["confirmingExit", { count: 1, needed: 3 }],
      ["accuracy", { metres: 8, cap: 100 }], ["inaccurate", { metres: 1500, cap: 100 }],
      ["noAccuracy", { metres: 0, cap: 100 }], ["stale", { metres: 0, cap: 100 }],
      ["clock", { metres: 0, cap: 100 }], ["notSent", { reason: "x" }],
    ] as const;
    const lines = keys.map(([key, values]) => t(key, values as Record<string, string | number>));
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) {
      expect(line).not.toContain("{");
      expect(line).not.toContain("您");
    }
  });
});

describe("JB351 「人员账号识别」: a deleted account is told apart on 人员进场记录", () => {
  it("the list says （已删除） after a deleted account's name", () => {
    const list = source("components/site-operations/attendance.tsx");
    expect(list).toMatch(/row\.original\.user_removed && \([\s\S]*?t\("jb351\.removedAccount"\)/);
  });
  it.each(Object.entries(CATALOGUES))("%s words it", (locale, messages) => {
    const t = createTranslator({ locale, messages });
    expect(t("jb351.removedAccount")).toMatch(/^[（(].+[）)]$/);
  });
});

/**
 * JB415 (Lucas 12-14: 「整个系统的所有graphs图…审美要在线」): the shared chart
 * kit. The pieces every chart now draws with - the empty note in place of a
 * flat line, the frosted tooltip, the legend, the ring gaps - and the
 * validated series colours in both modes.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ChartEmpty, ChartLegend, ChartTooltip } from "@/components/charts/chart-kit";
import { allZero, areaUnder, largest, ringSegments, SERIES } from "@/components/charts/chart-theme";
import { TrendChart } from "@/components/charts/kit-charts";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

function render(node: React.ReactNode, messages: Record<string, unknown> = zh) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="zh" messages={messages} timeZone="Asia/Kuala_Lumpur">
      {node}
    </NextIntlClientProvider>,
  );
}

describe("chart kit helpers", () => {
  it("knows when every value is zero or missing", () => {
    expect(allZero([], ["a"])).toBe(true);
    expect(allZero([{ a: 0, b: "0.00" }, { a: null }], ["a", "b"])).toBe(true);
    expect(allZero([{ a: 0 }, { a: "0.5" }], ["a"])).toBe(false);
    // Only the plotted keys count: a month label is not a value.
    expect(allZero([{ month: "2026-12", a: 0 }], ["a"])).toBe(true);
    expect(largest([{ a: -3, b: 12 }, { a: 7 }], ["a", "b"])).toBe(12);
  });

  it("splits a ring with small gaps, none for a single slice", () => {
    const c = 100;
    const two = ringSegments([1, 1], c, 2);
    expect(two[0].length).toBeCloseTo(48);
    expect(two[1].length).toBeCloseTo(48);
    expect(two[1].offset).toBeCloseTo(-51);
    const one = ringSegments([0, 5, 0], c, 2);
    expect(one.map((segment) => segment.length)).toEqual([0, 100, 0]);
    expect(ringSegments([0, 0], c).every((segment) => segment.length === 0)).toBe(true);
  });

  it("closes a line path down to the baseline for an area wash", () => {
    expect(areaUnder("M0.0,40.0 L50.0,20.0 L100.0,5.0", 100)).toBe(
      "M0.0,40.0 L50.0,20.0 L100.0,5.0 L100.0,100 L0.0,100 Z",
    );
    expect(areaUnder("M0,1", 100)).toBe("");
  });
});

describe("chart kit pieces", () => {
  it("an all-zero trend says so calmly instead of drawing a flat line", () => {
    const html = render(
      <TrendChart rows={[{ month: "2026-11", a: 0 }, { month: "2026-12", a: 0 }]} xKey="month" series={[{ key: "a", name: "订单" }]} />,
    );
    expect(html).toContain('data-slot="chart-empty"');
    expect(html).toContain("这段时间还没有数据");
  });

  it("the empty note has words in every language", () => {
    for (const messages of [en, ms, zhTW, zh]) {
      expect((messages as { charts?: { empty?: string } }).charts?.empty).toBeTruthy();
    }
    expect(render(<ChartEmpty />, en)).toContain("No data for this period yet");
  });

  it("the tooltip leads with the value, keeps the name and unit, and hides when idle", () => {
    const html = render(
      <ChartTooltip
        active
        label="2026-12"
        unit="t"
        payload={[{ name: "重量", value: 12345.5, color: "var(--viz-1)", dataKey: "weight" }]}
      />,
    );
    expect(html).toContain('data-slot="chart-tooltip"');
    expect(html).toContain("2026-12");
    expect(html).toContain("重量");
    expect(html).toContain("12,345.5 t");
    expect(render(<ChartTooltip active={false} payload={[]} />)).toBe("");
  });

  it("the legend lists every series with its colour key", () => {
    const html = render(
      <ChartLegend payload={[{ value: "平台", color: "var(--viz-1)" }, { value: "私人", color: "var(--viz-2)" }]} />,
    );
    expect(html).toContain('data-slot="chart-legend"');
    expect(html).toContain("平台");
    expect(html).toContain("background:var(--viz-2)");
  });
});

describe("series colours", () => {
  const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

  it("are theme variables, six of them, in light, dark, system dark and print", () => {
    expect(SERIES).toHaveLength(6);
    for (let slot = 1; slot <= 6; slot += 1) {
      expect(css.match(new RegExp(`--viz-${slot}:`, "g"))?.length).toBe(4);
    }
    expect(css.match(/--viz-grid:/g)?.length).toBe(4);
    expect(css.match(/--viz-tooltip:/g)?.length).toBe(4);
  });
});

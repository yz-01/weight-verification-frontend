/**
 * JB347 (Lucas 12-04 「不能有空壳功能和不能用的功能」, via the coordinator):
 * the weighbridge form's 通讯协议 list no longer offers the four protocols the
 * platform cannot read - SMA, METTLER TOLEDO 8142 / 8530, PT6S3 - which sat
 * there greyed 「（未实现）」. A scale that already stores one of them still
 * shows its own value when it is edited.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/scales/create",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-1", portal: "MSE_SCRAP" }, can: () => true }),
}));

const { PROTOCOLS, protocolOptions } = await import("@/components/scales/create-scale");

const UNBUILT = ["sma", "mt_8142", "mt_8530", "pt6s3"];

describe("the weighbridge protocol list", () => {
  it("offers only the three that work on a new scale", () => {
    expect(protocolOptions()).toEqual(["mt_continuous_short", "generic_json", "bdi_2001b"]);
    for (const value of UNBUILT) expect(protocolOptions()).not.toContain(value);
  });

  it("keeps an existing scale's stored protocol so its value still shows", () => {
    expect(protocolOptions("pt6s3")).toEqual(["mt_continuous_short", "generic_json", "bdi_2001b", "pt6s3"]);
    expect(protocolOptions("generic_json")).toHaveLength(3);
  });

  it("still knows all seven, so the code is kept", () => {
    expect(PROTOCOLS.map((p) => p.value)).toEqual(expect.arrayContaining(UNBUILT));
  });

  it("the form reads its options from protocolOptions(scale?.protocol), with nothing greyed out", () => {
    const code = readFileSync(path.join(process.cwd(), "src/components/scales/create-scale.tsx"), "utf8");
    expect(code).toContain("options={protocolOptions(scale?.protocol)");
    expect(code).not.toContain("disabled: !entry.implemented");
  });
});

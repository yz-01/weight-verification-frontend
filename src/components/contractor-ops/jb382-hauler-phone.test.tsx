/**
 * JB382 (客户 12-07 事项 35): the outside hauler's link asks for the sender's
 * 手机号码, remembers it on that phone, sends it with every photo and the lorry,
 * and the office reads 「提交人：<phone>（<company>）」 on each lorry.
 *
 * 「清运公司通过手机链接提交照片时，系统必须识别并记录实际提交人的手机号码，关联所属
 * 清运公司名称…确保每张照片都能够追溯到实际提交人及所属公司。」
 *
 * Rendered to static markup (no DOM); the wiring read from the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { DisposalEvidence, DisposalRequest, DisposalTrip } from "@/interfaces/contractor-ops";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => true }),
}));

const { DisposalTripsPanel, haulerPhoneOk, haulerSubmitters, HAULER_DRAFT_PREFIX } = await import(
  "@/components/contractor-ops/site-disposal-workspaces"
);

const source = readFileSync(
  path.join(process.cwd(), "src/components/contractor-ops/site-disposal-workspaces.tsx"),
  "utf8",
);
const service = readFileSync(path.join(process.cwd(), "src/services/contractor-ops.service.ts"), "utf8");

function photo(id: string, phone = "", company = ""): DisposalEvidence {
  return {
    id,
    kind: "DISPOSAL_PROOF",
    image: `https://files.test/${id}.jpg`,
    watermarked: `https://files.test/${id}-wm.jpg`,
    note: "",
    captured_at: "2026-12-07T08:49:43Z",
    uploaded_at: "2026-12-07T08:49:43Z",
    latitude: "3.1140500",
    longitude: "101.7288530",
    accuracy_m: null,
    device_id: "",
    client_event_id: "",
    submitted_by_name: null,
    submitter_phone: phone,
    submitter_company: company,
    trip: "t1",
  };
}

function lorry(evidence: DisposalEvidence[], submitterPhone = ""): DisposalTrip {
  return {
    id: "t1",
    seq: 1,
    status: "SUBMITTED",
    weight_kg: "900.00",
    do_no: "",
    vehicle_plate: "WXY 1",
    note: "",
    submitted_at: "2026-12-07T09:00:00Z",
    submitted_by_name: "AAA Supplier",
    submitter_phone: submitterPhone,
    accepted_by_name: null,
    accepted_at: null,
    corrections: [],
    evidence,
  };
}

describe("the 手机号码 box on the hauler's link", () => {
  it("takes a Malaysian mobile, with or without spaces and dashes", () => {
    for (const ok of ["0123456789", "012-345 6789", "01123456789", "+60123456789"]) expect(haulerPhoneOk(ok)).toBe(true);
    for (const bad of ["", "12345", "0312345678", "abc", "+6512345678"]) expect(haulerPhoneOk(bad)).toBe(false);
  });

  it("is required, kept for this task only (JB391), and sent with every photo and the lorry", () => {
    // JB391 (客户 12-09): 「每次新的清运任务必须由司机自行填写手机号码，不自动沿用上一次
    // 填写的号码」 - no longer one number remembered for every task.
    expect(HAULER_DRAFT_PREFIX).toBe("mse.haulerLink.");
    expect(source).toContain("store.setItem(HAULER_DRAFT_PREFIX + taskId");
    expect(source).not.toContain("useState(rememberedHaulerPhone)");
    // Each of the three calls carries it.
    expect(source).toMatch(/addExternalDisposalEvidence\(token, \{[^}]*submitter_phone: phone\.trim\(\)/);
    expect(source).toMatch(/addExternalDisposalSiteEvidence\(token, \{[^}]*submitter_phone: phone\.trim\(\)/);
    expect(source).toMatch(/submitExternalDisposalTask\(token, \{[^}]*submitter_phone: phone\.trim\(\)/);
    // No camera before the number, and the send button names it as missing.
    expect(source).toContain("disabled={uploading !== null || full || !phoneOk}");
    expect(source).toContain("busy={exitBusy || uploading !== null || !phoneOk}");
    expect(source).toContain('[phoneOk, w382("phone.label")]');
    // JB391: and the delete of a photo from the link (the timeline names the number).
    expect(service.match(/submitter_phone: string/g)?.length).toBe(4);
  });

  it("has its words in all four languages, and the refusal is worded", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb382.phone.label).toBeTruthy();
      expect(messages.jb382.phone.hint).toContain("{company}");
      expect(messages.jb382.submitter).toContain("{phone}");
      expect(messages.jb382.submitter).toContain("{company}");
      expect(messages.errors.api.disposal_link_phone_required).toBeTruthy();
    }
    expect(zh.jb382.phone.label).toBe("你的手机号码");
    expect(zh.errors.api.disposal_link_phone_required).not.toContain("您");
  });
});

describe("the office reads who sent each lorry", () => {
  it("names the phone and the company from the photographs, else the lorry", () => {
    expect(haulerSubmitters(lorry([photo("a", "+60123456789", "AAA Supplier"), photo("b", "+60123456789", "AAA Supplier")]), "X"))
      .toEqual([{ phone: "+60123456789", company: "AAA Supplier" }]);
    expect(haulerSubmitters(lorry([photo("a")], "+60198765432"), "Link Co")).toEqual([{ phone: "+60198765432", company: "Link Co" }]);
    expect(haulerSubmitters(lorry([photo("a")]), "Link Co")).toEqual([]);
  });

  it("shows 「提交人：<phone>（<company>）」 on the lorry", () => {
    const trip = lorry([photo("a", "+60123456789", "AAA Supplier")], "+60123456789");
    const row = {
      id: "d1",
      status: "IN_PROGRESS",
      trips: [trip],
      trips_accepted: 0,
      trips_total: 1,
      trips_closed_at: null,
      collector_company_name: "AAA Supplier",
      evidence: trip.evidence,
      timeline: [],
    } as unknown as DisposalRequest;
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
          <DisposalTripsPanel row={row} canCheck={false} onChanged={() => undefined} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(html).toContain("提交人：+60123456789（AAA Supplier）");
  });
});

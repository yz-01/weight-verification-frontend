/**
 * JB365 walk 12-07 W2-02: the dashboard's 待审批 list showed the chip and the
 * row label 「MR / Other Request」 in English on a Chinese screen. The kind
 * reads as the menu calls it - 「MR / 其他申请」.
 */
import { describe, expect, it } from "vitest";

import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";

type Catalogue = {
  contractorDashboard: { approvals: { source: Record<string, string> } };
  nav: { material_requests: string };
};

describe("待审批 kind words", () => {
  it("MR reads as the menu does, in both Chinese catalogues", () => {
    for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW })) {
      const catalogue = messages as unknown as Catalogue;
      const kinds = catalogue.contractorDashboard.approvals.source;
      expect(kinds.MATERIAL_REQUEST, locale).toBe(catalogue.nav.material_requests);
      for (const [kind, words] of Object.entries(kinds)) {
        // Only the abbreviation MR may stay in Latin letters.
        expect(words.replace("MR", ""), `${locale} ${kind}`).not.toMatch(/[A-Za-z]/);
      }
    }
  });
});

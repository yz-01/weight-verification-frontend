import { describe, expect, it } from "vitest";

import { officeNotificationHref } from "@/lib/office-notification";

describe("officeNotificationHref", () => {
  it("keeps an office link that already opens its record", () => {
    expect(officeNotificationHref({ href: "/sundry-claims?record=s1" })).toBe("/sundry-claims?record=s1");
    expect(officeNotificationHref({ href: "/consultant-applications/a1" })).toBe("/consultant-applications/a1");
    // F5: a finished disposal tells the office with the office detail itself.
    expect(
      officeNotificationHref({ href: "/waste-clearance?kind=disposal&record=d1", record_id: "d1" }),
    ).toBe("/waste-clearance?kind=disposal&record=d1");
  });

  it("turns a field-app link into the office screen for the same item", () => {
    expect(officeNotificationHref({ href: "/field-staff?tab=tasks&task=t1" })).toBe("/field-tasks?task=t1");
    expect(
      officeNotificationHref({ href: "/field-staff?tab=records&record=safety&incident=i1" }),
    ).toBe("/hazard-rectifications?incident=i1");
    expect(
      officeNotificationHref({ href: "/field-staff?tab=records&record=outgoing&outgoing=o1" }),
    ).toBe("/material-outgoing?record=o1");
    expect(
      officeNotificationHref({ href: "/field-staff?tab=records&record=disposal", record_id: "d1" }),
    ).toBe("/waste-clearance?kind=disposal&record=d1");
    expect(
      officeNotificationHref({ href: "/field-staff?tab=records&record=gate&gate_incident=g1" }),
    ).toBe("/gate-records?gate_incident=g1");
    expect(officeNotificationHref({ href: "/field-staff?tab=home" })).toBeNull();
  });

  it("gives a document approval, which stores no href, its own link", () => {
    expect(officeNotificationHref({ approval_id: "p1", approval_no: "AP-1" })).toBe("/approvals?approval=p1");
  });

  it("opens the weigh session rather than the whole list", () => {
    expect(officeNotificationHref({ url: "/weighing", session_id: "w1" })).toBe("/weighing/w1");
    expect(officeNotificationHref({ url: "/weighing" })).toBe("/weighing");
  });

  it("sends a collection-date proposal to its order's 环保材料出场申请 (JB405)", () => {
    expect(officeNotificationHref({ href: "/waste-outgoing?dispatch=x1" })).toBe("/waste-outgoing?dispatch=x1");
    expect(officeNotificationHref({ href: "/waste-outgoing?record=r1" })).toBe("/waste-outgoing?record=r1");
  });

  it("opens the incident a safety broadcast names when it carries no href", () => {
    expect(officeNotificationHref({ entity: "safety_incident", id: "i1" })).toBe("/hazard-rectifications?incident=i1");
  });

  it("has no destination when nothing names one", () => {
    expect(officeNotificationHref({})).toBeNull();
    expect(officeNotificationHref({ href: "https://example.com" })).toBeNull();
  });
});

describe("officeNoticeHref (JB97)", () => {
  it("opens the record a notice is about when its data names none", async () => {
    const { officeNoticeHref } = await import("@/lib/office-notification");
    expect(
      officeNoticeHref({ data: {}, subject_kind: "SUNDRY_CLAIM", subject_id: "s1" }),
    ).toBe(officeNotificationHref({ record_kind: "SUNDRY_CLAIM", record_id: "s1" }));
    expect(officeNoticeHref({ data: {}, subject_kind: "SUNDRY_CLAIM", subject_id: "s1" })).not.toBeNull();
    expect(officeNoticeHref({ data: {}, subject_kind: "", subject_id: null })).toBeNull();
  });
});

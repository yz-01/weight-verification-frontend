import { beforeEach, describe, expect, it, vi } from "vitest";

import { equipmentScanTarget } from "@/components/contractor-ops/equipment-scan-landing";
import type { CurrentUser } from "@/interfaces/auth";
import { getPhoneProject, onPhoneProject, phoneProjects, setPhoneProject } from "@/lib/phone-project";

/** JB435 (客户 12-17): 「一个手机端可以几个项目的链接」 - for the people head office names. */
const A = { id: "a", code: "PRJ-0003", name: "PUTRA_MAS" };
const B = { id: "b", code: "PRJ-0004", name: "OIL & GAS" };
const phone = (projects: (typeof A)[]) =>
  ({ id: "u", is_field_staff: true, field_projects: projects, active_project: null, company: "c", company_name: "C" }) as unknown as CurrentUser;

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    },
  });
});

describe("JB435: the project a phone is on", () => {
  it("is the one chosen on the phone, kept per account", () => {
    setPhoneProject("u", "b");
    expect(getPhoneProject("u")).toBe("b");
    expect(getPhoneProject("somebody-else")).toBe("");
    expect(onPhoneProject(phone([A, B]), "b")?.active_project).toMatchObject({ project_id: "b", project_name: "OIL & GAS" });
  });

  it("is nobody's choice for a phone on one project", () => {
    const one = phone([A]);
    expect(phoneProjects(one)).toEqual([]);
    expect(onPhoneProject(one, "a")).toBe(one);
  });

  it("is asked again when the chosen one was taken away", () => {
    expect(onPhoneProject(phone([A, B]), "gone")?.active_project).toBeNull();
  });

  it("follows a machine scanned on the other site, and still refuses a stranger's", () => {
    const user = onPhoneProject(phone([A, B]), "a")!;
    expect(equipmentScanTarget({ id: "m", project: "b", status: "ON_SITE" }, user)).toMatchObject({ switchTo: "b" });
    expect(equipmentScanTarget({ id: "m", project: "z", status: "ON_SITE" }, user)).toEqual({ otherProject: true });
  });
});

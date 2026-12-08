/**
 * The release browser walk of the 12-03 batch (coordinator, 12-04): the bugs
 * it found, each held here so it stays fixed.
 *
 * The runner has no DOM: the screens are read from their source.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const src = (path: string) => readFileSync(join(process.cwd(), "src", path), "utf8");

describe("walk list 1", () => {
  it("1. a permit's badge at the top of its window says 已过期 as the list and 审批状态 do", () => {
    const parts = src("components/permits/permit-parts.tsx");
    // Every badge reads the shown status (JB346): none reads the stored one.
    expect(parts).not.toMatch(/<PermitStatusBadge status=\{permit\.status\}/);
    expect(parts).toContain("status={permit ? <PermitStatusBadge status={shownPermitStatus(permit)} /> : undefined}");
    for (const path of ["components/permits/permits-office.tsx", "components/permits/field-permits.tsx"]) {
      for (const badge of src(path).match(/<PermitStatusBadge status=\{[^}]*\}/g) ?? []) {
        expect(badge).toContain("shownPermitStatus(");
      }
    }
  });

  it("2. 杂费报销's list exports and filters 已付款 as it shows it", () => {
    const office = src("components/sundry-claims/sundry-claims-office.tsx");
    const exported = office.slice(office.indexOf("const runExport ="), office.indexOf("return (", office.indexOf("const runExport =")));
    expect(exported).toContain('key: "shown_status"');
    expect(exported).toContain('PAID: t("status.PAID")');
    expect(exported).not.toContain('key: "state"');
    // JB372 (客户 12-07 事项25): 「待总部审批」 sits after 待处理.
    expect(office).toContain('options={(["SUBMITTED", PENDING_HQ, "CONFIRMED", "PAID", "REJECTED", "CANCELLED"] as const)');
    // The report words the server's PAID in the module's own words.
    expect(src("lib/report-preview.ts")).toContain('sundry_claims: "sundryClaim.status"');
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.sundryClaim.status as Record<string, string>).PAID).toBeTruthy();
    }
    expect(zh.sundryClaim.status.PAID).toBe("已付款");
  });

  it("3. 新增现场人员 names the holder already on the chosen project, under the phone box", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const words = (messages.errors.api as Record<string, string>).field_already_on_project;
      expect(words).toContain("{name}");
      expect(words).toContain("{project, select, none {} other {");
    }
    expect(zh.errors.api.field_already_on_project).toContain("已经在这个项目");
    expect(zh.errors.api.field_already_on_project).not.toContain("您");
    const client = src("services/api-client.ts");
    const takes = client.slice(client.indexOf("const FIELD_TAKES_REFUSAL"), client.indexOf("]);", client.indexOf("const FIELD_TAKES_REFUSAL")));
    expect(takes).toContain('"field_already_on_project"');
    // The form prints the phone field's error, which now reads the refusal.
    expect(src("components/field-staff/field-access-management.tsx")).toContain('fieldErrors?.fieldError("phone")');
  });

  it("4. 全部登出 has its own reason on the phone's sign-in screen, in 4 languages", async () => {
    const { FIELD_SIGN_IN_REASONS, signInWaitsForOffice } = await import("@/lib/field-install");
    const { FIELD_EXPLAINED_SIGN_OUTS } = await import("@/lib/auth-token");
    expect(FIELD_SIGN_IN_REASONS).toContain("field_all_signed_out");
    expect(FIELD_EXPLAINED_SIGN_OUTS).toContain("field_all_signed_out");
    // The boxes stay: the office's new PIN signs this same icon in.
    expect(signInWaitsForOffice("field_all_signed_out")).toBe(false);
    for (const messages of [zh, zhTW, en, ms]) {
      const api = messages.errors.api as Record<string, string>;
      expect(api.field_all_signed_out).toBeTruthy();
      expect(api.field_all_signed_out).not.toBe(api.field_link_replaced);
    }
    expect(zh.errors.api.field_all_signed_out).toBe("办公室已把你的账号全部登出。请向办公室拿新的登录资料。");
    expect(zh.errors.api.field_link_replaced).toBe("办公室重新发了登录资料。请输入你的手机号码和 PIN 登录。");
  });

  it("5. 设备操作员工时 改结束时间 / 改设备: a refusal shows once, under the button - no toast as well", () => {
    const service = src("services/equipment-hours.service.ts");
    for (const path of ['"/api/equipment-hours/adjust_end/"', '"/api/equipment-hours/move_session/"']) {
      const call = service.slice(service.indexOf(path), service.indexOf(");", service.indexOf(path)));
      expect(call).toContain("{ silent: true }");
    }
    const hours = src("components/equipment-hours/equipment-operator-hours.tsx");
    expect(hours).toContain("{error && (");
    expect(hours).toContain("setMoveError(reason_ instanceof ApiError ? reason_.message");
  });

  it("6. 现场人员管理: no 「项目」 label without its box when the top bar chooses the project", () => {
    const page = src("components/field-staff/field-staff-management.tsx");
    expect(page).toMatch(/\{!topBar\.active && \(\s*<FieldWrapper label=\{t\("project"\)\}>\s*<ProjectPicker/);
    // The list still follows the top bar with the picker not drawn.
    expect(page).toContain('const listProject = topBar.active ? topBar.projectId || "all" : project;');
    expect(page).toContain("getFieldStaff({ project: listProject || undefined");
  });
});

describe("walk list 2", () => {
  it("3. a consultant's package link follows ?project=, or the project the server names", async () => {
    const { packageProjectOf } = await import("@/components/contractor-ops/package-review");
    const { ApiError } = await import("@/interfaces/api");
    expect(packageProjectOf(new ApiError("x", 409, {}, "package_on_other_project", { project_id: "p-2", project: "PRJ-0003 A" }))).toBe("p-2");
    expect(packageProjectOf(new ApiError("x", 404, {}, "record_not_found"))).toBeNull();
    const review = src("components/contractor-ops/package-review.tsx");
    expect(review).toContain('const [packageProject, setPackageProject] = useState<string | null>(params.get("project"));');
    expect(review).toContain("useFollowLinkedProject(packageProject);");
    expect(review).toContain("onOtherProject={setPackageProject}");
    // One hook for both consultant pages that follow a link's project.
    expect(src("components/site-access/field-chats-consultant.tsx")).toContain('useFollowLinkedProject(params.get("project"));');
    const hook = src("hooks/use-follow-linked-project.ts");
    expect(hook).toContain("setActiveProjectId(wanted);");
    expect(hook).toContain("project.project_id === wanted && project.is_current");
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.errors.api as Record<string, string>).package_on_other_project).toContain("{project}");
    }
  }, 30_000);

  it("5. a package record's line counts what its complete PDF carries", async () => {
    const { packagePartCounts } = await import("@/lib/package-items");
    const counts = { photos: 5, documents: 0, files: 1 };
    expect(packagePartCounts({ counts, photos: [], documents: [], files: [{}] })).toEqual(counts);
    // An older snapshot without counts: the parts it lists.
    expect(packagePartCounts({ counts: null, photos: [{}, {}], documents: [{}], files: undefined })).toEqual({
      photos: 2,
      documents: 1,
      files: 0,
    });
    for (const path of ["components/contractor-ops/multi-engine.tsx", "components/contractor-ops/package-review.tsx"]) {
      const screen = src(path);
      expect(screen).toContain("...packagePartCounts(item),");
      expect(screen).not.toContain("photos: item.photos.length,");
    }
  });

  it("8. the /s/ page names a consultant alone when the server gives no firm", () => {
    const page = src("components/share-link/shared-file.tsx");
    expect(page).toContain('data.sender_name && data.company_name');
    expect(page).toContain('tFix("sharedFromSender", { sender: data.sender_name })');
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages as unknown as { jbfix: Record<string, string> }).jbfix.sharedFromSender).toContain("{sender}");
    }
    expect((zh as unknown as { jbfix: Record<string, string> }).jbfix.sharedFromSender).toBe("{sender} 发给你的文件");
  });
});

describe("walk list 3", () => {
  it("1. Django's password checks are worded in the reader's language", () => {
    const codes = ["password_too_similar", "password_too_short", "password_too_common", "password_entirely_numeric"];
    const client = src("services/api-client.ts");
    const wins = client.slice(client.indexOf("const CATALOGUE_WINS"), client.indexOf("]);", client.indexOf("const CATALOGUE_WINS")));
    for (const code of codes) {
      expect(wins).toContain(`"${code}"`);
      for (const messages of [zh, zhTW, en, ms]) {
        expect((messages.errors.field as Record<string, string>)[code]).toBeTruthy();
      }
    }
    expect((zh.errors.field as Record<string, string>).password_too_similar).toBe("密码和你的姓名或电子邮箱太像，请换一个。");
    expect(JSON.stringify(codes.map((code) => (zh.errors.field as Record<string, string>)[code]))).not.toContain("您");
  });

  it("3. an archived 材料进场 says it is corrected with 【授权更正】, not that nobody can change it", () => {
    const view = src("components/receipts/view-receipt.tsx");
    expect(view).toContain('data.movement_type === "ENTRY" && !data.superseded_by');
    expect(view).toContain('t("jbfix.archivedCorrectable")');
    expect(src("components/receipts/create-receipt.tsx")).toContain('"jbfix.archivedCorrectable"');
    for (const messages of [zh, zhTW, en, ms]) {
      const fix = (messages as unknown as { jbfix: Record<string, string> }).jbfix;
      const button = (messages as unknown as { jb337: { correct: { action: string } } }).jb337.correct.action;
      expect(fix.archivedCorrectable).toContain(button);
    }
    const zhFix = (zh as unknown as { jbfix: Record<string, string> }).jbfix.archivedCorrectable;
    expect(zhFix).toBe("已确认归档：不能删除；需要更正时，有授权的人按【授权更正】，修改会留下记录。");
    // Where 授权更正 does not apply the plain sentence stays.
    expect(zh.jb276.lockedNote).toContain("任何人都不能再修改");
  });

  it("4. Sundry Claim 核对 names its choice the payee (付款对象), as P5 does", () => {
    const j = zh.jb315 as unknown as Record<string, unknown> & { col: Record<string, string> };
    expect(j.checkChoosePayee).toBe("选择付款对象");
    expect(String(j.checkHelp)).toContain("先选付款对象");
    expect(j.col.payee).toBe("付款对象");
    expect(zh.errors.api.sundry_check_other_payee).not.toContain("报销人");
    for (const messages of [zh, zhTW, en, ms]) {
      const words = JSON.stringify([messages.jb315, messages.errors.api.sundry_check_other_payee]);
      expect(words).not.toMatch(/报销人|報銷人|[Cc]laimant|[Pp]enuntut/);
    }
    // 报销人 stays where it is the claimant (P5's hints).
    expect(zh.jb340.payeeHint).toContain("报销人");
  });

  it("5. 授权更正's PIN box has a title for every change it saves", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect((messages.signOff.action as Record<string, string>).receipt_correct_archived).toBeTruthy();
    }
    expect((zh.signOff.action as Record<string, string>).receipt_correct_archived).toBe("授权更正这笔进场单");
  });

  it("6. the daily report toolbar's buttons each have their own name", () => {
    const editor = src("components/progress/report-editor.tsx");
    for (const key of ["sizeSmall", "sizeMedium", "sizeLarge", "alignLeft", "alignCenter", "alignRight"]) {
      expect(editor).toContain(`aria-label={named("${key}")}`);
    }
    for (const messages of [zh, zhTW, en, ms]) {
      const names = Object.values((messages as unknown as { jbfix: { editor: Record<string, string> } }).jbfix.editor);
      expect(names).toHaveLength(6);
      expect(new Set(names).size).toBe(6);
    }
    const zhNames = (zh as unknown as { jbfix: { editor: Record<string, string> } }).jbfix.editor;
    expect([zhNames.sizeMedium, zhNames.alignCenter]).toEqual(["字体：中", "居中"]);
  });

  it("7. the signup 【通过】 window lists only the chosen package's modules", () => {
    const form = src("components/companies/signup-applications.tsx");
    expect(form).toContain("setting.data?.plan_modules?.[chosenPlan] ?? setting.data?.module_choices ?? []");
    expect(form).toContain("disabled_modules: disabled.filter((key) => choices.includes(key))");
    expect(src("services/signup.service.ts")).toContain("plan_modules?: Record<string, string[]>;");
  });
});

// Walk 3.5 follow-up: after 「停用链接」 a package's 发送记录 (which comes with the
// package, not the shares query) reloads at once, so the row reads 「链接已停用」.
describe("package send log reloads after 停用链接", () => {
  it("passes the package's own reload to the share line and calls it on success", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = path.resolve(__dirname);
    const log = fs.readFileSync(path.join(root, "shared/record-send-log.tsx"), "utf8");
    const parts = fs.readFileSync(path.join(root, "contractor-ops/package-claim-parts.tsx"), "utf8");
    expect(log).toMatch(/onStopped\?\.\(\)/);
    expect(log).toMatch(/<StopLinkButton share=\{share\} onStopped=\{onStopped\} \/>/);
    expect(parts).toMatch(/onStopped=\{onChanged\}/);
  });
});

/**
 * JB394 (客户 12-09): 「所有业务通知只在系统内部及手机端显示」「邮箱只用于账号开通、
 * 注册验证、密码重置及账号安全通知」. The server no longer mails a business
 * notice; the 「Email 通知」 switch (MSE's company page › 通知规则, and the
 * recycler's own 公司设置) says so, in all four languages (never 您).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = path.join(__dirname, "..", "..");
const read = (file: string) => readFileSync(path.join(src, file), "utf8");
const words = (language: string) => JSON.parse(read(`messages/${language}.json`)).jb394;

describe("JB394 the 「Email 通知」 switch says business notices are not mailed", () => {
  it("MSE's company page uses the new words", () => {
    const source = read("components/companies/company-locked-settings.tsx");
    expect(source).toContain('description={tAll("jb394.emailHelp")} checked={form.email_notifications}');
    expect(source).not.toContain('t("notificationSettings.emailHelp")');
  });
  it("the recycler's own settings use the new words", () => {
    const source = read("components/recycler-business/recycler-company-settings-workspace.tsx");
    expect(source).toContain('const tMail = useTranslations("jb394");');
    expect(source).toContain('help={tMail("emailHelp")} checked={settings.email_notifications}');
    expect(source).not.toContain('t("notifications.emailHelp")');
  });
  it("all four languages have them", () => {
    expect(words("zh").emailHelp).toContain("不再发邮件");
    expect(words("zh").emailHelp).toContain("只在系统和手机上显示");
    expect(words("zh-TW").emailHelp).toContain("不再發郵件");
    expect(words("en").emailHelp).toContain("no longer e-mailed");
    expect(words("ms").emailHelp).toContain("tidak lagi dihantar melalui e-mel");
    for (const language of ["zh", "zh-TW"]) expect(words(language).emailHelp).not.toContain("您");
  });
});

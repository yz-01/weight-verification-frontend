"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  Banknote,
  Building2,
  Camera,
  FileClock,
  History,
  ImageUp,
  KeyRound,
  Link2,
  Pencil,
  Plus,
  Save,
  Scale,
  ShieldCheck,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { MseAccessSection } from "@/components/platform-access/mse-access-section";
import { CompanyMenuNamesSection } from "@/components/settings/company-menu-names-section";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  FieldWrapper,
  ListHeader,
  LoadFailed,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { RecyclerSettings } from "@/interfaces/recycler";
import { bankNumberError } from "@/lib/bank-account";
import { DRIVER_LINK_CLOSE_RULES, type DriverLinkCloseRule } from "@/lib/driver-link";
import type { ContractorCompanyProfile } from "@/interfaces/site-access";
import type { CompanyBankAccount, CompanyBankAccountPayload } from "@/interfaces/company";
import {
  getRecyclerSettings,
  updateRecyclerSettings,
} from "@/services/recycler.service";
import {
  getContractorCompanyProfile,
  getOwnCompanyBankAccounts,
  createOwnCompanyBankAccount,
  deleteOwnCompanyBankAccount,
  setOwnPrimaryBankAccount,
  updateOwnCompanyBankAccount,
  updateContractorCompanyProfile,
} from "@/services/site-access.service";

export function RecyclerCompanySettingsWorkspace() {
  const t = useTranslations("recyclerCompanySettings");
  const common = useTranslations("common");
  // The background's words are the builder's 公司资料 ones (JB164), one text.
  const profileWords = useTranslations("siteControl.profile");
  // JB394 (客户 12-09): business notices are no longer e-mailed; say so where the switch is.
  const tMail = useTranslations("jb394");
  const { can, refresh } = useAuth();
  const queryClient = useQueryClient();
  const canManage = can("company_settings.manage");
  const settingsQuery = useQuery({
    queryKey: ["recycler-settings"],
    queryFn: getRecyclerSettings,
  });
  const profileQuery = useQuery({
    queryKey: ["recycler-company-profile"],
    queryFn: getContractorCompanyProfile,
  });
  const [settingsDraft, setSettingsDraft] = useState<Partial<RecyclerSettings>>({});
  const [profileDraft, setProfileDraft] = useState<Partial<ContractorCompanyProfile>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [backgroundFile, setBackgroundFile] = useState<File | null>(null);
  // JB164: the saved background taken away, sent with 【保存公司资料】 (as on
  // the builder's 公司资料, JB161).
  const [clearBackground, setClearBackground] = useState(false);
  const [bankEditing, setBankEditing] = useState<CompanyBankAccount | null | undefined>();
  const [bankRemoving, setBankRemoving] = useState<CompanyBankAccount | null>(null);
  const settings = settingsQuery.data
    ? { ...settingsQuery.data, ...settingsDraft }
    : null;
  const bankAccounts = useQuery({
    queryKey: ["recycler-company-bank-accounts"],
    queryFn: getOwnCompanyBankAccounts,
  });
  const profile = profileQuery.data
    ? { ...profileQuery.data, ...profileDraft }
    : null;

  const saveSettings = useMutation({
    mutationFn: () => updateRecyclerSettings(settingsDraft),
    onSuccess: async (saved) => {
      setSettingsDraft({});
      queryClient.setQueryData(["recycler-settings"], saved);
      await queryClient.invalidateQueries({ queryKey: ["recycler-settings"] });
    },
  });
  const saveProfile = useMutation({
    mutationFn: () =>
      updateContractorCompanyProfile(profileDraft, logoFile, backgroundFile, {
        removeBackground: clearBackground,
      }),
    onSuccess: async (saved) => {
      setProfileDraft({});
      setLogoFile(null);
      setBackgroundFile(null);
      setClearBackground(false);
      queryClient.setQueryData(["recycler-company-profile"], saved);
      await refresh();
    },
  });
  const removeBankAccount = useMutation({
    mutationFn: (id: string) => deleteOwnCompanyBankAccount(id),
    onSuccess: async () => {
      setBankRemoving(null);
      await queryClient.invalidateQueries({
        queryKey: ["recycler-company-bank-accounts"],
      });
    },
  });

  if (settingsQuery.isLoading || profileQuery.isLoading || !settings || !profile) {
    return <PageState text={t("state.loading")} />;
  }
  if (settingsQuery.isError || profileQuery.isError) {
    return <PageState text={t("state.error")} danger />;
  }
  const shownBackground = clearBackground ? "" : profile.background_image || "";

  const links = [
    { href: "/users", icon: Users, permission: "user.view", label: t("links.users"), help: t("links.usersHelp") },
    { href: "/roles", icon: KeyRound, permission: "role.view", label: t("links.roles"), help: t("links.rolesHelp") },
    { href: "/integrations", icon: Link2, permission: "integration.view", label: t("links.integrations"), help: t("links.integrationsHelp") },
    { href: "/scales", icon: Scale, permission: "scale.view", label: t("links.scales"), help: t("links.scalesHelp") },
    { href: "/login-records", icon: FileClock, permission: "audit.view", label: t("links.login"), help: t("links.loginHelp") },
    { href: "/audit-logs", icon: History, permission: "audit.view", label: t("links.audit"), help: t("links.auditHelp") },
  ].filter((item) => can(item.permission));

  const setSetting = <K extends keyof RecyclerSettings>(key: K, value: RecyclerSettings[K]) =>
    setSettingsDraft((current) => ({ ...current, [key]: value }));

  return (
    <div className="space-y-4 pb-8">
      <ListHeader title={t("title")} subtitle={t("subtitle")} />

      <section id="recycler-profile" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={Building2} title={t("profile.title")} description={t("profile.help")} />
        <div className="surface-panel grid gap-6 rounded-xl p-4 sm:p-6 lg:grid-cols-[9.375rem_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="grid aspect-square place-items-center overflow-hidden rounded-lg border bg-muted/30">
              {profile.logo ? <img src={profile.logo} alt={profile.name} className="h-full w-full object-contain" /> : <Building2 className="size-12 text-muted-foreground" />}
            </div>
            {canManage && (
              <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted">
                <ImageUp className="size-4" />
                <span className="truncate">{logoFile?.name || t("profile.logo")}</span>
                <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)} />
              </label>
            )}
            {/* C12: every company sets its own background, recyclers too.
                JB164: named and sized like the builder's (JB161, 客户 11-10
                第十一批 「仪表盘背景图 … 建议上传尺寸 1920 × 400px」), and it can
                be taken away. */}
            <div className="space-y-3" data-company-background>
              <p className="text-xs font-medium text-muted-foreground">{profileWords("dashboardBackground")}</p>
              <div className="grid aspect-[24/5] place-items-center overflow-hidden rounded-lg border bg-muted/30">
                {shownBackground ? <img src={shownBackground} alt={profileWords("dashboardBackground")} className="h-full w-full object-cover" /> : <ImageUp className="size-7 text-muted-foreground" />}
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-muted">
                    <ImageUp className="size-4 shrink-0" />
                    <span className="truncate">{backgroundFile?.name || t("profile.background")}</span>
                    <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0] ?? null; setBackgroundFile(file); if (file) setClearBackground(false); event.target.value = ""; }} />
                  </label>
                  {shownBackground && <Button type="button" variant="outline" size="icon" className="shrink-0 text-destructive" title={profileWords("removeBackground")} aria-label={profileWords("removeBackground")} onClick={() => { setBackgroundFile(null); setClearBackground(Boolean(profile.background_image)); }}><Trash2 /></Button>}
                </div>
              )}
              {clearBackground && !backgroundFile && <p className="text-xs text-muted-foreground">{profileWords("backgroundRemovePending")}</p>}
              <p className="text-2xs text-muted-foreground">{profileWords("backgroundHint")}</p>
            </div>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-2">
            <FieldWrapper label={t("profile.name")} required><Input disabled={!canManage} value={profile.name} onChange={(event) => setProfileDraft((current) => ({ ...current, name: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.registration")}><Input disabled={!canManage} value={profile.registration_no} onChange={(event) => setProfileDraft((current) => ({ ...current, registration_no: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.taxId")}><Input disabled={!canManage} value={profile.tax_id} onChange={(event) => setProfileDraft((current) => ({ ...current, tax_id: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.sst")}><Input disabled={!canManage} value={profile.sst_no} onChange={(event) => setProfileDraft((current) => ({ ...current, sst_no: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.contactPerson")}><Input disabled={!canManage} value={profile.contact_person} onChange={(event) => setProfileDraft((current) => ({ ...current, contact_person: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.designation")}><Input disabled={!canManage} value={profile.contact_designation} onChange={(event) => setProfileDraft((current) => ({ ...current, contact_designation: event.target.value }))} /></FieldWrapper>
            <FieldWrapper className="sm:col-span-2" label={t("profile.address")}><Input disabled={!canManage} value={profile.address_line_1} onChange={(event) => setProfileDraft((current) => ({ ...current, address_line_1: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.phone")}><Input disabled={!canManage} value={profile.contact_phone} onChange={(event) => setProfileDraft((current) => ({ ...current, contact_phone: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.email")}><Input disabled={!canManage} type="email" value={profile.contact_email} onChange={(event) => setProfileDraft((current) => ({ ...current, contact_email: event.target.value }))} /></FieldWrapper>
            <FieldWrapper label={t("profile.billingEmail")}><Input disabled={!canManage} type="email" value={profile.billing_email} onChange={(event) => setProfileDraft((current) => ({ ...current, billing_email: event.target.value }))} /></FieldWrapper>
            {canManage && <div className="sm:col-span-2"><Button disabledReason={!Object.keys(profileDraft).length && !logoFile && !backgroundFile && !clearBackground ? common("noChanges") : undefined} disabled={saveProfile.isPending || (!Object.keys(profileDraft).length && !logoFile && !backgroundFile && !clearBackground)} onClick={() => saveProfile.mutate()}><Save />{t("action.saveProfile")}</Button></div>}
          </div>
        </div>
      </section>

      <section id="recycler-bank" className="scroll-mt-20 space-y-3 rounded-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionHeading icon={Banknote} title={t("bank.title")} description={t("bank.help")} />
          {canManage && <Button onClick={() => setBankEditing(null)}><Plus />{t("bank.add")}</Button>}
        </div>
        <div className="surface-panel divide-y overflow-hidden rounded-xl">
          {bankAccounts.isError ? (
            <LoadFailed onRetry={() => void bankAccounts.refetch()} />
          ) : bankAccounts.isLoading ? (
            <p className="p-4 text-sm text-muted-foreground sm:px-6">{t("state.loading")}</p>
          ) : (bankAccounts.data?.results ?? []).length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("bank.empty")}</p>
          ) : (bankAccounts.data?.results ?? []).map((account) => (
            <div key={account.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{account.bank_name}</span>
                  {account.is_primary && <StatusBadge label={t("bank.primary")} tone="positive" />}
                  <StatusBadge label={t(`bank.verification.${account.verification_status}`)} tone={account.verification_status === "VERIFIED" ? "positive" : account.verification_status === "REJECTED" ? "danger" : "warning"} />
                </div>
                <p className="mt-1 break-all text-sm text-muted-foreground">{account.account_name} / {account.masked_account_number} / {account.currency}</p>
              </div>
              {canManage && <div className="flex items-center gap-1">
                {!account.is_primary && <Button variant="ghost" size="icon" title={t("bank.makePrimary")} onClick={() => void setOwnPrimaryBankAccount(account.id).then(() => queryClient.invalidateQueries({ queryKey: ["recycler-company-bank-accounts"] }))}><Star /></Button>}
                <Button variant="ghost" size="icon" title={t("bank.edit")} onClick={() => setBankEditing(account)}><Pencil /></Button>
                <Button variant="ghost" size="icon" className="text-destructive" title={t("bank.remove")} onClick={() => setBankRemoving(account)}><Trash2 /></Button>
              </div>}
            </div>
          ))}
        </div>
      </section>

      <section id="recycler-notifications" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={BellRing} title={t("notifications.title")} description={t("notifications.help")} />
        <div className="grid gap-3 md:grid-cols-3">
          <Toggle label={t("notifications.system")} help={t("notifications.systemHelp")} checked={settings.system_notifications} disabled={!canManage} onChange={(value) => setSetting("system_notifications", value)} />
          <Toggle label={t("notifications.email")} help={tMail("emailHelp")} checked={settings.email_notifications} disabled={!canManage} onChange={(value) => setSetting("email_notifications", value)} />
          <Toggle label={t("notifications.push")} help={t("notifications.pushHelp")} checked={settings.push_notifications} disabled={!canManage} onChange={(value) => setSetting("push_notifications", value)} />
        </div>
      </section>

      <section id="recycler-business" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={ShieldCheck} title={t("business.title")} description={t("business.help")} />
        <div className="surface-panel grid grid-cols-1 gap-4 rounded-xl p-4 sm:p-6 lg:grid-cols-3">
          <FieldWrapper label={t("business.deduction")}>
            <Input disabled={!canManage} type="number" min="0" step="0.001" value={settings.deduction_confirmation_kg} onChange={(event) => setSetting("deduction_confirmation_kg", event.target.value)} />
          </FieldWrapper>
          <HardwareToggle icon={Camera} label={t("business.cctv")} help={t("business.cctvHelp")} count={settings.ai_cctv_device_count} checked={settings.ai_cctv_enabled} disabled={!canManage} onChange={(value) => setSetting("ai_cctv_enabled", value)} />
          <HardwareToggle icon={Camera} label={t("business.anpr")} help={t("business.anprHelp")} count={settings.anpr_device_count} checked={settings.anpr_enabled} disabled={!canManage} onChange={(value) => setSetting("anpr_enabled", value)} />
        </div>
        <p className="text-sm text-muted-foreground">{t("business.hardwareOwner")}</p>
      </section>

      {/* 「后台可以设置」: the company default for driver sign-in links. The
          office can still pick the other rule for one link when sending it. */}
      <section id="recycler-driver-link" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={Link2} title={t("driverLink.title")} description={t("driverLink.help")} />
        <div className="surface-panel grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2 sm:p-6">
          <FieldWrapper label={t("driverLink.rule")}>
            <Select disabled={!canManage} value={settings.driver_link_close_rule} onValueChange={(value) => setSetting("driver_link_close_rule", value as DriverLinkCloseRule)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {DRIVER_LINK_CLOSE_RULES.map((rule) => (
                  <SelectItem key={rule} value={rule}>{t(`driverLink.ruleOption.${rule}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldWrapper>
          <FieldWrapper label={t("driverLink.idleDays")} hint={t("driverLink.idleDaysHint")}>
            <Input disabled={!canManage} type="number" inputMode="numeric" min="1" max="365" value={settings.driver_link_idle_days} onChange={(event) => setSetting("driver_link_idle_days", Number(event.target.value))} />
          </FieldWrapper>
        </div>
      </section>

      <section id="recycler-commission" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={Scale} title={t("commission.title")} description={t("commission.help")} />
        <div className="surface-panel grid grid-cols-1 gap-4 rounded-xl p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          {settings.commission ? (
            <>
              <ReadOnly label={t("commission.rule")} value={settings.commission.name} />
              <ReadOnly label={t("commission.basis")} value={t(`commission.basisValue.${settings.commission.basis}`)} />
              <ReadOnly label={t("commission.rate")} value={settings.commission.basis === "SETTLED_AMOUNT" ? `${settings.commission.rate}%` : `MYR ${settings.commission.rate} / t`} />
              <ReadOnly label={t("commission.cycle")} value={t(`commission.cycleValue.${settings.commission.cycle}`)} />
            </>
          ) : <p className="text-sm text-muted-foreground sm:col-span-2 lg:col-span-4">{t("commission.none")}</p>}
        </div>
      </section>

      {canManage && (
        <div className="sticky bottom-3 z-10 flex justify-end">
          <Button size="lg" disabledReason={!Object.keys(settingsDraft).length ? common("noChanges") : undefined} disabled={saveSettings.isPending || !Object.keys(settingsDraft).length} onClick={() => saveSettings.mutate()}>
            <Save />{t("action.saveSettings")}
          </Button>
        </div>
      )}

      <section id="recycler-links" className="scroll-mt-20 space-y-3 rounded-xl">
        <SectionHeading icon={ShieldCheck} title={t("links.title")} description={t("links.help")} />
        <div className="surface-panel grid overflow-hidden rounded-xl sm:grid-cols-2 xl:grid-cols-3">
          {links.map(({ href, icon: Icon, label, help }) => (
            <Link key={href} href={href} className="flex min-h-24 items-center gap-3 border-b border-r border-panel-border p-4 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Icon className="size-5" /></span>
              <span className="min-w-0"><span className="block font-semibold">{label}</span><span className="mt-1 block text-sm leading-5 text-muted-foreground">{help}</span></span>
            </Link>
          ))}
        </div>
      </section>

      {/* MSE 查看权限 (JB220, 客户 11-18): the same section as the builder's. */}
      {/* 菜单名称 (JB251, 客户 11-24 事项 2): only once MSE has opened it. */}
      <CompanyMenuNamesSection />
      <MseAccessSection />
      {bankEditing !== undefined && <BankAccountDialog account={bankEditing} onClose={() => setBankEditing(undefined)} onSaved={() => { setBankEditing(undefined); void queryClient.invalidateQueries({ queryKey: ["recycler-company-bank-accounts"] }); }} />}
      <ConfirmDialog
        open={bankRemoving !== null}
        onOpenChange={() => setBankRemoving(null)}
        title={t("bank.removeTitle")}
        description={t("bank.removeDescription", {
          account: bankRemoving
            ? `${bankRemoving.bank_name} ${bankRemoving.masked_account_number}`
            : "",
        })}
        confirmLabel={t("bank.removeConfirm")}
        isPending={removeBankAccount.isPending}
        onConfirm={() => {
          if (bankRemoving) removeBankAccount.mutate(bankRemoving.id);
        }}
      />
    </div>
  );
}

const EMPTY_BANK: CompanyBankAccountPayload = { bank_name: "", account_name: "", account_number: "", account_type: "CURRENT", currency: "MYR" };

function BankAccountDialog({ account, onClose, onSaved }: { account: CompanyBankAccount | null; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("recyclerCompanySettings");
  const common = useTranslations("common");
  const [draft, setDraft] = useState<CompanyBankAccountPayload>(() => account ? {
    bank_name: account.bank_name,
    branch: account.branch,
    swift_code: account.swift_code,
    account_name: account.account_name,
    account_number: "",
    account_type: account.account_type,
    currency: account.currency,
  } : EMPTY_BANK);
  const save = useMutation({
    mutationFn: () => account
      ? updateOwnCompanyBankAccount(account.id, Object.fromEntries(Object.entries(draft).filter(([key, value]) => key !== "account_number" || value)) as Partial<CompanyBankAccountPayload>)
      : createOwnCompanyBankAccount(draft),
    onSuccess: onSaved,
  });
  const set = (key: keyof CompanyBankAccountPayload, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{t(account ? "bank.editTitle" : "bank.addTitle")}</DialogTitle><DialogDescription>{t("bank.formHelp")}</DialogDescription></DialogHeader><div className="grid gap-4 sm:grid-cols-2">
    <FieldWrapper label={t("bank.bankName")} required><Input value={draft.bank_name} onChange={(event) => set("bank_name", event.target.value)} /></FieldWrapper>
    <FieldWrapper label={t("bank.branch")}><Input value={draft.branch ?? ""} onChange={(event) => set("branch", event.target.value)} /></FieldWrapper>
    <FieldWrapper label={t("bank.accountName")} required><Input value={draft.account_name} onChange={(event) => set("account_name", event.target.value)} /></FieldWrapper>
    <FieldWrapper label={t("bank.accountNumber")} required={!account} hint={account ? t("bank.numberKeep") : undefined} error={bankNumberError(save.error)}><Input inputMode="numeric" value={draft.account_number} onChange={(event) => set("account_number", event.target.value)} /></FieldWrapper>
    <FieldWrapper label={t("bank.accountType")}><select className="native-control" value={draft.account_type} onChange={(event) => set("account_type", event.target.value)}><option value="CURRENT">{t("bank.type.CURRENT")}</option><option value="SAVINGS">{t("bank.type.SAVINGS")}</option></select></FieldWrapper>
    <FieldWrapper label={t("bank.currency")}><Input maxLength={3} value={draft.currency ?? "MYR"} onChange={(event) => set("currency", event.target.value.toUpperCase())} /></FieldWrapper>
    <FieldWrapper className="sm:col-span-2" label={t("bank.swift")}><Input value={draft.swift_code ?? ""} onChange={(event) => set("swift_code", event.target.value.toUpperCase())} /></FieldWrapper>
  </div><DialogFooter><Button variant="outline" onClick={onClose}>{common("cancel")}</Button><Button requires={[[draft.bank_name, t("bank.bankName")], [draft.account_name, t("bank.accountName")], [Boolean(account) || draft.account_number, t("bank.accountNumber")]]} disabled={save.isPending} onClick={() => save.mutate()}><Save />{common("save")}</Button></DialogFooter></DialogContent></Dialog>;
}

function SectionHeading({ title, description }: { icon: typeof Building2; title: string; description: string }) {
  return <div className="min-w-0"><h2 className="panel-title">{title}</h2><p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p></div>;
}

function Toggle({ label, help, checked, disabled, onChange }: { label: string; help: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <label className="surface-panel flex min-h-24 items-center justify-between gap-4 rounded-xl p-4"><span className="min-w-0"><span className="block font-medium">{label}</span><span className="mt-1 block text-sm leading-5 text-muted-foreground">{help}</span></span><Switch checked={checked} disabled={disabled} onCheckedChange={onChange} /></label>;
}

/**
 * AI CCTV / ANPR (JB214-5, Lucas 11-16 「把它们真的做出来」): the switch now
 * decides what the yard does, so its words say what on and off do, and - with
 * no device bound - that switching it on changes nothing yet.
 */
function HardwareToggle({ icon: Icon, label, help, count, checked, disabled, onChange }: { icon: typeof Camera; label: string; help: string; count: number; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  const t = useTranslations("recyclerCompanySettings");
  return <div className="flex items-start justify-between gap-4 rounded-lg border bg-muted/30 p-3"><div className="flex min-w-0 gap-3"><Icon className="mt-0.5 size-5 shrink-0 text-primary" /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="font-medium">{label}</span><StatusBadge label={t("business.deviceCount", { count })} tone={count ? "positive" : "neutral"} /></div><p className="mt-1 text-sm leading-5 text-muted-foreground">{help}</p>{count === 0 && <p className="mt-1 text-sm leading-5 text-muted-foreground" data-testid="hardware-none-bound">{t("business.noDevice")}</p>}</div></div><Switch checked={checked} disabled={disabled} onCheckedChange={onChange} /></div>;
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-medium text-muted-foreground">{label}</p><p className="mt-1 break-words font-semibold">{value}</p></div>;
}

function PageState({ text, danger = false }: { text: string; danger?: boolean }) {
  return <div className={`grid min-h-48 place-items-center rounded-xl border border-dashed border-panel-border p-6 text-center text-sm ${danger ? "text-destructive" : "text-muted-foreground"}`}>{text}</div>;
}

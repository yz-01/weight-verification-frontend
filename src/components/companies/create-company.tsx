"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  Plus,
  Save,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { OwnerAccountPanel } from "@/components/companies/owner-account-panel";
import { useFinishForm } from "@/components/shared/dialog-navigation";
import { CollapsibleFormBlock } from "@/components/shared/form-collapse";
import {
  SelectField,
  TextField,
  type BoundField,
} from "@/components/shared/form-fields";
import {
  FormSection,
  FormShell,
  applyServerErrors,
  optionalEmail,
  optionalPositiveInteger,
  required,
  requiredEmail,
} from "@/components/shared/form-shell";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import { ApiError } from "@/interfaces/api";
import type { EmailCopy } from "@/interfaces/auth";
import type {
  CompanyDetail,
  CompanyPayload,
  CompanyType,
} from "@/interfaces/company";
import { BILLING_CYCLE_MONTHS, type BillingCycle } from "@/interfaces/subscription";
import { inviteEmailCopy } from "@/lib/invite-email";
import { localToday } from "@/lib/local-date";
import { MALAYSIA_STATES } from "@/lib/malaysia";
import {
  cycleBill,
  cycleMonths,
  defaultPlanId,
  pickerPlans,
  trialEndsOn,
} from "@/lib/plan-terms";
import {
  createCompany,
  getPlanPickerOptions,
  uploadCompanyDocument,
  updateCompany,
} from "@/services/companies.service";

/** Blank, or a whole number from 0: the trial's days (0 skips it). */
function optionalWholeNumber(message: string) {
  return ({ value }: { value: string }) =>
    value.trim() === "" || /^\d+$/.test(value.trim()) ? undefined : message;
}

/** Blank becomes null (the package's own limit), anything else a number. */
function limitOrNull(raw: string): number | null {
  return raw.trim() === "" ? null : Number(raw);
}

/**
 * 「客户开通资料（必填）」 (JB377, 客户 12-07 事项30): the seven fields on top.
 * Filling these alone opens the company, its administrator and the
 * subscription; the server holds the same seven (``create_company``).
 */
export const OPENING_FIELDS = [
  "name",
  "type",
  "contact_person",
  "contact_phone",
  "owner_email",
  "plan",
  "subscription_months",
] as const;

/**
 * Everything in 「客户公司详细资料（全部选填）」, folded under 【展开】. When one
 * of them needs a change - its own check on submit, or the server's - the
 * block opens so the box can be seen.
 */
export const DETAIL_FIELDS = [
  "registration_no",
  "ssm_new_registration_no",
  "ssm_registered_name",
  "ssm_incorporated_on",
  "ssm_expires_on",
  "business_type",
  "industry_code",
  "tax_id",
  "sst_no",
  "paid_up_capital",
  "employee_count",
  "website",
  "logo",
  "address_line_1",
  "address_line_2",
  "city",
  "state",
  "postcode",
  "country",
  "latitude",
  "longitude",
  "contact_designation",
  "contact_email",
  "billing_email",
  "finance_contact_person",
  "finance_contact_phone",
  "trial_days",
  "project_limit_override",
  "site_limit_override",
  "scale_limit_override",
  "subscription_expires_on",
  "default_language",
  "timezone",
] as const;

/** 订阅周期 = the package's 付款周期 (月付 / 季付 / 半年付 / 年付), kept as its months. */
const BILLING_CYCLES: BillingCycle[] = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"];

/** Whether a refusal named a field folded under 「客户公司详细资料」. */
export function namesDetailField(fields: Iterable<string>): boolean {
  const details = new Set<string>(DETAIL_FIELDS);
  for (const field of fields) if (details.has(field)) return true;
  return false;
}

/**
 * 新增公司 starts from the 11.2.2 默认配套 and the package's 付款周期
 * (JB213, Lucas 11-16 「把它们真的做出来」). Renders nothing: it only fills
 * the plan when none is chosen yet, and the months each time the package
 * changes - the operator can still change either afterwards.
 */
function PlanDefaults({
  type,
  planId,
  plans,
  setPlan,
  setMonths,
}: {
  type: CompanyType | "";
  planId: string;
  plans: { id: string; audience: CompanyType; is_active: boolean; is_public: boolean; is_default?: boolean; billing_cycle: string }[];
  setPlan: (id: string) => void;
  setMonths: (months: number) => void;
}) {
  const seenPlan = useRef(planId);
  useEffect(() => {
    if (planId) return;
    const preferred = defaultPlanId(plans, type);
    if (preferred) setPlan(preferred);
  }, [planId, plans, type, setPlan]);
  useEffect(() => {
    if (planId === seenPlan.current) return;
    seenPlan.current = planId;
    const plan = plans.find((candidate) => candidate.id === planId);
    if (plan) setMonths(cycleMonths(plan.billing_cycle));
  }, [planId, plans, setMonths]);
  return null;
}

const TIMEZONES = [
  "Asia/Kuala_Lumpur",
  "Asia/Singapore",
  "Asia/Jakarta",
  "Asia/Bangkok",
  "UTC",
];

/**
 * The company form, shared by create and edit.
 *
 * Edit passes the existing record; create passes nothing. Keeping one
 * component means a field added for one is present in the other, which is the
 * failure this arrangement exists to prevent.
 *
 * JB377 (客户 12-07 事项30): two parts. On top 「客户开通资料（必填）」 - 公司名称,
 * 公司类型, 联系人, 公司电话, 客户管理员登录邮箱, 套餐, 订阅周期; below
 * 「客户公司详细资料（全部选填）」, folded, with every other detail (注册号, SSM,
 * 成立日期 … 公司标志, 公司地址, 公司证书, preferences). No bank account
 * (「银行账户栏目全部删除」); the company code is the system's. Editing has
 * the same two parts (the administrator's account shows under the top part).
 */
export function CreateCompany({
  company,
  defaultType,
  after,
}: {
  company?: CompanyDetail;
  defaultType?: CompanyType;
  /** Shown after the fields: on edit, the company's 入驻资料. */
  after?: React.ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const finish = useFinishForm();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isEdit = company !== undefined;
  const fixedType = company?.type ?? defaultType;
  const [formError, setFormError] = useState<string | null>(null);
  // 「客户公司详细资料（全部选填）」 starts folded, on create and on edit.
  const [detailsOpen, setDetailsOpen] = useState(false);
  // Non-empty only when the owner's activation email could not be sent, in
  // which case this link is the only way into the company that was just
  // created — so the form is replaced by it rather than navigating away.
  const [ownerLink, setOwnerLink] = useState("");
  const [ownerLinkCopied, setOwnerLinkCopied] = useState(false);
  const [doneHref, setDoneHref] = useState("");
  const [logo, setLogo] = useState<File | null>(null);
  const [ssmCertificate, setSsmCertificate] = useState<File | null>(null);
  const [companyProfile, setCompanyProfile] = useState<File | null>(null);
  // The picker lists what 「在套餐选择中显示」 allows, plus the package this
  // company is already on even if hidden or stopped (JB213, 4g).
  const plansQuery = useQuery({
    queryKey: ["subscription-plans", "picker", company?.plan ?? ""],
    queryFn: () => getPlanPickerOptions(company?.plan),
  });
  const plans = plansQuery.data;
  const plansLoading = plansQuery.isLoading;

  const mutation = useMutation({
    mutationFn: async (values: CompanyPayload) => {
      const saved = isEdit
        ? await updateCompany(company.id, values)
        : await createCompany(values);
      // 公司证书 are optional now (事项30): uploaded only when chosen.
      if (!isEdit && (ssmCertificate || companyProfile)) {
        try {
          if (ssmCertificate) {
            await uploadCompanyDocument(
              saved.id,
              "SSM_CERTIFICATE",
              ssmCertificate,
              { title: t("companies.onboarding.create.ssmTitle") },
            );
          }
          if (companyProfile) {
            await uploadCompanyDocument(saved.id, "OTHER", companyProfile, {
              title: t("companies.onboarding.create.profileTitle"),
            });
          }
        } catch (error) {
          // The tenant itself already exists. Move to the resumable edit page
          // so retrying cannot create a duplicate company.
          router.replace(`/companies/${saved.id}/edit?onboarding=incomplete`);
          throw error;
        }
      }
      return saved;
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
      // JB208-12 (Lucas 11-16 audit): a new company opens on its own page,
      // where 入驻资料 says what is still missing before its owner can sign
      // in - the directory said nothing about it.
      const next =
        !isEdit && user?.portal === "MSE_ADMIN"
          ? `/companies/${saved.id}`
          : listHref;
      if (saved.owner_invitation_url) {
        setOwnerLink(saved.owner_invitation_url);
        setDoneHref(next);
        return;
      }
      finish(next);
    },
  });

  const form = useForm({
    defaultValues: {
      name: company?.name ?? "",
      type: company?.type ?? defaultType ?? "",
      registration_no: company?.registration_no ?? "",
      ssm_new_registration_no: company?.ssm_new_registration_no ?? "",
      ssm_registered_name: company?.ssm_registered_name ?? "",
      ssm_incorporated_on: company?.ssm_incorporated_on ?? "",
      ssm_expires_on: company?.ssm_expires_on ?? "",
      business_type: company?.business_type ?? "",
      industry_code: company?.industry_code ?? "",
      tax_id: company?.tax_id ?? "",
      sst_no: company?.sst_no ?? "",
      paid_up_capital: company?.paid_up_capital ?? "",
      employee_count: company?.employee_count?.toString() ?? "",
      website: company?.website ?? "",
      address_line_1: company?.address_line_1 ?? "",
      address_line_2: company?.address_line_2 ?? "",
      city: company?.city ?? "",
      state: company?.state ?? "",
      postcode: company?.postcode ?? "",
      country: company?.country ?? "Malaysia",
      latitude: company?.latitude ?? "",
      longitude: company?.longitude ?? "",
      owner_email: "",
      contact_person: company?.contact_person ?? "",
      contact_designation: company?.contact_designation ?? "",
      contact_phone: company?.contact_phone ?? "",
      contact_email: company?.contact_email ?? "",
      billing_email: company?.billing_email ?? "",
      finance_contact_person: company?.finance_contact_person ?? "",
      finance_contact_phone: company?.finance_contact_phone ?? "",
      default_language: company?.default_language ?? "en",
      timezone: company?.timezone ?? "Asia/Kuala_Lumpur",
      plan: company?.plan ?? "",
      project_limit_override: company?.project_limit_override?.toString() ?? "",
      site_limit_override: company?.site_limit_override?.toString() ?? "",
      scale_limit_override: company?.scale_limit_override?.toString() ?? "",
      // Blank = the package's 试用天数 (JB213); create only.
      trial_days: "",
      subscription_months: company?.subscription_months?.toString() ?? "1",
      subscription_expires_on: company?.subscription_expiry_is_custom
        ? (company.subscription_expires_on ?? "")
        : "",
    },
    // A folded detail failed its own check: open the block so it is seen.
    onSubmitInvalid: ({ formApi }) => {
      const meta = formApi.state.fieldMeta as Record<string, { errors?: unknown[] } | undefined>;
      const failing = Object.keys(meta).filter((name) => (meta[name]?.errors?.length ?? 0) > 0);
      if (namesDetailField(failing)) {
        setDetailsOpen(true);
        setFormError(t("jb377.details.openedForError"));
      }
    },
    onSubmit: async ({ value }) => {
      setFormError(null);
      try {
        const override = value.project_limit_override.trim();
        const type = (fixedType ?? value.type) as CompanyType;
        // The owner belongs to creation only. On edit the backend refuses
        // these fields outright rather than accepting them and doing nothing,
        // so they are stripped here instead of being sent and rejected.
        // His name and phone are the 联系人 and 公司电话 (the server's own
        // fallback, ``create_company_owner``).
        const {
          owner_email,
          trial_days,
          site_limit_override,
          scale_limit_override,
          ...companyValues
        } = value;
        const ownerFields: Partial<CompanyPayload> = isEdit
          ? {}
          : {
              owner_email,
              // Left out, the package's own 试用天数 (JB213, Q5 = A).
              trial_days: trial_days.trim() === "" ? undefined : Number(trial_days),
              // Wording comes from the message catalogue so the owner is
              // written to in their own language; the backend only splices in
              // the token, which is the one thing the frontend cannot know.
              // JB242: and how long its link lasts, in this language.
              owner_email_copy: inviteEmailCopy(t, locale) satisfies EmailCopy,
            };
        const basePayload = {
          ...companyValues,
          ...ownerFields,
          type,
          ssm_incorporated_on: value.ssm_incorporated_on || null,
          ssm_expires_on: value.ssm_expires_on || null,
          paid_up_capital: value.paid_up_capital
            ? Number(value.paid_up_capital)
            : null,
          employee_count: value.employee_count
            ? Number(value.employee_count)
            : null,
          latitude: value.latitude ? Number(value.latitude) : null,
          longitude: value.longitude ? Number(value.longitude) : null,
          // Editing another field without choosing a new image must preserve
          // the existing company logo instead of sending an explicit null.
          logo: logo ?? undefined,
        };
        const subscriptionMonths = Number(value.subscription_months) as
          1 | 3 | 6 | 12;
        const customExpiry = value.subscription_expires_on || null;
        const subscriptionChanged =
          !isEdit ||
          value.plan !== company.plan ||
          subscriptionMonths !== (company.subscription_months ?? 1) ||
          customExpiry !==
            (company.subscription_expiry_is_custom
              ? company.subscription_expires_on
              : null);
        const subscriptionFields = {
          plan: value.plan || null,
          subscription_months: subscriptionChanged
            ? subscriptionMonths
            : undefined,
          subscription_expires_on: subscriptionChanged
            ? customExpiry
            : undefined,
          subscription_expiry_is_custom: subscriptionChanged
            ? Boolean(customExpiry)
            : undefined,
        };
        const payload: CompanyPayload =
          type === "CONTRACTOR"
            ? {
                ...basePayload,
                ...subscriptionFields,
                project_limit_override:
                  override === "" ? null : Number(override),
              }
            : {
                ...basePayload,
                ...subscriptionFields,
                project_limit_override: undefined,
                // 场地上限 / 地磅上限 MSE lifts per recycler (JB213).
                site_limit_override: limitOrNull(site_limit_override),
                scale_limit_override: limitOrNull(scale_limit_override),
              };
        await mutation.mutateAsync({
          ...payload,
        });
      } catch (error) {
        if (error instanceof ApiError && error.isValidation) {
          // Put the server's field messages beside the inputs they belong to.
          // A duplicate registration number is only detectable server-side, and
          // a toast leaves the user hunting for which field it meant.
          const leftover = applyServerErrors(
            error.errors,
            form as unknown as Parameters<typeof applyServerErrors>[1],
          );
          // A folded detail the server refused: open the block (JB377).
          const inDetails = namesDetailField(Object.keys(error.errors));
          if (inDetails) setDetailsOpen(true);
          setFormError(
            leftover[0] ??
              (inDetails ? t("jb377.details.openedForError") : error.message || null),
          );
        } else if (error instanceof ApiError && error.message) {
          setFormError(error.message);
        }
      }
    },
  });

  const listHref =
    user?.portal === "MSE_ADMIN"
      ? "/companies/admin/directory"
      : "/companies";

  if (ownerLink) {
    return (
      <div className="surface-panel mx-auto max-w-2xl space-y-4 rounded-xl p-4 sm:p-6">
        <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="min-w-0">
            <p className="font-semibold">
              {t("companies.owner.notSentTitle")}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("companies.owner.notSentBody")}
            </p>
          </div>
        </div>
        <div className="rounded-lg border bg-muted/30 p-3">
          <p className="break-all font-mono text-xs">{ownerLink}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(ownerLink);
              setOwnerLinkCopied(true);
            }}
          >
            <Copy />
            {t("common.copy")}
          </Button>
          <Button onClick={() => finish(doneHref || listHref)}>
            {t("common.close")}
          </Button>
        </div>
        {ownerLinkCopied && (
          <p className="text-xs text-success">
            {t("companies.owner.linkCopied")}
          </p>
        )}
      </div>
    );
  }

  return (
    <FormShell
      backHref={listHref}
      backLabel={t("companies.title")}
      title={isEdit ? t("companies.editTitle") : t("companies.createTitle")}
      isSubmitting={mutation.isPending}
      submitLabel={isEdit ? t("common.save") : t("common.create")}
      submitIcon={isEdit ? Save : Plus}
      onSubmit={() => void form.handleSubmit()}
      footerError={formError}
      after={after}
    >
      {/* 上方：客户开通资料（必填） - the seven fields, the only required ones. */}
      <FormSection title={t("jb377.opening.title")} id="company-opening">
        {!isEdit && (
          <p className="text-sm text-muted-foreground md:col-span-2 xl:col-span-3" data-opening-hint>
            {t("jb377.opening.hint")}
          </p>
        )}
        <form.Field
          name="name"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("companies.field.name")}
              required
            />
          )}
        </form.Field>

        <form.Field
          name="type"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <SelectField
              field={field as unknown as BoundField}
              label={t("jb377.field.companyType")}
              size="md"
              required
              // A contractor's projects and a recycler's weigh sessions do not
              // interchange, so the backend refuses to change this after
              // creation. Locking it here says so before the request fails.
              disabled={isEdit || defaultType !== undefined}
              hint={
                isEdit || defaultType !== undefined
                  ? t("companies.typeLocked")
                  : undefined
              }
              options={
                fixedType
                  ? [
                      {
                        value: fixedType,
                        label: t(`companies.type.${fixedType}`),
                      },
                    ]
                  : [
                      {
                        value: "CONTRACTOR",
                        label: t("companies.type.CONTRACTOR"),
                      },
                      {
                        value: "RECYCLER",
                        label: t("companies.type.RECYCLER"),
                      },
                    ]
              }
            />
          )}
        </form.Field>

        <form.Field
          name="contact_person"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("companies.field.contactPerson")}
              size="md"
              required
            />
          )}
        </form.Field>

        <form.Field
          name="contact_phone"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("jb377.field.companyPhone")}
              required
              type="tel"
            />
          )}
        </form.Field>

        {!isEdit && (
          <form.Field
            name="owner_email"
            validators={{
              onSubmit: requiredEmail(
                t("validation.required"),
                t("validation.email"),
              ),
            }}
          >
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("jb377.field.adminEmail")}
                size="lg"
                required
                type="email"
                autoComplete="off"
                hint={t("companies.owner.emailHint")}
              />
            )}
          </form.Field>
        )}

        <form.Subscribe
          selector={(state) => [state.values.type, state.values.plan, state.values.trial_days] as const}
        >
          {([selectedType, selectedPlanId, trialDaysValue]) => {
            const eligiblePlans = pickerPlans(
              plans?.results ?? [],
              selectedType as CompanyType | "",
              company?.plan,
            );
            const selectedPlan = eligiblePlans.find((plan) => plan.id === selectedPlanId);
            // A trial applies on create only, and only on a package that has one.
            const trialDays =
              !isEdit && selectedPlan && selectedPlan.trial_days > 0
                ? trialDaysValue.trim() === ""
                  ? selectedPlan.trial_days
                  : Number(trialDaysValue) || 0
                : 0;
            const trialEnd = trialDays > 0 ? trialEndsOn(localToday(), trialDays) : null;
            return (
              <>
                {!isEdit && (
                  <PlanDefaults
                    type={selectedType as CompanyType | ""}
                    planId={selectedPlanId}
                    plans={eligiblePlans}
                    setPlan={(id) => form.setFieldValue("plan", id)}
                    setMonths={(months) => form.setFieldValue("subscription_months", String(months))}
                  />
                )}
                <div className="space-y-1">
                  <form.Field
                    name="plan"
                    validators={{ onSubmit: required(t("validation.required")) }}
                  >
                    {(field) => (
                      <SelectField
                        field={field as unknown as BoundField}
                        label={t("companies.field.plan")}
                        size="lg"
                        required
                        hint={
                          plansLoading
                            ? t("common.loading")
                            : !selectedType
                              ? t("jb377.field.planNeedsType")
                              : undefined
                        }
                        options={eligiblePlans.map((plan) => {
                          // Not billed monthly: also what one bill is (JB213
                          // walk 11-17), priced as the SaaS bill prices it.
                          const bill = cycleBill(plan);
                          const terms =
                            plan.tier === "PARTNER"
                              ? t("companies.planTerms.partner", {
                                  currency: plan.currency,
                                  fee: plan.setup_fee,
                                  rate: plan.effective_commission_rate ?? "0",
                                })
                              : plan.tier === "STANDARD"
                                ? bill
                                  ? t("companies.planTerms.standardCycle", {
                                      currency: plan.currency,
                                      fee: plan.monthly_fee,
                                      cycle: t(`subscriptions.billingCycle.${plan.billing_cycle}`),
                                      months: bill.months,
                                      amount: bill.amount,
                                    })
                                  : t("companies.planTerms.standard", {
                                      currency: plan.currency,
                                      fee: plan.monthly_fee,
                                    })
                                : plan.max_projects === null
                                  ? t("contractorPartners.unlimitedProjects")
                                  : t("contractorPartners.projectLimit", {
                                      count: plan.max_projects,
                                    });
                          const name = plan.is_public
                            ? plan.name
                            : t("companies.planHidden", { name: plan.name });
                          return {
                            value: plan.id,
                            label: `${name} (${terms})`,
                          };
                        })}
                      />
                    )}
                  </form.Field>
                  <QueryFailedNote query={plansQuery} what={t("companies.what.plans")} />
                </div>

                <form.Field
                  name="subscription_months"
                  validators={{ onSubmit: required(t("validation.required")) }}
                >
                  {(field) => (
                    <SelectField
                      field={field as unknown as BoundField}
                      label={t("companies.field.subscriptionMonths")}
                      size="md"
                      required
                      // On a free trial the paid term does not start today:
                      // it starts once 续期 converts the trial (JB213 walk
                      // 11-17). The trial being chosen (create) or running
                      // (edit) says so instead.
                      hint={
                        trialEnd || company?.trial_ends_on
                          ? t("companies.subscriptionMonthsTrialHint", {
                              date: trialEnd ?? company?.trial_ends_on ?? "",
                            })
                          : t("companies.subscriptionMonthsHint")
                      }
                      // The package's 付款周期 words (JB377: 「订阅周期」 is
                      // 月付 / 季付 / 半年付 / 年付), stored as its months.
                      options={BILLING_CYCLES.map((cycle) => ({
                        value: String(BILLING_CYCLE_MONTHS[cycle]),
                        label: t(`subscriptions.billingCycle.${cycle}`),
                      }))}
                    />
                  )}
                </form.Field>
              </>
            );
          }}
        </form.Subscribe>
      </FormSection>

      {/* On edit the 客户管理员登录邮箱 cannot change here - the backend refuses
          it, handing the account to a different person is not an edit. This
          shows where the activation key went, and lets a superadmin correct a
          typed character. */}
      {isEdit && company ? <OwnerAccountPanel companyId={company.id} /> : null}

      {/* 下方：客户公司详细资料（全部选填） - folded; nothing in it is required. */}
      <CollapsibleFormBlock
        id="company-details"
        title={t("jb377.details.title")}
        hint={t("jb377.details.hint")}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        expandLabel={t("jb377.details.expand")}
        collapseLabel={t("jb377.details.collapse")}
      >
        <FormSection title={t("jb377.details.registrationTitle")}>
          <form.Field name="registration_no">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.registrationNo")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="ssm_new_registration_no">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.ssmNewRegistrationNo")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="ssm_registered_name">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.ssmRegisteredName")}
                optional
              />
            )}
          </form.Field>

          <form.Field name="ssm_incorporated_on">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.ssmIncorporatedOn")}
                optional
                type="date"
              />
            )}
          </form.Field>

          <form.Field name="ssm_expires_on">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.ssmExpiresOn")}
                optional
                type="date"
              />
            )}
          </form.Field>

          <form.Field name="business_type">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.businessType")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="industry_code">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.industryCode")}
                size="sm"
                optional
              />
            )}
          </form.Field>

          <form.Field name="tax_id">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.taxId")}
                size="md"
                optional
                hint={t("companies.taxIdHint")}
              />
            )}
          </form.Field>

          <form.Field name="sst_no">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.sstNo")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="paid_up_capital">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.paidUpCapital")}
                optional
                type="number"
                min={0}
                step="0.01"
              />
            )}
          </form.Field>

          <form.Field name="employee_count">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.employeeCount")}
                optional
                type="number"
                min={0}
                step={1}
              />
            )}
          </form.Field>

          <form.Field name="website">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.website")}
                size="lg"
                optional
                type="url"
              />
            )}
          </form.Field>

          <FieldWrapper
            label={t("companies.field.logo")}
            optional={t("common.optional")}
          >
            <Input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => setLogo(event.target.files?.[0] ?? null)}
            />
          </FieldWrapper>
        </FormSection>

        <FormSection title={t("companies.section.address")}>
          <form.Field name="address_line_1">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.addressLine1")}
                optional
                className="md:col-span-2"
              />
            )}
          </form.Field>

          <form.Field name="address_line_2">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.addressLine2")}
                optional
              />
            )}
          </form.Field>

          <form.Field name="city">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.city")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="state">
            {(field) => (
              <SelectField
                field={field as unknown as BoundField}
                label={t("companies.field.state")}
                size="md"
                optional
                options={MALAYSIA_STATES.map((state) => ({
                  value: state,
                  label: state,
                }))}
              />
            )}
          </form.Field>

          <form.Field name="postcode">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.postcode")}
                size="xs"
                optional
              />
            )}
          </form.Field>

          <form.Field name="country">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.country")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="latitude">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.latitude")}
                optional
                type="number"
                min={-90}
                max={90}
                step="0.000001"
              />
            )}
          </form.Field>

          <form.Field name="longitude">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.longitude")}
                optional
                type="number"
                min={-180}
                max={180}
                step="0.000001"
              />
            )}
          </form.Field>
        </FormSection>

        <FormSection title={t("jb377.details.contactTitle")}>
          <form.Field name="contact_designation">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.contactDesignation")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field
            name="contact_email"
            validators={{ onSubmit: optionalEmail(t("validation.email")) }}
          >
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.contactEmail")}
                size="lg"
                optional
                type="email"
              />
            )}
          </form.Field>

          <form.Field
            name="billing_email"
            validators={{ onSubmit: optionalEmail(t("validation.email")) }}
          >
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.billingEmail")}
                size="lg"
                optional
                type="email"
              />
            )}
          </form.Field>

          <form.Field name="finance_contact_person">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.financeContactPerson")}
                size="md"
                optional
              />
            )}
          </form.Field>

          <form.Field name="finance_contact_phone">
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("companies.field.financeContactPhone")}
                optional
                type="tel"
              />
            )}
          </form.Field>
        </FormSection>

        <form.Subscribe
          selector={(state) => [state.values.type, state.values.plan, state.values.trial_days] as const}
        >
          {([selectedType, selectedPlanId, trialDaysValue]) => {
            const eligiblePlans = pickerPlans(
              plans?.results ?? [],
              selectedType as CompanyType | "",
              company?.plan,
            );
            const selectedPlan = eligiblePlans.find((plan) => plan.id === selectedPlanId);
            const trialDays =
              !isEdit && selectedPlan && selectedPlan.trial_days > 0
                ? trialDaysValue.trim() === ""
                  ? selectedPlan.trial_days
                  : Number(trialDaysValue) || 0
                : 0;
            const trialEnd = trialDays > 0 ? trialEndsOn(localToday(), trialDays) : null;
            return selectedType ? (
              <FormSection title={t("jb377.details.subscriptionTitle")}>
                {!isEdit && selectedPlan && selectedPlan.trial_days > 0 && (
                  <form.Field
                    name="trial_days"
                    validators={{
                      onSubmit: optionalWholeNumber(t("validation.positiveInteger")),
                    }}
                  >
                    {(field) => (
                      <TextField
                        field={field as unknown as BoundField}
                        label={t("companies.field.trialDays")}
                        optional
                        type="number"
                        min={0}
                        step={1}
                        placeholder={String(selectedPlan.trial_days)}
                        hint={`${t("companies.trialDaysHint", { days: selectedPlan.trial_days })}${
                          trialEnd ? ` ${t("subscriptions.badge.trialUntil", { date: trialEnd })}` : ""
                        }`}
                      />
                    )}
                  </form.Field>
                )}

                {selectedType === "RECYCLER" && (
                  <>
                    <form.Field
                      name="site_limit_override"
                      validators={{
                        onSubmit: optionalPositiveInteger(t("validation.positiveInteger")),
                      }}
                    >
                      {(field) => (
                        <TextField
                          field={field as unknown as BoundField}
                          label={t("companies.field.siteLimitOverride")}
                          optional
                          type="number"
                          min={1}
                          step={1}
                          hint={t("companies.siteLimitOverrideHint", {
                            limit: selectedPlan?.max_sites ?? t("companies.noLimit"),
                          })}
                        />
                      )}
                    </form.Field>
                    <form.Field
                      name="scale_limit_override"
                      validators={{
                        onSubmit: optionalPositiveInteger(t("validation.positiveInteger")),
                      }}
                    >
                      {(field) => (
                        <TextField
                          field={field as unknown as BoundField}
                          label={t("companies.field.scaleLimitOverride")}
                          optional
                          type="number"
                          min={1}
                          step={1}
                          hint={t("companies.scaleLimitOverrideHint", {
                            limit: selectedPlan?.max_scales ?? t("companies.noLimit"),
                          })}
                        />
                      )}
                    </form.Field>
                  </>
                )}

                {selectedType === "CONTRACTOR" && (
                  <form.Field
                    name="project_limit_override"
                    validators={{
                      onSubmit: optionalPositiveInteger(
                        t("validation.positiveInteger"),
                      ),
                    }}
                  >
                    {(field) => (
                      <TextField
                        field={field as unknown as BoundField}
                        label={t("companies.field.projectLimitOverride")}
                        optional
                        type="number"
                        min={1}
                        step={1}
                        hint={t("companies.projectLimitOverrideHint")}
                      />
                    )}
                  </form.Field>
                )}

                {/* A trial ends on its own last day (JB213): the custom expiry
                    is for a company opened without one, or once 续期 ran. */}
                {trialDays === 0 && !company?.trial_ends_on && (
                  <form.Field name="subscription_expires_on">
                    {(field) => (
                      <TextField
                        field={field as unknown as BoundField}
                        label={t("companies.field.subscriptionExpiresOn")}
                        optional
                        type="date"
                        hint={t("companies.subscriptionExpiryHint")}
                      />
                    )}
                  </form.Field>
                )}
              </FormSection>
            ) : null;
          }}
        </form.Subscribe>

        {/* 公司证书: on create only - on edit they live in 入驻资料 below. */}
        {!isEdit && (
          <FormSection title={t("jb377.details.documentsTitle")}>
            <FieldWrapper
              label={t("companies.onboarding.create.ssmCertificate")}
              optional={t("common.optional")}
            >
              <Input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={(event) =>
                  setSsmCertificate(event.target.files?.[0] ?? null)
                }
              />
            </FieldWrapper>
            <FieldWrapper
              label={t("companies.onboarding.create.companyProfile")}
              optional={t("common.optional")}
            >
              <Input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                onChange={(event) =>
                  setCompanyProfile(event.target.files?.[0] ?? null)
                }
              />
            </FieldWrapper>
          </FormSection>
        )}

        <FormSection title={t("companies.section.preferences")}>
          <form.Field name="default_language">
            {(field) => (
              <SelectField
                field={field as unknown as BoundField}
                label={t("companies.field.defaultLanguage")}
                size="md"
                hint={t("companies.languageHint")}
                options={LOCALES.map((locale) => ({
                  value: locale,
                  label: LOCALE_LABELS[locale],
                }))}
              />
            )}
          </form.Field>

          <form.Field name="timezone">
            {(field) => (
              <SelectField
                field={field as unknown as BoundField}
                label={t("companies.field.timezone")}
                size="md"
                options={TIMEZONES.map((zone) => ({
                  value: zone,
                  label: zone.replace("_", " "),
                }))}
              />
            )}
          </form.Field>
        </FormSection>
      </CollapsibleFormBlock>
    </FormShell>
  );
}

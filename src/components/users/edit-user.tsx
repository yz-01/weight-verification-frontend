"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRef } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { FormSkeleton, LoadErrorCard } from "@/components/shared/form-shell";
import { CreateUser } from "@/components/users/create-user";
import { InviteUser } from "@/components/users/invite-user";
import {
  PermissionSwitches,
  type PermissionSwitchesHandle,
} from "@/components/users/permission-switches";
import type { UserDetail } from "@/interfaces/auth";
import { getPermissionSwitches, getUser } from "@/services/users.service";

/** Fetches the record, then hands it to the shared form. */
export function EditUser({ id }: { id: string }) {
  const t = useTranslations();
  const { user: me } = useAuth();
  const switches = useRef<PermissionSwitchesHandle>(null);
  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: ["users", "detail", id],
    queryFn: () => getUser(id),
  });

  if (isLoading) return <FormSkeleton sections={3} />;
  if (isLoadingError || !data) {
    return <LoadErrorCard backHref="/users" backLabel={t("users.title")} />;
  }
  const switchable = data.permission_switches?.switchable;
  // JB359 (客户 12-07 事项12 「以目前新版「新增用户」页面为标准」): a builder's own
  // back-office person is edited on 新增用户's page, filled with what they
  // hold now. MSE's staff, a recycler's and the phones keep this form.
  if (switchable && me?.portal === "MSE_TRACE") return <EditMember user={data} />;
  return (
    <CreateUser
      user={data}
      // 用户管理 → 编辑用户 → 权限 (J17): a contractor's back-office person.
      // One 「保存」 for both: the panel has no button of its own here.
      // JB126: the switches follow the 角色 chosen above, no 「按角色套用」 needed.
      after={
        switchable
          ? (role: string) => <PermissionSwitches userId={data.id} roleId={role} handleRef={switches} />
          : undefined
      }
      saveAfter={
        switchable ? async () => (switches.current ? switches.current.saveIfDirty() : true) : undefined
      }
    />
  );
}

/** 编辑用户 on 新增用户's page (JB359): the person's switches read first. */
function EditMember({ user }: { user: UserDetail }) {
  const t = useTranslations();
  const state = useQuery({
    queryKey: ["users", "permission-switches", user.id],
    queryFn: () => getPermissionSwitches(user.id),
  });
  if (state.isLoading) return <FormSkeleton sections={4} />;
  // M2: a failed background refetch keeps the open form.
  if (state.isLoadingError || !state.data) {
    return <LoadErrorCard backHref="/users" backLabel={t("users.title")} />;
  }
  return <InviteUser member={{ user, switches: state.data }} />;
}

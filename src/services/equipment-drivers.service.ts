/**
 * 设备详情的司机 (JB355, 客户 12-07 事项 8): 司机登记、管理模式、预备司机名单、
 * 绑定 / 更换 / 解除绑定、停用 / 启用, and the record of a link sent. Every rule
 * is the server's (`site_operations/drivers.py`); the device page shows it.
 */

import type { DriverMode, MachineBoundDriver, MachineOperatingNow } from "@/interfaces/contractor-ops";
import type { OperatorExpiry } from "@/interfaces/equipment-hours";
import { api, toastSuccess } from "@/services/api-client";

export type DriverKind = "link" | "account";
export type DriverLinkStatus = "NOT_OPENED" | "IN_USE" | "STOPPED";

/** One driver of a project, as the device page's lists show him. */
export interface ProjectDriver {
  id: string;
  kind: DriverKind;
  link: string | null;
  user: string | null;
  name: string;
  cidb_no: string;
  company_name: string;
  supplier: string | null;
  /** Only for those who manage the drivers. */
  phone: string | null;
  mode: DriverMode;
  is_standby: boolean;
  qualifications: string[];
  is_active: boolean;
  link_status: DriverLinkStatus | null;
  link_last6: string;
  link_issued_at: string | null;
  link_last_used_at: string | null;
  /** His fixed bindings on working machines. */
  machines: { id: string; number: string; name: string; binding: string; bound_at: string }[];
  /** The machine he is clocked in on now. */
  operating: { equipment: string; number: string; name: string; since: string } | null;
  expiry: OperatorExpiry;
  other_identities: { kind: string; name: string }[];
}

export interface ProjectDrivers {
  drivers: ProjectDriver[];
  /** 操作资格's choices: the company's 「设备名称」. */
  qualification_options: string[];
}

/** A machine's drivers after a bind / change / unbind. */
export interface MachineDrivers {
  equipment: string;
  bound_drivers: MachineBoundDriver[];
  operating_now: MachineOperatingNow | null;
  clockable: boolean;
}

export interface DriverRegisterPayload {
  project: string;
  driver_name: string;
  cidb_no: string;
  supplier?: string | null;
  company_name?: string;
  phone: string;
  qualifications: string[];
  mode: DriverMode;
  is_standby: boolean;
  /** From a machine's page in the fixed mode: bound to it at once. */
  equipment?: string | null;
}

export interface DriverUpdatePayload {
  driver: string;
  driver_name?: string;
  cidb_no?: string;
  supplier?: string | null;
  company_name?: string;
  phone?: string;
  qualifications?: string[];
}

const BASE = "/api/equipment-drivers";

export function listProjectDrivers(project: string): Promise<ProjectDrivers> {
  return api.get<ProjectDrivers>(`${BASE}/list_drivers/`, { project });
}

/** 司机登记: his own link comes back once (`url`), to copy or send. */
export async function registerDriver(
  payload: DriverRegisterPayload,
): Promise<{ driver: ProjectDriver | null; url: string; device: MachineDrivers | null }> {
  const row = await api.post<{ driver: ProjectDriver | null; url: string; device: MachineDrivers | null }>(
    `${BASE}/register_driver/`,
    payload,
  );
  toastSuccess("driverClock.toast.created");
  return row;
}

export async function updateDriver(payload: DriverUpdatePayload): Promise<ProjectDriver> {
  const row = await api.post<ProjectDriver>(`${BASE}/update_driver/`, payload);
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

/** 固定绑定 / 扫码操作, and on or off the 预备司机 list. */
export async function setDriverMode(payload: {
  driver: string;
  mode: DriverMode;
  is_standby: boolean;
  confirm?: boolean;
}): Promise<ProjectDriver> {
  const row = await api.post<ProjectDriver>(`${BASE}/set_mode/`, payload);
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

export async function disableDriver(payload: { driver: string; confirm_running?: boolean }): Promise<ProjectDriver> {
  const row = await api.post<ProjectDriver>(`${BASE}/disable_driver/`, payload);
  toastSuccess("driverClock.toast.stopped");
  return row;
}

/** 启用 again; a link driver gets a new link (`url`), shown once. */
export async function enableDriver(driver: string): Promise<{ driver: ProjectDriver | null; url: string | null }> {
  const row = await api.post<{ driver: ProjectDriver | null; url: string | null }>(`${BASE}/enable_driver/`, {
    driver,
  });
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

export async function bindDriver(equipment: string, driver: string): Promise<MachineDrivers> {
  const row = await api.post<MachineDrivers>(`${BASE}/bind_driver/`, { equipment, driver });
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

export async function changeDriver(payload: {
  equipment: string;
  from_driver: string;
  to_driver: string;
  confirm_running?: boolean;
}): Promise<MachineDrivers> {
  const row = await api.post<MachineDrivers>(`${BASE}/change_driver/`, payload);
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

export async function unbindDriver(payload: {
  equipment: string;
  driver: string;
  confirm_running?: boolean;
}): Promise<MachineDrivers> {
  const row = await api.post<MachineDrivers>(`${BASE}/unbind_driver/`, payload);
  toastSuccess("driverClock.toast.bindingSaved");
  return row;
}

/** The office copied the link or opened WhatsApp with it: recorded, nothing sent. */
export function logDriverLinkSent(driver: string, channel: "whatsapp" | "copy"): Promise<unknown> {
  return api.post(`${BASE}/log_link_sent/`, { driver, channel }, { silent: true });
}

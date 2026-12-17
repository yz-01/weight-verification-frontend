/**
 * The project a phone is working on, for the people head office lets on
 * several (JB435, 客户 12-17: 「一个手机端可以几个项目的链接」).
 *
 * Every phone screen reads its project from `user.active_project`. For one
 * project the server names it. For several it names none, and this choice,
 * kept on the phone per account, fills it in - in one place (`AuthProvider`),
 * so each form, list and picker follows without knowing about it.
 */
import type { CurrentUser } from "@/interfaces/auth";

const KEY = "mse_phone_project";
const listeners = new Set<() => void>();

type PhoneReader = Partial<Pick<CurrentUser, "is_field_staff" | "field_projects">> | null | undefined;

/** The projects to choose from; empty for a phone on one (or no) project. */
export function phoneProjects(user: PhoneReader) {
  const projects = user?.is_field_staff ? user.field_projects ?? [] : [];
  return projects.length > 1 ? projects : [];
}

export function getPhoneProject(userId: string): string {
  if (typeof window === "undefined" || !userId) return "";
  try {
    return window.localStorage.getItem(`${KEY}.${userId}`) ?? "";
  } catch {
    return "";
  }
}

export function setPhoneProject(userId: string, projectId: string): void {
  try {
    window.localStorage.setItem(`${KEY}.${userId}`, projectId);
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

export function watchPhoneProject(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `user`, on the project chosen on this phone; unchanged for everyone else. */
export function onPhoneProject(user: CurrentUser | null, chosen: string): CurrentUser | null {
  const project = phoneProjects(user).find((row) => row.id === chosen);
  if (!user || !project) return user;
  return {
    ...user,
    active_project: {
      project_id: project.id,
      project_name: project.name,
      company_id: user.company ?? "",
      company_name: user.company_name ?? "",
    },
  };
}

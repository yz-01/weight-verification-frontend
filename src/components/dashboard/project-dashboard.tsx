"use client";

import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { CompanyBanner } from "@/components/dashboard/company-banner";
import { ContractorDashboard } from "@/components/dashboard/contractor-dashboard";
import { ProgressCostBoard } from "@/components/dashboard/progress-cost-board";
import { ProjectReference } from "@/components/dashboard/project-reference";
import { useAuth } from "@/components/providers/auth-provider";
import { useCurrentProject } from "@/components/providers/current-project-provider";
import { getProject } from "@/services/contractor.service";

/**
 * 项目 Dashboard (C11): the contractor's existing daily dashboard, on a page
 * of its own under the company one, with the project it is reading named at
 * the top. The project lives in the URL (`?project=`), so entering a project
 * from the 公司总部 map or list lands here already narrowed to it.
 */
export function ProjectDashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The top bar's 「当前项目」 when it is in force (B13): a card's
  // `?project=` has already moved it there.
  const topBar = useCurrentProject();
  const project = topBar.active ? topBar.projectId : searchParams.get("project") ?? "";
  const t = useTranslations("headquarters.banner");
  const { user, can } = useAuth();
  // Only a contractor with the dashboard has this level; anyone else goes
  // back to the home page their console has.
  const allowed = user?.portal === "MSE_TRACE" && can("dashboard.view");
  useEffect(() => {
    if (user && !allowed) router.replace("/dashboard");
  }, [allowed, router, user]);
  const named = useQuery({
    queryKey: ["projects", "detail", project],
    queryFn: () => getProject(project),
    enabled: Boolean(project) && allowed,
    staleTime: 60_000,
  });

  const choose = (next: string) => {
    if (topBar.active) {
      topBar.setProjectId(next);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    if (next) params.set("project", next);
    else params.delete("project");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
  };

  if (!allowed) return null;
  return (
    <div className="space-y-4">
      <CompanyBanner
        scope="project"
        projectName={
          named.data
            ? `${named.data.code} · ${named.data.name}`
            : named.isError
              ? t("projectUnreadable")
              : undefined
        }
      />
      {/* 项目仪表板 as the client's picture (J34-5); everything it had before below. */}
      <ProjectReference project={project} />
      {/* JB422 (客户 12-14b 事项 7 二): this project's 各 Package and site costs. */}
      {project ? <ProgressCostBoard project={project} /> : null}
      <ContractorDashboard project={project} onProjectChange={choose} />
    </div>
  );
}

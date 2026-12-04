"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { setActiveProjectId } from "@/lib/project-context";

/**
 * A consultant's link names its project (`?project=`, JB224) - or the server
 * says which project a package is on (walk 12-04): when it is another of his
 * current projects, his project box moves there, as choosing it at the top
 * would, so the record the link names can open. Once per project.
 */
export function useFollowLinkedProject(wanted: string | null) {
  const { user, refresh } = useAuth();
  const queryClient = useQueryClient();
  const tried = useRef<string | null>(null);
  const active = user?.active_project?.project_id ?? "";
  const his = (user?.consultant_projects ?? []).some(
    (project) => project.project_id === wanted && project.is_current,
  );
  useEffect(() => {
    if (!wanted || wanted === active || !his || tried.current === wanted) return;
    tried.current = wanted;
    setActiveProjectId(wanted);
    void (async () => {
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      await refresh();
    })();
  }, [wanted, active, his, queryClient, refresh]);
}

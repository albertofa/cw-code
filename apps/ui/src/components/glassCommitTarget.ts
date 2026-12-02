import type { HistoryScope, ProjectGitHubRepo } from "@cw-code/contracts";

interface RepoKey {
  host: string;
  owner: string;
  repo: string;
}

interface TargetSession {
  id: string;
  projectId: string;
  status: string;
  subagent?: unknown;
}

export interface GlassCommitTargetInput {
  repo: RepoKey;
  projectRepos: readonly ProjectGitHubRepo[];
  sessions: readonly TargetSession[];
  activeSessionId: string | null;
  activeProjectId: string | null;
  linkedSessionIds: readonly string[];
}

// The Git glass that can show a commit of `repo`: a session or project whose checkout is that
// repository. A session linked to the pull request may work in another repository, so it only counts
// when its own project is a checkout of `repo`.
export function glassCommitTarget(input: GlassCommitTargetInput): HistoryScope | null {
  const host = input.repo.host.toLowerCase();
  const owner = input.repo.owner.toLowerCase();
  const repo = input.repo.repo.toLowerCase();
  const projects = input.projectRepos
    .filter((item) => item.host.toLowerCase() === host && item.owner.toLowerCase() === owner && item.repo.toLowerCase() === repo)
    .map((item) => item.projectId);
  if (projects.length === 0) return null;
  const byId = new Map(input.sessions.map((session) => [session.id, session]));
  const usable = (id: string | null): boolean => {
    const session = id === null ? undefined : byId.get(id);
    return session !== undefined && !session.subagent && session.status !== "resolved" && session.status !== "archived" && projects.includes(session.projectId);
  };
  const sessionId = [input.activeSessionId, ...input.linkedSessionIds].find(usable);
  if (sessionId) return { sessionId };
  const projectId = input.activeProjectId !== null && projects.includes(input.activeProjectId) ? input.activeProjectId : projects[0]!;
  return { projectId };
}

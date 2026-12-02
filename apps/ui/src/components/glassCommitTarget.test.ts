import { describe, expect, test } from "bun:test";
import { glassCommitTarget, type GlassCommitTargetInput } from "./glassCommitTarget.js";

const repo = { host: "github.com", owner: "nuria", repo: "infra" };
const projectRepos = [
  { projectId: "p-utils", host: "github.com", owner: "nuria", repo: "utils" },
  { projectId: "p-infra", host: "github.com", owner: "Nuria", repo: "Infra" },
  { projectId: "p-infra-2", host: "github.com", owner: "nuria", repo: "infra" }
];
const session = (id: string, projectId: string, extra: { status?: string; subagent?: unknown } = {}) => ({ id, projectId, status: "idle", ...extra });

function target(extra: Partial<GlassCommitTargetInput>) {
  return glassCommitTarget({ repo, projectRepos, sessions: [], activeSessionId: null, activeProjectId: null, linkedSessionIds: [], ...extra });
}

describe("glassCommitTarget", () => {
  test("has no target when no project is a checkout of the repository", () => {
    expect(target({ repo: { host: "github.com", owner: "nuria", repo: "other" } })).toBeNull();
    expect(target({ projectRepos: [] })).toBeNull();
  });

  test("prefers the active session when its project is a checkout of the repository", () => {
    const sessions = [session("active", "p-infra-2"), session("linked", "p-infra")];
    expect(target({ sessions, activeSessionId: "active", linkedSessionIds: ["linked"] })).toEqual({ sessionId: "active" });
  });

  test("skips a session that works in another repository, even when it is linked to the pull request", () => {
    const sessions = [session("active", "p-utils"), session("linked-elsewhere", "p-utils"), session("linked", "p-infra")];
    expect(target({ sessions, activeSessionId: "active", linkedSessionIds: ["linked-elsewhere", "linked"] })).toEqual({ sessionId: "linked" });
  });

  test("skips resolved, archived and subagent sessions", () => {
    const sessions = [
      session("resolved", "p-infra", { status: "resolved" }),
      session("archived", "p-infra", { status: "archived" }),
      session("child", "p-infra", { subagent: { parentSessionId: "x" } })
    ];
    expect(target({ sessions, activeSessionId: "resolved", linkedSessionIds: ["archived", "child", "gone"] })).toEqual({ projectId: "p-infra" });
  });

  test("falls back to a project of the repository, the active one first", () => {
    expect(target({})).toEqual({ projectId: "p-infra" });
    expect(target({ activeProjectId: "p-infra-2" })).toEqual({ projectId: "p-infra-2" });
    expect(target({ activeProjectId: "p-utils" })).toEqual({ projectId: "p-infra" });
  });
});

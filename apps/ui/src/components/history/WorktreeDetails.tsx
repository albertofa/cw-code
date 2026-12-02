import { ArrowDown, ArrowUp, Folder, GitFork, MessagesSquare } from "lucide-react";
import type { HistoryRef } from "@cw-code/contracts";
import { Note } from "./CommitPulls.js";
import type { SidebarWorktree } from "./sidebarModel.js";

export function WorktreeDetails({
  entry,
  sessionId,
  branchRef,
  viewing,
  onShowHistory,
  onOpenSession
}: {
  entry: SidebarWorktree | undefined;
  sessionId: string | null;
  branchRef: HistoryRef | undefined;
  viewing: boolean;
  onShowHistory: (path: string) => void;
  onOpenSession: (sessionId: string) => void;
}) {
  if (!entry) return <div className="gg-note gg-details-empty">This worktree is no longer listed. It may have been removed.</div>;
  const { worktree, owner, isHome } = entry;
  const ownerId = owner?.session.id ?? null;
  const Icon = worktree.isMain ? Folder : GitFork;

  return (
    <div className="gg-worktree-details">
      <div className="gg-card">
        <div className="gg-card-top">
          <Icon size={14} aria-hidden="true" />
          <span className="gg-card-title">
            {worktree.name}
            {worktree.isMain ? " · main checkout" : ""}
          </span>
          {isHome && sessionId && <span className="gg-tag me">this session</span>}
        </div>
        <div className="gg-kv gg-card-kv">
          <span>Branch</span>
          <span className="gg-kv-value">
            <span className="gg-sha">{worktree.branch ?? `detached at ${worktree.head?.slice(0, 7) ?? "unknown"}`}</span>
            {branchRef?.upstream && !branchRef.upstreamGone && (branchRef.ahead > 0 || branchRef.behind > 0) && (
              <span className="gg-ab" title={`Compared with ${branchRef.upstream}`}>
                {branchRef.ahead > 0 && (
                  <span>
                    <ArrowUp size={11} aria-hidden="true" />
                    {branchRef.ahead}
                  </span>
                )}
                {branchRef.behind > 0 && (
                  <span>
                    <ArrowDown size={11} aria-hidden="true" />
                    {branchRef.behind}
                  </span>
                )}
              </span>
            )}
          </span>
          <span>Path</span>
          <span className="gg-sha">{worktree.path}</span>
          <span>Used by</span>
          <span className="gg-kv-text">{owner ? owner.session.title : "No cw-code session"}</span>
        </div>
        <div className="gg-actions gg-actions-spaced">
          <button
            type="button"
            className="gg-action primary"
            aria-disabled={viewing ? "true" : undefined}
            title={viewing ? "You are viewing its history" : `Show the history of ${worktree.name}`}
            onClick={() => {
              if (!viewing) onShowHistory(worktree.path);
            }}
          >
            <GitFork size={12} aria-hidden="true" />
            Show its history
          </button>
          {ownerId && ownerId !== sessionId && (
            <button type="button" className="gg-action" onClick={() => onOpenSession(ownerId)}>
              <MessagesSquare size={12} aria-hidden="true" />
              Open that session
            </button>
          )}
        </div>
      </div>
      {!worktree.head && (
        <div className="gg-source-commit">
          <Note>{worktree.branch ? `${worktree.branch} has no commits yet.` : "This worktree has no commit checked out."}</Note>
        </div>
      )}
    </div>
  );
}

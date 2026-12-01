import { describe, expect, it } from "bun:test";
import type { PrCheck, PrDetail, PrTimelineItem, SessionPrLink } from "@cw-code/contracts";
import { detailNeedsRefresh, detailRefreshKey, detailSeenThrough, firstUnseenIndex, hasUnseen, seenThrough, updatesSince } from "./prUpdates.js";

function basePr(overrides: Partial<PrDetail> = {}): PrDetail {
  return {
    ref: { host: "github.com", owner: "acme", repo: "widgets", number: 42 },
    url: "https://github.com/acme/widgets/pull/42",
    title: "Add widget",
    state: "OPEN",
    isDraft: false,
    author: { login: "mbarros", isBot: false },
    viewerIsAuthor: true,
    reviewRequestedFromViewer: false,
    headRefName: "feature/widget",
    headRefOid: "sha-1",
    baseRefName: "main",
    additions: 10,
    deletions: 2,
    changedFiles: 3,
    commentsCount: 0,
    unresolvedThreads: 0,
    ci: "none",
    checks: { total: 0, passed: 0, failed: 0, pending: 0 },
    review: "none",
    mergeable: "MERGEABLE",
    mergeStateStatus: "CLEAN",
    labels: [],
    reviewers: [],
    assignees: [],
    updatedAt: 1_000,
    body: "",
    createdAt: 500,
    timeline: [],
    threads: [],
    checkRuns: [],
    commits: [],
    viewerLogin: "",
    ...overrides
  };
}

function baseLink(overrides: Partial<SessionPrLink> = {}): SessionPrLink {
  return {
    ref: { host: "github.com", owner: "acme", repo: "widgets", number: 42 },
    origin: "opened",
    lastSeenSha: "sha-1",
    lastSeenAt: 1_000,
    ...overrides
  };
}

describe("hasUnseen", () => {
  it("is false when the head sha matches and nothing updated since", () => {
    const pr = basePr({ headRefOid: "sha-1", updatedAt: 1_000 });
    expect(hasUnseen(pr, baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 }))).toBe(false);
  });

  it("is true when the head sha changed", () => {
    const pr = basePr({ headRefOid: "sha-2", updatedAt: 1_000 });
    expect(hasUnseen(pr, baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 }))).toBe(true);
  });

  it("is true when the sha matches but updatedAt is newer (a comment only)", () => {
    const pr = basePr({ headRefOid: "sha-1", updatedAt: 2_000 });
    expect(hasUnseen(pr, baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 }))).toBe(true);
  });

  it("ignores the head sha while the link has not recorded one yet", () => {
    const pr = basePr({ headRefOid: "sha-2", updatedAt: 500 });
    expect(hasUnseen(pr, baseLink({ lastSeenSha: "", lastSeenAt: 1_000 }))).toBe(false);
  });

  it.each(["MERGED", "CLOSED"] as const)("is false once the PR is %s, even with commits pushed after the last look", (state) => {
    const pr = basePr({ state, headRefOid: "sha-2", updatedAt: 2_000 });
    expect(hasUnseen(pr, baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 }))).toBe(false);
  });
});

describe("updatesSince", () => {
  it("returns nothing when there is no change since lastSeenAt", () => {
    const timeline: PrTimelineItem[] = [{ kind: "comment", at: 900, actor: "rcosta", body: "looks fine" }];
    const checkRuns: PrCheck[] = [{ name: "lint", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 900 }];
    const detail = basePr({ timeline, checkRuns, ci: "failing" });
    expect(updatesSince(detail, baseLink({ lastSeenAt: 1_000 }))).toEqual([]);
  });

  it("returns a commits update", () => {
    const timeline: PrTimelineItem[] = [
      {
        kind: "commits",
        at: 1_500,
        actor: "mbarros",
        commits: [
          { oid: "a", headline: "fix a", author: "mbarros", committedAt: 1_100, ci: "none" },
          { oid: "b", headline: "fix b", author: "mbarros", committedAt: 1_200, ci: "none" },
          { oid: "c", headline: "fix c", author: "mbarros", committedAt: 1_300, ci: "none" }
        ]
      }
    ];
    const detail = basePr({ timeline });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "commits", at: 1_500, actor: "mbarros", summary: "mbarros pushed 3 commits", actionable: false }]);
  });

  it("drops a commits item ending at the last-seen sha because it is the session's own push", () => {
    const timeline: PrTimelineItem[] = [
      {
        kind: "commits",
        at: 1_500,
        actor: "mbarros",
        commits: [
          { oid: "a", headline: "fix a", author: "mbarros", committedAt: 1_100, ci: "none" },
          { oid: "own", headline: "fix b", author: "mbarros", committedAt: 1_200, ci: "none" }
        ]
      },
      { kind: "comment", at: 1_600, actor: "rcosta", body: "thanks" }
    ];
    const detail = basePr({ timeline, headRefOid: "own", updatedAt: 1_600 });
    expect(updatesSince(detail, baseLink({ lastSeenSha: "own" }))).toEqual([
      { kind: "comment", at: 1_600, actor: "rcosta", summary: "rcosta commented", actionable: true }
    ]);
  });

  it("keeps a commits item when the last-seen sha is unknown", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "commits", at: 1_500, actor: "mbarros", commits: [{ oid: "x", headline: "x", author: "mbarros", committedAt: 1_100, ci: "none" }] }
    ];
    expect(updatesSince(basePr({ timeline, headRefOid: "x" }), baseLink({ lastSeenSha: "" }))).toHaveLength(1);
  });

  it("returns a review update with the count of unresolved threads it left", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "review", at: 1_500, actor: "rcosta", state: "CHANGES_REQUESTED", body: "", threadIds: ["t1", "t2", "t3", "t4"] }
    ];
    const detail = basePr({
      timeline,
      threads: [
        { id: "t1", path: "a.ts", line: 1, isResolved: false, diffHunk: "", comments: [] },
        { id: "t2", path: "a.ts", line: 2, isResolved: false, diffHunk: "", comments: [] },
        { id: "t3", path: "a.ts", line: 3, isResolved: true, diffHunk: "", comments: [] },
        { id: "t4", path: "a.ts", line: 4, isResolved: false, diffHunk: "", comments: [] }
      ]
    });
    expect(updatesSince(detail, baseLink())).toEqual([
      { kind: "review", at: 1_500, actor: "rcosta", summary: "rcosta requested changes · 3 unresolved threads", actionable: true }
    ]);
  });

  it("returns an approval without a thread count", () => {
    const timeline: PrTimelineItem[] = [{ kind: "review", at: 1_500, actor: "rcosta", state: "APPROVED", body: "", threadIds: [] }];
    const detail = basePr({ timeline });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "review", at: 1_500, actor: "rcosta", summary: "rcosta approved", actionable: false }]);
  });

  it("returns a comment update when only updatedAt advanced past lastSeenAt", () => {
    const timeline: PrTimelineItem[] = [{ kind: "comment", at: 1_500, actor: "rcosta", body: "one more thing" }];
    const detail = basePr({ timeline, headRefOid: "sha-1", updatedAt: 1_500 });
    const link = baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 });
    expect(hasUnseen(detail, link)).toBe(true);
    expect(updatesSince(detail, link)).toEqual([{ kind: "comment", at: 1_500, actor: "rcosta", summary: "rcosta commented", actionable: true }]);
  });

  it("returns checks_failed with the single failing check's workflow and name", () => {
    const checkRuns: PrCheck[] = [{ name: "lint", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 1_500 }];
    const detail = basePr({ ci: "failing", checkRuns });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "checks_failed", at: 1_500, actor: null, summary: "ci / lint failed", actionable: true }]);
  });

  it("keeps checks_failed informational while other checks are still running", () => {
    const checkRuns: PrCheck[] = [
      { name: "gate", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 1_500 },
      { name: "test", workflow: "ci", status: "pending", url: null, runId: 2, completedAt: null }
    ];
    const detail = basePr({ ci: "failing", checkRuns, checks: { total: 2, passed: 0, failed: 1, pending: 1 } });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "checks_failed", at: 1_500, actor: null, summary: "ci / gate failed", actionable: false }]);
  });

  it("returns checks_failed naming every failing check when there is more than one", () => {
    const checkRuns: PrCheck[] = [
      { name: "lint", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 1_500 },
      { name: "test", workflow: "ci", status: "failure", url: null, runId: 2, completedAt: 1_600 }
    ];
    const detail = basePr({ ci: "failing", checkRuns });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "checks_failed", at: 1_600, actor: null, summary: "2 checks failed: lint, test", actionable: true }]);
  });

  it("returns checks_passed with the pass count once all checks are green", () => {
    const checkRuns: PrCheck[] = [{ name: "build", workflow: "ci", status: "success", url: null, runId: 1, completedAt: 1_500 }];
    const detail = basePr({ ci: "passing", checkRuns, checks: { total: 12, passed: 12, failed: 0, pending: 0 } });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "checks_passed", at: 1_500, actor: null, summary: "Checks passed (12/12)", actionable: false }]);
  });

  it("returns nothing when ci is failing but only a passing check completed since lastSeenAt", () => {
    const checkRuns: PrCheck[] = [
      { name: "lint", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 900 },
      { name: "build", workflow: "ci", status: "success", url: null, runId: 2, completedAt: 1_500 }
    ];
    const detail = basePr({ ci: "failing", checkRuns });
    expect(updatesSince(detail, baseLink())).toEqual([]);
  });

  it("names only the newly failing check when an older failure was already seen", () => {
    const checkRuns: PrCheck[] = [
      { name: "lint", workflow: "ci", status: "failure", url: null, runId: 1, completedAt: 900 },
      { name: "test", workflow: "ci", status: "failure", url: null, runId: 2, completedAt: 1_500 }
    ];
    const detail = basePr({ ci: "failing", checkRuns });
    expect(updatesSince(detail, baseLink())).toEqual([{ kind: "checks_failed", at: 1_500, actor: null, summary: "ci / test failed", actionable: true }]);
  });

  it("re-requests your review when the requested reviewer already reviewed", () => {
    const timeline: PrTimelineItem[] = [{ kind: "review_requested", at: 1_500, actor: "mbarros", reviewer: "rcosta" }];
    const detail = basePr({
      timeline,
      reviewRequestedFromViewer: true,
      reviewers: [{ login: "rcosta", state: "CHANGES_REQUESTED" }]
    });
    expect(updatesSince(detail, baseLink())).toEqual([
      { kind: "review_requested", at: 1_500, actor: "mbarros", summary: "mbarros re-requested your review", actionable: false }
    ]);
  });

  it("requests your review on a first-time request", () => {
    const timeline: PrTimelineItem[] = [{ kind: "review_requested", at: 1_500, actor: "mbarros", reviewer: "rcosta" }];
    const detail = basePr({
      timeline,
      reviewRequestedFromViewer: true,
      reviewers: [{ login: "rcosta", state: "PENDING" }]
    });
    expect(updatesSince(detail, baseLink())).toEqual([
      { kind: "review_requested", at: 1_500, actor: "mbarros", summary: "mbarros requested your review", actionable: false }
    ]);
  });

  it("names the reviewer when the request does not target the viewer", () => {
    const timeline: PrTimelineItem[] = [{ kind: "review_requested", at: 1_500, actor: "mbarros", reviewer: "dcosta" }];
    const detail = basePr({
      timeline,
      reviewRequestedFromViewer: false,
      reviewers: [{ login: "dcosta", state: "PENDING" }]
    });
    expect(updatesSince(detail, baseLink())).toEqual([
      { kind: "review_requested", at: 1_500, actor: "mbarros", summary: "mbarros requested review from dcosta", actionable: false }
    ]);
  });

  it("re-requests from a named reviewer who already reviewed and is not the viewer", () => {
    const timeline: PrTimelineItem[] = [{ kind: "review_requested", at: 1_500, actor: "mbarros", reviewer: "dcosta" }];
    const detail = basePr({
      timeline,
      reviewRequestedFromViewer: false,
      reviewers: [{ login: "dcosta", state: "APPROVED" }]
    });
    expect(updatesSince(detail, baseLink())).toEqual([
      { kind: "review_requested", at: 1_500, actor: "mbarros", summary: "mbarros re-requested review from dcosta", actionable: false }
    ]);
  });

  it("sorts mixed updates newest first", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "comment", at: 1_100, actor: "rcosta", body: "first" },
      { kind: "commits", at: 1_900, actor: "mbarros", commits: [{ oid: "a", headline: "fix", author: "mbarros", committedAt: 1_800, ci: "none" }] }
    ];
    const detail = basePr({ timeline });
    const updates = updatesSince(detail, baseLink());
    expect(updates.map((update) => update.at)).toEqual([1_900, 1_100]);
  });

  it("drops timeline kinds that have no matching update kind", () => {
    const timeline: PrTimelineItem[] = [{ kind: "merged", at: 1_500, actor: "mbarros" }];
    const detail = basePr({ timeline });
    expect(updatesSince(detail, baseLink())).toEqual([]);
  });

  it("reports new commits when the head moved but the pushed commits predate lastSeenAt", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "commits", at: 900, actor: "mbarros", commits: [{ oid: "sha-2", headline: "fix", author: "mbarros", committedAt: 900, ci: "none" }] }
    ];
    const detail = basePr({ timeline, headRefOid: "sha-2", updatedAt: 1_200 });
    const link = baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 });
    expect(hasUnseen(detail, link)).toBe(true);
    expect(updatesSince(detail, link)).toEqual([
      { kind: "commits", at: 1_200, actor: null, summary: "New commits since the session last ran", actionable: false }
    ]);
  });

  it("does not add a synthetic commits update when a real one exists", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "commits", at: 1_500, actor: "mbarros", commits: [{ oid: "sha-2", headline: "fix", author: "mbarros", committedAt: 1_500, ci: "none" }] }
    ];
    const detail = basePr({ timeline, headRefOid: "sha-2" });
    expect(updatesSince(detail, baseLink()).map((update) => update.summary)).toEqual(["mbarros pushed 1 commit"]);
  });

  it("reports a generic update when the PR changed without a timeline item", () => {
    const detail = basePr({ updatedAt: 2_000 });
    const link = baseLink();
    expect(hasUnseen(detail, link)).toBe(true);
    expect(updatesSince(detail, link)).toEqual([{ kind: "comment", at: 2_000, actor: null, summary: "PR updated", actionable: false }]);
  });

  it("ignores reviews and comments posted by the viewer", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "review", at: 1_500, actor: "albertofa", state: "CHANGES_REQUESTED", body: "", threadIds: [] },
      { kind: "comment", at: 1_600, actor: "albertofa", body: "done" }
    ];
    const detail = basePr({ timeline, viewerLogin: "albertofa", updatedAt: 1_600 });
    expect(updatesSince(detail, baseLink())).toEqual([]);
  });

  it("still reports other people's activity next to the viewer's", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "comment", at: 1_500, actor: "albertofa", body: "mine" },
      { kind: "comment", at: 1_600, actor: "rcosta", body: "theirs" }
    ];
    const detail = basePr({ timeline, viewerLogin: "albertofa", updatedAt: 1_600 });
    expect(updatesSince(detail, baseLink()).map((update) => update.summary)).toEqual(["rcosta commented"]);
  });

  it("ignores commits the viewer pushed, even when the head moved past lastSeenSha", () => {
    const commit = { oid: "sha-2", headline: "fix", author: "albertofa", committedAt: 900, ci: "none" as const };
    const timeline: PrTimelineItem[] = [{ kind: "commits", at: 900, actor: "albertofa", commits: [commit] }];
    const detail = basePr({ timeline, commits: [{ ...commit, oid: "sha-1" }, commit], headRefOid: "sha-2", updatedAt: 1_200, viewerLogin: "albertofa" });
    expect(updatesSince(detail, baseLink({ lastSeenSha: "sha-1", lastSeenAt: 1_000 }))).toEqual([]);
  });

  it("marks only reviews that ask for work and human comments as actionable", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "review", at: 1_100, actor: "copilot[bot]", state: "COMMENTED", body: "", threadIds: [] },
      { kind: "review", at: 1_200, actor: "rcosta", state: "DISMISSED", body: "", threadIds: [] },
      { kind: "comment", at: 1_300, actor: "github-actions[bot]", body: "CI gate passed", isBot: true },
      { kind: "comment", at: 1_400, actor: "rcosta", body: "rename this", isBot: false }
    ];
    const detail = basePr({ timeline, updatedAt: 1_400 });
    expect(updatesSince(detail, baseLink()).map((update) => [update.at, update.actionable])).toEqual([
      [1_400, true],
      [1_300, false],
      [1_200, false],
      [1_100, true]
    ]);
  });

  it("reports a mixed commit group that includes someone else's commits", () => {
    const mine = { oid: "sha-3", headline: "mine", author: "albertofa", committedAt: 1_600, ci: "none" as const };
    const theirs = { oid: "sha-2", headline: "theirs", author: "rcosta", committedAt: 1_500, ci: "none" as const };
    const timeline: PrTimelineItem[] = [{ kind: "commits", at: 1_600, actor: "albertofa", commits: [theirs, mine] }];
    const detail = basePr({ timeline, headRefOid: "sha-3", viewerLogin: "albertofa" });
    expect(updatesSince(detail, baseLink()).map((update) => update.kind)).toEqual(["commits"]);
  });
});

describe("detailNeedsRefresh", () => {
  it("does not refresh when there is no summary to compare", () => {
    expect(detailNeedsRefresh(undefined, undefined)).toBe(false);
    expect(detailNeedsRefresh(basePr(), undefined)).toBe(false);
  });

  it("refreshes when no detail is cached yet", () => {
    expect(detailNeedsRefresh(undefined, basePr())).toBe(true);
  });

  it("does not refresh a detail that is ahead of the summary", () => {
    const detail = basePr({ updatedAt: 2_000 });
    expect(detailNeedsRefresh(detail, basePr({ updatedAt: 1_000 }))).toBe(false);
  });

  it("does not refresh when the summary matches the detail", () => {
    expect(detailNeedsRefresh(basePr(), basePr())).toBe(false);
  });

  it("refreshes when the summary is newer", () => {
    expect(detailNeedsRefresh(basePr({ updatedAt: 1_000 }), basePr({ updatedAt: 1_500 }))).toBe(true);
  });

  it("refreshes when the head moved within the same second", () => {
    const detail = basePr({ headRefOid: "sha-1", updatedAt: 1_000 });
    const summary = basePr({ headRefOid: "sha-2", updatedAt: 1_000 });
    expect(detailNeedsRefresh(detail, summary)).toBe(true);
  });

  it("refreshes when checks changed without an updatedAt bump", () => {
    const detail = basePr({ ci: "pending", updatedAt: 1_000 });
    const summary = basePr({ ci: "failing", updatedAt: 1_000 });
    expect(detailNeedsRefresh(detail, summary)).toBe(true);
  });

  it("refreshes when pending checks finished while ci stayed failing", () => {
    const detail = basePr({ ci: "failing", checks: { total: 3, passed: 1, failed: 1, pending: 1 }, updatedAt: 1_000 });
    const summary = basePr({ ci: "failing", checks: { total: 3, passed: 1, failed: 2, pending: 0 }, updatedAt: 1_000 });
    expect(detailNeedsRefresh(detail, summary)).toBe(true);
  });

  it("refreshes when the state changed", () => {
    const detail = basePr({ state: "OPEN", updatedAt: 1_000 });
    const summary = basePr({ state: "MERGED", updatedAt: 1_000 });
    expect(detailNeedsRefresh(detail, summary)).toBe(true);
  });

  it("refreshes when GitHub's merge state changed, but not while the summary's is still being computed", () => {
    const detail = basePr({ mergeStateStatus: "BLOCKED", updatedAt: 1_000 });
    expect(detailNeedsRefresh(detail, basePr({ mergeStateStatus: "CLEAN", updatedAt: 1_000 }))).toBe(true);
    expect(detailNeedsRefresh(detail, basePr({ mergeStateStatus: "UNKNOWN", updatedAt: 1_000 }))).toBe(false);
  });
});

describe("detailRefreshKey", () => {
  const key = "github.com/acme/widgets#42";

  it("is empty without a summary", () => {
    expect(detailRefreshKey(key, undefined)).toBe("");
  });

  it("changes when the summary's activity advances", () => {
    expect(detailRefreshKey(key, basePr({ updatedAt: 1_000 }))).not.toBe(detailRefreshKey(key, basePr({ updatedAt: 1_500 })));
    expect(detailRefreshKey(key, basePr({ headRefOid: "sha-1" }))).not.toBe(detailRefreshKey(key, basePr({ headRefOid: "sha-2" })));
    expect(detailRefreshKey(key, basePr({ ci: "pending" }))).not.toBe(detailRefreshKey(key, basePr({ ci: "passing" })));
    expect(detailRefreshKey(key, basePr({ state: "OPEN" }))).not.toBe(detailRefreshKey(key, basePr({ state: "MERGED" })));
  });

  it("is stable for an unchanged summary", () => {
    expect(detailRefreshKey(key, basePr())).toBe(detailRefreshKey(key, basePr()));
  });
});

describe("seenThrough", () => {
  it("takes the newest of the PR's updatedAt and the shown updates", () => {
    expect(seenThrough(basePr({ updatedAt: 1_000 }), [{ kind: "comment", at: 1_500, actor: "x", summary: "", actionable: true }])).toBe(1_500);
    expect(seenThrough(basePr({ updatedAt: 2_000 }), [])).toBe(2_000);
    expect(seenThrough(null, [])).toBeNull();
  });
});

describe("detailSeenThrough", () => {
  it("covers checks that finished after the PR's updatedAt, so a link seen through it reports no update", () => {
    const checkRuns: PrCheck[] = [
      { name: "build", workflow: "ci", status: "success", url: null, runId: 1, completedAt: 1_200 },
      { name: "queued", workflow: "ci", status: "pending", url: null, runId: 2, completedAt: null }
    ];
    const detail = basePr({ updatedAt: 1_000, ci: "passing", checkRuns, checks: { total: 1, passed: 1, failed: 0, pending: 0 } });
    expect(updatesSince(detail, baseLink({ lastSeenAt: detail.updatedAt }))).toHaveLength(1);
    expect(detailSeenThrough(detail)).toBe(1_200);
    expect(updatesSince(detail, baseLink({ lastSeenAt: detailSeenThrough(detail) }))).toEqual([]);
  });

  it("is the PR's updatedAt when nothing is newer", () => {
    const timeline: PrTimelineItem[] = [{ kind: "comment", at: 900, actor: "bob", body: "" }];
    expect(detailSeenThrough(basePr({ updatedAt: 1_000, timeline }))).toBe(1_000);
  });
});

describe("firstUnseenIndex", () => {
  it("returns the index of the first item after lastSeenAt", () => {
    const timeline: PrTimelineItem[] = [
      { kind: "comment", at: 900, actor: "rcosta", body: "old" },
      { kind: "comment", at: 1_100, actor: "rcosta", body: "new" },
      { kind: "comment", at: 1_200, actor: "rcosta", body: "newer" }
    ];
    expect(firstUnseenIndex(timeline, 1_000)).toBe(1);
  });

  it("returns -1 when nothing is unseen", () => {
    const timeline: PrTimelineItem[] = [{ kind: "comment", at: 900, actor: "rcosta", body: "old" }];
    expect(firstUnseenIndex(timeline, 1_000)).toBe(-1);
  });
});

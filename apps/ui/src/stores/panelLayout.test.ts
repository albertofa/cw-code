import "../../tests/dom.js";
import { beforeEach, describe, expect, it } from "bun:test";
import type { DockableTabId } from "@cw-code/contracts";
import {
  DEFAULT_AUTO,
  PANEL_LAYOUT_KEY,
  PANEL_STATE_KEY,
  clampBottomHeight,
  defaultLayout,
  defaultSessionPanel,
  isBottomOpen,
  parseLayout,
  parsePanelState,
  resolveBottomActive,
  resolveMainTab,
  resolveRightTop,
  rightOpenTabs,
  sanitizeLayout,
  sanitizeSessionPanel,
  serializeLayout,
  serializePanelState,
  tabsInPanel
} from "./panelLayout.js";
import { selectSessionPanel, usePanelStore } from "./panelStore.js";
import { toolAvailability } from "../components/toolTabs.js";

describe("tabsInPanel", () => {
  it("starts with every tab closed", () => {
    const layout = defaultLayout();
    expect(tabsInPanel(layout.dockByTab, "main")).toEqual([]);
    expect(tabsInPanel(layout.dockByTab, "bottom")).toEqual([]);
    expect(tabsInPanel(layout.dockByTab, "right")).toEqual([]);
  });
});

describe("defaultSessionPanel", () => {
  it("starts with every tool closed and no tool panel", () => {
    const panel = defaultSessionPanel();
    expect(panel.rightVisible).toBe(false);
    expect(tabsInPanel(panel.dockByTab, "right")).toEqual([]);
    expect(tabsInPanel(panel.dockByTab, "bottom")).toEqual([]);
    expect(panel.activeMain).toBe("chat");
  });
});

describe("isBottomOpen", () => {
  it("is open only while a tab is docked to the bottom", () => {
    const layout = defaultLayout();
    expect(isBottomOpen(layout.dockByTab)).toBe(false);
    expect(isBottomOpen({ ...layout.dockByTab, shell: "bottom" })).toBe(true);
  });

  it("stays closed when only unavailable tools are docked to the bottom", () => {
    const dock = { ...defaultLayout().dockByTab, preview: "bottom" as const };
    expect(isBottomOpen(dock, toolAvailability("claude", false))).toBe(false);
    expect(isBottomOpen(dock, toolAvailability("claude", true))).toBe(true);
    expect(isBottomOpen({ ...dock, shell: "bottom" }, toolAvailability("claude", false))).toBe(true);
  });
});

describe("clampBottomHeight", () => {
  it("clamps to the resizable range and falls back for garbage", () => {
    expect(clampBottomHeight(300)).toBe(300);
    expect(clampBottomHeight(10)).toBe(140);
    expect(clampBottomHeight(9999)).toBe(520);
    expect(clampBottomHeight("tall")).toBe(260);
    expect(clampBottomHeight(Number.NaN)).toBe(260);
  });
});

describe("sanitizeLayout", () => {
  it("falls back to defaults for non-objects", () => {
    expect(sanitizeLayout(null)).toEqual(defaultLayout());
    expect(sanitizeLayout("nope")).toEqual(defaultLayout());
    expect(sanitizeLayout(undefined)).toEqual(defaultLayout());
  });

  it("drops unknown tabs and pins chat first in mainOrder", () => {
    const clean = sanitizeLayout({
      dockByTab: { files: "bottom", bogus: "main", shell: "left" },
      mainOrder: ["files", "chat", "chat", "bogus"],
      activeMain: "files",
      bottomHeight: 200
    });
    expect(clean.dockByTab.files).toBe("bottom");
    expect(clean.dockByTab.shell).toBe("closed");
    expect(clean.mainOrder[0]).toBe("chat");
    expect(clean.mainOrder).not.toContain("bogus");
    expect(clean.bottomHeight).toBe(200);
  });

  it("keeps closed tabs and drops them from mainOrder", () => {
    const clean = sanitizeLayout({
      dockByTab: { files: "closed", agents: "main" },
      mainOrder: ["chat", "files", "agents"],
      activeMain: "files",
      bottomHeight: 200
    });
    expect(clean.dockByTab.files).toBe("closed");
    expect(clean.mainOrder).toEqual(["chat", "agents"]);
    expect(clean.activeMain).toBe("chat");
    expect(clean.bottomHeight).toBe(200);
  });

  it("defaults the overview tab to closed, auto-located right and first in dock order", () => {
    expect(defaultLayout().dockByTab.overview).toBe("closed");
    expect(defaultLayout().autoLocation.overview).toBe("right");
    const clean = sanitizeLayout({ dockByTab: { overview: "right", files: "right" } });
    expect(tabsInPanel(clean.dockByTab, "right")).toEqual(["overview", "files"]);
    expect(sanitizeLayout({ dockByTab: { overview: "elsewhere" } }).dockByTab.overview).toBe("closed");
  });

  it("sanitizes a persisted layout without an overview key to closed with the auto default", () => {
    const clean = sanitizeLayout({
      dockByTab: { files: "right", shell: "bottom" },
      autoLocation: { files: "main" },
      mainOrder: ["chat"]
    });
    expect(clean.dockByTab.overview).toBe("closed");
    expect(clean.autoLocation.overview).toBe(DEFAULT_AUTO.overview);
    expect(clean.autoLocation.files).toBe("main");
  });

  it("defaults Git glass to closed and keeps a persisted placement", () => {
    expect(defaultLayout().dockByTab.gitglass).toBe("closed");
    expect(defaultLayout().autoLocation.gitglass).toBe("main");
    const clean = sanitizeLayout({
      dockByTab: { gitglass: "main" },
      autoLocation: { gitglass: "bottom" },
      mainOrder: ["chat", "gitglass"],
      activeMain: "gitglass"
    });
    expect(clean.dockByTab.gitglass).toBe("main");
    expect(clean.autoLocation.gitglass).toBe("bottom");
    expect(clean.mainOrder).toEqual(["chat", "gitglass"]);
    expect(clean.activeMain).toBe("gitglass");
  });

  describe("migration of the History and PR tabs", () => {
    it("moves a History-only placement to gitglass", () => {
      const clean = sanitizeLayout({ dockByTab: { history: "right", files: "main" } });
      expect(clean.dockByTab.gitglass).toBe("right");
      expect(clean.dockByTab.files).toBe("main");
      expect(clean.dockByTab).not.toHaveProperty("history");
      expect(clean.dockByTab).not.toHaveProperty("pr");
    });

    it("moves a PR-only placement to gitglass", () => {
      expect(sanitizeLayout({ dockByTab: { history: "closed", pr: "bottom" } }).dockByTab.gitglass).toBe("bottom");
      expect(sanitizeLayout({ dockByTab: { pr: "main" } }).dockByTab.gitglass).toBe("main");
    });

    it("prefers History when both were open", () => {
      expect(sanitizeLayout({ dockByTab: { history: "main", pr: "right" } }).dockByTab.gitglass).toBe("main");
    });

    it("closes gitglass when neither was open", () => {
      expect(sanitizeLayout({ dockByTab: { history: "closed", pr: "closed" } }).dockByTab.gitglass).toBe("closed");
      expect(sanitizeLayout({ dockByTab: { files: "right" } }).dockByTab.gitglass).toBe("closed");
    });

    it("keeps an explicit gitglass entry", () => {
      expect(sanitizeLayout({ dockByTab: { gitglass: "closed", history: "main" } }).dockByTab.gitglass).toBe("closed");
    });

    it("rewrites actives and main order without duplicates", () => {
      const clean = sanitizeLayout({
        dockByTab: { history: "main", pr: "main", files: "main" },
        mainOrder: ["chat", "pr", "files", "history"],
        activeMain: "history"
      });
      expect(clean.mainOrder).toEqual(["chat", "gitglass", "files"]);
      expect(clean.activeMain).toBe("gitglass");
      const right = sanitizeLayout({ dockByTab: { pr: "right" }, activeRight: "pr" });
      expect(right.activeRight).toBe("gitglass");
      const bottom = sanitizeLayout({ dockByTab: { history: "bottom" }, activeBottom: "history" });
      expect(bottom.activeBottom).toBe("gitglass");
    });

    it("takes the auto location from History, else main", () => {
      expect(sanitizeLayout({ autoLocation: { history: "bottom", pr: "main" } }).autoLocation.gitglass).toBe("bottom");
      expect(sanitizeLayout({ autoLocation: { pr: "bottom" } }).autoLocation.gitglass).toBe("main");
      expect(sanitizeLayout({ autoLocation: { history: "closed" } }).autoLocation.gitglass).toBe("main");
    });

    it("migrates persisted per-session state and its auto locations", () => {
      const state = parsePanelState(
        JSON.stringify({
          autoLocation: { history: "right" },
          sessions: { s1: { dockByTab: { pr: "right" }, activeRight: "pr" } }
        }),
        null
      );
      expect(state.autoLocation.gitglass).toBe("right");
      expect(state.sessions.s1.dockByTab.gitglass).toBe("right");
      expect(state.sessions.s1.activeRight).toBe("gitglass");
    });
  });

  describe("migration of the Git diff tab", () => {
    it("moves the Git diff placement to gitglass when Git glass is closed", () => {
      const clean = sanitizeLayout({ dockByTab: { diff: "right", gitglass: "closed", files: "main" } });
      expect(clean.dockByTab.gitglass).toBe("right");
      expect(clean.dockByTab.files).toBe("main");
      expect(clean.dockByTab).not.toHaveProperty("diff");
      expect(sanitizeLayout({ dockByTab: { diff: "bottom" } }).dockByTab.gitglass).toBe("bottom");
    });

    it("keeps an open Git glass where it is", () => {
      const clean = sanitizeLayout({ dockByTab: { diff: "right", gitglass: "main" } });
      expect(clean.dockByTab.gitglass).toBe("main");
      expect(clean.dockByTab).not.toHaveProperty("diff");
    });

    it("leaves gitglass closed when Git diff was closed", () => {
      expect(sanitizeLayout({ dockByTab: { diff: "closed", gitglass: "closed" } }).dockByTab.gitglass).toBe("closed");
    });

    it("migrates History before Git diff in a pre-glass layout", () => {
      expect(sanitizeLayout({ dockByTab: { history: "main", diff: "right" } }).dockByTab.gitglass).toBe("main");
      expect(sanitizeLayout({ dockByTab: { history: "closed", diff: "right" } }).dockByTab.gitglass).toBe("right");
    });

    it("rewrites actives and main order without duplicates", () => {
      const clean = sanitizeLayout({
        dockByTab: { diff: "main", gitglass: "closed", files: "main" },
        mainOrder: ["chat", "diff", "files", "gitglass"],
        activeMain: "diff"
      });
      expect(clean.mainOrder).toEqual(["chat", "gitglass", "files"]);
      expect(clean.activeMain).toBe("gitglass");
      const right = sanitizeLayout({ dockByTab: { diff: "right", gitglass: "closed" }, activeRight: "diff" });
      expect(right.activeRight).toBe("gitglass");
      const bottom = sanitizeLayout({ dockByTab: { diff: "bottom", gitglass: "closed" }, activeBottom: "diff" });
      expect(bottom.activeBottom).toBe("gitglass");
    });

    it("falls back when the active Git diff did not move", () => {
      const clean = sanitizeLayout({ dockByTab: { diff: "right", gitglass: "main", files: "right" }, activeRight: "diff" });
      expect(clean.activeRight).toBe("files");
    });

    it("drops the Git diff auto location", () => {
      const clean = sanitizeLayout({ autoLocation: { diff: "bottom", gitglass: "right" } });
      expect(clean.autoLocation).not.toHaveProperty("diff");
      expect(clean.autoLocation.gitglass).toBe("right");
      expect(sanitizeLayout({ autoLocation: { diff: "bottom" } }).autoLocation.gitglass).toBe("main");
    });

    it("migrates persisted per-session state", () => {
      const state = parsePanelState(
        JSON.stringify({
          autoLocation: { diff: "right", gitglass: "main" },
          sessions: { s1: { dockByTab: { diff: "right", gitglass: "closed" }, activeRight: "diff" } }
        }),
        null
      );
      expect(state.autoLocation).not.toHaveProperty("diff");
      expect(state.sessions.s1?.dockByTab.gitglass).toBe("right");
      expect(state.sessions.s1?.activeRight).toBe("gitglass");
      expect(serializePanelState(state)).not.toContain('"diff"');
    });
  });

  it("repairs actives that point outside their panel", () => {
    const clean = sanitizeLayout({
      dockByTab: { files: "right", agents: "right", shell: "right" },
      activeMain: "files",
      activeRight: "shell",
      activeBottom: "shell"
    });
    expect(clean.activeMain).toBe("chat");
    expect(clean.activeRight).toBe("shell");
    expect(clean.activeBottom).toBe("shell");
  });
});

describe("split view removal migration", () => {
  const preRemoval = {
    dockByTab: { files: "right", agents: "right", shell: "right" },
    activeRight: "files",
    rightSplit: "shell",
    rightSplitRatio: 0.4,
    rightVisible: false
  };

  it("drops rightSplit and rightSplitRatio from a pre-removal session blob", () => {
    const panel = sanitizeSessionPanel(preRemoval);
    expect(panel).not.toHaveProperty("rightSplit");
    expect(panel).not.toHaveProperty("rightSplitRatio");
    expect(panel).toMatchObject({ activeRight: "files", rightVisible: false });
    expect(tabsInPanel(panel.dockByTab, "right")).toEqual(["files", "agents", "shell"]);
  });

  it("loads a persisted pre-removal state without split fields and never writes them back", () => {
    const raw = JSON.stringify({
      autoLocation: { ...DEFAULT_AUTO },
      sessions: { sess_a: preRemoval, sess_b: { ...preRemoval, rightSplit: 7, rightSplitRatio: "wide" } }
    });
    const loaded = parsePanelState(raw, null);
    expect(loaded.sessions.sess_a).toEqual(sanitizeSessionPanel(preRemoval));
    expect(loaded.sessions.sess_b).toEqual(sanitizeSessionPanel(preRemoval));
    expect(serializePanelState(loaded)).not.toContain("rightSplit");
  });

  it("drops split fields from a legacy v2 layout", () => {
    const legacy = parseLayout(JSON.stringify({ ...preRemoval, mainOrder: ["chat"] }));
    expect(legacy).not.toHaveProperty("rightSplit");
    expect(serializeLayout(legacy)).not.toContain("rightSplit");
  });
});

describe("serialize/parse round-trip", () => {
  it("preserves a customized legacy layout and rejects corrupt payloads", () => {
    const layout = defaultLayout();
    layout.dockByTab.files = "main";
    layout.dockByTab.agents = "main";
    layout.mainOrder = ["chat", "files", "agents"];
    layout.activeMain = "agents";
    const parsed = parseLayout(serializeLayout(layout));
    expect(parsed).toEqual({ ...layout, dockByTab: { ...layout.dockByTab } });
    expect(parseLayout("{oops}")).toEqual(defaultLayout());
    expect(parseLayout(null)).toEqual(defaultLayout());
  });

  it("round-trips independent session states and global auto locations", () => {
    const first = {
      ...defaultSessionPanel(),
      dockByTab: { ...defaultSessionPanel().dockByTab, shell: "bottom" as const },
      activeBottom: "shell" as const,
      rightVisible: false
    };
    const second = {
      ...defaultSessionPanel(),
      dockByTab: { ...defaultSessionPanel().dockByTab, files: "right" as const },
      activeRight: "files" as const,
      bottomCollapsed: true
    };
    const state = {
      autoLocation: { ...DEFAULT_AUTO, agents: "main" as const },
      sessions: { sess_a: first, sess_b: second }
    };
    const parsed = parsePanelState(serializePanelState(state), null);
    expect(parsed.sessions).toEqual(state.sessions);
    expect(parsed.autoLocation).toEqual(state.autoLocation);
    expect(parsed.legacySession).toBeNull();
  });

  it("sanitizes persisted sessions before they enter the store", () => {
    const parsed = parsePanelState(
      JSON.stringify({
        autoLocation: { agents: "nowhere" },
        sessions: {
          sess_a: {
            dockByTab: { files: "right", agents: "main", shell: "invalid" },
            mainOrder: ["agents", "chat"],
            activeMain: "agents",
            activeRight: "files",
            rightVisible: "yes",
            bottomCollapsed: true
          }
        }
      }),
      null
    );
    const session = parsed.sessions.sess_a;
    expect(parsed.autoLocation.agents).toBe("right");
    expect(session.dockByTab.shell).toBe("closed");
    expect(session.mainOrder).toEqual(["chat", "agents"]);
    expect(session.activeMain).toBe("agents");
    expect(session.activeRight).toBe("files");
    expect(session.rightVisible).toBe(true);
    expect(session.bottomCollapsed).toBe(true);
  });

  it("keeps a legacy layout unclaimed for the first selected session", () => {
    const legacy = defaultLayout();
    legacy.dockByTab.shell = "bottom";
    legacy.activeBottom = "shell";
    const loaded = parsePanelState(null, serializeLayout(legacy));
    expect(loaded.sessions).toEqual({});
    expect(loaded.legacySession?.dockByTab.shell).toBe("bottom");
    expect(loaded.legacySession?.activeBottom).toBe("shell");
  });
});

describe("usePanelStore routing", () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePanelStore.setState({
      autoLocation: { ...DEFAULT_AUTO },
      sessions: {},
      legacySession: null,
      draggingTab: null
    });
  });

  it("moveTab docks, activates, and persists for the selected session", () => {
    usePanelStore.getState().moveTab("sess_a", "agents", "main");
    const state = usePanelStore.getState();
    expect(selectSessionPanel(state, "sess_a").dockByTab.agents).toBe("main");
    expect(selectSessionPanel(state, "sess_a").activeMain).toBe("agents");
    expect(selectSessionPanel(state, "sess_a").mainOrder).toContain("agents");
    const stored = window.localStorage.getItem(PANEL_STATE_KEY);
    expect(stored).toContain('"sess_a"');
    expect(stored).toContain('"agents":"main"');
  });

  it("keeps opened tools and panel state independent between sessions", () => {
    const store = usePanelStore.getState();
    store.moveTab("sess_a", "shell", "bottom");
    store.setBottomHeight("sess_a", 333);
    store.setRightVisible("sess_a", false);
    store.activateOrOpen("sess_b", "files");

    const state = usePanelStore.getState();
    expect(selectSessionPanel(state, "sess_a").dockByTab.shell).toBe("bottom");
    expect(selectSessionPanel(state, "sess_a").bottomHeight).toBe(333);
    expect(selectSessionPanel(state, "sess_a").rightVisible).toBe(false);
    expect(selectSessionPanel(state, "sess_b").dockByTab.shell).toBe("closed");
    expect(selectSessionPanel(state, "sess_b").dockByTab.files).toBe("main");
    expect(selectSessionPanel(state, "sess_b").rightVisible).toBe(false);
  });

  it("restores independent active tabs, collapse state, and closed tools", () => {
    const store = usePanelStore.getState();
    store.activateOrOpen("sess_a", "shell");
    store.activateOrOpen("sess_b", "files");
    store.setActive("sess_a", "bottom", "shell");
    store.setActive("sess_b", "main", "files");
    store.setBottomCollapsed("sess_a", true);

    const beforeClose = usePanelStore.getState();
    expect(selectSessionPanel(beforeClose, "sess_a").activeBottom).toBe("shell");
    expect(selectSessionPanel(beforeClose, "sess_a").bottomCollapsed).toBe(true);
    expect(selectSessionPanel(beforeClose, "sess_b").activeMain).toBe("files");
    expect(selectSessionPanel(beforeClose, "sess_b").bottomCollapsed).toBe(false);

    store.moveTab("sess_a", "shell", "closed");
    const afterClose = usePanelStore.getState();
    expect(selectSessionPanel(afterClose, "sess_a").dockByTab.shell).toBe("closed");
    expect(selectSessionPanel(afterClose, "sess_b").dockByTab.files).toBe("main");
    expect(selectSessionPanel(afterClose, "sess_b").activeMain).toBe("files");
  });

  it("activateOrOpen routes a rail click to the global auto location", () => {
    usePanelStore.getState().setAutoLocation("agents", "bottom");
    usePanelStore.getState().activateOrOpen("sess_a", "agents");
    const state = selectSessionPanel(usePanelStore.getState(), "sess_a");
    expect(state.dockByTab.agents).toBe("bottom");
    expect(state.activeBottom).toBe("agents");
  });

  it("activateOrOpen focuses open tabs where they are instead of moving them", () => {
    usePanelStore.getState().moveTab("sess_a", "agents", "main");
    usePanelStore.getState().setAutoLocation("agents", "bottom");
    usePanelStore.getState().activateOrOpen("sess_a", "agents");
    const state = usePanelStore.getState();
    expect(selectSessionPanel(state, "sess_a").dockByTab.agents).toBe("main");
    expect(selectSessionPanel(state, "sess_a").activeMain).toBe("agents");
  });

  it("setActive ignores tabs that are not in the panel", () => {
    usePanelStore.getState().setActive("sess_a", "bottom", "agents");
    expect(selectSessionPanel(usePanelStore.getState(), "sess_a").activeBottom).toBe("shell");
    usePanelStore.getState().setActive("sess_a", "main", "chat");
    expect(selectSessionPanel(usePanelStore.getState(), "sess_a").activeMain).toBe("chat");
  });

  it("moveTab closes tabs and falls back to chat", () => {
    usePanelStore.getState().moveTab("sess_a", "agents", "main");
    usePanelStore.getState().moveTab("sess_a", "agents", "closed");
    const state = selectSessionPanel(usePanelStore.getState(), "sess_a");
    expect(state.dockByTab.agents).toBe("closed");
    expect(state.activeMain).toBe("chat");
    expect(state.mainOrder).toEqual(["chat"]);
  });

  it("resets only the selected session", () => {
    usePanelStore.getState().moveTab("sess_a", "files", "right");
    usePanelStore.getState().moveTab("sess_a", "shell", "bottom");
    usePanelStore.getState().moveTab("sess_b", "agents", "right");
    usePanelStore.getState().resetLayout("sess_a");
    const first = selectSessionPanel(usePanelStore.getState(), "sess_a");
    const second = selectSessionPanel(usePanelStore.getState(), "sess_b");
    expect(first.dockByTab.files).toBe("closed");
    expect(first.dockByTab.shell).toBe("closed");
    expect(first.activeMain).toBe("chat");
    expect(first.dockByTab.overview).toBe("closed");
    expect(first.rightVisible).toBe(false);
    expect(second.dockByTab.agents).toBe("right");
  });

  it("persists an unclaimed legacy layout when global auto locations change", () => {
    const legacy = {
      ...defaultSessionPanel(),
      dockByTab: { ...defaultSessionPanel().dockByTab, shell: "bottom" as const },
      activeBottom: "shell" as const
    };
    usePanelStore.setState({ legacySession: legacy });
    usePanelStore.getState().setAutoLocation("agents", "main");
    const stored = parsePanelState(window.localStorage.getItem(PANEL_STATE_KEY), null);
    expect(stored.legacySession?.dockByTab.shell).toBe("bottom");
    expect(stored.autoLocation.agents).toBe("main");
  });

  it("claims a legacy layout for only the first initialized session", () => {
    const legacy = {
      ...defaultSessionPanel(),
      dockByTab: { ...defaultSessionPanel().dockByTab, shell: "bottom" as const },
      activeBottom: "shell" as const
    };
    usePanelStore.setState({ legacySession: legacy });
    usePanelStore.getState().initializeSession("sess_a");
    usePanelStore.getState().initializeSession("sess_b");
    const state = usePanelStore.getState();
    expect(selectSessionPanel(state, "sess_a").dockByTab.shell).toBe("bottom");
    expect(selectSessionPanel(state, "sess_b").dockByTab.shell).toBe("closed");
    expect(state.legacySession).toBeNull();
  });
});

describe("usePanelStore right tools", () => {
  beforeEach(() => {
    window.localStorage.clear();
    usePanelStore.setState({
      autoLocation: { ...DEFAULT_AUTO },
      sessions: {},
      legacySession: null,
      draggingTab: null
    });
  });

  it("opens a closed Git glass beside the chat for a Review request", () => {
    usePanelStore.getState().requestDiffMode("sess_a", "turn");
    const state = usePanelStore.getState();
    const panel = selectSessionPanel(state, "sess_a");
    expect(panel.dockByTab.gitglass).toBe("right");
    expect(panel.activeRight).toBe("gitglass");
    expect(panel.rightVisible).toBe(true);
    expect(panel.activeMain).toBe("chat");
    expect(state.autoLocation.gitglass).toBe(DEFAULT_AUTO.gitglass);
    expect(state.diffModeRequest).toMatchObject({ sessionId: "sess_a", mode: "turn" });
  });

  it("reveals an open Git glass where it is for a Review request", () => {
    usePanelStore.getState().moveTab("sess_a", "gitglass", "main");
    usePanelStore.getState().setActive("sess_a", "main", "chat");
    usePanelStore.getState().requestDiffMode("sess_a", "working");
    const panel = selectSessionPanel(usePanelStore.getState(), "sess_a");
    expect(panel.dockByTab.gitglass).toBe("main");
    expect(panel.activeMain).toBe("gitglass");
  });

  it("opens a session's Git glass at a commit, and the project's when the request names a project", () => {
    usePanelStore.getState().requestGlassCommit({ sessionId: "sess_a" }, "abc123");
    const panel = selectSessionPanel(usePanelStore.getState(), "sess_a");
    expect(panel.dockByTab.gitglass).toBe("right");
    expect(panel.activeRight).toBe("gitglass");
    expect(panel.rightVisible).toBe(true);
    expect(usePanelStore.getState().glassCommitRequest).toMatchObject({ scope: { sessionId: "sess_a" }, sha: "abc123" });
    expect(usePanelStore.getState().pendingGlassOpen).toBe(false);

    usePanelStore.getState().requestGlassCommit({ projectId: "proj_a" }, "def456");
    const request = usePanelStore.getState().glassCommitRequest;
    expect(request).toMatchObject({ scope: { projectId: "proj_a" }, sha: "def456" });
    expect(usePanelStore.getState().pendingGlassOpen).toBe(true);
    usePanelStore.getState().clearGlassCommitRequest(request!.nonce);
    expect(usePanelStore.getState().glassCommitRequest).toBeNull();
    usePanelStore.getState().setPendingGlassOpen(false);
  });

  it("promotes the first remaining right tool when the active right tool is closed", () => {
    const store = usePanelStore.getState();
    store.moveTab("sess_a", "files", "right");
    store.moveTab("sess_a", "agents", "right");
    store.moveTab("sess_a", "shell", "right");
    store.setActive("sess_a", "right", "agents");
    store.moveTab("sess_a", "agents", "closed");
    const panel = selectSessionPanel(usePanelStore.getState(), "sess_a");
    expect(panel.activeRight).toBe("files");
    expect(rightOpenTabs(panel.dockByTab, () => true)).toEqual(["files", "shell"]);
  });
});

describe("resolveMainTab", () => {
  it("keeps the active main tab and falls back to chat", () => {
    const layout = defaultLayout();
    layout.dockByTab.files = "main";
    layout.mainOrder = ["chat", "files"];
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "files")).toBe("files");
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "agents")).toBe("chat");
  });

  it("hides harness tabs whose driver is not active", () => {
    const layout = defaultLayout();
    layout.dockByTab.claude = "main";
    layout.mainOrder = ["chat", "files", "claude"];
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "opencode", "claude")).toBe("chat");
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "claude")).toBe("claude");
  });

  it("falls back to chat when the active main tool is unavailable, like a preview that did not survive a restart", () => {
    const layout = defaultLayout();
    layout.dockByTab.preview = "main";
    layout.dockByTab.files = "main";
    layout.mainOrder = ["chat", "files", "preview"];
    const noPreview = toolAvailability("claude", false);
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "preview", noPreview)).toBe("chat");
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "files", noPreview)).toBe("files");
    expect(resolveMainTab(layout.mainOrder, layout.dockByTab, "claude", "preview", toolAvailability("claude", true))).toBe("preview");
  });
});

describe("usePanelStore draggingTab", () => {
  it("tracks the in-flight tab drag without persisting it", () => {
    window.localStorage.clear();
    expect(usePanelStore.getState().draggingTab).toBeNull();
    usePanelStore.getState().setDraggingTab("files");
    expect(usePanelStore.getState().draggingTab).toBe("files");
    expect(window.localStorage.getItem(PANEL_STATE_KEY)).toBeNull();
    usePanelStore.getState().setDraggingTab(null);
    expect(usePanelStore.getState().draggingTab).toBeNull();
  });

  it("flags drags that start on the rail and clears the flag with the drag", () => {
    usePanelStore.getState().setDraggingTab("files", true);
    expect(usePanelStore.getState()).toMatchObject({ draggingTab: "files", dragFromRail: true });
    usePanelStore.getState().setDraggingTab("agents");
    expect(usePanelStore.getState().dragFromRail).toBe(false);
    usePanelStore.getState().setDraggingTab("files", true);
    usePanelStore.getState().setDraggingTab(null, true);
    expect(usePanelStore.getState()).toMatchObject({ draggingTab: null, dragFromRail: false });
  });
});

describe("resolveRightTop", () => {
  const dock = { ...defaultSessionPanel().dockByTab, files: "right" as const, agents: "right" as const, codex: "right" as const };

  it("keeps the stored active tool when it is available", () => {
    expect(resolveRightTop(dock, "agents", () => true, "codex")).toBe("agents");
  });

  it("prefers the driver tool, then the first available right tool", () => {
    const notAgents = (tab: DockableTabId) => tab !== "agents";
    expect(resolveRightTop(dock, "agents", notAgents, "codex")).toBe("codex");
    expect(resolveRightTop(dock, "agents", notAgents, "claude")).toBe("files");
    expect(resolveRightTop(dock, "agents", () => false, "codex")).toBeNull();
  });
});

describe("resolveBottomActive", () => {
  const dock = { ...defaultSessionPanel().dockByTab, shell: "bottom" as const, agents: "bottom" as const };

  it("keeps the stored active tool when it is available", () => {
    expect(resolveBottomActive(dock, "shell", () => true)).toBe("shell");
  });

  it("falls back to the first available bottom tool", () => {
    expect(resolveBottomActive(dock, "shell", (tab) => tab !== "shell")).toBe("agents");
    expect(resolveBottomActive(dock, "files", () => true)).toBe("agents");
    expect(resolveBottomActive(dock, "shell", () => false)).toBeNull();
  });
});

describe("rightOpenTabs", () => {
  const dock = {
    ...defaultSessionPanel().dockByTab,
    gitglass: "right" as const,
    shell: "right" as const,
    files: "right" as const,
    preview: "right" as const,
    codex: "right" as const,
    claude: "right" as const,
    agents: "bottom" as const
  };

  it("lists right-docked tools in dock order", () => {
    expect(rightOpenTabs(dock, () => true)).toEqual(["files", "gitglass", "claude", "codex", "shell", "preview"]);
  });

  it("drops a harness of another driver and a missing preview", () => {
    expect(rightOpenTabs(dock, toolAvailability("codex", false))).toEqual(["files", "gitglass", "codex", "shell"]);
    expect(rightOpenTabs(dock, toolAvailability("claude", true))).toEqual(["files", "gitglass", "claude", "shell", "preview"]);
    expect(rightOpenTabs(dock, toolAvailability(undefined, false))).toEqual(["files", "gitglass", "shell"]);
  });
});

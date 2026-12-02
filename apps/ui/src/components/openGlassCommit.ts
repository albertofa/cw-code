import type { HistoryScope } from "@cw-code/contracts";
import { useAppStore } from "../stores/appStore.js";
import { selectSessionPanel, usePanelStore } from "../stores/panelStore.js";
import { usePrStore } from "../stores/prStore.js";

// A session's Git glass docked on the right stays next to the current main view. Docked in the main
// column or the bottom panel it belongs to the session screen, as does a project's Git glass.
export function openGlassCommit(scope: HistoryScope, sha: string): void {
  if ("sessionId" in scope) {
    const { sessionId } = scope;
    if (useAppStore.getState().activeSessionId !== sessionId) useAppStore.getState().selectSession(sessionId);
    usePanelStore.getState().requestGlassCommit(scope, sha);
    if (selectSessionPanel(usePanelStore.getState(), sessionId).dockByTab.gitglass !== "right") usePrStore.getState().openSessionView();
    return;
  }
  usePrStore.getState().openSessionView();
  if (useAppStore.getState().activeSessionId !== null) useAppStore.getState().startNewSession();
  if (useAppStore.getState().activeProjectId !== scope.projectId) useAppStore.getState().setPendingProject(scope.projectId);
  usePanelStore.getState().requestGlassCommit(scope, sha);
}

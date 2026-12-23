import { workspaceRef } from "@/workspace/ref";
import type { WorkspaceCompactHeaderTabs } from "../adaptive-workspace-chrome";
import { WorkspaceTabPresentationResolver } from "../workspace-tab-presentation";

interface SessionTitleProps {
  pane: WorkspaceCompactHeaderTabs;
  serverId: string;
  workspaceId: string;
  fallback: string;
}

/** Resolve only the active label. The complete list lives in the switcher, not a second tab rail. */
export function SessionTitle({ pane, serverId, workspaceId, fallback }: SessionTitleProps) {
  const active = pane.tabs.find((tab) => tab.key === pane.activeTabKey);
  if (!active) return fallback;
  return (
    <WorkspaceTabPresentationResolver tab={active} workspace={workspaceRef(serverId, workspaceId)}>
      {(presentation) =>
        presentation.titleState === "loading" ? fallback : presentation.label || fallback
      }
    </WorkspaceTabPresentationResolver>
  );
}

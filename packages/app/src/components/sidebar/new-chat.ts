import { generateDraftId } from "@/stores/draft-keys";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";

export function newSidebarChat(serverId: string, workspaceId: string) {
  const state = useSidebarCollapsedSectionsStore.getState();
  const key = serverId + ":" + workspaceId;
  if (state.collapsedChatWorkspaceKeys.has(key)) state.toggleWorkspaceChatsCollapsed(key);
  navigateToWorkspace({
    serverId,
    workspaceId,
    target: { kind: "draft", draftId: generateDraftId() },
  });
}

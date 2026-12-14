import { generateDraftId } from "@/stores/draft-keys";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
export function newSidebarChat(serverId: string, workspaceId: string) {
  navigateToWorkspace({
    serverId,
    workspaceId,
    target: { kind: "draft", draftId: generateDraftId() },
  });
}

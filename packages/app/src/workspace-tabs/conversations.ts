import { create } from "zustand";

export interface ConversationScope {
  serverId: string;
  workspaceId: string;
}
export const useConversations = create<{ scope: ConversationScope | null }>(() => ({
  scope: null,
}));
export function openConversations(serverId: string, workspaceId: string) {
  useConversations.setState({ scope: { serverId, workspaceId } });
}
export function closeConversations() {
  useConversations.setState({ scope: null });
}

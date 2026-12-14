import { create } from "zustand";
import type { Identity } from "./identity";
type Dialog =
  | { kind: "project"; serverId: string; projectId: string }
  | ({ kind: "symbol" } & Identity)
  | { kind: "rename"; agentId: string; title: string; serverId: string };
export const useIconDialog = create<{ dialog: Dialog | null }>(() => ({ dialog: null }));
export const editIcon = (dialog: Dialog) => useIconDialog.setState({ dialog });
export const dismissIconDialog = () => useIconDialog.setState({ dialog: null });

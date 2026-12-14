export function acceptsWorkspaceTabDrop(
  allowCrossPane: boolean,
  sourcePaneId: string,
  destination: { kind: "workspace-tab" | "split-pane-drop"; paneId: string },
): boolean {
  return (
    allowCrossPane || (destination.kind === "workspace-tab" && sourcePaneId === destination.paneId)
  );
}

// Enter activates a tab. Only Space begins a keyboard drag.
export const tabDragKeys = {
  start: ["Space"],
  cancel: ["Escape"],
  end: ["Space", "Enter", "Tab"],
};

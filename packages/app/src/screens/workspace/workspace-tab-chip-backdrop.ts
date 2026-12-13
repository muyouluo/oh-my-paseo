import type { SurfaceBackdrop } from "@/styles/surface-backdrop";

/** The surface a tab rail paints: a pane header or the Explorer sidebar. */
export type WorkspaceTabRailSurface = "surface" | "sidebar";

/**
 * The fill of a tab chip, named as the surface token it paints so the chip style and everything
 * knocking out of it (the running-status ring, the trailing-action scrim) agree.
 *
 * The focused tab uses the workspace selection color on both rails. Inactive tabs
 * and hover scrims still match the rail beneath them.
 */
export function resolveWorkspaceTabChipBackdrop({
  rail,
  isActiveFocused,
  isFilled,
}: {
  rail: WorkspaceTabRailSurface;
  isActiveFocused: boolean;
  isFilled: boolean;
}): SurfaceBackdrop {
  if (isActiveFocused) return "surfaceSidebarSelected";
  if (rail === "sidebar") return isFilled ? "surfaceSidebarHover" : "surfaceSidebar";
  return isFilled ? "surfaceHover" : "surface0";
}

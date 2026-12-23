import * as paseo from "@/components/sidebar/sidebar-metrics";
import { iconSizeFor, TOUCH_TARGET } from "@/components/ui/control-geometry";

const { SIDEBAR_CONTENT_END_INSET, TRAILING_GLYPH_INSET, SIDEBAR_TRAILING_CONTROL_GAP } = paseo;

interface RowGeometry {
  titleLine: number;
  rowPadding: number;
}
type SidebarApi =
  | { sidebarMetrics: (baseFontSize: number) => RowGeometry }
  | { SIDEBAR_ROW_TITLE_LINE: number; SIDEBAR_ROW_PADDING: number };

// 0.22.4 scales the rail with the UI font. Ask the host for its own dimensions
// so the conversation buttons and the upstream rows always share a baseline.
export function rowGeometry(baseFontSize: number, api: SidebarApi = paseo): RowGeometry {
  if ("sidebarMetrics" in api) return api.sidebarMetrics(baseFontSize);
  return { titleLine: api.SIDEBAR_ROW_TITLE_LINE, rowPadding: api.SIDEBAR_ROW_PADDING };
}

/** Larger on touch so the kebab is an easy tap target. */
export const KEBAB_BOX = { touch: 32, pointer: 18 };
/** Trimmed top slop prevents overlap with the touch project '+' button immediately above. */
export const KEBAB_HIT_SLOP = { top: 4, bottom: 8, left: 8, right: 8 } as const;
/** Desktop workspace actions line up with the project header's add button and chevron. */
export const SIDEBAR_PROJECT_ACTION_SIZE = { touch: TOUCH_TARGET, pointer: 24 };
export const WORKSPACE_ACTION_WIDTH = 18;
export const SIDEBAR_CHEVRON_CENTER = SIDEBAR_CONTENT_END_INSET + TRAILING_GLYPH_INSET;
export const SIDEBAR_PROJECT_ADD_CENTER =
  SIDEBAR_CHEVRON_CENTER +
  iconSizeFor("sm").pointer / 2 +
  SIDEBAR_TRAILING_CONTROL_GAP +
  SIDEBAR_PROJECT_ACTION_SIZE.pointer / 2;

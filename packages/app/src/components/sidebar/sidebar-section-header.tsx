import { useCallback, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet } from "react-native-unistyles";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressRow } from "@/components/ui/press-row";
import {
  SidebarGroupChevron,
  SidebarInlineChevron,
  sidebarGroupStyles,
} from "@/components/sidebar/sidebar-group-header";
import { bySizing, controlSizingForLayout } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  SIDEBAR_CONTENT_END_INSET,
  SIDEBAR_TRAILING_CONTROL_GAP,
  SIDEBAR_RULED_SECTION_HEADER_HEIGHT,
  SIDEBAR_FOLDED_SECTION_TAIL,
  SIDEBAR_SECTION_TITLE_PADDING_BOTTOM,
  SIDEBAR_SECTION_TITLE_PADDING_TOP,
  SIDEBAR_SECTION_HEADER_HEIGHT,
  SIDEBAR_SECTION_RULE,
  SIDEBAR_TEXT_LINE,
  sectionBodyLead,
  sectionHeaderHitSlop,
  sectionBodyTail,
  type SidebarItemKind,
} from "@/components/sidebar/sidebar-metrics";
import { useRevealsWithoutHover } from "@/hooks/hover-reveal";
import { densityIconBox } from "@/styles/density";

/** The sidebar list pads its rows by this much; a header reaches back through it. */
const LIST_INSET = 8;
/** The header's title sits this far from the sidebar's edge: the rows' icon rail. */
const EDGE_INSET = 16;

/**
 * The header of a sidebar section: Pinned, Workspaces and Archived. A rule runs edge to edge on
 * top of it, the title and actions sit on the rows' outer rails, and the whole bar collapses or
 * expands its section. Hover brightens the title and icon.
 *
 * `ruled={false}` is for the first section, where the nav separator already draws the line.
 * Touch-sized there are no rules: the title sits low in the bar, and space set on the visible ink
 * sets the sections apart (see `sidebar-metrics`). `actions` sit on the right edge and take their own presses.
 *
 * The inline chevron stays next to the title so the fold target is visible even without
 * hover. Archived uses a trailing chevron on the right edge of its dock.
 *
 * `opens="up"` is for a section whose body sits above its bar, so the bar stays under the pointer
 * that opened it: open, the chevron points up at the rows. Render it after its body in reading
 * order and let the container reverse them; see `SidebarSectionBody`.
 */
export function SidebarSectionHeader({
  title,
  collapsed,
  onToggle,
  icon,
  ruled = true,
  showRule = true,
  actions,
  chevron = "afterTitle",
  opens = "down",
  testID,
}: {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  icon?: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  ruled?: boolean;
  /** When false, a ruled header keeps its 1pt rule height as transparent space. */
  showRule?: boolean;
  actions?: ReactNode;
  /** "only" keeps the accessible name but gives the visible space to the view switcher. */
  chevron?: "afterTitle" | "trailing" | "only";
  opens?: "down" | "up";
  testID: string;
}) {
  const revealsWithoutHover = useRevealsWithoutHover();
  const [hovered, setHovered] = useState(false);
  const handleHoverIn = useCallback(() => setHovered(true), []);
  const handleHoverOut = useCallback(() => setHovered(false), []);
  const accessibilityState = useMemo(() => ({ expanded: !collapsed }), [collapsed]);
  const lit = hovered && !revealsWithoutHover;
  const tone = lit ? "foreground" : "foregroundMuted";

  const sizing = controlSizingForLayout(useIsCompactFormFactor());
  const hitSlop = useMemo(() => sectionHeaderHitSlop(sizing), [sizing]);
  const iconOnly = chevron === "only";
  const actionSlot = useMemo(
    () =>
      actions ? (
        <View
          style={[
            styles.actions,
            iconOnly && styles.viewActions,
            chevron === "trailing" && styles.actionsBesideChevron,
          ]}
        >
          {actions}
        </View>
      ) : null,
    [actions, chevron, iconOnly],
  );
  const trailingChevron = useMemo(
    () =>
      chevron === "trailing" ? (
        <SidebarGroupChevron
          collapsed={collapsed}
          opens={opens}
          color={tone}
          testID={`${testID}-chevron`}
        />
      ) : null,
    [chevron, collapsed, opens, tone, testID],
  );

  let headerStyle = styles.header;
  if (ruled) {
    headerStyle = showRule ? styles.ruledHeader : styles.ruledHeaderQuiet;
  }

  // Hover is the press target's own: an action's menu is a portal that React counts as inside the
  // header, so a hover tracked on the row stays lit when that menu closes away from the pointer.
  const sectionStyle = [headerStyle, opens === "down" && collapsed && styles.foldedTail];
  const toggle = (
    <PressRow
      style={iconOnly ? styles.foldToggle : sectionStyle}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={accessibilityState}
      aria-expanded={!collapsed}
      onPress={onToggle}
      hitSlop={hitSlop}
      onHoverIn={handleHoverIn}
      onHoverOut={handleHoverOut}
      highlightStyle={sidebarGroupStyles.headerPressed}
      pressTestID={testID}
      contentStyle={styles.content}
      actions={iconOnly ? null : actionSlot}
      trailing={trailingChevron}
    >
      {!iconOnly && icon ? (
        <View style={styles.iconSlot} aria-hidden>
          <DensityIcon icon={icon} size="sm" color={tone} />
        </View>
      ) : null}
      {/* The press target carries the title and state; a screen reader reads the header once. */}
      {iconOnly ? (
        <View style={styles.foldIcon} aria-hidden testID={`${testID}-chevron`}>
          <DensityIcon icon={collapsed ? ChevronRight : ChevronDown} size="sm" color={tone} />
        </View>
      ) : (
        <Text
          style={lit ? styles.titleLit : styles.title}
          numberOfLines={1}
          aria-hidden
          testID={`${testID}-title`}
        >
          {title}
        </Text>
      )}
      {chevron === "afterTitle" ? (
        <SidebarInlineChevron collapsed={collapsed} opens={opens} testID={`${testID}-chevron`} />
      ) : null}
    </PressRow>
  );
  // Keep the fold button and the view switcher side by side. A full-width target under
  // the switcher put its centre (and its keyboard focus outline) behind another button.
  if (!iconOnly) return toggle;
  return (
    <View style={[sectionStyle, styles.withActions]}>
      {toggle}
      {actionSlot}
    </View>
  );
}

const styles = StyleSheet.create((theme) => {
  const header = {
    height: SIDEBAR_SECTION_HEADER_HEIGHT,
    marginHorizontal: -LIST_INSET,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingTop: SIDEBAR_SECTION_TITLE_PADDING_TOP,
    paddingBottom: SIDEBAR_SECTION_TITLE_PADDING_BOTTOM,
    paddingLeft: EDGE_INSET,
    // Ends where the rows' content ends, so the actions and chevron share their trailing rail.
    paddingRight: LIST_INSET + SIDEBAR_CONTENT_END_INSET,
    userSelect: "none",
  } as const;
  const title = {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.normal,
    lineHeight: SIDEBAR_TEXT_LINE,
  } as const;
  return {
    header,
    withActions: {
      paddingLeft: 0,
    },
    viewActions: { flex: 1, minWidth: 0 },
    foldToggle: {
      width: bySizing({ pointer: 32, touch: 40 }),
      marginLeft: bySizing({ pointer: 8, touch: 4 }),
      height: SIDEBAR_SECTION_HEADER_HEIGHT,
      justifyContent: "center",
      alignItems: "center",
      borderRadius: theme.borderRadius.lg,
    },
    foldIcon: {
      width: SIDEBAR_TEXT_LINE,
      height: SIDEBAR_TEXT_LINE,
      justifyContent: "center",
      alignItems: "center",
    },
    ruledHeader: {
      ...header,
      height: SIDEBAR_RULED_SECTION_HEADER_HEIGHT,
      borderTopWidth: SIDEBAR_SECTION_RULE,
      borderTopColor: theme.colors.border,
    },
    ruledHeaderQuiet: {
      ...header,
      height: SIDEBAR_RULED_SECTION_HEADER_HEIGHT,
      borderTopWidth: SIDEBAR_SECTION_RULE,
      borderTopColor: "transparent",
    },
    foldedTail: {
      marginBottom: SIDEBAR_FOLDED_SECTION_TAIL,
    },
    rule: {
      borderTopWidth: SIDEBAR_SECTION_RULE,
      borderTopColor: theme.colors.border,
    },
    // The rows' leading slot, so an icon lands on their icon rail and the title on their title rail.
    iconSlot: {
      width: densityIconBox("md"),
      alignItems: "center",
      justifyContent: "center",
    },
    // Takes the free space, so the actions and a trailing chevron end the bar.
    content: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[2],
    },
    title: {
      ...title,
      flexShrink: 1,
      color: theme.colors.foregroundMuted,
    },
    titleLit: {
      ...title,
      flexShrink: 1,
      color: theme.colors.foreground,
    },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[0.5],
    },
    // Against the chevron as a project header's kebab is against its chevron, so an action in a
    // trailing control's box lands on that kebab's column.
    actionsBesideChevron: {
      marginRight: SIDEBAR_TRAILING_CONTROL_GAP - theme.spacing[2],
    },
  };
});

/**
 * A section's rule on a line of its own, for a line that stands in for the next bar's rule. It
 * follows the bars' rules, so touch-sized it draws nothing. Render it where the bars render, at
 * the list's full width.
 */
export function SidebarSectionRule({ testID }: { testID?: string }) {
  return <View style={styles.rule} testID={testID} />;
}

/**
 * What sits under a section header. It starts and ends by its first and last items' kinds, so
 * the visible space from the bar to the first item, and from the last item to the next rule, is
 * the same whatever those items are. A collapsed bar with nothing under it renders no body.
 *
 * `opens="up"` puts the body above its bar: the rule is above the first item and the bar below the
 * last, so the two spaces trade ends and the section keeps its height.
 */
export function SidebarSectionBody({
  first,
  last,
  opens = "down",
  children,
}: {
  first: SidebarItemKind;
  /** Omit when the items end themselves, as the Workspaces groups do. */
  last?: SidebarItemKind;
  opens?: "down" | "up";
  children: ReactNode;
}) {
  const style =
    opens === "up"
      ? [bodyStyles[`tail-${first}-above`], last && bodyStyles[`lead-${last}-above`]]
      : [bodyStyles[`lead-${first}`], last && bodyStyles[`tail-${last}`]];
  return <View style={style}>{children}</View>;
}

const bodyStyles = StyleSheet.create({
  "lead-row": { paddingTop: sectionBodyLead("row") },
  "lead-headerRow": { paddingTop: sectionBodyLead("headerRow") },
  "lead-groupHeader": { paddingTop: sectionBodyLead("groupHeader") },
  "lead-link": { paddingTop: sectionBodyLead("link") },
  "tail-row": { paddingBottom: sectionBodyTail("row") },
  "tail-headerRow": { paddingBottom: sectionBodyTail("headerRow") },
  "tail-groupHeader": { paddingBottom: sectionBodyTail("groupHeader") },
  "tail-link": { paddingBottom: sectionBodyTail("link") },
  "tail-row-above": { paddingTop: sectionBodyTail("row") },
  "tail-headerRow-above": { paddingTop: sectionBodyTail("headerRow") },
  "tail-groupHeader-above": { paddingTop: sectionBodyTail("groupHeader") },
  "tail-link-above": { paddingTop: sectionBodyTail("link") },
  "lead-row-above": { paddingBottom: sectionBodyLead("row") },
  "lead-headerRow-above": { paddingBottom: sectionBodyLead("headerRow") },
  "lead-groupHeader-above": { paddingBottom: sectionBodyLead("groupHeader") },
  "lead-link-above": { paddingBottom: sectionBodyLead("link") },
});

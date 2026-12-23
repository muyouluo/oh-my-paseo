import GitBranch from "lucide-react-native/icons/git-branch";
import Folder from "lucide-react-native/icons/folder";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { DensityIcon } from "@/components/ui/density-icon";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { HostBadge } from "@/hosts/host-badge";
import { useHostBadges } from "@/hosts/use-host-badges";

/**
 * Which project the workspace belongs to, and which machine it runs on. A workspace with no project
 * shows only the machine.
 *
 * Compact gets both, on their own line under the workspace name: this header is the only thing on
 * screen that says where the workspace lives, because the sidebar that normally carries the host
 * badge is closed. It still follows the host's own badge setting, so a purely local setup stays
 * quiet. A project name that only repeats the workspace name is dropped on wide, where the two sit
 * side by side, and kept on compact, where the line exists for the host anyway.
 */
export function WorkspaceHeaderProjectRow({
  subtitle,
  isSubtitleDistinct,
  serverId,
  variant,
  showSeparator = false,
}: {
  variant: "breadcrumb" | "subtitle";
  showSeparator?: boolean;
  subtitle: string | null;
  isSubtitleDistinct: boolean;
  serverId: string;
}) {
  // A compact header is also used in a narrow pane on a wide device.
  const isCompact = variant === "subtitle";
  const hostBadge = useHostBadges({ enabled: isCompact }).get(serverId) ?? null;
  const showProject = subtitle !== null && (isSubtitleDistinct || isCompact);
  if (!showProject && !hostBadge) {
    return null;
  }
  return (
    <View style={[styles.row, !isCompact && styles.breadcrumb]}>
      {!isCompact && showProject ? (
        <DensityIcon icon={Folder} color="foregroundExtraMuted" size="sm" />
      ) : null}
      {showProject ? (
        <Text
          testID="workspace-header-subtitle"
          style={[styles.project, isCompact ? styles.projectCompact : styles.projectWide]}
          numberOfLines={1}
        >
          {subtitle}
        </Text>
      ) : null}
      {!isCompact && showProject && showSeparator ? (
        <DensityIcon icon={ChevronRight} color="foregroundExtraMuted" size="sm" />
      ) : null}
      {showProject && hostBadge ? <Text style={styles.separator}>·</Text> : null}
      {hostBadge ? <HostBadge badge={hostBadge} /> : null}
    </View>
  );
}

export function WorkspaceHeaderBranch({ name }: { name: string }) {
  return (
    <View style={styles.branch} testID="workspace-header-branch">
      <DensityIcon icon={GitBranch} color="foregroundMuted" size="xs" />
      <Text numberOfLines={1} style={styles.branchText}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  breadcrumb: { maxWidth: 220 },
  branch: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
    flexShrink: 2,
    maxWidth: 180,
    paddingHorizontal: theme.spacing[0.5],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.md,
  },
  branchText: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
  // The compact header stretches this row to its available title width. Within that width,
  // the project truncates and HostBadge yields its label while retaining its fixed icon.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    minWidth: 0,
    flexShrink: 1,
  },
  project: {
    color: theme.colors.foregroundMuted,
    flexShrink: 1,
    minWidth: 0,
  },
  projectCompact: {
    fontSize: theme.fontSize.sm,
  },
  projectWide: {
    fontSize: theme.fontSize.base,
  },
  separator: {
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 0,
  },
}));

import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import X from "lucide-react-native/icons/x";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Pressable, Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";

export type SidebarCalloutActionVariant = "primary" | "secondary";

export interface SidebarCalloutAction {
  label: string;
  onPress: () => void;
  variant?: SidebarCalloutActionVariant;
  disabled?: boolean;
  testID?: string;
}

export type SidebarCalloutVariant = "default" | "success" | "error";

export interface SidebarCalloutProps {
  collapsible?: boolean;
  title?: string;
  description?: ReactNode;
  icon?: ReactNode;
  variant?: SidebarCalloutVariant;
  actions?: readonly SidebarCalloutAction[];
  onDismiss?: () => void;
  testID?: string;
}

export function SidebarCalloutDescriptionText({ children }: { children: ReactNode }) {
  return <Text style={styles.description}>{children}</Text>;
}

function CalloutHeader({
  title,
  icon,
  onDismiss,
  testID,
  collapsed,
  toggle,
  color,
}: Pick<SidebarCalloutProps, "title" | "icon" | "onDismiss" | "testID"> & {
  collapsed: boolean;
  toggle?: () => void;
  color: string;
}) {
  const { t } = useTranslation();
  const state = useMemo(() => ({ expanded: !collapsed }), [collapsed]);
  const Chevron = collapsed ? ChevronRight : ChevronDown;
  const heading = title != null || icon != null;
  if (!heading && !onDismiss) return null;
  return (
    <View style={styles.topRow}>
      {toggle ? (
        <Pressable
          style={styles.disclosure}
          accessibilityRole="button"
          accessibilityState={state}
          aria-expanded={state.expanded}
          accessibilityLabel={title}
          testID={testID ? `${testID}-toggle` : undefined}
          onPress={toggle}
        >
          <Chevron size={14} color={color} />
          <Text style={styles.tipTitle} numberOfLines={1}>
            {title}
          </Text>
        </Pressable>
      ) : null}
      {heading && !toggle ? (
        <View style={styles.header}>
          {icon ? <View style={styles.iconSlot}>{icon}</View> : null}
          {title ? (
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
          ) : null}
        </View>
      ) : null}
      {onDismiss ? (
        <Pressable
          onPress={onDismiss}
          hitSlop={6}
          style={styles.dismissButton}
          testID={testID ? `${testID}-dismiss` : undefined}
          accessibilityLabel={t("sidebarCallout.dismiss")}
          accessibilityRole="button"
        >
          {({ hovered, pressed }) => (
            <X size={14} color={color} opacity={hovered || pressed ? 1 : 0.74} />
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

export function SidebarCallout({
  collapsible,
  title,
  description,
  icon,
  variant = "default",
  actions,
  onDismiss,
  testID,
}: SidebarCalloutProps) {
  const { theme } = useUnistyles();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((previous) => !previous), []);
  const canFold = collapsible && title && variant === "default";
  const collapsed = Boolean(canFold && !expanded);
  const visibleActions = collapsed ? [] : (actions ?? []).slice(0, 2);
  const hasDescription = !collapsed && description != null && description !== "";
  const containerStyle = useMemo(
    () => [
      styles.container,
      variant === "error" ? styles.containerError : null,
      collapsed && styles.compact,
    ],
    [variant, collapsed],
  );
  return (
    <View style={containerStyle} testID={testID} accessibilityRole={canFold ? undefined : "alert"}>
      <View style={styles.body}>
        <CalloutHeader
          title={title}
          icon={icon}
          onDismiss={onDismiss}
          testID={testID}
          color={theme.colors.foregroundMuted}
          collapsed={collapsed}
          toggle={canFold ? toggle : undefined}
        />
        {hasDescription && typeof description === "string" ? (
          <SidebarCalloutDescriptionText>{description}</SidebarCalloutDescriptionText>
        ) : null}
        {hasDescription && typeof description !== "string" ? (
          <View style={styles.descriptionSlot}>{description}</View>
        ) : null}

        {visibleActions.length > 0 ? (
          <View style={styles.actionRow} testID={testID ? `${testID}-actions` : undefined}>
            {visibleActions.map((action, index) => (
              <SidebarCalloutActionButton
                key={action.label}
                action={action}
                testID={action.testID ?? (testID ? `${testID}-action-${index}` : undefined)}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function SidebarCalloutActionButton({
  action,
  testID,
}: {
  action: SidebarCalloutAction;
  testID?: string;
}) {
  const isPrimary = action.variant === "primary";
  const labelStyle = useMemo(
    () => [styles.actionLabel, isPrimary ? styles.actionLabelPrimary : styles.actionLabelSecondary],
    [isPrimary],
  );
  const pressableStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.actionButton,
      isPrimary ? styles.actionButtonPrimary : styles.actionButtonSecondary,
      pressed ? styles.actionButtonPressed : null,
      action.disabled ? styles.actionButtonDisabled : null,
    ],
    [action.disabled, isPrimary],
  );
  return (
    <Pressable
      onPress={action.onPress}
      disabled={action.disabled}
      testID={testID}
      accessibilityRole="button"
      style={pressableStyle}
    >
      <Text style={labelStyle} numberOfLines={1}>
        {action.label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    marginHorizontal: theme.spacing[2],
    marginBottom: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  compact: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    backgroundColor: "transparent",
    borderColor: "transparent",
    marginBottom: 0,
  },
  disclosure: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 22,
  },
  tipTitle: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  containerError: {
    borderColor: theme.colors.destructive,
  },
  dismissButton: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    gap: theme.spacing[2],
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  header: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  iconSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  descriptionSlot: {
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[2],
  },
  actionRow: {
    flexDirection: "row",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  actionButton: {
    flex: 1,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    alignItems: "center",
    justifyContent: "center",
  },
  actionButtonPrimary: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
    borderColor: theme.colors.surfaceSidebarSelected,
  },
  actionButtonSecondary: {
    backgroundColor: "transparent",
    borderColor: theme.colors.border,
  },
  actionButtonPressed: {
    opacity: 0.8,
  },
  actionButtonDisabled: {
    opacity: 0.5,
  },
  actionLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  actionLabelPrimary: {
    color: theme.colors.accentBright,
  },
  actionLabelSecondary: {
    color: theme.colors.foreground,
  },
}));

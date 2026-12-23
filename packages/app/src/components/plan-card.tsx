import { useDisclosureHold } from "@/agent-stream/disclosure";
import {
  MarkdownOccurrenceContext,
  useMarkdownOccurrenceContext,
} from "@/components/markdown/occurrence-context";
import { MarkdownRenderer } from "@/components/markdown/renderer";
import { DensityIcon } from "@/components/ui/density-icon";
import ClipboardList from "lucide-react-native/icons/clipboard-list";
import CircleCheck from "lucide-react-native/icons/circle-check";
import { isWeb } from "@/constants/platform";
import type { Theme } from "@/styles/theme";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";

export type PlanOutcome = "pending" | "approved" | "rejected" | "canceled";

interface PlanCardProps {
  title?: string;
  description?: string;
  text: string;
  outcome?: PlanOutcome;
  footer?: ReactNode;
  disableOuterSpacing?: boolean;
  testID?: string;
  occurrenceKey?: string;
  itemTimestampMs?: number;
}

const ThemedChevron = withUnistyles(ChevronRight);
const chevronColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function PlanCard(props: PlanCardProps) {
  // A resolution starts its own presentation state; subsequent taps stay local.
  return <PlanCardContent key={props.outcome ?? "proposed"} {...props} />;
}

function PlanCardContent({
  title,
  description,
  text,
  outcome,
  footer,
  disableOuterSpacing = false,
  testID,
  occurrenceKey,
  itemTimestampMs,
}: PlanCardProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(outcome !== "rejected" && outcome !== "canceled");
  const outerOccurrence = useMarkdownOccurrenceContext();
  const occurrenceValue = useMemo(
    () => ({
      occurrenceKey: occurrenceKey ?? outerOccurrence.occurrenceKey,
      itemTimestampMs: itemTimestampMs ?? outerOccurrence.itemTimestampMs,
    }),
    [
      itemTimestampMs,
      occurrenceKey,
      outerOccurrence.itemTimestampMs,
      outerOccurrence.occurrenceKey,
    ],
  );
  const labels = {
    pending: title ?? t("agentStream.permission.plan"),
    rejected: t("agentStream.permission.rejectedPlan"),
    approved: t("agentStream.permission.approvedPlan"),
    canceled: t("agentStream.permission.canceledPlan"),
  };
  const resolvedTitle = labels[outcome ?? "pending"];
  const approved = outcome === "approved";
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const webExpandedState = useMemo(
    () => (isWeb ? ({ "aria-expanded": expanded } as const) : null),
    [expanded],
  );
  const hold = useDisclosureHold();
  const toggleExpanded = useCallback(() => hold(() => setExpanded((value) => !value)), [hold]);
  const containerStyle = useMemo(
    () => [styles.container, disableOuterSpacing && styles.containerCompact],
    [disableOuterSpacing],
  );
  const chevronStyle = useMemo(
    () => [styles.chevron, expanded && styles.chevronExpanded],
    [expanded],
  );

  return (
    <View testID={testID} style={containerStyle}>
      <Pressable
        {...webExpandedState}
        accessibilityRole="button"
        accessibilityLabel={resolvedTitle}
        accessibilityState={accessibilityState}
        onPress={toggleExpanded}
        style={styles.header}
      >
        <DensityIcon
          icon={approved ? CircleCheck : ClipboardList}
          color={approved ? "statusDotSuccess" : "foregroundMuted"}
          size="md"
        />
        <Text style={styles.title}>{resolvedTitle}</Text>
        <View style={chevronStyle}>
          <ThemedChevron size={16} uniProps={chevronColor} />
        </View>
      </Pressable>
      {expanded ? (
        <View style={styles.body}>
          {description ? <Text style={styles.description}>{description}</Text> : null}
          <MarkdownOccurrenceContext.Provider value={occurrenceValue}>
            <MarkdownRenderer text={text} />
          </MarkdownOccurrenceContext.Provider>
        </View>
      ) : null}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    marginVertical: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    backgroundColor: theme.colors.surface1,
    borderColor: theme.colors.border,
    gap: theme.spacing[2],
  },
  containerCompact: {
    marginVertical: 0,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 36,
  },
  chevron: {},
  chevronExpanded: { transform: [{ rotate: "90deg" }] },
  body: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    flex: 1,
    fontWeight: theme.fontWeight.semibold,
    fontSize: theme.fontSize.base,
    lineHeight: 22,
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[2],
    gap: theme.spacing[2],
  },
}));

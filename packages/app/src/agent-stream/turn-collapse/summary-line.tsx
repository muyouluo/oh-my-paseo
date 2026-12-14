import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import FileDiff from "lucide-react-native/icons/file-diff";
import Summary from "lucide-react-native/icons/summary";
import { useDisclosureHold } from "@/agent-stream/disclosure";
import { ExpandableBadge } from "@/components/message";
import { ToolCallDetailsContent } from "@/components/tool-call-details";
import { Button } from "@/components/ui/button";
import { useOverviewSummaryLabel } from "@/tool-calls/detail-level/overview/label";
import type { TurnFileChange, TurnSummaryItem } from "@/types/stream";

// Keep edits in execution order. Consecutive edits to one file are separate
// patches, not a net diff. Only parse and highlight the open patch.
function TurnChanges({ changes }: { changes: readonly TurnFileChange[] }) {
  const hold = useDisclosureHold();
  const [activeId, setActiveId] = useState<string | null>(changes[0]?.id ?? null);
  const toggleChange = useCallback(
    (id: string) => hold(() => setActiveId((active) => (active === id ? null : id))),
    [hold],
  );
  const rows = useMemo(
    () =>
      changes.map(({ id, detail }, index) => {
        const path = detail.filePath.replaceAll("\\", "/");
        const slash = path.lastIndexOf("/");
        const name = path.slice(slash + 1);
        return {
          id,
          label: changes.length > 1 ? `${index + 1}. ${name}` : name,
          secondaryLabel: slash > 0 ? path.slice(0, slash) : undefined,
          onToggle: () => toggleChange(id),
          renderDetails: () => <ToolCallDetailsContent detail={detail} />,
        };
      }),
    [changes, toggleChange],
  );
  return rows.map(({ id, ...props }, index) => (
    <ExpandableBadge
      {...props}
      key={id}
      testID={`turn-change-${index}`}
      icon={FileDiff}
      isExpanded={activeId === id}
    />
  ));
}

export const TurnSummaryLine = memo(function TurnSummaryLine({
  item,
  onExpandedChange,
}: {
  item: TurnSummaryItem;
  onExpandedChange: (hostId: string, expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  const overview = useOverviewSummaryLabel(item.tools);
  let label = overview || t("turnSummary.details");
  if (item.failedCount) {
    label = t("turnSummary.failedSteps", { count: item.failedCount });
  } else if (item.operationCount && item.operationCount > 2) {
    label = t("turnSummary.operations", { count: item.operationCount });
  }
  const hold = useDisclosureHold();
  const [reviewingHost, setReviewingHost] = useState<string | null>(null);
  const reviewing = reviewingHost === item.hostId && !item.expanded;
  const toggle = useCallback(
    () =>
      hold(() => {
        setReviewingHost(null);
        onExpandedChange(item.hostId, !item.expanded);
      }),
    [hold, onExpandedChange, item.expanded, item.hostId],
  );
  const review = useCallback(
    () => hold(() => setReviewingHost(reviewing ? null : item.hostId)),
    [hold, item.hostId, reviewing],
  );
  const reviewButton = useMemo(() => {
    if (!item.changes?.length || item.expanded) return null;
    return (
      <Button
        testID="turn-review-changes"
        size="sm"
        variant="ghost"
        leftIcon={FileDiff}
        accessibilityLabel={t("workbench.changes")}
        aria-expanded={reviewing}
        onPress={review}
      >
        {reviewing ? t("turnSummary.showLess") : t("workbench.changes")}
      </Button>
    );
  }, [item.changes, item.expanded, review, reviewing, t]);

  return (
    <>
      <ExpandableBadge
        testID="turn-summary"
        label={label}
        icon={Summary}
        isError={Boolean(item.failedCount)}
        isExpanded={item.expanded}
        onToggle={toggle}
        borderlessWhenExpanded
        trailing={reviewButton}
      />
      {reviewing && item.changes ? <TurnChanges key={item.hostId} changes={item.changes} /> : null}
    </>
  );
});

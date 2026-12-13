import ArrowUpLeft from "lucide-react-native/icons/arrow-up-left";
import BookOpen from "lucide-react-native/icons/book-open";
import FileDiff from "lucide-react-native/icons/file-diff";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import { DensityIcon } from "@/components/ui/density-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useDraftStore } from "@/stores/draft-store";
import type { AgentInputDraft } from "./input-draft";

const starters = [
  { icon: BookOpen, title: "workbench.explore", prompt: "workbench.explorePrompt" },
  { icon: FileDiff, title: "workbench.changes", prompt: "workbench.changesPrompt" },
  { icon: FlaskConical, title: "workbench.tests", prompt: "workbench.testsPrompt" },
] as const;

type InsertPrompt = (text: string) => void;

function Starter({
  item,
  insert,
  first,
}: {
  item: (typeof starters)[number];
  insert: InsertPrompt;
  first: boolean;
}) {
  const { t } = useTranslation();
  const { icon, title, prompt } = item;
  const [hovered, setHovered] = useState(false);
  const showHover = useCallback(() => setHovered(true), []);
  const clearHover = useCallback(() => setHovered(false), []);
  const paste = useCallback(() => insert(t(prompt)), [insert, t, prompt]);
  return (
    <View
      onPointerEnter={showHover}
      onPointerLeave={clearHover}
      style={[styles.frame, hovered && styles.hover]}
    >
      <PressHighlight
        testID={`workbench-prompt-${title.split(".")[1]}`}
        accessibilityRole="button"
        accessibilityLabel={t(title)}
        accessibilityHint={t(prompt)}
        onPress={paste}
        style={styles.row}
        highlightStyle={styles.hover}
      >
        <DensityIcon icon={icon} size="md" color="accentBright" />
        <View style={[styles.line, !first && styles.separator]}>
          <Text numberOfLines={1} style={styles.label}>
            {t(title)}
          </Text>
          <DensityIcon
            icon={ArrowUpLeft}
            size="sm"
            color={hovered ? "foreground" : "foregroundExtraMuted"}
          />
        </View>
      </PressHighlight>
    </View>
  );
}

function StarterList({ insert }: { insert: InsertPrompt }) {
  return (
    <View style={styles.list}>
      {starters.map((item, index) => (
        <Starter key={item.prompt} item={item} first={index === 0} insert={insert} />
      ))}
    </View>
  );
}

/** The new-workspace form owns its input directly. */
export function StarterPrompts({ draft }: { draft: AgentInputDraft }) {
  const isEmpty = useSyncExternalStore(
    draft.textSource.subscribe,
    () => !draft.textSource.getSnapshot(),
    () => true,
  );
  const insert = useCallback(
    (text: string) => {
      if (draft.isHydrated && !draft.attachments.length && !draft.textSource.getSnapshot()) {
        draft.replaceText(text);
      }
    },
    [draft],
  );
  if (!isEmpty || !draft.isHydrated || draft.attachments.length > 0) return null;
  return (
    <View style={styles.launcher}>
      <StarterList insert={insert} />
    </View>
  );
}

function canSuggest(state: ReturnType<typeof useDraftStore.getState>, key: string) {
  if (state.drafts[key]?.lifecycle !== "active") return true;
  const input = state.getDraftInput(key);
  return Boolean(input && !input.text && !input.attachments?.length);
}

/** The welcome view and dock are siblings. Use the input's replacement channel in that tab only. */
export function SessionPrompts({ draftKey }: { draftKey: string }) {
  const empty = useDraftStore((state) => canSuggest(state, draftKey));
  const insert = useCallback(
    (text: string) => {
      // Re-check after publishing a keystroke still queued for the next paint.
      useDraftStore.getState().flushDraftText(draftKey);
      const store = useDraftStore.getState();
      if (canSuggest(store, draftKey)) store.replaceDraftText({ draftKey, text });
    },
    [draftKey],
  );
  return empty ? <StarterList insert={insert} /> : null;
}

const styles = StyleSheet.create((theme) => ({
  launcher: { paddingHorizontal: theme.spacing[4], alignItems: "center" },
  list: {
    width: "100%",
    maxWidth: 400,
    marginTop: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    overflow: "hidden",
  },
  frame: { width: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingLeft: theme.spacing[4],
  },
  line: {
    minHeight: 48,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingRight: theme.spacing[4],
  },
  separator: { borderTopWidth: theme.borderWidth[1], borderColor: theme.colors.border },
  hover: { backgroundColor: theme.colors.surfaceHover },
  label: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));

import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu";
import { DensityIcon } from "@/components/ui/density-icon";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Shuffle from "lucide-react-native/icons/shuffle";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { themes, optionsFor, type IconTheme, workspaceSymbols } from "./catalog";
import { SymbolArt, WorkspaceArt } from "./art";

function ThemeItem({
  value,
  selected,
  onPick,
}: {
  value: IconTheme;
  selected: boolean;
  onPick: (key: IconTheme) => void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onPick(value), [onPick, value]);
  const leading = useMemo(() => <SymbolArt name={optionsFor(value)[0]!} />, [value]);
  return (
    <DropdownMenuItem
      testID={"icon-theme-" + value}
      onSelect={select}
      selected={selected}
      leading={leading}
    >
      {t(`workbenchIcons.${value}`)}
    </DropdownMenuItem>
  );
}
export function ThemeChooser({
  value,
  onChange,
}: {
  value: IconTheme;
  onChange: (key: IconTheme) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Text style={styles.hint}>{t("workbenchIcons.theme")}</Text>
      <DropdownMenu compactMode="sheet">
        <DropdownMenuTrigger
          accessibilityRole="button"
          testID="icon-theme-picker"
          style={styles.trigger}
        >
          <SymbolArt name={optionsFor(value)[0]!} />
          <Text numberOfLines={1} style={styles.title}>
            {t(`workbenchIcons.${value}`)}
          </Text>
          <DensityIcon icon={ChevronDown} size="xs" color="foregroundMuted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent width={214} align="end" sheetTitle={t("workbenchIcons.theme")}>
          {themes.map((key) => (
            <ThemeItem key={key} value={key} selected={key === value} onPick={onChange} />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
function Cell({
  name,
  workspace,
  selected,
  pick,
}: {
  name: string;
  workspace: boolean;
  selected: boolean;
  pick: (s: string) => void;
}) {
  const select = useCallback(() => pick(name), [name, pick]);
  return (
    <PressHighlight
      onPress={select}
      accessibilityRole="button"
      accessibilityLabel={name}
      testID={"icon-choice-" + name}
      style={[styles.cell, selected && styles.selected]}
      highlightStyle={styles.hover}
    >
      {workspace ? <WorkspaceArt name={name} /> : <SymbolArt name={name} size={23} />}
    </PressHighlight>
  );
}
const sample = themes.slice(1).flatMap((theme) => optionsFor(theme).slice(0, 3));
export function Grid({
  theme,
  workspace = false,
  selected,
  pick,
}: {
  theme: IconTheme;
  workspace?: boolean;
  selected?: string;
  pick: (name: string) => void;
}) {
  let keys = theme === "mixed" ? sample : optionsFor(theme);
  if (workspace) keys = workspaceSymbols;
  return (
    <View style={styles.grid}>
      {keys.map((name) => (
        <Cell
          key={name}
          name={name}
          workspace={workspace}
          selected={name === selected}
          pick={pick}
        />
      ))}
    </View>
  );
}
export function SymbolPicker({
  theme,
  workspace,
  selected,
  pick,
  shuffle,
}: {
  theme: IconTheme;
  workspace: boolean;
  selected: string;
  pick: (name: string) => void;
  shuffle: (theme: IconTheme) => void;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState(theme);
  const random = useCallback(() => shuffle(tab), [shuffle, tab]);
  return (
    <View style={styles.stack}>
      {!workspace ? <ThemeChooser value={tab} onChange={setTab} /> : null}
      <Grid theme={tab} workspace={workspace} selected={selected} pick={pick} />
      <Button variant="outline" onPress={random} testID="shuffle-icon">
        <DensityIcon icon={Shuffle} size="sm" color="foregroundMuted" />
        {t("workbenchIcons.shuffle")}
      </Button>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    justifyContent: "flex-start",
  },
  cell: {
    width: 42,
    height: 42,
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  selected: {
    backgroundColor: "rgba(44,142,255,0.13)",
    borderColor: theme.colors.accentBright,
    borderWidth: 1,
  },
  hover: { backgroundColor: theme.colors.surfaceSidebarHover },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    minHeight: 36,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  hint: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  title: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
}));

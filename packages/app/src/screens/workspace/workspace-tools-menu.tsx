import { useMemo } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import Wrench from "lucide-react-native/icons/wrench";
import Scan from "lucide-react-native/icons/scan";
import Play from "lucide-react-native/icons/play";
import Settings from "lucide-react-native/icons/settings";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { DensityIcon } from "@/components/ui/density-icon";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { Shortcut } from "@/components/ui/shortcut";
import { useShortcutKeys } from "@/keyboard";
import {
  useWorkspaceEditor,
  type WorkspaceOpenInEditorButtonProps,
} from "@/workspace/open-in-editor/button";
import type { UseWorkspaceScriptsMenuPagesInput } from "./scripts";
import { useWorkspaceScriptRows } from "./scripts/workspace-scripts-button";
import { scriptToneColorMapping, summarizeScripts } from "./scripts/script-status";

const ToolsIcon = withUnistyles(Wrench);
const ScriptIcon = withUnistyles(Play);
const focusIcon = <DensityIcon icon={Scan} size="md" color="foregroundMuted" />;
const settingsIcon = <DensityIcon icon={Settings} size="md" color="foregroundMuted" />;

interface WorkspaceToolsMenuProps extends WorkspaceOpenInEditorButtonProps {
  scripts: UseWorkspaceScriptsMenuPagesInput;
  onFocus: () => void;
}

export function WorkspaceToolsMenu({ scripts, onFocus, ...workspace }: WorkspaceToolsMenuProps) {
  const { t } = useTranslation();
  const editor = useWorkspaceEditor(workspace);
  const keys = useShortcutKeys("paseo/workspace.focus.toggle");
  const shortcut = useMemo(() => (keys ? <Shortcut chord={keys} /> : null), [keys]);
  const { rows, tunnelPages, handleOpenChange } = useWorkspaceScriptRows(scripts);
  const hasScripts = scripts.scripts.length > 0;
  const summary = useMemo(() => summarizeScripts(scripts.scripts), [scripts.scripts]);
  const color = scriptToneColorMapping(summary.tone);
  const playIcon = useMemo(() => <ScriptIcon size={16} uniProps={color} />, [color]);
  const pages: MenuPageDefinition[] = [];
  if (hasScripts) {
    pages.push(
      {
        id: "scripts",
        title: t("workspace.scripts.title"),
        content: <View testID="workspace-scripts-menu">{rows}</View>,
      },
      ...tunnelPages,
    );
  }
  if (editor.choices) {
    pages.push({
      id: "editors",
      title: t("workspace.git.openInEditor.chooseEditor"),
      content: editor.choices,
    });
  }
  if (!hasScripts && !editor.primaryOption) {
    return (
      <ToolbarButton
        label={t("workbench.focusMode")}
        size="large"
        shortcut={keys}
        testID="workspace-enter-focus-mode"
        onPress={onFocus}
      >
        {focusIcon}
      </ToolbarButton>
    );
  }

  return (
    <DropdownMenu onOpenChange={hasScripts ? handleOpenChange : undefined}>
      <ToolbarButton
        kind="menu"
        size="large"
        testID="workspace-tools-button"
        label={t("workbench.workspaceTools")}
      >
        <ToolsIcon size={16} uniProps={color} />
      </ToolbarButton>
      <DropdownMenuContent
        align="end"
        minWidth={220}
        maxWidth={320}
        pages={pages}
        testID="workspace-tools-menu"
      >
        {hasScripts ? (
          <DropdownMenuSubTrigger
            id="scripts"
            leading={playIcon}
            testID="workspace-scripts-button"
            value={
              summary.running.length
                ? t("workspace.scripts.states.runningCount", { count: summary.running.length })
                : undefined
            }
          >
            {t("workspace.scripts.title")}
          </DropdownMenuSubTrigger>
        ) : null}
        {editor.primaryOption ? (
          <DropdownMenuItem
            testID="workspace-open-in-editor-primary"
            leading={editor.primaryOption.icon}
            disabled={editor.pending}
            onSelect={editor.handlePrimaryPress}
          >
            {editor.label}
          </DropdownMenuItem>
        ) : null}
        {editor.choices ? (
          <DropdownMenuSubTrigger
            id="editors"
            leading={settingsIcon}
            testID="workspace-open-in-editor-trigger"
          >
            {t("workspace.git.openInEditor.chooseEditor")}
          </DropdownMenuSubTrigger>
        ) : null}
        <DropdownMenuItem
          leading={focusIcon}
          trailing={shortcut}
          testID="workspace-enter-focus-mode"
          onSelect={onFocus}
        >
          {t("workbench.focusMode")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

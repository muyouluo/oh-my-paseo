import { Buffer } from "buffer";
import { useState, useMemo, useCallback, useRef } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useFilePicker } from "@/hooks/use-file-picker";
import { useToast } from "@/contexts/toast-api-context";
import { useSessionStore } from "@/stores/session-store";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { AdaptiveRenameModal } from "@/components/rename-modal";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Grid, SymbolPicker, ThemeChooser } from "./picker";
import { type Logo, LogoArt } from "./art";
import { dismissIconDialog as close, useIconDialog } from "./dialogs";
import { useIdentity, type Identity } from "./identity";
import {
  chooseSymbol,
  storedSymbol,
  isTheme,
  iconKey,
  optionsFor,
  type IconTheme,
} from "./catalog";

function EntityEditor(props: Identity) {
  const { agentId, workspaceId, serverId } = props;
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const toast = useToast();
  const { theme, name } = useIdentity(props);
  const head = useMemo(() => ({ title: t("workbenchIcons.change") }), [t]);
  const saving = useRef(false);
  const pick = useCallback(
    async (value: string) => {
      if (!client || saving.current) return;
      saving.current = true;
      try {
        const patch = { [iconKey]: value };
        if (agentId) await client.setAgentMetadata(agentId, patch);
        else await client.setWorkspaceMetadata(workspaceId, patch);
        close();
      } catch {
        toast.error(t("workbenchIcons.failed"));
      } finally {
        saving.current = false;
      }
    },
    [client, agentId, workspaceId, t, toast],
  );
  const shuffle = useCallback(
    (choice: IconTheme) => {
      const used = new Set<string>();
      const session = useSessionStore.getState().sessions[serverId];
      if (agentId && session) {
        for (const agent of session.agents.values()) {
          if (agent.workspaceId !== workspaceId || agent.archivedAt) continue;
          const icon = storedSymbol(agent.metadata);
          if (icon) used.add(icon);
        }
      } else if (session) {
        const projectId = session.workspaces.get(workspaceId)?.projectId;
        for (const workspace of session.workspaces.values()) {
          if (workspace.projectId !== projectId) continue;
          const icon = storedSymbol(workspace.metadata, true);
          if (icon) used.add(icon);
        }
      }
      void pick(chooseSymbol(optionsFor(choice), used, String(Math.random()), name));
    },
    [pick, agentId, workspaceId, serverId, name],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={head}
      desktopMaxWidth={408}
      testID="entity-icon-editor"
    >
      <SymbolPicker theme={theme} selected={name} pick={pick} shuffle={shuffle} />
    </AdaptiveModalSheet>
  );
}
const colors = ["#245cbd", "#7941bb", "#b13164", "#b94b0b", "#087966", "#314160"];
function Swatch({ color, select }: { color: string; select: (value: string) => void }) {
  const pick = useCallback(() => select(color), [color, select]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={color}
      onPress={pick}
      style={styles.color(color)}
    />
  );
}
function LogoText({ value, onChange }: { value: Logo; onChange: (logo: Logo) => void }) {
  const { t } = useTranslation();
  const change = useCallback(
    (text: string) => onChange({ ...value, value: text }),
    [value, onChange],
  );
  const color = useCallback((hex: string) => onChange({ ...value, color: hex }), [value, onChange]);
  return (
    <View style={styles.stack}>
      <FormTextInput
        testID="project-logo-text"
        accessibilityLabel={t("workbenchIcons.text")}
        initialValue={value.value}
        maxLength={value.kind === "emoji" ? 24 : 2}
        onChangeText={change}
        autoCorrect={false}
      />
      {value.kind === "text" ? (
        <View style={styles.row}>
          {colors.map((hex) => (
            <Swatch key={hex} color={hex} select={color} />
          ))}
          <View style={styles.input}>
            <FormTextInput
              testID="project-logo-hex"
              initialValue={value.color}
              resetKey={colors.includes(value.color) ? value.color : "custom"}
              onChangeText={color}
              accessibilityLabel={t("workbenchIcons.color")}
              maxLength={7}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
function ProjectEditor({ serverId, projectId }: { serverId: string; projectId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const client = useHostRuntimeClient(serverId);
  const { pickFiles } = useFilePicker();
  const current = useSessionStore(
    (state) => state.sessions[serverId]?.projects.get(projectId)?.projectAppearance,
  );
  const [theme, setTheme] = useState<IconTheme>(isTheme(current?.theme) ? current.theme : "mixed");
  const [logo, setLogo] = useState<Logo | null>(current?.logo ?? null);
  const [busy, setBusy] = useState(false);
  const head = useMemo(() => ({ title: t("workbenchIcons.logo") }), [t]);
  const makeText = useCallback(() => setLogo({ kind: "text", value: "", color: colors[0]! }), []);
  const makeEmoji = useCallback(() => setLogo({ kind: "emoji", value: "", color: colors[0]! }), []);
  const pick = useCallback(
    (value: string) => setLogo({ kind: "symbol", value, color: colors[0]! }),
    [],
  );
  const symbols = useCallback(() => setLogo(null), []);
  const valid = !logo || (!!logo.value.trim() && /^#[a-f0-9]{6}$/i.test(logo.color));
  const save = useCallback(
    async (mode: "save" | "upload" | "automatic") => {
      if (busy || !client) return;
      setBusy(true);
      try {
        if (mode === "upload") {
          const file = (await pickFiles())?.[0];
          if (!file) return;
          await client.setProjectIcon(projectId, {
            type: "upload",
            data: Buffer.from(await file.readBytes()).toString("base64"),
          });
        }
        if (mode === "automatic") await client.setProjectIcon(projectId, { type: "automatic" });
        await client.setProjectIcon(projectId, {
          type: "appearance",
          patch: { theme, logo: mode === "save" ? logo : null },
        });
        close();
      } catch {
        toast.error(t("workbenchIcons.failed"));
      } finally {
        setBusy(false);
      }
    },
    [client, projectId, pickFiles, logo, theme, busy, t, toast],
  );
  const submit = useCallback(() => void save("save"), [save]);
  const upload = useCallback(() => void save("upload"), [save]);
  const reset = useCallback(() => void save("automatic"), [save]);
  const text = logo && logo.kind !== "symbol";
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={head}
      desktopMaxWidth={414}
      testID="project-appearance"
    >
      <View style={styles.stack}>
        <ThemeChooser value={theme} onChange={setTheme} />
        <View style={styles.row}>
          {logo && valid ? <LogoArt logo={logo} size={32} /> : null}
          <Button size="sm" variant="ghost" onPress={symbols}>
            {t("workbenchIcons.symbol")}
          </Button>
          <Button size="sm" variant="ghost" onPress={makeEmoji} testID="project-logo-emoji-mode">
            {t("workbenchIcons.emoji")}
          </Button>
          <Button size="sm" variant="ghost" onPress={makeText} testID="project-logo-text-mode">
            {t("workbenchIcons.text")}
          </Button>
        </View>
        {text ? (
          <LogoText key={logo.kind} value={logo} onChange={setLogo} />
        ) : (
          <Grid theme={theme} selected={logo?.value} pick={pick} />
        )}
        <View style={styles.row}>
          <Button variant="outline" disabled={busy} onPress={upload}>
            {t("settings.project.edit.chooseImage")}
          </Button>
          <Button variant="ghost" disabled={busy} onPress={reset}>
            {t("settings.project.edit.useAutomatic")}
          </Button>
        </View>
        <Button
          disabled={!valid || busy}
          loading={busy}
          onPress={submit}
          testID="project-appearance-save"
        >
          {t("settings.project.edit.save")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}
export function IconDialogHost() {
  const dialog = useIconDialog((state) => state.dialog);
  const { t } = useTranslation();
  const client = useHostRuntimeClient(dialog?.serverId ?? "");
  const rename = useCallback(
    async (name: string) => {
      if (!client || dialog?.kind !== "rename") throw Error(t("workbenchIcons.failed"));
      await client.updateAgent(dialog.agentId, { name: name.trim() });
    },
    [client, dialog, t],
  );
  if (!dialog) return null;
  if (dialog.kind === "rename")
    return (
      <AdaptiveRenameModal
        visible
        title={t("workbenchIcons.rename")}
        initialValue={dialog.title}
        submitLabel={t("workspace.tabs.menu.rename")}
        maxLength={200}
        onClose={close}
        onSubmit={rename}
        testID="sidebar-rename-modal"
      />
    );
  if (dialog.kind === "project") return <ProjectEditor {...dialog} />;
  return <EntityEditor {...dialog} />;
}
const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  row: { flexDirection: "row", gap: theme.spacing[2], alignItems: "center", flexWrap: "wrap" },
  color: (color: string) => ({ width: 24, height: 24, backgroundColor: color, borderRadius: 12 }),
  input: { flex: 1, minWidth: 95 },
}));

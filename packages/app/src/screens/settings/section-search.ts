// Keep translated aliases beside the stable route names so users can search in either language.
const keywords: Record<string, string[]> = {
  general: [
    "settings.general.language.label",
    "relayDesk.title",
    "settings.general.setup.description",
    "settings.general.pluginExecutionBypass.label",
    "settings.sections.permissions",
    "settings.sections.integrations",
  ],
  hosts: [
    "settings.addHost",
    "settings.clientHosts.routesTitle",
    "pairing.direct.title",
    "pairing.connectionMethods.remoteSsh.title",
    "settings.enableBuiltInDaemon",
  ],
  appearance: [
    "settings.appearance.theme.title",
    "settings.appearance.theme.options.light",
    "settings.appearance.theme.options.dark",
    "settings.appearance.fonts.title",
    "settings.appearance.fonts.interfaceSize",
    "settings.appearance.fonts.interfaceSizeAccessibility",
    "settings.appearance.fonts.contentSize",
    "settings.appearance.fonts.codeSize",
    "settings.appearance.layout.title",
    "settings.appearance.layout.contentWidth",
    "settings.appearance.syntax.highlightTheme",
  ],
  about: [
    "settings.about.appVersion",
    "settings.about.autoUpdate.label",
    "settings.diagnostics.title",
  ],
  notifications: [
    "settings.notifications.enabled.label",
    "settings.notifications.playSound",
    "settings.notifications.events.terminalNeedsInput.label",
    "settings.notifications.events.terminalFinished.label",
  ],
  voice: ["settings.voice.voiceMode.title", "settings.voice.openai.apiKey"],
  shortcuts: ["settings.shortcuts.help.showKeyboardShortcuts"],
  daemon: ["settings.host.daemon.restart.title"],
  chat: [
    "settings.sections.editor",
    "settings.sections.browser",
    "settings.general.sending",
    "settings.general.chatDisplay.label",
    "settings.general.autoExpandReasoning.label",
    "settings.general.terminalScrollback.label",
  ],
  devices: [
    "settings.host.pairDevices.rowTitle",
    "workbench.pairPhone",
    "pairing.scan.title",
    "pairing.link.title",
    "devices.relay.title",
    "devices.password.setTitle",
  ],
  providers: ["settings.metadataGeneration.model", "shell.commandCenter.modelPlaceholder"],
};

function normalize(value: string): string {
  return value.normalize("NFKC").toLowerCase().trim();
}

interface SectionName {
  id: string;
  labelKey: string;
}
type Translate = (key: string) => string;

export function findSettingsSection(
  query: string,
  item: SectionName,
  translate: Translate,
): { hint?: string } | null {
  const trimmed = normalize(query);
  if (!trimmed) return {};
  const terms = trimmed.split(/\s+/);
  const heading = normalize(item.id.replaceAll("-", " ") + " " + translate(item.labelKey));
  const remaining = terms.filter((part) => !heading.includes(part));
  if (!remaining.length) return {};
  const found = new Set<string>();
  // Keep only the most relevant visible label for each term. Never display raw or
  // untranslated resource keys as a reason to visit a settings page.
  const labels = (keywords[item.id] ?? [])
    .map((key) => ({ key, label: translate(key) }))
    .filter(({ key, label }) => label && label !== key && !label.includes("{{"));
  for (const part of remaining) {
    const match = labels.find(({ label }) => normalize(label).includes(part));
    if (!match) return null;
    found.add(match.label);
  }
  return { hint: [...found].join(" · ") };
}

export function filterSettingsSections<T extends SectionName>(
  query: string,
  items: readonly T[],
  translate: Translate,
) {
  return items.flatMap((item) => {
    const match = findSettingsSection(query, item, translate);
    return match ? [{ ...item, hint: match.hint }] : [];
  });
}

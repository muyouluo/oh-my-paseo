const path = require("node:path");
const root = path.resolve(__dirname, "../src");

// Metro caches by importer directory, module name and platform. Every consumer
// in a directory must see the same exports, independently of traversal order.
// The caller files below are the contracts verified when upgrading Paseo.
const slots = [
  ["app/_layout.tsx", "desktop/updates/update-callout-source.tsx", "updates.tsx"],
  ["components/left-sidebar.tsx", "components/sidebar/workspaces/index.ts", "sidebar.tsx"],
  ["screens/settings-screen.tsx", "components/settings/index.tsx", "settings.tsx"],
  [
    "screens/settings-screen.tsx",
    "components/settings/notifications-section.tsx",
    "notifications.tsx",
  ],
  ["panels/agent-panel.tsx", "agent-stream/view.tsx", "stream.tsx"],
  ["agent-stream/turn-footer.tsx", "components/message.tsx", "footer.tsx"],
  ["contexts/session-context.tsx", "push-notifications/index.native.ts", "push.ts"],
  ["runtime/host-runtime.ts", "push-notifications/index.native.ts", "push.ts"],
  ...["en", "ar", "es", "fr", "ja", "ko", "pt-BR", "ru", "zh-CN"].map((locale) => [
    "i18n/i18next.ts",
    "i18n/resources/" + locale + ".ts",
    "locales/" + locale + ".ts",
  ]),
];

function withWorkbench(config, env) {
  if (env.APP_VARIANT !== "oh-my-paseo" && env.EXPO_PUBLIC_OH_MY_PASEO_BUILD !== "1") {
    return config;
  }
  const overrides = new Map();
  for (const [caller, target, adapter] of slots) {
    const origin = path.dirname(path.join(root, caller));
    if (!overrides.has(origin)) overrides.set(origin, new Map());
    overrides.get(origin).set(path.join(root, target), path.join(root, "oh-my-paseo", adapter));
  }
  const resolve = config.resolver.resolveRequest;
  function resolveRequest(context, name, platform) {
    const resolved = resolve(context, name, platform);
    if (resolved.type !== "sourceFile") return resolved;
    const adapter = overrides.get(path.dirname(context.originModulePath))?.get(resolved.filePath);
    return adapter ? { ...resolved, filePath: adapter } : resolved;
  }
  return { ...config, resolver: { ...config.resolver, resolveRequest } };
}

module.exports = { withWorkbench, slots };

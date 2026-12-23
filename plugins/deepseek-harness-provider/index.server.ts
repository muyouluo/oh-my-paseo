import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";
import type { ProviderLaunch } from "@getpaseo/plugin/server/provider";
import { withImageProfile } from "./server/launch.js";

export default function contribute(
  // A stock host only exposes registerProvider. Use dsh's own ACP profile
  // unless the host explicitly supplies a directory for the bundled overlay.
  server: Pick<PluginServerContext, "registerProvider"> & { pluginDirectory?: string },
) {
  const provider = runAcpProvider({
    id: "deepseek-harness",
    label: "DeepSeek Harness",
    description: "DeepSeek Harness CLI on this host",
    command: ["dsh", "--profile", "acp"],
  });
  const resolveLaunch = (launch?: ProviderLaunch) =>
    launch && server.pluginDirectory ? withImageProfile(launch, server.pluginDirectory) : launch;
  server.registerProvider({
    ...provider,
    async getCatalogCacheKey(options) {
      return provider.getCatalogCacheKey?.({
        ...options,
        launch: await resolveLaunch(options.launch),
      });
    },
    async connect(request) {
      return provider.connect({ ...request, launch: await resolveLaunch(request.launch) });
    },
    installation: {
      installUrl: "https://github.com/deepseek-ai/deepseek-harness#installation",
      async inspect({ launch }) {
        return launch?.resolved ? { status: "installed" } : { status: "not_installed" };
      },
    },
  });
  return () => {};
}

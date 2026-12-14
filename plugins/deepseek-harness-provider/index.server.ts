import type { PluginServerContext } from "@getpaseo/plugin/server";
import { runAcpProvider } from "@getpaseo/plugin/server/acp";

export default function contribute(server: PluginServerContext) {
  server.registerProvider({
    ...runAcpProvider({
      id: "deepseek-harness",
      label: "DeepSeek Harness",
      description: "DeepSeek Harness CLI on this host",
      command: ["dsh", "--profile", "acp"],
    }),
    installation: {
      installUrl: "https://github.com/deepseek-ai/deepseek-harness#installation",
      async inspect({ launch }) {
        return launch?.resolved ? { status: "installed" } : { status: "not_installed" };
      },
    },
  });
  return () => {};
}

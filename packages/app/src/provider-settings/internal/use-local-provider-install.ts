import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import { useTranslation } from "react-i18next";
import type { ProviderInstallAction } from "@/components/provider-installation-section";
import { isOhMyPaseoBuild } from "@/constants/build-profile";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { getDesktopHost } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";

interface Installer {
  provider: string;
  command: string | null;
}

type Failure = "download" | "integrity" | "package" | "verification" | "unavailable" | "failed";
export function useLocalProviderInstall({
  serverId,
  provider,
  refresh,
  reinspect,
}: {
  serverId: string;
  provider: string;
  refresh: (ids: string[]) => Promise<void>;
  reinspect: () => Promise<boolean>;
}): ProviderInstallAction | undefined {
  const { t } = useTranslation();
  const local = useIsLocalDaemon(serverId);
  const enabled = local && isOhMyPaseoBuild && getDesktopHost()?.platform === "win32";
  const client = useQueryClient();
  const queryKey = ["local-provider-installers", serverId];
  const installers = useFetchQuery({
    queryKey,
    enabled,
    queryFn: () =>
      invokeDesktopCommand<Installer[]>("oh_my_paseo_provider_installers", { serverId }),
    retry: false,
    staleTimeMs: 60_000,
    dataShape: "list",
  });
  const installer = enabled && installers.data?.find((item) => item.provider === provider);
  const mutationKey = ["local-provider-install", serverId, provider];
  const { mutate } = useMutation({
    mutationKey,
    retry: false,
    mutationFn: async () => {
      if (!installer) throw new Error("unavailable");
      const result = await invokeDesktopCommand<{ error: Failure | null }>(
        "oh_my_paseo_install_provider",
        { serverId, provider },
      );
      if (result.error) throw new Error(result.error);
      const [inspection] = await Promise.allSettled([
        reinspect(),
        refresh([provider]),
        client.invalidateQueries({ queryKey }),
      ]);
      if (inspection.status === "rejected" || !inspection.value) throw new Error("detection");
    },
  });
  // Keep progress on reopening the sheet and separate it across providers and hosts.
  const latest = useMutationState({ filters: { mutationKey, exact: true } }).at(-1);
  if (!installer) return undefined;
  const busy = latest?.status === "pending";
  const errors: Record<string, string> = {
    download: t("settings.providers.installation.downloadFailed"),
    integrity: t("settings.providers.installation.integrityFailed"),
    package: t("settings.providers.installation.packageFailed"),
    verification: t("settings.providers.installation.verifyFailed"),
    detection: t("settings.providers.installation.detectionFailed"),
  };
  return {
    busy,
    command: installer.command,
    error:
      latest?.status === "error"
        ? (errors[latest.error?.message ?? ""] ??
          t("settings.providers.installation.installFailed"))
        : null,
    start: () => {
      if (!busy) mutate();
    },
  };
}

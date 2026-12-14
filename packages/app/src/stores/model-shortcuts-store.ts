import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo } from "react";
import type { ProviderSelectorProvider } from "@/provider-selection/provider-selection";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const stateSchema = z.object({
  shortcuts: z.record(
    z.string(),
    z.object({
      favorites: z.array(z.string()),
      recent: z.array(z.string()).max(3),
    }),
  ),
});
type ModelShortcuts = z.infer<typeof stateSchema>;
type ModelShortcutState = ModelShortcuts & {
  record: (
    serverId: string | null,
    provider: string,
    modelId: string,
    action: "favorite" | "select",
  ) => void;
};

export function modelScope(serverId: string | null, provider: string): string {
  return JSON.stringify([serverId, provider]);
}

// Snapshot on open so a star never moves a row out from under the pointer.
export function usePickerProviders(
  providers: readonly ProviderSelectorProvider[],
  serverId: string | null,
  open: boolean,
): readonly ProviderSelectorProvider[] {
  const snapshot = useMemo(() => (open ? useModelShortcuts.getState().shortcuts : null), [open]);
  return useMemo(
    () =>
      !snapshot
        ? providers
        : providers.map((provider) => {
            const shortcuts = snapshot[modelScope(serverId, provider.id)];
            return shortcuts ? { ...provider, shortcuts } : provider;
          }),
    [providers, serverId, snapshot],
  );
}

export const useModelShortcuts = create<ModelShortcutState>()(
  persist(
    (set) => ({
      shortcuts: {},
      record: (serverId, provider, modelId, action) => {
        if (!modelId) return;
        const key = modelScope(serverId, provider);
        set(({ shortcuts }) => {
          const { favorites = [], recent = [] } = shortcuts[key] ?? {};
          const next =
            action === "select"
              ? {
                  favorites,
                  recent: [modelId, ...recent.filter((id) => id !== modelId)].slice(0, 3),
                }
              : {
                  recent,
                  favorites: favorites.includes(modelId)
                    ? favorites.filter((id) => id !== modelId)
                    : [modelId, ...favorites],
                };
          return { shortcuts: { ...shortcuts, [key]: next } };
        });
      },
    }),
    {
      name: "model-shortcuts",
      storage: createValidatedPersistStorage(AsyncStorage, stateSchema),
      partialize: ({ shortcuts }) => ({ shortcuts }),
    },
  ),
);

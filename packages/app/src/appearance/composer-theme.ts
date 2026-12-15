import { createContext, useContext } from "react";
import type { PluginThemeContribution } from "@getpaseo/plugin";

export type ComposerFrost = NonNullable<PluginThemeContribution["composer"]>;
export const ComposerThemeContext = createContext<ComposerFrost | undefined>(undefined);

export function useComposerTheme() {
  return useContext(ComposerThemeContext);
}

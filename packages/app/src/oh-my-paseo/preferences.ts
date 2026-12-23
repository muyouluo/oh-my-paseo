import { z } from "zod";

export const workbenchDefaults = {
  composerSnow: true,
  composerSnowWhenReduced: false,
  showConversationBrands: true,
  relayDeskEnabled: false,
};
export type WorkbenchPreferences = typeof workbenchDefaults;

export const workbenchFields = {
  composerSnow: z.boolean().catch(workbenchDefaults.composerSnow),
  composerSnowWhenReduced: z.boolean().catch(workbenchDefaults.composerSnowWhenReduced),
  showConversationBrands: z.boolean().catch(workbenchDefaults.showConversationBrands),
  relayDeskEnabled: z.boolean().catch(workbenchDefaults.relayDeskEnabled),
} satisfies Record<keyof WorkbenchPreferences, z.ZodType<boolean>>;

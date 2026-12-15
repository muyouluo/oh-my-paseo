import { z } from "zod";
import { readValidatedJson } from "@/storage/validated-storage";
import { APP_SETTINGS_KEY, SETTINGS_MIGRATIONS_KEY } from "./keys";
import type { AppSettings, KeyValueStorage, PersistedAppSettings } from "./storage";

const AppliedMigrationsSchema = z.strictObject({ applied: z.array(z.string()) });

/**
 * `sendBehavior` defaulted to "interrupt" for the months before steering existed, and defaults
 * are materialized into storage on first load, so a stored "interrupt" cannot be told apart from
 * a deliberate one. This flips every stored "interrupt" to "steer" exactly once; picking
 * "interrupt" afterwards sticks.
 */
const STEER_DEFAULT_MIGRATION = "steer-default";

/** Existing mobile installs materialized the old 15px content default in storage. */
const MOBILE_CONTENT_16_MIGRATION = "mobile-content-16";

// Preview 2 saved project: false even on untouched profiles. Show the owner once when
// upgrading to the new sidebar. Any later choice in Display remains authoritative.
const OH_MY_PASEO_SIDEBAR_PROJECT_MIGRATION = "oh-my-paseo-sidebar-project";

// R15 persisted the timestamp even when the user never opened Display.
// Apply the quieter default once so explicitly enabling it later survives a restart.
const OH_MY_PASEO_HIDE_WORKSPACE_TIME = "oh-my-paseo-hide-workspace-time";

// R18 persisted false even for untouched profiles. Change the default once, keeping
// all saved conversation symbols available when the user switches back.
const OH_MY_PASEO_AGENT_ICONS = "oh-my-paseo-agent-icons";

/**
 * Brings stored settings up to date, returning what the caller should use. Owns both writes so
 * the marker can only ever be written after the settings it describes: a failed marker write
 * leaves the migration to re-run harmlessly, while a failed settings write must leave the marker
 * unwritten or the migration is lost for good.
 */
export async function migrateAppSettings(
  settings: AppSettings,
  storage: KeyValueStorage,
  stored?: PersistedAppSettings,
  options: { native?: boolean; ohMyPaseo?: boolean } = {},
): Promise<AppSettings> {
  const migrationMarker = await readValidatedJson(
    storage,
    SETTINGS_MIGRATIONS_KEY,
    AppliedMigrationsSchema,
  );
  const applied = new Set(migrationMarker?.applied ?? []);
  let addedMigration = false;

  let migrated = settings;
  if (!applied.has(STEER_DEFAULT_MIGRATION)) {
    migrated =
      migrated.sendBehavior === "interrupt" ? { ...migrated, sendBehavior: "steer" } : migrated;
    applied.add(STEER_DEFAULT_MIGRATION);
    addedMigration = true;
  }

  if (options.native && !applied.has(MOBILE_CONTENT_16_MIGRATION)) {
    migrated = migrated.contentFontSize === 15 ? { ...migrated, contentFontSize: 16 } : migrated;
    applied.add(MOBILE_CONTENT_16_MIGRATION);
    addedMigration = true;
  }

  if (options.ohMyPaseo) {
    if (!applied.has(OH_MY_PASEO_SIDEBAR_PROJECT_MIGRATION)) {
      if (!migrated.sidebarRowItems.project) {
        migrated = { ...migrated, sidebarRowItems: { ...migrated.sidebarRowItems, project: true } };
      }
      applied.add(OH_MY_PASEO_SIDEBAR_PROJECT_MIGRATION);
      addedMigration = true;
    }

    if (!applied.has(OH_MY_PASEO_HIDE_WORKSPACE_TIME)) {
      if (migrated.sidebarWorkspaceTrailing === "timestamp") {
        migrated = { ...migrated, sidebarWorkspaceTrailing: "none" };
      }
      applied.add(OH_MY_PASEO_HIDE_WORKSPACE_TIME);
      addedMigration = true;
    }

    if (!applied.has(OH_MY_PASEO_AGENT_ICONS)) {
      if (!migrated.showConversationBrands)
        migrated = { ...migrated, showConversationBrands: true };
      applied.add(OH_MY_PASEO_AGENT_ICONS);
      addedMigration = true;
    }
  }

  if (!addedMigration) {
    return settings;
  }

  if (migrated !== settings) {
    const storedSidebarRowItems = stored?.sidebarRowItems ?? {};
    await storage.setItem(
      APP_SETTINGS_KEY,
      JSON.stringify({
        ...stored,
        ...migrated,
        sidebarRowItems: { ...storedSidebarRowItems, ...migrated.sidebarRowItems },
      }),
    );
  }

  await storage.setItem(SETTINGS_MIGRATIONS_KEY, JSON.stringify({ applied: [...applied] }));
  return migrated;
}

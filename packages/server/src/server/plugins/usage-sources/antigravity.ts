import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ProviderUsageWindowSchema, type UsageReportEntry } from "@getpaseo/protocol/messages";
import type { Logger } from "pino";
import { z } from "zod";
import { writeJsonFileAtomic } from "../../atomic-file.js";

const COOLDOWN_MS = 30 * 60_000;
const snapshotSchema = z.object({
  attemptedAt: z.iso.datetime(),
  successfulAt: z.iso.datetime().optional(),
  windows: z.array(ProviderUsageWindowSchema).optional(),
});
type Snapshot = z.infer<typeof snapshotSchema>;

/** One snapshot per CLI home. Never persist launch inputs, environment, login errors or icons. */
export class AntigravitySnapshots {
  private readonly snapshots = new Map<string, Promise<Snapshot | undefined>>();

  constructor(
    private readonly directory: string,
    private readonly logger: Pick<Logger, "warn">,
  ) {}

  private path(id: string): string {
    return join(this.directory, createHash("sha256").update(id).digest("hex") + ".json");
  }

  read(id: string): Promise<Snapshot | undefined> {
    const known = this.snapshots.get(id);
    if (known) return known;
    const reading = readFile(this.path(id), "utf8")
      .then((json) => snapshotSchema.parse(JSON.parse(json)))
      .catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException)?.code !== "ENOENT")
          this.logger.warn({ err: error }, "Ignoring invalid Antigravity quota cache");
        return undefined;
      });
    this.snapshots.set(id, reading);
    return reading;
  }

  async coolingDown(id: string, now: number): Promise<boolean> {
    const last = await this.read(id);
    if (!last) return false;
    const elapsed = now - Date.parse(last.attemptedAt);
    return elapsed >= 0 && elapsed < COOLDOWN_MS;
  }

  async save(entry: UsageReportEntry): Promise<void> {
    const snapshot: Snapshot = { attemptedAt: entry.fetchedAt };
    if (entry.report.status === "available") {
      snapshot.successfulAt = entry.successfulAt;
      snapshot.windows = entry.report.windows;
    } else if (entry.report.status === "error" && entry.lastSuccessful) {
      snapshot.successfulAt = entry.lastSuccessful.fetchedAt;
      snapshot.windows = entry.lastSuccessful.report.windows;
    }
    this.snapshots.set(entry.id, Promise.resolve(snapshot));
    try {
      await writeJsonFileAtomic(this.path(entry.id), snapshot);
    } catch (error) {
      this.logger.warn({ err: error }, "Could not save Antigravity quota cache");
    }
  }
}

import { z } from "zod";

const repository = "muyouluo/oh-my-paseo-plugins";
const root = `https://raw.githubusercontent.com/${repository}/main`;
export const catalogUrl = `${root}/catalog.json`;

// Only this repository can provide sources or artwork. A catalog entry cannot
// redirect an installation to another author, a local path or a different ref.
const entrySchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  name: z.string().trim().min(1).max(80),
  path: z.string().regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
  summary: z.string().trim().min(1).max(400),
  summaryZh: z.string().trim().min(1).max(400).optional(),
  preview: z
    .string()
    .regex(/^[a-z0-9-]+\.(gif|webp|png)$/)
    .optional(),
});

export function parseCuratedCatalog(value: unknown) {
  const { plugins } = z
    .object({ version: z.literal(1), plugins: z.array(entrySchema).max(100) })
    .parse(value);
  const ids = new Set<string>();
  return plugins.map((plugin) => {
    if (ids.has(plugin.id)) throw new Error("Duplicate plugin id");
    ids.add(plugin.id);
    return {
      id: plugin.id,
      name: plugin.name,
      summary: plugin.summary,
      summaryZh: plugin.summaryZh,
      source: `github:${repository}:${plugin.path}`,
      previewUrl: plugin.preview ? `${root}/${plugin.path}/${plugin.preview}` : undefined,
    };
  });
}

export async function fetchCuratedCatalog({ signal }: { signal: AbortSignal }) {
  const response = await fetch(catalogUrl, { signal, credentials: "omit", redirect: "error" });
  if (!response.ok) throw new Error("Plugin catalog unavailable");
  return parseCuratedCatalog(await response.json());
}

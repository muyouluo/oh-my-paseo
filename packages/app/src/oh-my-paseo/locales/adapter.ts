// Only the selected locale and bundled fallback are composed. Some upstream
// dictionaries share nested objects, so never mutate an imported resource.
type Translated<T> = { [K in keyof T]: T[K] extends string ? string : Translated<T[K]> };

function brand(value: unknown): unknown {
  if (typeof value === "string") return value.replace(/(?:Oh My )?Paseo/g, "Oh My Paseo");
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, brand(child)]));
}

function apply(target: Record<string, unknown>, changes: object): void {
  for (const [key, value] of Object.entries(changes)) {
    const existing = target[key];
    if (existing && typeof existing === "object" && value && typeof value === "object") {
      apply(existing as Record<string, unknown>, value);
    } else {
      target[key] = value;
    }
  }
}

export function adaptLocale<Base extends object, Extra extends object>(
  base: Base,
  extra: Extra,
): Translated<Base> & Extra {
  const resources = brand(base) as Record<string, unknown>;
  apply(resources, extra);
  return resources as Translated<Base> & Extra;
}

// The renderer requests a single modified key. Keep Electron accelerator parsing
// and registration errors inside the main process, including OS-owned shortcuts.
export function createWindowShortcut(
  shortcuts: Pick<Electron.GlobalShortcut, "register" | "unregister">,
  toggle: () => void,
) {
  let current: string | null = null;
  return (combo: unknown): boolean => {
    const accelerator =
      typeof combo === "string" ? combo.replace(/\+Arrow(Up|Down|Left|Right)$/, "+$1") : combo;
    if (accelerator === current) return true;
    if (current) shortcuts.unregister(current);
    current = null;
    if (accelerator === null) return true;
    if (
      typeof accelerator !== "string" ||
      !/^(?:Ctrl\+(?:Alt\+)?|Alt\+)(?:Shift\+)?(?:[A-Z0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Space|Enter|Tab|Escape|Backspace|Home|End|PageUp|PageDown|Insert|Delete|Up|Down|Left|Right)$/.test(
        accelerator,
      )
    )
      return false;
    try {
      if (!shortcuts.register(accelerator, toggle)) return false;
      current = accelerator;
      return true;
    } catch {
      return false;
    }
  };
}

import { it, expect, vi } from "vitest";
import { createWindowShortcut } from "./global-shortcut.js";
it("registers once, rebinds, reports conflicts, and releases only its own key", () => {
  const register = vi.fn((_key: string, _cb: () => void) => true);
  const unregister = vi.fn();
  const toggle = vi.fn();
  const set = createWindowShortcut({ register, unregister }, toggle);
  expect(set("Ctrl+Alt+P")).toBe(true);
  expect(set("Ctrl+Alt+P")).toBe(true);
  expect(register).toHaveBeenCalledOnce();
  register.mock.calls[0]![1]();
  expect(toggle).toHaveBeenCalledOnce();
  register.mockReturnValueOnce(false);
  expect(set("Alt+Shift+Q")).toBe(false);
  expect(unregister).toHaveBeenCalledWith("Ctrl+Alt+P");
  expect(set("Ctrl+Alt+K")).toBe(true);
  expect(set(null)).toBe(true);
  expect(unregister).toHaveBeenLastCalledWith("Ctrl+Alt+K");
  expect(unregister).toHaveBeenCalledTimes(2);
  for (const key of ["Q", "Shift+S", "Ctrl+A B", "Ctrl+Alt+P,Ctrl+O", {}])
    expect(set(key)).toBe(false);
  expect(register).toHaveBeenCalledTimes(3);
  expect(set("Ctrl+Alt+ArrowUp")).toBe(true);
  expect(register).toHaveBeenLastCalledWith("Ctrl+Alt+Up", toggle);
});

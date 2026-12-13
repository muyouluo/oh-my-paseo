import { describe, expect, it } from "vitest";
import { createRecordingCoreRegistries } from "@/core-actions/testing";
import { createKeyboardPipeline } from "./internal/pipeline";
import { createOverlayRegistry } from "./internal/overlays";
describe("DOM source adapter", () => {
  it("reserves plain Space for a focused sidebar disclosure and forwards other shortcuts", async () => {
    const { attachDomKeyboardSource } = await import("./internal/sources/dom.web");
    const received: string[] = [];
    const button = document.createElement("button");
    button.dataset.testid = "sidebar-chats-toggle-pc:one";
    button.setAttribute("aria-expanded", "true");
    document.body.append(button);
    const detach = attachDomKeyboardSource({
      keyDown({ event }) {
        received.push(event.key);
        return false;
      },
      keyUp() {},
      blur() {},
      commandCenterOpen: () => false,
      subscribeCommandCenter: () => () => {},
      activeScopes: () => [],
      subscribeScopes: () => () => {},
    });
    try {
      button.focus();
      button.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      expect(received).toEqual([]);
      button.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", shiftKey: true, bubbles: true }),
      );
      button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
      expect(received).toEqual([" ", "Enter", " "]);
    } finally {
      detach();
      button.remove();
    }
  });

  it("runs DOM input through the same resolver, preserving cancellation and cleanup", async () => {
    const { attachDomKeyboardSource } = await import("./internal/sources/dom.web");
    const core = createRecordingCoreRegistries({ "command-center-toggle-cmd-k-mac": "Cmd+J" });
    const input = document.createElement("textarea");
    input.dataset.testid = "message-input";
    document.body.append(input);
    input.focus();
    const pipeline = createKeyboardPipeline({
      getContext: () => ({ isMac: true, usesDesktopBindings: false, commandCenterOpen: false }),
      keybindings: core.keybindings,
      isCapturing: () => false,
      overlays: createOverlayRegistry(),
    });
    const detach = attachDomKeyboardSource({
      keyDown: pipeline.keyDown,
      keyUp() {},
      blur() {},
      commandCenterOpen: () => false,
      subscribeCommandCenter: () => () => {},
      activeScopes: () => [],
      subscribeScopes: () => () => {},
    });
    const event = new KeyboardEvent("keydown", {
      key: "j",
      code: "KeyJ",
      metaKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(event);
    expect(core.ranIds()).toEqual(["paseo/command-center.toggle"]);
    expect(event.defaultPrevented).toBe(true);
    detach();
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "j", code: "KeyJ", metaKey: true, bubbles: true }),
    );
    expect(core.ranIds()).toHaveLength(1);
    input.remove();
    pipeline.dispose();
  });
});

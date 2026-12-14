import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { HoverCard, HoverCardTrigger, useHoverCardOpen } from "./hover-card";

function Toggle() {
  const open = useHoverCardOpen();
  return (
    <HoverCardTrigger accessibilityLabel="Preview" focusable>
      <span>{open ? "open" : "closed"}</span>
    </HoverCardTrigger>
  );
}

describe("HoverCard pointer dwell", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function show({ disabled = false, dismiss = true } = {}) {
    act(() =>
      root.render(
        <HoverCard openDelayMs={200} dismissOnPress={dismiss} disabled={disabled}>
          <Toggle />
        </HoverCard>,
      ),
    );
  }
  function pointer(type: string) {
    const trigger = container.querySelector('[aria-label="Preview"]')!;
    act(() => {
      trigger.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse" }));
    });
  }
  function tick(ms: number) {
    act(() => {
      vi.advanceTimersByTime(ms);
    });
  }

  it("cancels a pending preview on leave, press and disable", () => {
    show();
    pointer("pointerover");
    tick(199);
    expect(container.textContent).toBe("closed");
    pointer("pointerout");
    tick(300);
    expect(container.textContent).toBe("closed");
    pointer("pointerover");
    pointer("pointerdown");
    tick(300);
    expect(container.textContent).toBe("closed");
    pointer("pointerover");
    show({ disabled: true });
    tick(300);
    show();
    expect(container.textContent).toBe("closed");
  });

  it.each([true, false])("opens after the delay and honors dismissOnPress=%s", (dismiss) => {
    show({ dismiss });
    pointer("pointerover");
    tick(199);
    expect(container.textContent).toBe("closed");
    tick(1);
    expect(container.textContent).toBe("open");
    pointer("pointerdown");
    tick(250);
    expect(container.textContent).toBe(dismiss ? "closed" : "open");
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewViewport } from "#/components/features/preview/preview-viewport";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const FRAME = {
  data: "frame-data",
  width: 390,
  height: 844,
  mime: "image/jpeg",
};

function setup(onInput = vi.fn(), disabled = false) {
  render(
    <PreviewViewport frame={FRAME} disabled={disabled} onInput={onInput} />,
  );
  const viewport = screen.getByTestId("preview-viewport");
  vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    width: 390,
    height: 844,
    right: 390,
    bottom: 844,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  Object.defineProperty(viewport, "setPointerCapture", {
    value: vi.fn(),
  });
  Object.defineProperty(viewport, "releasePointerCapture", {
    value: vi.fn(),
  });
  return { onInput, viewport };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("PreviewViewport", () => {
  it("maps a tap to a click in frame coordinates", () => {
    const { onInput, viewport } = setup();

    fireEvent.pointerDown(viewport, {
      clientX: 100,
      clientY: 200,
      pointerId: 1,
    });
    fireEvent.pointerUp(viewport, {
      clientX: 100,
      clientY: 200,
      pointerId: 1,
    });

    expect(onInput).toHaveBeenCalledWith({ type: "click", x: 100, y: 200 });
  });

  it("turns a drag into start, move and end events", () => {
    const { onInput, viewport } = setup();

    fireEvent.pointerDown(viewport, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 50, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 80, clientY: 80, pointerId: 1 });

    expect(onInput).toHaveBeenNthCalledWith(1, {
      type: "dragStart",
      x: 10,
      y: 10,
    });
    expect(onInput).toHaveBeenNthCalledWith(2, {
      type: "dragMove",
      x: 50,
      y: 50,
    });
    expect(onInput).toHaveBeenNthCalledWith(3, {
      type: "dragEnd",
      x: 80,
      y: 80,
      x1: 10,
      y1: 10,
    });
  });

  it("forwards special keys, typed text and scrolling", () => {
    const { onInput, viewport } = setup();
    const proxy = screen.getByTestId("preview-input-proxy");

    fireEvent.keyDown(proxy, { key: "Enter" });
    fireEvent.change(proxy, { target: { value: "مرحبا" } });
    fireEvent.wheel(viewport, {
      clientX: 1,
      clientY: 2,
      deltaX: 0,
      deltaY: 120,
    });

    expect(onInput).toHaveBeenCalledWith({ type: "key", key: "Enter" });
    expect(onInput).toHaveBeenCalledWith({ type: "type", text: "مرحبا" });
    expect(onInput).toHaveBeenCalledWith({
      type: "scroll",
      x: 1,
      y: 2,
      deltaX: 0,
      deltaY: 120,
    });
  });

  it("ignores input while the session is not ready", () => {
    const { onInput, viewport } = setup(vi.fn(), true);

    fireEvent.pointerDown(viewport, {
      clientX: 100,
      clientY: 200,
      pointerId: 1,
    });
    fireEvent.pointerUp(viewport, {
      clientX: 100,
      clientY: 200,
      pointerId: 1,
    });

    expect(onInput).not.toHaveBeenCalled();
  });
});

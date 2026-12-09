import React from "react";
import { useTranslation } from "react-i18next";
import type { PreviewFrame, PreviewInputEvent } from "#/types/preview";
import { I18nKey } from "#/i18n/declaration";

const DRAG_THRESHOLD_PX = 4;
const SPECIAL_KEYS = new Set([
  "Enter",
  "Backspace",
  "Tab",
  "Escape",
  "ArrowLeft",
  "ArrowUp",
  "ArrowRight",
  "ArrowDown",
  "Delete",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

export function PreviewViewport({
  frame,
  disabled,
  onInput,
}: {
  frame: PreviewFrame | null;
  disabled: boolean;
  onInput: (event: PreviewInputEvent) => void;
}) {
  const { t } = useTranslation("openhands");
  const proxyRef = React.useRef<HTMLTextAreaElement>(null);
  const pointerRef = React.useRef<{
    x: number;
    y: number;
    startX: number;
    startY: number;
    moved: boolean;
    started: boolean;
    pointerId: number;
  } | null>(null);

  const pointFor = (clientX: number, clientY: number) => {
    const element = proxyRef.current?.parentElement;
    if (!element || !frame) return { x: 0, y: 0 };
    const rect = element.getBoundingClientRect();
    const scale = Math.min(
      rect.width / frame.width,
      rect.height / frame.height,
    );
    if (!Number.isFinite(scale) || scale <= 0) return { x: 0, y: 0 };
    const width = frame.width * scale;
    const height = frame.height * scale;
    const offsetX = rect.left + (rect.width - width) / 2;
    const offsetY = rect.top + (rect.height - height) / 2;
    return {
      x: Math.max(
        0,
        Math.min(frame.width, Math.round((clientX - offsetX) / scale)),
      ),
      y: Math.max(
        0,
        Math.min(frame.height, Math.round((clientY - offsetY) / scale)),
      ),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || !frame) return;
    event.preventDefault();
    proxyRef.current?.focus({ preventScroll: true });
    const point = pointFor(event.clientX, event.clientY);
    pointerRef.current = {
      ...point,
      startX: point.x,
      startY: point.y,
      moved: false,
      started: false,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pointer = pointerRef.current;
    if (!pointer || disabled) return;
    const point = pointFor(event.clientX, event.clientY);
    const distance = Math.hypot(
      point.x - pointer.startX,
      point.y - pointer.startY,
    );
    if (!pointer.moved && distance < DRAG_THRESHOLD_PX) return;
    if (!pointer.started) {
      pointer.started = true;
      pointer.moved = true;
      onInput({ type: "dragStart", x: pointer.startX, y: pointer.startY });
    }
    onInput({ type: "dragMove", x: point.x, y: point.y });
  };

  const finishPointer = (
    event: React.PointerEvent<HTMLDivElement>,
    cancelled = false,
  ) => {
    const pointer = pointerRef.current;
    pointerRef.current = null;
    if (!pointer || disabled) return;
    try {
      event.currentTarget.releasePointerCapture(pointer.pointerId);
    } catch {
      // The browser may already have released it.
    }
    if (pointer.started) {
      const point = pointFor(event.clientX, event.clientY);
      onInput({
        type: "dragEnd",
        x: point.x,
        y: point.y,
        x1: pointer.startX,
        y1: pointer.startY,
      });
      return;
    }
    if (!cancelled) {
      onInput({ type: "click", x: pointer.startX, y: pointer.startY });
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (disabled || !frame) return;
    event.preventDefault();
    const point = pointFor(event.clientX, event.clientY);
    onInput({
      type: "scroll",
      x: point.x,
      y: point.y,
      deltaX: Math.round(event.deltaX),
      deltaY: Math.round(event.deltaY),
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    if (event.nativeEvent.isComposing) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (SPECIAL_KEYS.has(event.key)) {
      event.preventDefault();
      onInput({ type: "key", key: event.key });
    }
  };

  const handleTextChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const input = event.currentTarget;
    const text = input.value;
    input.value = "";
    if (!disabled && text) onInput({ type: "type", text });
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text");
    if (!disabled && text) onInput({ type: "type", text });
  };

  return (
    <div
      data-testid="preview-viewport"
      className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/90 p-1"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishPointer(event)}
      onPointerCancel={(event) => finishPointer(event, true)}
      onWheel={handleWheel}
      onDoubleClick={(event) => event.preventDefault()}
    >
      {frame ? (
        <img
          data-testid="preview-frame"
          src={`data:${frame.mime};base64,${frame.data}`}
          alt={t(I18nKey.PREVIEW$FRAME_ALT)}
          draggable={false}
          className="max-h-full max-w-full select-none object-contain"
        />
      ) : (
        <div className="px-4 text-center text-xs text-white/70">
          {t(I18nKey.PREVIEW$WAITING_FRAME)}
        </div>
      )}
      <textarea
        ref={proxyRef}
        data-testid="preview-input-proxy"
        aria-label={t(I18nKey.PREVIEW$INPUT_LABEL)}
        className="pointer-events-none absolute bottom-0 start-0 size-px opacity-0"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={handleTextChange}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
      />
    </div>
  );
}

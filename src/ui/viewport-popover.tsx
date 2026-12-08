import React from "react";
import { AppearancePortal } from "#/components/shared/appearance-portal";
import { useCloseOnEscape } from "#/hooks/use-close-on-escape";
import { cn } from "#/utils/utils";

type PopoverSide = "top" | "bottom";
type PopoverAlign = "start" | "end";

export interface ViewportRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface PopoverGeometryInput {
  anchor: ViewportRect;
  viewport: ViewportRect;
  popoverWidth: number;
  popoverHeight: number;
  side: PopoverSide;
  align: PopoverAlign;
  offset: number;
  padding: number;
  rtl: boolean;
}

export interface PopoverGeometry {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  side: PopoverSide;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Place a floating panel inside the visual viewport.
 *
 * The panel prefers `side` and `align`, but flips vertically when the preferred
 * side has less room, and always clamps horizontally. `maxHeight` is the room
 * left on the chosen side so the caller can scroll the content instead of
 * letting it run off-screen.
 */
export function computePopoverGeometry({
  anchor,
  viewport,
  popoverWidth,
  popoverHeight,
  side,
  align,
  offset,
  padding,
  rtl,
}: PopoverGeometryInput): PopoverGeometry {
  const viewportRight = viewport.left + viewport.width;
  const viewportBottom = viewport.top + viewport.height;
  const width = Math.max(
    0,
    Math.min(popoverWidth, viewport.width - padding * 2),
  );

  const spaceAbove = anchor.top - viewport.top - padding - offset;
  const spaceBelow =
    viewportBottom - (anchor.top + anchor.height) - padding - offset;
  const requestedSpace = side === "top" ? spaceAbove : spaceBelow;
  const otherSpace = side === "top" ? spaceBelow : spaceAbove;
  const fits = requestedSpace >= Math.min(popoverHeight, 160);
  const resolvedSide: PopoverSide =
    !fits && otherSpace > requestedSpace
      ? side === "top"
        ? "bottom"
        : "top"
      : side;
  const availableHeight = resolvedSide === "top" ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(0, availableHeight);

  const top =
    resolvedSide === "top"
      ? anchor.top - offset - Math.min(popoverHeight, maxHeight)
      : anchor.top + anchor.height + offset;

  const unclampedLeft =
    align === "start"
      ? rtl
        ? anchor.left + anchor.width - width
        : anchor.left
      : rtl
        ? anchor.left
        : anchor.left + anchor.width - width;

  return {
    top: clamp(top, viewport.top + padding, viewportBottom - padding - 1),
    left: clamp(
      unclampedLeft,
      viewport.left + padding,
      viewportRight - padding - width,
    ),
    width,
    maxHeight,
    side: resolvedSide,
  };
}

function readViewport(): ViewportRect {
  const visualViewport = window.visualViewport;
  if (visualViewport) {
    return {
      top: visualViewport.offsetTop,
      left: visualViewport.offsetLeft,
      width: visualViewport.width,
      height: visualViewport.height,
    };
  }
  return {
    top: 0,
    left: 0,
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

export interface ViewportPopoverProps {
  open: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose?: () => void;
  children: React.ReactNode;
  side?: PopoverSide;
  align?: PopoverAlign;
  offset?: number;
  padding?: number;
  className?: string;
  testId?: string;
  role?: string;
  ariaLabel?: string;
}

/**
 * A portaled popover that keeps itself inside the visual viewport, flips when
 * it would be clipped, and scrolls internally when the remaining room is
 * shorter than its content. It also tracks the visual viewport so the mobile
 * keyboard cannot leave the panel underneath itself.
 */
export function ViewportPopover({
  open,
  anchorRef,
  onClose,
  children,
  side = "top",
  align = "start",
  offset = 8,
  padding = 8,
  className,
  testId,
  role,
  ariaLabel,
}: ViewportPopoverProps) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = React.useState<PopoverGeometry | null>(null);

  useCloseOnEscape(open, () => onClose?.(), anchorRef);

  React.useLayoutEffect(() => {
    if (!open) {
      setGeometry(null);
      return undefined;
    }

    const update = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor || !panel) return;

      const anchorRect = anchor.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const viewport = readViewport();
      const rtl =
        window.getComputedStyle(anchor).direction === "rtl" ||
        document.documentElement.dir === "rtl";

      setGeometry(
        computePopoverGeometry({
          anchor: {
            top: anchorRect.top,
            left: anchorRect.left,
            width: anchorRect.width,
            height: anchorRect.height,
          },
          viewport,
          popoverWidth: panelRect.width || anchorRect.width,
          popoverHeight: panel.scrollHeight || panelRect.height,
          side,
          align,
          offset,
          padding,
          rtl,
        }),
      );
    };

    update();
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (panelRef.current) observer?.observe(panelRef.current);
    if (anchorRef.current) observer?.observe(anchorRef.current);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    window.visualViewport?.addEventListener("resize", update);
    window.visualViewport?.addEventListener("scroll", update);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      window.visualViewport?.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("scroll", update);
    };
  }, [open, anchorRef, side, align, offset, padding]);

  React.useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose?.();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open || typeof document === "undefined") return null;

  return (
    <AppearancePortal>
      <div
        ref={panelRef}
        data-viewport-popover="true"
        data-side={geometry?.side}
        data-testid={testId}
        role={role}
        aria-label={ariaLabel}
        className={cn(
          "fixed z-[1000] flex flex-col overscroll-contain",
          geometry ? "visible" : "invisible",
          className,
        )}
        style={{
          top: geometry?.top ?? 0,
          left: geometry?.left ?? 0,
          width: geometry?.width,
          maxHeight: geometry?.maxHeight,
          overflowY: geometry ? "auto" : "hidden",
        }}
      >
        {children}
      </div>
    </AppearancePortal>
  );
}

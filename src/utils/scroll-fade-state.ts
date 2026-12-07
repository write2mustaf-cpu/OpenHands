export const SCROLL_EDGE_THRESHOLD_PX = 1;

export interface ScrollFadeState {
  left: boolean;
  right: boolean;
}

export interface VerticalScrollEdgeState {
  top: boolean;
  bottom: boolean;
}

/** Whether a horizontal scroller is clipped at its start and end edges. */
export function readScrollFadeState(element: HTMLElement): ScrollFadeState {
  const { scrollWidth, clientWidth } = element;
  const maxScroll = scrollWidth - clientWidth;
  const hasOverflow = maxScroll > SCROLL_EDGE_THRESHOLD_PX;
  // RTL scrollers report either negative (Chrome/Firefox) or positive
  // (legacy Safari) offsets from the right edge. Normalize both to a distance
  // from the logical start so `left`/`right` stay start/end for callers.
  const isRtl =
    typeof window !== "undefined" &&
    window.getComputedStyle(element).direction === "rtl";
  const scrollFromStart = isRtl
    ? Math.abs(element.scrollLeft)
    : element.scrollLeft;

  return {
    left: hasOverflow && scrollFromStart > SCROLL_EDGE_THRESHOLD_PX,
    right:
      hasOverflow && scrollFromStart < maxScroll - SCROLL_EDGE_THRESHOLD_PX,
  };
}

/** Whether a vertical scroller is clipped on each edge. */
export function readVerticalScrollEdgeState(
  element: HTMLElement,
): VerticalScrollEdgeState {
  const { scrollTop, scrollHeight, clientHeight } = element;
  const maxScroll = scrollHeight - clientHeight;
  const hasOverflow = maxScroll > SCROLL_EDGE_THRESHOLD_PX;

  return {
    top: hasOverflow && scrollTop > SCROLL_EDGE_THRESHOLD_PX,
    bottom: hasOverflow && scrollTop < maxScroll - SCROLL_EDGE_THRESHOLD_PX,
  };
}

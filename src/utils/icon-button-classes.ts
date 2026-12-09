import { cn } from "#/utils/utils";
import {
  formControlMutedHoverClassName,
  formControlTransitionClassName,
} from "#/utils/form-control-classes";

/**
 * Shared geometry for icon-only controls. The container owns the hit target;
 * the glyph keeps a fixed, smaller box so a button never scales its icon to
 * fill the available width.
 */
export const ICON_BUTTON_SIZE_CLASS = "size-10";
export const ICON_BUTTON_COMPACT_SIZE_CLASS = "size-7";
export const ICON_BUTTON_SMALL_SIZE_CLASS = "size-8";
export const ICON_GLYPH_SIZE_CLASS = "size-5";
export const ICON_GLYPH_COMPACT_SIZE_CLASS = "size-4";
export const ICON_GLYPH_SMALL_SIZE_CLASS = "size-4";

export const iconButtonClassName = cn(
  "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full p-0",
  "text-muted",
  formControlTransitionClassName,
  formControlMutedHoverClassName,
  // A filled focus state keeps keyboard feedback without the thick accent
  // ring that reads as an oversized icon on touch-sized circular controls.
  "focus-visible:bg-contrast/10 focus-visible:outline-none",
);

export const iconButtonSmallClassName = cn(
  iconButtonClassName,
  ICON_BUTTON_SMALL_SIZE_CLASS,
);

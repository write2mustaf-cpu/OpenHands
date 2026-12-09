import { cn } from "#/utils/utils";
import {
  ICON_BUTTON_SIZE_CLASS,
  ICON_GLYPH_SIZE_CLASS,
  iconButtonClassName,
} from "#/utils/icon-button-classes";

/**
 * Shared control for icon-only buttons in mobile top bars (global nav, chat
 * header, full-screen panel chrome). The 40px shell keeps the touch target
 * consistent while the 20px glyph stays visually light.
 */
export const mobileTopBarIconButtonClassName = cn(
  iconButtonClassName,
  ICON_BUTTON_SIZE_CLASS,
);

/** Lucide / inline SVG wrapper size aligned with the 40px control shell. */
export const mobileTopBarIconClassName = cn(ICON_GLYPH_SIZE_CLASS, "shrink-0");

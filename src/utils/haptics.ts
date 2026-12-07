export type HapticStyle =
  "light" | "medium" | "heavy" | "success" | "warning" | "error";

const PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 10,
  medium: 18,
  heavy: 26,
  success: [12, 40, 12],
  warning: [18, 50, 18],
  error: [26, 40, 26],
};

/**
 * Best-effort haptic feedback. iOS Safari does not expose the Vibration API,
 * so this is a progressive enhancement for Android/desktop web and a no-op
 * everywhere else.
 */
export function hapticFeedback(style: HapticStyle = "light"): void {
  if (typeof navigator === "undefined") return;
  if (typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(PATTERNS[style]);
  } catch {
    // Haptics are decorative; never let them break an action.
  }
}

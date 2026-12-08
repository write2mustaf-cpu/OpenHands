import { Preferences } from "@capacitor/preferences";

export const WELCOME_SUBSCRIPTION_COMPLETED_KEY =
  "openhands-welcome-subscription-completed";

// Preferences is the native SharedPreferences/UserDefaults store on Android and
// iOS, but it is async. The local mirror lets the first paint skip the gate for
// users who already completed it, without a flash of the welcome dialog.
const LOCAL_MIRROR_KEY = `${WELCOME_SUBSCRIPTION_COMPLETED_KEY}:mirror`;

function readLocalMirror(): boolean {
  try {
    return window.localStorage.getItem(LOCAL_MIRROR_KEY) === "1";
  } catch {
    return false;
  }
}

function writeLocalMirror(): void {
  try {
    window.localStorage.setItem(LOCAL_MIRROR_KEY, "1");
  } catch {
    // Storage can be unavailable in private browsing; Preferences still holds
    // the durable value.
  }
}

export function hasCompletedWelcomeSubscriptionCached(): boolean {
  return readLocalMirror();
}

export async function hasCompletedWelcomeSubscription(): Promise<boolean> {
  if (readLocalMirror()) return true;

  try {
    const { value } = await Preferences.get({
      key: WELCOME_SUBSCRIPTION_COMPLETED_KEY,
    });
    if (value === "1") {
      writeLocalMirror();
      return true;
    }
  } catch {
    // Fall through to the uncompleted state; the gate will show again.
  }

  return false;
}

export async function markWelcomeSubscriptionCompleted(): Promise<void> {
  writeLocalMirror();
  try {
    await Preferences.set({
      key: WELCOME_SUBSCRIPTION_COMPLETED_KEY,
      value: "1",
    });
  } catch {
    // The mirror still keeps the completion durable in the WebView.
  }
}

import { Capacitor } from "@capacitor/core";

/**
 * Android hardware back should walk the WebView history and only exit from the
 * root screen, like a native app. Runs only inside the Capacitor shell so the
 * web bundle never loads the native plugin.
 */
export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export async function initializeNativePlatform(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const { App } = await import("@capacitor/app");
  await App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
      return;
    }
    void App.exitApp();
  });
}

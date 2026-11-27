import { Capacitor, registerPlugin } from "@capacitor/core";

export interface DeviceInfo {
  manufacturer: string;
  model: string;
  device: string;
  androidVersion: string;
  sdkInt: number;
  supportedAbis: string;
  locale: string;
  appId: string;
  appVersion: string;
  versionCode: number;
  isDebug: boolean;
  isEmulator: boolean;
}

export interface NetworkStatus {
  connected: boolean;
  metered: boolean;
  validated: boolean;
  type:
    | "wifi"
    | "cellular"
    | "ethernet"
    | "vpn"
    | "bluetooth"
    | "other"
    | "offline";
}

interface AgentCanvasNativePlugin {
  getDeviceInfo(): Promise<DeviceInfo>;
  getNetworkStatus(): Promise<NetworkStatus>;
  shareText(options: { text: string; title?: string }): Promise<void>;
  shareFile(options: {
    path: string;
    title?: string;
    mimeType?: string;
  }): Promise<void>;
  openUrl(options: { url: string }): Promise<void>;
  openAppSettings(): Promise<void>;
  setKeepScreenOn(options: { enabled: boolean }): Promise<{ enabled: boolean }>;
}

const plugin = registerPlugin<AgentCanvasNativePlugin>("AgentCanvasNative");

export function isAndroidNative(): boolean {
  return (
    typeof window !== "undefined" &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android"
  );
}

function requireAndroid(): void {
  if (!isAndroidNative()) {
    throw new Error("The native bridge is available only in the Android app");
  }
}

export const AgentCanvasNative = {
  async getDeviceInfo(): Promise<DeviceInfo> {
    requireAndroid();
    return plugin.getDeviceInfo();
  },

  async getNetworkStatus(): Promise<NetworkStatus> {
    requireAndroid();
    return plugin.getNetworkStatus();
  },

  async shareText(text: string, title?: string): Promise<void> {
    requireAndroid();
    return plugin.shareText({ text, title });
  },

  async shareFile(
    path: string,
    title?: string,
    mimeType?: string,
  ): Promise<void> {
    requireAndroid();
    return plugin.shareFile({ path, title, mimeType });
  },

  async openUrl(url: string): Promise<void> {
    requireAndroid();
    return plugin.openUrl({ url });
  },

  async openAppSettings(): Promise<void> {
    requireAndroid();
    return plugin.openAppSettings();
  },

  async setKeepScreenOn(enabled: boolean): Promise<boolean> {
    requireAndroid();
    const result = await plugin.setKeepScreenOn({ enabled });
    return result.enabled;
  },
};

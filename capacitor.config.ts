import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android packaging for the same React Router bundle the web and desktop apps
 * use. The WebView origin is https://localhost; cleartext and mixed content are
 * enabled because a local agent-server normally listens on plain HTTP.
 */
const config: CapacitorConfig = {
  appId: "dev.openhands.agentcanvas",
  appName: "OpenHands Agent Canvas",
  webDir: "build",
  backgroundColor: "#0b0e14",
  android: {
    backgroundColor: "#0b0e14",
    allowMixedContent: true,
    adjustMarginsForEdgeToEdge: "auto",
    zoomEnabled: false,
  },
  ios: {
    backgroundColor: "#0b0e14",
    contentInset: "always",
    scheme: "OpenHands",
    limitsNavigationsToAppBoundDomains: false,
  },
  server: {
    androidScheme: "https",
    cleartext: true,
  },
};

export default config;

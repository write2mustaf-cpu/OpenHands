/**
 * By default, Remix will handle hydrating your app on the client for you.
 * You are free to delete this file if you'd like to, but if you ever want it revealed again, you can run `npx remix reveal` ✨
 * For more information, see https://remix.run/file-conventions/entry.client
 */

import { HydratedRouter } from "react-router/dom";
import { startTransition, StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import {
  AgentServerUIProviders,
  DEFAULT_AGENT_SERVER_ANALYTICS,
} from "./components/providers";
import { installMarsWebBridge } from "./api/mars/mars-web-bridge";
import { waitForI18n } from "./i18n";
import { shouldStartMockWorker } from "./mocks/should-start-mock-worker";
import { withBasePathSlash } from "./utils/base-path-url";
import { initializeNativePlatform } from "./lib/native-platform";

// Sign-in lands on the bare base path; the router only matches it with a
// trailing slash, so add the slash before hydrating.
const slashedUrl = withBasePathSlash(window.location, import.meta.env.BASE_URL);
if (slashedUrl) {
  window.history.replaceState(window.history.state, "", slashedUrl);
}

void initializeNativePlatform();

async function prepareApp() {
  // DigitalOcean Managed Agents in the browser: present only when the server
  // this page came from hosts the MARS bridge (scripts/mars-web-bridge.mjs).
  // Must settle before render — the UI reads `window.marsBridge` synchronously.
  await Promise.all([waitForI18n(), installMarsWebBridge()]);

  // Mock-mode service-worker activation is the slowest part of a cold load.
  // Render immediately and make API calls wait for the worker instead of
  // blocking hydration on it.
  const mockWorker = shouldStartMockWorker()
    ? new Promise<ServiceWorkerRegistration | undefined>((resolve, reject) => {
        const start = () => {
          void import("./mocks/browser")
            .then(({ worker, handlersReady }) =>
              Promise.all([
                worker.start({
                  onUnhandledFrame: "bypass",
                }),
                handlersReady,
              ]).then(() => undefined),
            )
            .then(resolve, reject);
        };

        if (typeof window.requestIdleCallback === "function") {
          window.requestIdleCallback(start, { timeout: 500 });
        } else {
          window.setTimeout(start, 0);
        }
      })
    : null;

  if (mockWorker) {
    void mockWorker.catch(() => undefined);
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      await mockWorker.catch(() => undefined);
      return originalFetch(input, init);
    };
  }

  if (import.meta.env.DEV) {
    const { installPendingChatPreview } =
      await import("./dev/seed-pending-chat-preview");
    installPendingChatPreview();
  }
}

prepareApp().then(() =>
  startTransition(() => {
    hydrateRoot(
      document,
      <StrictMode>
        <AgentServerUIProviders
          analytics={DEFAULT_AGENT_SERVER_ANALYTICS}
          withStyleRoot={false}
        >
          <HydratedRouter />
        </AgentServerUIProviders>
      </StrictMode>,
    );
  }),
);

import { setupWorker } from "msw/browser";

// Start the service worker before the (large) handler graph finishes loading.
// The entry gates API calls until `handlersReady` resolves.
export const worker = setupWorker();

export const handlersReady = import("./handlers").then(({ handlers }) => {
  worker.use(...handlers);
  return handlers;
});

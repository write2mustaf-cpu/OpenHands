/**
 * Mounts the preview service on the Vite dev server at `/preview`, so the
 * frontend can use one same-origin URL in dev, static-server and the
 * standalone service.
 */
export function previewPlugin() {
  let service = null;

  return {
    name: "agent-canvas-preview",
    apply: "serve",
    async configureServer(server) {
      const { createPreviewService } = await import("./preview-service.mjs");
      service = createPreviewService({ basePath: "/preview", logger: console });

      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith("/preview")) {
          next();
          return;
        }
        void service
          .handleHttp(req, res)
          .then((handled) => {
            if (!handled) next();
          })
          .catch((error) => {
            console.error("[preview] HTTP error", error);
            if (!res.headersSent) {
              res.writeHead(500, {
                "Content-Type": "text/plain; charset=utf-8",
              });
              res.end("Preview service error");
            }
          });
      });

      server.httpServer?.on("upgrade", (req, socket, head) => {
        if (service?.handleUpgrade(req, socket, head)) return;
      });
      server.httpServer?.on("close", () => {
        void service?.dispose().catch(() => {});
        service = null;
      });
    },
  };
}

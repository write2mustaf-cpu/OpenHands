import { describe, expect, it } from "vitest";

import { APP_VERSION } from "#/constants/app-info";
import {
  buildDiagnosticsReport,
  installDiagnosticsCollector,
} from "#/utils/diagnostics";

describe("diagnostics", () => {
  it("builds a report with the app version and device context", () => {
    const report = buildDiagnosticsReport();

    expect(report).toContain(`version: ${APP_VERSION}`);
    expect(report).toContain("language:");
    expect(report).toContain("platform:");
  });

  it("records uncaught errors after installation", () => {
    installDiagnosticsCollector();
    window.dispatchEvent(
      new ErrorEvent("error", { message: "boom from the test" }),
    );

    expect(buildDiagnosticsReport()).toContain("boom from the test");
  });
});

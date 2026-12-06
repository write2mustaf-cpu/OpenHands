import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createRoutesStub } from "react-router";

import SettingsRoute from "#/routes/settings";

function renderRoute(initialPath: string) {
  const Stub = createRoutesStub([
    { path: "/settings", Component: SettingsRoute },
    { path: "/settings/*", Component: SettingsRoute },
  ]);
  return render(<Stub initialEntries={[initialPath]} />);
}

describe("settings route", () => {
  it("renders the Support & links hub instead of a settings screen", () => {
    renderRoute("/settings");

    expect(screen.getByTestId("support-links-page")).toBeInTheDocument();
    expect(screen.getByTestId("support-version")).toBeInTheDocument();
    expect(screen.queryByTestId("settings-screen")).not.toBeInTheDocument();
  });

  it("sends every legacy settings URL to the hub", async () => {
    renderRoute("/settings/llm");

    expect(await screen.findByTestId("support-links-page")).toBeInTheDocument();
    expect(screen.queryByTestId("settings-screen")).not.toBeInTheDocument();
  });

  it("lets the user review diagnostics before reporting a problem", async () => {
    const { default: userEvent } = await import("@testing-library/user-event");
    renderRoute("/settings");

    await userEvent.click(screen.getByTestId("support-report-problem"));

    const dialog = screen.getByTestId("support-report-dialog");
    expect(dialog).toHaveTextContent(/version:/);
    expect(screen.getByTestId("support-report-continue")).toBeInTheDocument();
  });
});

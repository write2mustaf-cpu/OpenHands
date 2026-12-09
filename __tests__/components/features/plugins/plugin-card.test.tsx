import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import { PluginCard } from "#/components/features/plugins/plugin-card";
import type { PluginViewModel } from "#/components/features/plugins/build-plugins-view-model";

const plugin: PluginViewModel = {
  name: "weather",
  description: "Weather tools",
  source: "github:example/weather",
  ref: null,
  repoPath: null,
  installed: true,
  enabled: true,
  version: "1.0.0",
  inCatalog: true,
  isLocal: false,
  path: null,
  skills: null,
  files: null,
};

describe("PluginCard", () => {
  it("toggles without opening the card when the switch is clicked", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    const { getByTestId } = renderWithProviders(
      <PluginCard
        plugin={plugin}
        onOpen={onOpen}
        onInstall={vi.fn()}
        onToggle={onToggle}
      />,
    );

    await user.click(getByTestId("plugin-toggle-weather"));

    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("opens from the card but not from the install button", async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onInstall = vi.fn();
    const { getByTestId } = renderWithProviders(
      <PluginCard
        plugin={{ ...plugin, installed: false }}
        onOpen={onOpen}
        onInstall={onInstall}
        onToggle={vi.fn()}
      />,
    );

    await user.click(getByTestId("plugin-install-weather"));
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();

    await user.click(getByTestId("plugin-card-weather"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

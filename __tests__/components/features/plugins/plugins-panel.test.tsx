import { beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import { PluginsPanel } from "#/components/features/plugins/plugins-panel";

const mocks = vi.hoisted(() => ({
  uninstall: vi.fn(),
  marketplaceError: false,
}));

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => ({
    backend: {
      id: "local-1",
      name: "Local",
      host: "http://localhost:3000",
      apiKey: "",
      kind: "local",
    },
    orgId: null,
  }),
}));

vi.mock("#/hooks/query/use-plugins-marketplace", () => ({
  usePluginsMarketplace: () => ({
    data: [],
    isLoading: false,
    isError: mocks.marketplaceError,
  }),
}));

vi.mock("#/hooks/query/use-plugins", () => ({
  usePlugins: () => ({
    data: [
      {
        name: "weather",
        version: "1.0.0",
        enabled: true,
        source: "github:example/weather",
        resolved_ref: "main",
        repo_path: null,
        install_path: "/plugins/weather",
        skills: [],
        files: [],
      },
    ],
    isLoading: false,
    isError: false,
  }),
}));

vi.mock("#/hooks/query/use-local-plugins", () => ({
  useLocalPlugins: () => ({ data: [], isLoading: false, isError: false }),
}));

vi.mock("#/hooks/mutation/use-install-plugin", () => ({
  useInstallPlugin: () => ({
    isPending: false,
    variables: null,
    mutate: vi.fn(),
  }),
}));
vi.mock("#/hooks/mutation/use-set-plugin-enabled", () => ({
  useSetPluginEnabled: () => ({
    isPending: false,
    variables: null,
    mutate: vi.fn(),
  }),
}));
vi.mock("#/hooks/mutation/use-uninstall-plugin", () => ({
  useUninstallPlugin: () => ({
    isPending: false,
    variables: null,
    mutate: mocks.uninstall,
  }),
}));
vi.mock("#/hooks/mutation/use-refresh-plugin", () => ({
  useRefreshPlugin: () => ({
    isPending: false,
    variables: null,
    mutate: vi.fn(),
  }),
}));

describe("PluginsPanel", () => {
  beforeEach(() => {
    mocks.uninstall.mockReset();
    mocks.marketplaceError = false;
  });

  it("confirms before uninstalling an installed plugin", async () => {
    const user = userEvent.setup();
    const { getByTestId, queryByTestId } = renderWithProviders(
      <PluginsPanel />,
    );

    await user.click(getByTestId("plugin-card-weather"));
    await user.click(getByTestId("plugin-detail-uninstall-weather"));

    expect(queryByTestId("confirmation-modal")).toBeInTheDocument();
    expect(mocks.uninstall).not.toHaveBeenCalled();

    await user.click(getByTestId("confirm-button"));

    expect(mocks.uninstall).toHaveBeenCalledWith("weather", expect.any(Object));
  });

  it("surfaces catalog fetch failures", () => {
    mocks.marketplaceError = true;
    const { getByTestId } = renderWithProviders(<PluginsPanel />);

    expect(getByTestId("plugins-error")).toBeInTheDocument();
  });
});

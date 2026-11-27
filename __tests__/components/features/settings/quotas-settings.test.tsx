import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import QuotasSettings from "#/components/features/settings/quotas/quotas-settings";
import type { QuotaSnapshot } from "#/services/quota-service";
import { downloadBlob } from "#/utils/utils";

vi.mock("#/utils/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#/utils/utils")>();
  return { ...actual, downloadBlob: vi.fn() };
});

const quotaState = vi.hoisted(() => ({
  value: null as QuotaSnapshot | null,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

vi.mock("#/hooks/use-quota", () => ({
  useQuota: () => quotaState.value,
}));

function snapshot(overrides: Partial<QuotaSnapshot> = {}): QuotaSnapshot {
  return {
    ready: true,
    create: { limit: 10, used: 3, reserved: 0, remaining: 7 },
    build: { limit: 20, used: 2, reserved: 1, remaining: 17 },
    periodStartedAt: Date.now(),
    periodEndsAt: Date.now() + 60 * 60 * 1_000,
    history: [],
    storageAvailable: true,
    ...overrides,
  };
}

describe("QuotasSettings", () => {
  it("shows separate remaining counters for creations and builds", () => {
    quotaState.value = snapshot();
    render(<QuotasSettings />);

    const createCard = screen.getByTestId("quota-card-create");
    const buildCard = screen.getByTestId("quota-card-build");
    expect(within(createCard).getByText("7")).toBeInTheDocument();
    expect(within(buildCard).getByText("17")).toBeInTheDocument();
    expect(createCard).toHaveTextContent("of 10");
    expect(buildCard).toHaveTextContent("of 20");
    expect(
      within(buildCard).getByRole("progressbar").getAttribute("aria-valuenow"),
    ).toBe("3");
  });

  it("lists recent charged and released operations", () => {
    quotaState.value = snapshot({
      history: [
        {
          id: "h1",
          kind: "create",
          action: "charged",
          at: Date.parse("2026-01-01T10:00:00Z"),
        },
        {
          id: "h2",
          kind: "build",
          action: "released",
          at: Date.parse("2026-01-01T11:00:00Z"),
        },
      ],
    });
    render(<QuotasSettings />);

    const history = screen.getByTestId("quota-history");
    expect(history).toHaveTextContent("Charged");
    expect(history).toHaveTextContent("Creation");
    expect(history).toHaveTextContent("Reservation released");
    expect(history).toHaveTextContent("Build");
  });

  it("exports the current usage report", () => {
    quotaState.value = snapshot();
    render(<QuotasSettings />);

    screen.getByTestId("quota-export-report").click();

    expect(downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      expect.stringMatching(/^openhands-quotas-\d{4}-\d{2}-\d{2}\.json$/),
    );
  });

  it("shows the exact reset time", () => {
    const resetAt = new Date("2026-11-27T12:30:00Z").getTime();
    quotaState.value = snapshot({ periodEndsAt: resetAt });
    render(<QuotasSettings />);

    expect(screen.getByTestId("quota-card-create")).toHaveTextContent(
      "Resets at",
    );
    expect(screen.getByTestId("quota-card-build")).toHaveTextContent(
      "Resets at",
    );
  });

  it("warns when a budget is close to its limit", () => {
    quotaState.value = snapshot({
      create: { limit: 10, used: 8, reserved: 0, remaining: 2 },
    });
    render(<QuotasSettings />);

    expect(
      screen.getByText(
        "Only 2 creations left today. The limit resets automatically.",
      ),
    ).toBeInTheDocument();
  });

  it("warns when quota storage is unavailable", () => {
    quotaState.value = snapshot({ storageAvailable: false });
    render(<QuotasSettings />);

    expect(screen.getByTestId("quota-storage-unavailable")).toHaveTextContent(
      "Quota counters are unavailable in this browser.",
    );
  });

  it("marks each exhausted budget separately", () => {
    quotaState.value = snapshot({
      create: { limit: 10, used: 10, reserved: 0, remaining: 0 },
      build: { limit: 20, used: 4, reserved: 0, remaining: 16 },
    });
    render(<QuotasSettings />);

    expect(
      screen.getByText(/The daily creation limit \(10\) is reached/),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/The daily build limit \(20\) is reached/),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("quota-card-create")).toHaveTextContent(
      "Limit reached",
    );
  });
});

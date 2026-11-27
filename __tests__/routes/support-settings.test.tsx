import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import SupportSettingsScreen, {
  SHAM_CASH_SUPPORT_ID,
  SUPPORT_EMAIL,
} from "#/routes/support-settings";
import { copyToClipboard } from "#/utils/copy-to-clipboard";
import {
  displayErrorToast,
  displaySuccessToast,
} from "#/utils/custom-toast-handlers";

vi.mock("#/utils/copy-to-clipboard", () => ({
  copyToClipboard: vi.fn(),
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: vi.fn(),
  displayErrorToast: vi.fn(),
}));

describe("Support and donation settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(copyToClipboard).mockResolvedValue(true);
  });

  it("shows the support email and Sham Cash ID", () => {
    renderWithProviders(<SupportSettingsScreen />);

    expect(screen.getByTestId("support-email")).toHaveTextContent(
      SUPPORT_EMAIL,
    );
    expect(screen.getByTestId("support-sham-cash-id")).toHaveTextContent(
      SHAM_CASH_SUPPORT_ID,
    );
    expect(screen.getByTestId("support-optional-note")).toBeInTheDocument();
  });

  it("copies the Sham Cash ID with one click", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SupportSettingsScreen />);

    await user.click(screen.getByTestId("support-copy-sham-cash"));

    expect(copyToClipboard).toHaveBeenCalledWith(SHAM_CASH_SUPPORT_ID);
    expect(displaySuccessToast).toHaveBeenCalledWith("SETTINGS$SUPPORT_COPIED");
    expect(screen.getByTestId("support-copy-sham-cash")).toHaveTextContent(
      "SETTINGS$SUPPORT_COPIED",
    );
  });

  it("copies the email and exposes a mailto link", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SupportSettingsScreen />);

    expect(
      screen.getByRole("link", { name: "SETTINGS$SUPPORT_EMAIL_CTA" }),
    ).toHaveAttribute("href", `mailto:${SUPPORT_EMAIL}`);

    await user.click(screen.getByTestId("support-copy-email"));

    expect(copyToClipboard).toHaveBeenCalledWith(SUPPORT_EMAIL);
  });

  it("reports a copy failure instead of claiming success", async () => {
    vi.mocked(copyToClipboard).mockResolvedValue(false);
    const user = userEvent.setup();
    renderWithProviders(<SupportSettingsScreen />);

    await user.click(screen.getByTestId("support-copy-sham-cash"));

    expect(displayErrorToast).toHaveBeenCalledWith(
      "SETTINGS$SUPPORT_COPY_FAILED",
    );
    expect(displaySuccessToast).not.toHaveBeenCalled();
    expect(screen.getByTestId("support-copy-sham-cash")).toHaveTextContent(
      "SETTINGS$SUPPORT_COPY",
    );
  });
});

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HomePromptSuggestions } from "#/components/features/home/home-prompt-suggestions";
import { I18nKey } from "#/i18n/declaration";

const setMessageToSend = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("#/stores/conversation-store", () => ({
  useConversationStore: (selector: (state: unknown) => unknown) =>
    selector({ setMessageToSend }),
}));

describe("HomePromptSuggestions", () => {
  beforeEach(() => {
    setMessageToSend.mockClear();
  });

  it("fills the composer with the chosen prompt", async () => {
    const user = userEvent.setup();
    render(<HomePromptSuggestions />);

    await user.click(
      screen.getByRole("button", {
        name: I18nKey.SUGGESTIONS$HACKER_NEWS,
      }),
    );

    expect(setMessageToSend).toHaveBeenCalledWith(
      I18nKey.SUGGESTIONS$HACKER_NEWS,
      "home",
    );
  });
});

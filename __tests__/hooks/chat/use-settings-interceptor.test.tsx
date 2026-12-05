import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveSettings: vi.fn(),
  successToast: vi.fn(),
  warningToast: vi.fn(),
}));
const { saveSettings: saveSettingsMock } = mocks;
const { successToast, warningToast } = mocks;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("#/hooks/query/use-settings", () => ({
  useSettings: () => ({
    data: { theme: "openhands-neutral", confirmation_mode: false },
  }),
}));

vi.mock("#/hooks/mutation/use-save-settings", () => ({
  useSaveSettings: () => ({ mutateAsync: mocks.saveSettings }),
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: mocks.successToast,
  displayWarningToast: mocks.warningToast,
  displayErrorToast: vi.fn(),
}));

// eslint-disable-next-line import/first
import { useSettingsInterceptor } from "#/hooks/chat/use-settings-interceptor";

describe("useSettingsInterceptor", () => {
  beforeEach(() => {
    saveSettingsMock.mockReset();
    saveSettingsMock.mockResolvedValue(undefined);
    successToast.mockReset();
    warningToast.mockReset();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it("passes ordinary messages through to the agent", () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() => useSettingsInterceptor(onSubmit));

    act(() => result.current("hello agent"));

    expect(onSubmit).toHaveBeenCalledWith("hello agent");
    expect(saveSettingsMock).not.toHaveBeenCalled();
  });

  it("applies a confirmed settings change without sending it to the agent", async () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() => useSettingsInterceptor(onSubmit));

    await act(async () => {
      result.current("/settings set confirmation_mode true --confirm");
    });

    expect(onSubmit).not.toHaveBeenCalled();
    expect(saveSettingsMock).toHaveBeenCalledWith({ confirmation_mode: true });
    expect(successToast).toHaveBeenCalled();
  });

  it("asks for confirmation before writing a sensitive setting", async () => {
    const onSubmit = vi.fn();
    const { result } = renderHook(() => useSettingsInterceptor(onSubmit));

    await act(async () => {
      result.current("/settings set confirmation_mode true");
    });

    expect(saveSettingsMock).not.toHaveBeenCalled();
    expect(warningToast).toHaveBeenCalled();
  });
});

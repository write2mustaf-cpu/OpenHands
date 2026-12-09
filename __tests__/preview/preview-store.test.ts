import { beforeEach, describe, expect, it } from "vitest";
import { usePreviewStore } from "#/stores/preview-store";

beforeEach(() => {
  window.localStorage.clear();
  usePreviewStore.setState({ openByConversation: {} });
});

describe("preview store", () => {
  it("toggles and persists the open panel per conversation", () => {
    usePreviewStore.getState().toggle("conversation-1");

    expect(usePreviewStore.getState().openByConversation).toEqual({
      "conversation-1": true,
    });
    expect(
      JSON.parse(window.localStorage.getItem("preview-store") ?? "{}").state,
    ).toEqual({ openByConversation: { "conversation-1": true } });
  });

  it("closes a conversation without touching another one", () => {
    usePreviewStore.getState().setOpen("conversation-1", true);
    usePreviewStore.getState().setOpen("conversation-2", true);
    usePreviewStore.getState().close("conversation-1");

    expect(usePreviewStore.getState().openByConversation).toEqual({
      "conversation-1": false,
      "conversation-2": true,
    });
  });
});

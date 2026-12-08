import { beforeEach, describe, expect, it } from "vitest";

import {
  MAX_SUBMITTED_EVENT_IDS,
  useEventMessageStore,
} from "#/stores/event-message-store";

describe("event message store", () => {
  beforeEach(() => {
    useEventMessageStore.setState({ submittedEventIds: [] });
  });

  it("does not add the same confirmation id twice", () => {
    const { addSubmittedEventId } = useEventMessageStore.getState();

    addSubmittedEventId("action-1");
    addSubmittedEventId("action-1");

    expect(useEventMessageStore.getState().submittedEventIds).toEqual([
      "action-1",
    ]);
  });

  it("keeps only the most recent confirmation ids", () => {
    const { addSubmittedEventId } = useEventMessageStore.getState();

    for (let index = 0; index <= MAX_SUBMITTED_EVENT_IDS; index += 1) {
      addSubmittedEventId(`action-${index}`);
    }

    const ids = useEventMessageStore.getState().submittedEventIds;
    expect(ids).toHaveLength(MAX_SUBMITTED_EVENT_IDS);
    expect(ids[0]).toBe("action-1");
    expect(ids.at(-1)).toBe(`action-${MAX_SUBMITTED_EVENT_IDS}`);
  });
});

import { create } from "zustand";

type SubmittedEventId = string | number;

/**
 * Confirmation actions are transient: once the agent has moved on, the card is
 * gone. Keeping every id for the lifetime of a long conversation would grow
 * without bound, so retain a recent window large enough for any card still on
 * screen while preventing an unbounded session leak.
 */
export const MAX_SUBMITTED_EVENT_IDS = 500;

interface EventMessageState {
  submittedEventIds: SubmittedEventId[];
}

interface EventMessageStore extends EventMessageState {
  addSubmittedEventId: (id: SubmittedEventId) => void;
}

export const useEventMessageStore = create<EventMessageStore>((set) => ({
  submittedEventIds: [],
  addSubmittedEventId: (id) =>
    set((state) => {
      if (state.submittedEventIds.includes(id)) return state;
      const submittedEventIds = [...state.submittedEventIds, id];
      return {
        submittedEventIds:
          submittedEventIds.length > MAX_SUBMITTED_EVENT_IDS
            ? submittedEventIds.slice(-MAX_SUBMITTED_EVENT_IDS)
            : submittedEventIds,
      };
    }),
}));

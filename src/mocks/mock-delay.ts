import { delay as mswDelay } from "msw";

// Demo/E2E builds can skip the artificial latency while keeping realistic
// delays in normal mock development.
const FAST_MOCK_RESPONSES = import.meta.env.VITE_MOCK_FAST === "true";

export const delay: typeof mswDelay = (durationOrMode) =>
  FAST_MOCK_RESPONSES ? Promise.resolve() : mswDelay(durationOrMode);

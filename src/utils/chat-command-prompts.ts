/**
 * Prompts the conversation command menu sends to the agent. They are agent
 * instructions rather than UI copy, so they stay in English.
 */
export const AGENT_BUILD_PROMPT =
  "Build the project, read the build logs, find the root cause of any failure, fix it, and rebuild until the build passes.";

export const AGENT_FIX_PROMPT =
  "Find the current errors and warnings in this project, explain the root cause, and fix them.";

export const AGENT_TEST_PROMPT =
  "Run the project's test suite, diagnose any failures, and fix them until the tests pass.";

export const AGENT_REVIEW_PROMPT =
  "Review the current changes for correctness, security, and maintainability. Report findings and apply safe fixes.";

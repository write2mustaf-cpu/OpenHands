// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  BasePreviewSession,
  PREVIEW_STATUS,
} from "../../preview/session-base.mjs";
import { PreviewError } from "../../preview/project-utils.mjs";

function createSession() {
  return new BasePreviewSession({
    id: "conversation-1",
    projectDir: "/workspace/project",
    logger: console,
  });
}

describe("BasePreviewSession", () => {
  it("strips terminal colors and blank lines from logs", () => {
    const session = createSession();
    session.addLog("\u001b[31mبناء فاشل\u001b[0m\n\n  التالي  ");
    expect(session.getState().logs).toEqual(["بناء فاشل", "  التالي"]);
  });

  it("keeps only the latest 200 log lines", () => {
    const session = createSession();
    for (let index = 0; index < 205; index += 1) {
      session.addLog(`line ${index}`);
    }
    const logs = session.getState().logs;
    expect(logs).toHaveLength(30);
    expect(logs.at(-1)).toBe("line 204");
  });

  it("records a structured error when startup fails", () => {
    const session = createSession();
    session.fail(new PreviewError("apk_missing", "لا يوجد APK."));

    expect(session.getState().status).toBe(PREVIEW_STATUS.error);
    expect(session.getState().error).toMatchObject({
      code: "apk_missing",
      message: "لا يوجد APK.",
    });
  });
});

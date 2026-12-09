import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  __resetActiveStoreForTests,
  setActiveSelection,
  setRegisteredBackends,
} from "#/api/backend-registry/active-store";
import type { Backend } from "#/api/backend-registry/types";
import { isLocalManagedSkillsBackend } from "#/api/managed-skills-service";

const localBackend: Backend = {
  id: "local-1",
  name: "Local",
  host: "http://localhost:9000",
  apiKey: "key",
  kind: "local",
};

const cloudBackend: Backend = {
  id: "prod",
  name: "Production",
  host: "https://app.all-hands.dev",
  apiKey: "token",
  kind: "cloud",
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetActiveStoreForTests();
});

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  __resetActiveStoreForTests();
});

describe("isLocalManagedSkillsBackend", () => {
  it("enables local skills for a local agent server", () => {
    setRegisteredBackends([localBackend]);
    setActiveSelection({ backendId: localBackend.id });

    expect(isLocalManagedSkillsBackend()).toBe(true);
  });

  it("disables local skills for a cloud backend", () => {
    setRegisteredBackends([cloudBackend]);
    setActiveSelection({ backendId: cloudBackend.id });

    expect(isLocalManagedSkillsBackend()).toBe(false);
  });

  it("disables local skills when no backend is configured", () => {
    setRegisteredBackends([]);

    expect(isLocalManagedSkillsBackend()).toBe(false);
  });
});

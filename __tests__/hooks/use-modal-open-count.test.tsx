import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  registerModalOpen,
  useModalOpenCount,
} from "#/hooks/use-modal-open-count";

describe("useModalOpenCount", () => {
  it("tracks nested modals until every registration unmounts", () => {
    const { result } = renderHook(() => useModalOpenCount());
    expect(result.current).toBe(0);

    let closeFirst = () => {};
    let closeSecond = () => {};

    act(() => {
      closeFirst = registerModalOpen();
      closeSecond = registerModalOpen();
    });
    expect(result.current).toBe(2);

    act(() => closeFirst());
    expect(result.current).toBe(1);

    act(() => closeSecond());
    expect(result.current).toBe(0);
  });
});

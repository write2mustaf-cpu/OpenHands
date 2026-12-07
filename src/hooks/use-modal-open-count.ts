import React from "react";

let openModalCount = 0;
const listeners = new Set<() => void>();

function emitChange() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Registers a modal for as long as the calling component is mounted. */
export function registerModalOpen(): () => void {
  openModalCount += 1;
  emitChange();

  return () => {
    openModalCount = Math.max(0, openModalCount - 1);
    emitChange();
  };
}

/** Number of modals currently mounted. */
export function useModalOpenCount(): number {
  return React.useSyncExternalStore(
    subscribe,
    () => openModalCount,
    () => 0,
  );
}

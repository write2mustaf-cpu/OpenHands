import { useSyncExternalStore } from "react";

let activeGates = 0;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The Android back handler must not navigate or exit while the gate is open. */
export function acquireWelcomeSubscriptionGate(): () => void {
  activeGates += 1;
  emit();
  return () => {
    activeGates = Math.max(0, activeGates - 1);
    emit();
  };
}

export function isWelcomeSubscriptionGateActive(): boolean {
  return activeGates > 0;
}

/** Lets other modal surfaces stay closed while the mandatory gate is open. */
export function useWelcomeSubscriptionGateActive(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => activeGates > 0,
    () => false,
  );
}

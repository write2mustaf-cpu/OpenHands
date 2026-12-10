import type { SandboxStatus } from "#/api/conversation-service/agent-server-conversation-service.types";

/**
 * A freshly created conversation can briefly report a missing or errored
 * runtime while its sandbox is still provisioning (or while the app-server is
 * still registering it). Treating that window as terminal hides the new row and
 * replaces the composer with the read-only notice a few seconds after creation.
 * Wait out the same 1–2 minute startup the UI advertises, with headroom,
 * before deciding the runtime is really gone.
 */
export const RUNTIME_STARTUP_GRACE_MS = 3 * 60 * 1000;

function isWithinRuntimeStartupGrace(
  createdAt: string | null | undefined,
  now: number,
): boolean {
  if (!createdAt) return false;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return false;
  const age = now - created;
  return age >= 0 && age < RUNTIME_STARTUP_GRACE_MS;
}

/**
 * A sandbox whose runtime is gone and cannot be resumed. Set for a Cloud
 * `sandbox_status: "MISSING"` and for a local runtime the adapter maps from
 * `runtime_info.runtime_status: "missing"` with `can_resume: false`.
 *
 * `ERROR` is deliberately excluded: an errored runtime keeps its red "Error"
 * indicator and is not treated as archived.
 */
export function isMissingSandboxStatus(
  sandboxStatus: SandboxStatus | null | undefined,
): boolean {
  return sandboxStatus === "MISSING";
}

/**
 * Whether the conversation's runtime is unavailable, so runtime-backed
 * affordances (WebSocket, chat input, git/panel toggles) are read-only and
 * its persisted history is the only thing left to read. Covers both a missing
 * (non-resumable) sandbox and an errored one.
 *
 * This is a runtime concern, not an archive concern: do not use it to decide
 * list visibility, the "Archived" chip, or the archive/unarchive direction.
 */
export function isRuntimeUnavailableSandboxStatus(
  sandboxStatus: SandboxStatus | null | undefined,
): boolean {
  return sandboxStatus === "MISSING" || sandboxStatus === "ERROR";
}

/**
 * Whether a missing or errored runtime has outlived the startup grace window.
 * Use this instead of {@link isRuntimeUnavailableSandboxStatus} for read-only
 * and archived decisions so a brand-new conversation is not locked out while
 * its sandbox is still being provisioned.
 */
export function isRuntimeUnavailableAfterStartup(
  sandboxStatus: SandboxStatus | null | undefined,
  createdAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  return (
    isRuntimeUnavailableSandboxStatus(sandboxStatus) &&
    !isWithinRuntimeStartupGrace(createdAt, now)
  );
}

/** {@link isMissingSandboxStatus}, but only after the startup grace window. */
export function isMissingSandboxAfterStartup(
  sandboxStatus: SandboxStatus | null | undefined,
  createdAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  return (
    isMissingSandboxStatus(sandboxStatus) &&
    !isWithinRuntimeStartupGrace(createdAt, now)
  );
}

/**
 * The single "effective archived" predicate: a conversation is archived when
 * the user explicitly archived it, or when its runtime is missing and
 * non-resumable. Drives the archived presentation (list visibility, the
 * "Archived" chip, the dimmed title, and the status dot) so those never
 * disagree.
 *
 * This is presentation only. Menu availability is a separate concern: a
 * missing, non-resumable runtime cannot be restored from the menu, so such a
 * row offers neither "Archive" nor "Unarchive" even when this returns true.
 */
export function isEffectivelyArchivedConversation(
  sandboxStatus: SandboxStatus | null | undefined,
  explicitlyArchived: boolean,
  createdAt?: string | null,
  now: number = Date.now(),
): boolean {
  return (
    explicitlyArchived ||
    isMissingSandboxAfterStartup(sandboxStatus, createdAt, now)
  );
}

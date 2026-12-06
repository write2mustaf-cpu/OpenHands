import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AppAnalysis } from "#/utils/apk/analyze-app";
import { randomUUID } from "#/utils/random-uuid";

export interface UploadedApp {
  id: string;
  analysis: AppAnalysis;
  /** SHA-256 of the file the user imported; the restore point. */
  originalSha256: string;
  importedAt: number;
}

interface AppUploadState {
  isOpen: boolean;
  apps: UploadedApp[];
  openDialog: () => void;
  closeDialog: () => void;
  addApp: (analysis: AppAnalysis) => void;
  removeApp: (id: string) => void;
}

export const useAppUploadStore = create<AppUploadState>()(
  persist(
    (set) => ({
      isOpen: false,
      apps: [],
      openDialog: () => set({ isOpen: true }),
      closeDialog: () => set({ isOpen: false }),
      addApp: (analysis) =>
        set((state) => ({
          apps: [
            {
              id: randomUUID(),
              analysis,
              originalSha256: analysis.sha256,
              importedAt: Date.now(),
            },
            ...state.apps,
          ].slice(0, 20),
        })),
      removeApp: (id) =>
        set((state) => ({ apps: state.apps.filter((app) => app.id !== id) })),
    }),
    { name: "openhands-uploaded-apps" },
  ),
);

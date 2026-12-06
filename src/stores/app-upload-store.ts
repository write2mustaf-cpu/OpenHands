import { create } from "zustand";

import { randomUUID } from "#/utils/random-uuid";
import type { AppAnalysis } from "#/utils/apk/analyze-app";
import {
  deleteStoredApp,
  listStoredApps,
  saveStoredApp,
  type StoredApp,
} from "#/utils/apk/app-storage";

interface AppUploadState {
  isOpen: boolean;
  panelAppId: string | null;
  isLoaded: boolean;
  apps: StoredApp[];
  openDialog: () => void;
  closeDialog: () => void;
  openPanel: (appId?: string) => void;
  closePanel: () => void;
  load: () => Promise<void>;
  saveApp: (
    analysis: AppAnalysis,
    blob: Blob,
    files: string[],
    replaceId?: string,
  ) => Promise<StoredApp>;
  removeApp: (id: string) => Promise<void>;
}

export const useAppUploadStore = create<AppUploadState>()((set, get) => ({
  isOpen: false,
  panelAppId: null,
  isLoaded: false,
  apps: [],
  openDialog: () => set({ isOpen: true }),
  closeDialog: () => set({ isOpen: false }),
  openPanel: (appId) => set({ panelAppId: appId ?? "" }),
  closePanel: () => set({ panelAppId: null }),
  async load() {
    if (get().isLoaded) return;
    try {
      set({ apps: await listStoredApps(), isLoaded: true });
    } catch {
      set({ isLoaded: true });
    }
  },
  async saveApp(analysis, blob, files, replaceId) {
    const app: StoredApp = {
      id: replaceId ?? randomUUID(),
      name: analysis.fileName,
      sha256: analysis.sha256,
      size: analysis.sizeBytes,
      kind: analysis.kind,
      importedAt: Date.now(),
      analysis,
      files,
      blob,
    };
    await saveStoredApp(app);
    set((state) => ({
      apps: [app, ...state.apps.filter((entry) => entry.id !== app.id)],
    }));
    return app;
  },
  async removeApp(id) {
    await deleteStoredApp(id);
    set((state) => ({ apps: state.apps.filter((app) => app.id !== id) }));
  },
}));

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { ToolRepositorySpec } from "#/types/tool-repositories";

interface ToolRepositoriesState {
  recent: ToolRepositorySpec[];
}

interface ToolRepositoriesActions {
  remember: (repository: ToolRepositorySpec) => void;
  forget: (id: string) => void;
  clear: () => void;
}

const MAX_RECENT = 6;

export const useToolRepositoriesStore = create<
  ToolRepositoriesState & ToolRepositoriesActions
>()(
  persist(
    (set) => ({
      recent: [],
      remember: (repository) =>
        set((state) => ({
          recent: [
            repository,
            ...state.recent.filter(
              (entry) =>
                entry.fullName.toLowerCase() !==
                  repository.fullName.toLowerCase() ||
                entry.provider !== repository.provider,
            ),
          ].slice(0, MAX_RECENT),
        })),
      forget: (id) =>
        set((state) => ({
          recent: state.recent.filter((entry) => entry.id !== id),
        })),
      clear: () => set({ recent: [] }),
    }),
    {
      name: "tool-repositories-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ recent: state.recent }),
    },
  ),
);

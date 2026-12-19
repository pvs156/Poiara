import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { ProjectDocSchema, newProject, type ProjectDoc } from "./project";

export const STORAGE_KEY = "poiara.project.v1";

export function exportProjectJson(p: ProjectDoc): string {
  return JSON.stringify(p, null, 2);
}

export function importProjectJson(s: string): ProjectDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch {
    throw new Error("This file is not a Poiara project (it isn't valid JSON).");
  }
  const parsed = ProjectDocSchema.safeParse(raw);
  if (!parsed.success) throw new Error("This file is not a Poiara project (fields are missing or wrong).");
  return parsed.data;
}

type Store = {
  project: ProjectDoc;
  set: (patch: Partial<ProjectDoc>) => void;
  replace: (p: ProjectDoc) => void;
  reset: (prompt?: string) => void;
};

export const useProject = create<Store>()(
  persist(
    (set) => ({
      project: newProject(""),
      set: (patch) => set((s) => ({ project: { ...s.project, ...patch } })),
      replace: (p) => set({ project: p }),
      reset: (prompt = "") => set({ project: newProject(prompt) }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ project: s.project }),
    },
  ),
);

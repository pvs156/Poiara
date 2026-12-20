import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { ProjectDocSchema, newProject, type ProjectDoc } from "./project";
import { defaultCountry, isCountry } from "@/catalog/regions";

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

/** The browser's country, for projects that don't have one yet (new, imported, or saved before regions). */
function withRegion(p: ProjectDoc): ProjectDoc {
  if (isCountry(p.region)) return p; // persisted storage isn't schema-checked: replace codes this build doesn't know
  const language = typeof navigator === "undefined" ? "" : (navigator.language ?? "");
  return { ...p, region: defaultCountry(language) };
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
      project: withRegion(newProject("")),
      set: (patch) => set((s) => ({ project: { ...s.project, ...patch } })),
      replace: (p) => set({ project: withRegion(p) }),
      reset: (prompt = "") => set({ project: withRegion(newProject(prompt)) }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ project: s.project }),
      merge: (persisted, current) => {
        const saved = (persisted as { project?: ProjectDoc } | undefined)?.project;
        return saved ? { ...current, project: withRegion(saved) } : current;
      },
    },
  ),
);

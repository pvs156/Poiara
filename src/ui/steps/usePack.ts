"use client";
import { useState } from "react";
import { allowed } from "@/account/access";
import { buildPack, packName } from "@/export/buildPack";
import { openInWorker } from "@/geometry/client";
import { loadFirmware } from "@/firmware/useFirmware";
import { displayName } from "@/model/designs";
import { useProject } from "@/model/store";
import { designSnapshot, revisionOf } from "@/model/v1/revision";
import { useInventory } from "@/stores/inventory";
import { useDerived } from "../derive";
import { emit } from "../ext/events";
import { useChecks } from "../ext/useChecks";
import { planPictures } from "../guide/planPictures";
import { stepPictures } from "../guide/stepPictures";
import { useReadiness } from "../Readiness";
import { modelIsCurrent, modelKey, useModel, wiredKey } from "../state";

export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The build pack: everything to print, buy, wire and flash in one zip. Ready while nothing stops it and the model is the design's. */
export function usePack(blockers: number) {
  const { project, issues } = useDerived();
  const model = useModel();
  const readiness = useReadiness();
  const checks = useChecks();
  const [busy, setBusy] = useState<string | null>(null);
  const ready = modelIsCurrent(model, modelKey(project), issues.length) && blockers === 0;
  const download = async () => {
    if (!allowed()) return;
    setBusy("Packing…");
    try {
      // The design as it is at the press: the pack, its manifest and the event all describe this one.
      const { project: p, designs, openId } = useProject.getState();
      const design = designs.find((x) => x.id === openId) ?? designs[0];
      const at = new Date().toISOString();
      const f = await loadFirmware();
      const m = useModel.getState();
      // The design cut open comes some seconds after its pieces: whoever is quicker waits for it here.
      const key = wiredKey(p);
      const open = async () => {
        if (m.openedKey === key) return m.opened;
        const opened = await openInWorker(p).catch(() => null);
        // This one took the place of the page's own, which waits for the same.
        if (opened && wiredKey(useProject.getState().project) === key) m.set({ opened, openedKey: key });
        return opened;
      };
      // The steps that put something together are drawn from the assembly plan; the rest from the robot on the page.
      const drawn = planPictures(p, model.pieces!);
      const stills = await stepPictures(p, model.pieces!, open, { ...m.stills, ...drawn.steps }, (n, of) => setBusy(`Picture ${n} of ${of}…`));
      setBusy("Packing…");
      const extra = { designName: displayName(design), checks, inventory: useInventory.getState().data.items, createdAt: at, site: `${location.origin}/make`, pictures: drawn.pieces };
      save(await buildPack(p, model.pieces!, f, stills, Intl.DateTimeFormat().resolvedOptions().timeZone, readiness, extra), packName(p));
      emit("pack:downloaded", { designId: design.id, revision: revisionOf(p), snapshot: designSnapshot(p), at });
    } finally {
      setBusy(null);
    }
  };
  return { busy, ready, download };
}

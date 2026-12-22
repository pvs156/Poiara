"use client";
/** Loads the universal firmware once per page (manifest, verified images, source) and shares it. */
import { useEffect, useState } from "react";
import { useProject } from "@/model/store";
import type { PackFirmware } from "@/export/buildPack";
import { FIRMWARE_BASE, fetchImages, loadManifest } from "./install";
import type { FirmwareManifest } from "./manifest";

export type LoadedFirmware = PackFirmware & { manifest: FirmwareManifest };
let cached: Promise<LoadedFirmware | null> | null = null;

export function loadFirmware(): Promise<LoadedFirmware | null> {
  cached ??= (async () => {
    const manifest = await loadManifest();
    if (!manifest) return null;
    try {
      const images = await fetchImages(manifest);
      const source: Record<string, string> = {};
      for (const f of manifest.sourceFiles) {
        const r = await fetch(`${FIRMWARE_BASE}${manifest.version}/source/${f}`);
        if (r.ok) source[f] = await r.text();
      }
      return { manifest, images, source, version: manifest.version };
    } catch {
      return null;
    }
  })().then((f) => {
    if (!f) cached = null; // let a later visit retry
    return f;
  });
  return cached;
}

/** "ok" in the project now means: the universal firmware downloaded and every hash matched. */
export function useFirmware(): { firmware: LoadedFirmware | null; state: "loading" | "ready" | "missing" } {
  const [firmware, setFirmware] = useState<LoadedFirmware | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  useEffect(() => {
    let live = true;
    loadFirmware().then((f) => {
      if (!live) return;
      setFirmware(f);
      setState(f ? "ready" : "missing");
      const { project, set } = useProject.getState();
      const status = f ? "ok" : "not-compiled";
      if (project.firmware.status !== status) set({ firmware: { status, files: {} } });
    });
    return () => {
      live = false;
    };
  }, []);
  return { firmware, state };
}

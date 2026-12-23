"use client";
import { useState } from "react";
import { useProject } from "@/model/store";
import { layoutOf } from "@/model/built";
import { useGrowthNote } from "../state";
import { growToFit } from "./apply";

/** The fit warning's "Grow to fit" button: "zones" designs only (built bodies keep their size). */
export function GrowToFit() {
  const zones = useProject((s) => layoutOf(s.project) === "zones");
  const show = useGrowthNote((s) => s.show);
  const [refused, setRefused] = useState<string[]>([]);
  if (!zones) return null;
  return (
    <>
      <button
        className="primary grow-fit"
        onClick={() => {
          const before = useProject.getState().project.shell;
          const r = growToFit();
          setRefused(r.refusals);
          if (r.note) show(r.note, before);
        }}
      >
        Grow to fit
      </button>
      {refused.map((m) => (
        <p key={m} role="alert" className="issue">
          {m}
        </p>
      ))}
    </>
  );
}

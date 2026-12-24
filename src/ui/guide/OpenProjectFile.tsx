"use client";
import { useRef, useState } from "react";
import { importProjectJson, useProject } from "@/model/store";
import { setView } from "../make/view";

/**
 * The other end of the handoff: on a design with nothing in it yet, a way to open the project file brought from the
 * phone. The Export tab has the same button, but a computer that has no design yet has no Export page.
 */
export function OpenProjectFile() {
  const input = useRef<HTMLInputElement | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const read = async (file: File | undefined) => {
    if (!file) return;
    try {
      useProject.getState().replace(importProjectJson(await file.text()));
      setProblem(null);
      setView({ shelf: false }); // it is on the page of ready designs: show the robot that was opened
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="gd-open">
      <span>Started on your phone?</span>{" "}
      <button className="msg-btn" onClick={() => input.current?.click()}>
        Open project file
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // the same file can be chosen again
          void read(file);
        }}
      />
      {problem && (
        <p className="gd-why" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

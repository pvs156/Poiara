"use client";
import { useEffect, useState } from "react";
import { Studio } from "@/ui/Studio";
import { MissingProject } from "./MissingProject";
import { followAddress } from "./start";

/** The design tool, once the address has been followed: it never shows another project first. */
export function MakeGate() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    followAddress();
    setReady(true);
  }, []);
  return (
    <>
      {ready ? <Studio /> : <div className="boot">Loading Poiara…</div>}
      <MissingProject />
    </>
  );
}

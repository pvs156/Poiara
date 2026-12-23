"use client";
import "@/release/noEval";
import { useEffect, useState } from "react";
import { Studio } from "@/ui/Studio";
import { send } from "@/ui/workspace/ChatPanel";
import { MissingProject } from "./MissingProject";
import { followAddress } from "./start";

/** The design tool, once the address has been followed: it never shows another project first. */
export function MakeGate() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const described = followAddress();
    setReady(true);
    // From the landing page: the description is the first message, as if it was typed here.
    if (described) void send(described);
  }, []);
  return (
    <>
      {ready ? <Studio /> : <div className="boot">Loading Poiara…</div>}
      <MissingProject />
    </>
  );
}

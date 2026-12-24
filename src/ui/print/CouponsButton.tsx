"use client";
import { useState } from "react";
import JSZip from "jszip";
import { buildCouponsInWorker } from "@/geometry/client";
import { isKit } from "@/geometry/kit/layout";
import { useProject } from "@/model/store";
import { couponFiles, couponGuide } from "@/print/coupons";
import { useDerived } from "../derive";

type State = { is: "idle" } | { is: "busy" } | { is: "saved"; name: string } | { is: "failed"; why: string };

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** The fit-test pieces on their own, at the bottom of the Export tab. They need a shape that fits, not a finished pack. */
export function CouponsButton() {
  const { project, issues } = useDerived();
  const [state, setState] = useState<State>({ is: "idle" });
  const off = !project.parts.length ? "Pick at least one feature first." : issues.length ? "The shape doesn't fit its parts yet. Fix that first." : null;
  const servo = !isKit(project.parts) && project.parts.some((l) => l.partId === "servo-sg90");

  const download = async () => {
    setState({ is: "busy" });
    try {
      // The design as it is at the press.
      const doc = useProject.getState().project;
      const { styleId } = doc.shell;
      const coupons = await buildCouponsInWorker(doc);
      const zip = new JSZip();
      for (const f of couponFiles(styleId, coupons, isKit(doc.parts))) zip.file(f.name, f.data);
      zip.file("FIT-TEST.txt", couponGuide(styleId, coupons.map((c) => c.id), isKit(doc.parts)));
      const name = `poiara-${styleId}-fit-test.zip`;
      save(await zip.generateAsync({ type: "blob", compression: "DEFLATE" }), name);
      setState({ is: "saved", name });
    } catch (err) {
      setState({ is: "failed", why: (err instanceof Error ? err.message : String(err)).replace(/\.?$/, ".") });
    }
  };

  return (
    <section className="print-coupons" aria-labelledby="print-coupons-title">
      <h2 id="print-coupons-title">Try the fit first</h2>
      <p className="note">
        Small slices cut from your own bot: where the screen{servo ? ", the board and the servo sit" : " and the board sit"}. Print these before the full shell and try your parts in them. They are in the build pack too.
      </p>
      <button className="secondary" disabled={!!off || state.is === "busy"} onClick={download}>
        {state.is === "busy" ? "Cutting the pieces…" : "Download fit-test pieces"}
      </button>
      {off && <p className="note">{off}</p>}
      {state.is === "busy" && (
        <p className="note" role="status">
          This can take a minute.
        </p>
      )}
      {state.is === "saved" && (
        <p className="note" role="status">
          Saved {state.name}. FIT-TEST.txt inside says what to try in each piece.
        </p>
      )}
      {state.is === "failed" && (
        <p className="issue" role="alert">
          The fit-test pieces couldn&apos;t be made: {state.why} You can try again.
        </p>
      )}
    </section>
  );
}

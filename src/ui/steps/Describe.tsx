"use client";
import { useEffect } from "react";
import { useProject } from "@/model/store";
import { mapPrompt } from "@/ai/mapPrompt";
import { applyFeatures, applyStyle } from "./apply";

const EXAMPLES = [
  "A cute desk robot that shows the time, reminds me of things and nods when it's time",
  "A retro TV desk clock with a face that blinks",
  "A little reminder buddy that beeps and has a button to dismiss",
];

export function DescribeStep({ registerNext }: { registerNext: (fn: () => Promise<void>) => void }) {
  const prompt = useProject((s) => s.project.prompt);
  const set = useProject((s) => s.set);
  useEffect(() => {
    registerNext(async () => {
      const r = await mapPrompt(useProject.getState().project.prompt);
      applyStyle(r.styleId);
      applyFeatures(r.features.length ? r.features : ["clock", "face"]);
      useProject.getState().set({ unsupported: r.unsupported });
    });
    return () => registerNext(async () => {});
  }, [registerNext]);
  return (
    <section>
      <h1>What do you want to build?</h1>
      <p className="lede">Describe a small desk gadget in your own words. Poiara picks the features, the parts and a shape you can print.</p>
      <label className="field">
        <span>Describe your gadget</span>
        <textarea rows={5} value={prompt} onChange={(e) => set({ prompt: e.target.value })} placeholder="e.g. a small robot that shows the time and reminds me to drink water" />
      </label>
      <div className="examples">
        <span>Try:</span>
        {EXAMPLES.map((e) => (
          <button key={e} className="chip" onClick={() => set({ prompt: e })}>
            {e}
          </button>
        ))}
      </div>
    </section>
  );
}

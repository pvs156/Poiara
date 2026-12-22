"use client";
import { ChangeBanner } from "./ChangeBanner";
import { SubstituteRow } from "./SubstituteRow";

/** Everything this stream shows above the parts list. */
export function PartsTop() {
  return (
    <>
      <SubstituteRow />
      <ChangeBanner />
    </>
  );
}

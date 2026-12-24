import type { Metadata } from "next";
import { MakeGate } from "@/landing/MakeGate";
import { NewRelease } from "@/release/NewRelease";

export const metadata: Metadata = {
  title: "Make a robot",
  description: "Tell Poiara what should sit on your desk. It draws the robot as you talk, then takes you through printing, wiring and installing it.",
  alternates: { canonical: "/make" },
};

export default function MakePage() {
  return (
    <>
      <MakeGate />
      <NewRelease />
    </>
  );
}

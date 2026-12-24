import type { Metadata } from "next";
import { Landing } from "@/landing/Landing";

export const metadata: Metadata = {
  title: { absolute: "Poiara: from an idea to a robot that’s alive" },
  description: "Describe a robot. Poiara designs its body, plans its wiring and prepares its software. You print it and bring it to life.",
  alternates: { canonical: "/" },
};

export default function Home() {
  return <Landing />;
}

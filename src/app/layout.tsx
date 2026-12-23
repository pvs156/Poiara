import type { Metadata } from "next";
import { Geist, Geist_Mono, Geologica, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "./v1/styles";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const geologica = Geologica({ variable: "--font-geologica", subsets: ["latin"] });
const display = Instrument_Serif({ variable: "--font-display", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const labelMono = JetBrains_Mono({ variable: "--font-label", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Poiara: from an idea to a robot that’s alive",
  description: "Describe a robot. Poiara designs its body, plans its wiring and prepares its software. You print it and bring it to life.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geologica.variable} ${geistSans.variable} ${geistMono.variable} ${display.variable} ${labelMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

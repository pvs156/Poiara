import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif, JetBrains_Mono } from "next/font/google";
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

const display = Instrument_Serif({ variable: "--font-display", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const labelMono = JetBrains_Mono({ variable: "--font-label", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "Poiara · Print something that does something.",
  description: "Tell us what it should do. We work out the parts, the wiring and the code. You print it and put it together.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${labelMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

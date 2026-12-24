import type { Metadata } from "next";
import { Geist, Geist_Mono, Geologica, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { SITE_URL } from "@/site";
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

/** What every page shares. Each page gives its own title and description. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { template: "%s · Poiara", default: "Poiara" },
  openGraph: { type: "website", siteName: "Poiara" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geologica.variable} ${geistSans.variable} ${geistMono.variable} ${display.variable} ${labelMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

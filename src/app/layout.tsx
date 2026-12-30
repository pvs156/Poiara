import type { Metadata } from "next";
import localFont from "next/font/local";
import { SITE_URL } from "@/site";
import "./fonts.css";
import "./globals.css";
import "./v1/styles";

// Plain Latin, which every page loads first. The other letters are in ./fonts.css.
// Next names each typeface after its constant here, and ./fonts.css has to use the same name (a test checks).
const geologica = localFont({
  src: "./fonts/geologica-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geologica",
  declarations: [{ prop: "unicode-range", value: "U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist-mono",
  declarations: [{ prop: "unicode-range", value: "U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});

/** What every page shares. Each page gives its own title and description. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { template: "%s · Poiara", default: "Poiara" },
  openGraph: { type: "website", siteName: "Poiara" },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geologica.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}

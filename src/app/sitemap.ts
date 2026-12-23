import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { MetadataRoute } from "next";
import { SITE_URL } from "@/site";

export const dynamic = "force-static";

/** Every page there is, found when the site is built. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = readdirSync(join(process.cwd(), "src/app"), { recursive: true, encoding: "utf8" }).filter((f) => /(^|\/)page\.tsx$/.test(f));
  return pages.map((f) => dirname(f)).sort().map((dir) => ({ url: dir === "." ? SITE_URL : `${SITE_URL}/${dir}` }));
}

/**
 * Zod compiles its checks with new Function where it may. The site's Content-Security-Policy forbids that on the page
 * (scripts/write-headers.ts), and even trying shows up as a violation. Import this before anything that uses Zod.
 */
import { config } from "zod";

config({ jitless: true });

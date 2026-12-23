/** /version.json: which release the site is on. A tab that was opened before it compares (src/release/check.ts). */
import { RELEASE } from "@/release/check";

export const dynamic = "force-static";

export const GET = () => Response.json({ release: RELEASE });

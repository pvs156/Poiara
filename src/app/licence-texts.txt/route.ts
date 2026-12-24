/** /licence-texts.txt: every licence in full. A file of its own: as part of the page it made 40 inline scripts, too many for the content policy's line (scripts/write-headers.ts). */
import { licencesText } from "@/licences/text";

export const dynamic = "force-static";

export const GET = () => new Response(licencesText(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });

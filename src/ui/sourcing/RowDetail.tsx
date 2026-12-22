"use client";
import type { BomRow } from "@/derive/selectParts";
import { useProject } from "@/model/store";
import { partDrawing } from "@/sourcing/drawing";
import { specFor } from "@/sourcing/need";
import { SOLDER_TEXT } from "@/sourcing/solder";
import { SearchLinks } from "./SearchLinks";
import { SubstituteEntry } from "./SubstituteEntry";

/** What to buy, in a row's Details: the exact spec, a drawing, soldering, the searches and the alternative. */
export function RowDetail({ row }: { row: BomRow }) {
  const spec = specFor(useProject((s) => s.project), row.partId);
  return (
    <div className="src-detail" data-spec={row.partId}>
      {/* The drawing is made only from the catalogue's own numbers and labels (src/sourcing/drawing.ts). */}
      <div className="src-drawing" dangerouslySetInnerHTML={{ __html: partDrawing(row.partId) }} />
      <div className="src-spec">
        {spec && (
          <>
            <h3>Must match</h3>
            <ul>
              {spec.mustMatch.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <h3>Don&apos;t buy it if</h3>
            <ul>
              {spec.rejectIf.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            <p>
              <span className={`src-solder src-solder-${spec.solder}`}>{SOLDER_TEXT[spec.solder].badge}</span> {SOLDER_TEXT[spec.solder].note}
            </p>
          </>
        )}
        <p>
          <SearchLinks links={row.links} />
        </p>
      </div>
      <SubstituteEntry partId={row.partId} />
    </div>
  );
}

"use client";
import { useId, useMemo } from "react";
import { TEMPLATES, type Template } from "@/catalog/templates";
import { partsCost } from "@/templates/cost";
import { openTemplate } from "./openTemplate";
import { TemplateArt } from "./TemplateArt";

const DIFFICULTY: Record<Template["difficulty"], string> = { beginner: "Beginner", "some experience": "Some experience" };
const NOT_MEASURED = "estimate, not measured";
const range = (r: { min: number; max: number }) => `${r.min}–${r.max}`;

function TemplateCard({ template: t, onOpened }: { template: Template; onOpened?: () => void }) {
  const id = useId();
  const cost = useMemo(() => partsCost(t), [t]);
  const open = (tab: "bot" | "export") => {
    openTemplate(t, tab);
    onOpened?.();
  };
  return (
    <article className="lib-card" aria-labelledby={id}>
      <div className="lib-head">
        <TemplateArt template={t} />
        <div>
          <h3 id={id}>{t.name}</h3>
          <span className="lib-tag">Preview</span>
        </div>
      </div>
      <p className="lib-summary">{t.summary}</p>
      <div className="lib-actions">
        <button className="primary" aria-label={`Customize ${t.name}`} onClick={() => open("bot")}>
          Customize
        </button>
        <button className="secondary" aria-label={`Build ${t.name}`} onClick={() => open("export")}>
          Build
        </button>
      </div>
      <dl className="lib-facts">
        <div>
          <dt>Difficulty</dt>
          <dd>{DIFFICULTY[t.difficulty]}</dd>
        </div>
        <div>
          <dt>Cost</dt>
          <dd>{cost}</dd>
        </div>
        <div>
          <dt>Printing</dt>
          <dd>
            {range(t.printHours)} hours, {range(t.filamentGrams)} g of filament <small>({NOT_MEASURED})</small>
          </dd>
        </div>
        <div>
          <dt>Assembly</dt>
          <dd>
            {range(t.assemblyMinutes)} minutes <small>({NOT_MEASURED})</small>
          </dd>
        </div>
        <div>
          <dt>Connection</dt>
          <dd>{t.connectivity}</dd>
        </div>
        <div>
          <dt>You need</dt>
          <dd>
            <ul>
              {t.equipment.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </dd>
        </div>
      </dl>
      <p className="lib-evidence">No physical build recorded yet</p>
    </article>
  );
}

/** Every template as a card. `onOpened` runs after a card has opened its design. */
export function TemplateGrid({ onOpened }: { onOpened?: () => void }) {
  return (
    <div className="lib-grid">
      {TEMPLATES.map((t) => (
        <TemplateCard key={t.id} template={t} onOpened={onOpened} />
      ))}
    </div>
  );
}

/** The library in the empty state, under "Describe your bot". */
export function LibraryCards() {
  const id = useId();
  return (
    <>
      <div className="lib-room" aria-hidden />
      <section className="lib-shelf" aria-labelledby={id}>
        <h2 id={id}>Or start from a ready design</h2>
        <TemplateGrid />
      </section>
    </>
  );
}

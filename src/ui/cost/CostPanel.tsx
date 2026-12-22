"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { clearedPrice, withAmount, withExtra, withPrice, withPrinting, withSupplier, type AmountField } from "@/cost/edit";
import { formatUsd } from "@/cost/estimate";
import { FULL_MEANS, GROUP_LABEL, REMAINING_MEANS, RUNNING_MEANS, basisLine, headline, sourceText, storeName, subtotal, type Supplier } from "@/cost/text";
import type { CostEstimate, CostLine } from "@/cost/types";
import { useProject } from "@/model/store";
import type { ProjectDoc } from "@/model/project";
import type { Costs } from "@/model/v1/costs";
import { BudgetLine } from "./BudgetLine";
import { MoneyField } from "./MoneyField";
import { useEstimate } from "./useEstimate";

/** Saves a change to the open design's costs, from what it holds now. */
function edit(change: (costs: Costs | undefined) => Costs | undefined) {
  const { project, set } = useProject.getState();
  set({ costs: change(project.costs) });
}

const priceIn = (costs: Costs | undefined, key: string) => costs?.overrides?.[costs.supplier ?? "amazon"]?.[key];
const lineCost = (l: CostLine) => (l.fullCents === l.remainingCents ? formatUsd(l.fullCents ?? 0) : `Full ${formatUsd(l.fullCents ?? 0)} · Remaining ${formatUsd(l.remainingCents ?? 0)}`);

const priceLine = (l: CostLine, doc: ProjectDoc) => (l.unitCents === null ? sourceText(l, doc) : `${lineCost(l)} · ${sourceText(l, doc)}`);

/** One part: what is needed, whose price it is, and a box for the builder's own. */
function PartPrice({ line, doc }: { line: CostLine; doc: ProjectDoc }) {
  const box = useRef<HTMLInputElement>(null);
  const mine = priceIn(doc.costs, line.key);
  // A part sold by the pack or the bag, of a size nobody gave, is priced by the whole one. A price per piece is no example of that.
  const each = line.soldBy ? ` for a full ${line.soldBy}` : line.packSize > 1 ? `, per pack of ${line.packSize}` : line.qtyNeeded > 1 ? " each" : "";
  const toBuy = line.packSize === 1 ? "To buy" : line.soldBy === "bag" ? "Bags to buy" : "Packs to buy";
  const example = mine === undefined && line.unitCents !== null && !line.soldBy ? (line.unitCents / 100).toFixed(2) : undefined;
  return (
    <li className="cost-line">
      <div className="cost-line-main">
        <strong>{line.name}</strong>
        <span className="cost-hint">{`Need ${line.qtyNeeded} · Have or ordered ${line.qtyAcquired} · ${toBuy} ${line.packsToBuy}`}</span>
        <span className="cost-hint">{priceLine(line, doc)}</span>
        {line.note && <span className="cost-hint">{line.note}</span>}
      </div>
      <div className="cost-line-price">
        <MoneyField label={`Your price${each}`} name={`Your price${each} ${line.soldBy ? "of" : "for"} ${line.name}`} value={mine} placeholder={example} inputRef={box} onChange={(usd) => edit((c) => withPrice(c, line.key, usd))} />
        {mine !== undefined && (
          <button
            className="linkish cost-reset"
            aria-label={`Reset ${line.name} to catalogue`}
            // Keeps the keyboard in the box, so a message appearing there does not move this button from under the pointer.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              edit((c) => clearedPrice(c, line.key));
              box.current?.focus();
            }}
          >
            Reset to catalogue
          </button>
        )}
      </div>
    </li>
  );
}

/** One tool or supply the guide asks for: a tick if the builder has it, and what it costs if not. */
function ToolPrice({ line, doc }: { line: CostLine; doc: ProjectDoc }) {
  return (
    <li className="cost-line">
      <div className="cost-line-main">
        <strong>{line.name}</strong>
        <span className="cost-hint">{line.note}</span>
        <span className="cost-hint">{priceLine(line, doc)}</span>
        <label className="cost-tick">
          <input type="checkbox" aria-label={`I have this: ${line.name}`} checked={line.qtyAcquired > 0} onChange={(e) => edit((c) => withExtra(c, line.key, e.target.checked))} />
          I have this
        </label>
      </div>
      <div className="cost-line-price">
        <MoneyField label="Your price" name={`Your price for ${line.name}`} value={priceIn(doc.costs, line.key)} onChange={(usd) => edit((c) => withPrice(c, line.key, usd))} />
      </div>
    </li>
  );
}

/** A figure that stands for a whole row: the filament, the quote, shipping, tax. */
function Amount({ field, label, hint, costs }: { field: AmountField; label: string; hint?: string; costs: Costs | undefined }) {
  return <MoneyField label={label} value={costs?.[field]} hint={hint} onChange={(usd) => edit((c) => withAmount(c, field, usd))} />;
}

const PRINTING: { id: NonNullable<Costs["printing"]>; label: string }[] = [
  { id: "own", label: "My printer" },
  { id: "service", label: "Print service" },
  { id: "undecided", label: "Not decided" },
];

function Printing({ line, costs }: { line: CostLine; costs: Costs | undefined }) {
  const name = useId();
  const choice = costs?.printing ?? "undecided";
  return (
    <>
      <fieldset className="cost-choice">
        <legend className="cost-hint">How will you print the pieces?</legend>
        {PRINTING.map((p) => (
          <label key={p.id} className="cost-tick">
            <input type="radio" name={name} checked={choice === p.id} onChange={() => edit((c) => withPrinting(c, p.id))} />
            {p.label}
          </label>
        ))}
      </fieldset>
      {choice !== "undecided" && <p className="cost-hint">{line.note}</p>}
      {choice === "own" && <Amount key="own" field="spoolUsd" label="Filament price for 1 kg" costs={costs} />}
      {choice === "service" && <Amount key="service" field="serviceQuoteUsd" label="The service's quote" costs={costs} />}
    </>
  );
}

/** A group of lines behind its name and subtotal. Its lines are there only while it is open, so a closed group does not repeat the parts table. */
function Group({ title, note, startOpen = false, children }: { title: string; note: string; startOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details className="cost-group" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h3>{title}</h3>
        <span className="cost-hint">{note}</span>
      </summary>
      {open && children}
    </details>
  );
}

function Body({ doc, estimate: e }: { doc: ProjectDoc; estimate: CostEstimate }) {
  const { costs, region } = doc;
  const supplier = costs?.supplier ?? "amazon";
  const of = (group: CostLine["group"]) => e.lines.filter((l) => l.group === group);
  return (
    <>
      <p className="cost-headline" aria-live="polite">
        {headline(e)}
      </p>
      <BudgetLine doc={doc} estimate={e} />
      <p className="note">{basisLine(e, region)}</p>
      <dl className="cost-totals">
        <div>
          <dt>Full replacement</dt>
          <dd>
            <strong>{formatUsd(e.fullCents)}</strong>
            <span className="cost-hint">{FULL_MEANS}</span>
          </dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>
            <strong>{formatUsd(e.remainingCents)}</strong>
            <span className="cost-hint">{REMAINING_MEANS}</span>
          </dd>
        </div>
      </dl>
      {e.unknown.length > 0 && <p className="cost-unknown note">{`Not in the full total, because nobody has given a price: ${e.unknown.join(", ")}.`}</p>}
      <label className="region-pick">
        Prices from:{" "}
        <select value={supplier} onChange={(ev) => edit((c) => withSupplier(c, ev.target.value as Supplier))}>
          {(["amazon", "aliexpress"] as const).map((s) => (
            <option key={s} value={s}>
              {storeName(s, region)}
            </option>
          ))}
        </select>
      </label>
      <p className="note">Type what you really pay, in US dollars. Your prices are kept for each store. A part without one keeps the US reference price, if it has one.</p>
      {(["electronics", "connectors"] as const).map((g) => (
        <Group key={g} title={GROUP_LABEL[g]} note={subtotal(e, [g])}>
          <ul className="cost-lines">
            {of(g).map((l) => (
              <PartPrice key={`${supplier}-${l.key}`} line={l} doc={doc} />
            ))}
          </ul>
        </Group>
      ))}
      <Group title={GROUP_LABEL.tools} note={subtotal(e, ["tools"])} startOpen>
        <ul className="cost-lines">
          {of("tools").map((l) => (
            <ToolPrice key={`${supplier}-${l.key}`} line={l} doc={doc} />
          ))}
        </ul>
      </Group>
      <Group title={GROUP_LABEL.print} note={subtotal(e, ["print"])} startOpen>
        <Printing line={of("print")[0]} costs={costs} />
      </Group>
      <Group title="Shipping and tax" note={subtotal(e, ["shipping", "tax"])} startOpen>
        <div className="cost-pair">
          <Amount field="shippingUsd" label="Shipping" hint="Type 0 if it is free." costs={costs} />
          <Amount field="taxUsd" label="Tax" hint="Type 0 if there is none." costs={costs} />
        </div>
      </Group>
      <section className="cost-running">
        <h3>{GROUP_LABEL.recurring}</h3>
        <p className="cost-hint">{RUNNING_MEANS}</p>
        <ul>
          {of("recurring").map((l) => (
            <li key={l.key}>
              <strong>{l.name}.</strong> {l.note}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

/** Under the parts table: what the whole build costs, what is still unknown, and the builder's own prices. */
export function CostPanel() {
  const { doc, estimate } = useEstimate();
  const openId = useProject((s) => s.openId);
  const id = useId();
  return (
    <section className="cost-panel" aria-labelledby={id}>
      <h2 id={id}>What it costs</h2>
      {doc.parts.length ? <Body key={openId} doc={doc} estimate={estimate} /> : <p className="note">This bot has no parts yet, so there is nothing to price.</p>}
    </section>
  );
}

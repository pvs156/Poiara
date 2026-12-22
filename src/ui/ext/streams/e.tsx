"use client";
/** Stream E's extensions: the printer card and the fit-test pieces on Export, "My printer" in My Workshop. Owner: stream E. */
import { CouponsButton } from "../../print/CouponsButton";
import { PackLines } from "../../print/PackLines";
import { PrinterCard } from "../../print/PrinterCard";
import { PrinterMount } from "../../print/PrinterMount";
import { WorkshopPrinter } from "../../print/WorkshopPrinter";
import type { StreamExt } from "../types";

export const ext: StreamExt = {
  slots: { "export.top": PrinterCard, "export.packList": PackLines, "export.bottom": CouponsButton, "workshop.section": WorkshopPrinter },
  mount: PrinterMount,
};

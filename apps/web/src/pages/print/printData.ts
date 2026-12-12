// What a printout of a presentation reads (docs/printing.md): its event's details and the running order, gathered
// once from the editor's data, and the choices the print dialog keeps on this device.
import { entryText, type ItemSlides, type Overlay, type Presentation, type PresentationItem, type Slide } from '@gp/core';
import { useState } from 'react';
import type { EventPage } from '../calendar/data.ts';
import type { ReadDb } from '../../db/share.ts';
import { presentationPage } from '../../db/views.ts';

/** Körschema, for those who lead, or programblad, for the congregation. */
export type PrintKind = 'runSheet' | 'programme';
export type Paper = 'a5' | 'a4' | 'letter';

/** Millimetres to CSS pixels, as a printer takes them (96 to the inch). */
const MM = 96 / 25.4;

/** Each paper's size in CSS pixels and its margin: A5 narrower, to keep its small page for the text. */
export const PAPERS: Record<Paper, { width: number; height: number; margin: number; css: string }> = {
  a5: { width: 148 * MM, height: 210 * MM, margin: 36, css: '148mm 210mm' },
  a4: { width: 210 * MM, height: 297 * MM, margin: 64, css: '210mm 297mm' },
  letter: { width: 8.5 * 96, height: 11 * 96, margin: 64, css: '8.5in 11in' },
};

interface PrintItem {
  id: string;
  type: PresentationItem['type'];
  title: string;
  note: string | null;
  /** The overlay it switches on, by name. */
  overlay: string | null;
  /** A song's or a Bible reading's text as its slides have it, each with its part's label. */
  /** Its slides' texts; a Bible reading's with its verses, for their numbers. */
  texts: { key: string; label: string | null; text: string; verses: Slide['verses'] | null }[];
  /** A song's credits, as its slides show them. */
  credits: string | null;
}

export interface PrintSource {
  title: string;
  date: string | null;
  time: string | null;
  description: string | null;
  /** The event's note, for those in the church only. */
  note: string | null;
  /** Who does what, the empty tasks left out: on paper it is too late to fill them. */
  people: { name: string; who: string }[];
  items: PrintItem[];
}

/**
 * The printout's content: the event's details where it has one, the presentation's own where not; an event without a
 * presentation is its details alone, with no items.
 */
export function printSource(p: Presentation | null, event: EventPage | null, items: PresentationItem[], slides: Map<string, ItemSlides>, overlays: Overlay[]): PrintSource {
  return {
    title: p?.name ?? event?.title ?? '',
    date: event ? event.date : (p?.eventDate ?? null),
    time: event ? event.time : (p?.time ?? null),
    description: (event ? event.description : p?.description) || null,
    note: event?.note || null,
    people: (event?.fields ?? []).filter((f) => f.entries.length).map((f) => ({ name: f.name, who: f.entries.map(entryText).join(', ') })),
    items: items.map((item) => {
      const shown = item.type === 'song' || item.type === 'bible' ? (slides.get(item.id)?.slides ?? []).filter((s) => s.text.trim()) : [];
      return {
        id: item.id,
        type: item.type,
        title: item.title,
        note: item.note || null,
        overlay: item.overlayId ? (overlays.find((o) => o.id === item.overlayId)?.title ?? null) : null,
        texts: shown.map((s) => ({ key: s.key, label: s.label?.text ?? null, text: s.text, verses: s.verses ?? null })),
        credits: shown.find((s) => s.credits)?.credits ?? null,
      };
    }),
  };
}

/**
 * An event's printout, from its own page (Lars, 2026-12-12: likely the most common way to print): its presentation's
 * running order read first, where it has one.
 */
export async function eventPrintSource(db: ReadDb, event: EventPage): Promise<PrintSource> {
  const shown = event.presentation ? await presentationPage(db, event.presentation.id) : null;
  return shown?.presentation ? printSource(shown.presentation, event, shown.items, shown.slides, shown.overlays) : printSource(null, event, [], new Map(), []);
}

export interface PrintChoices {
  kind: PrintKind;
  paper: Paper;
  /** A programblad's song and Bible texts; without them, their titles only. */
  texts: boolean;
}

const KEY = 'print:choices';
const FIRST: PrintChoices = { kind: 'runSheet', paper: 'a5', texts: true };

function stored(): PrintChoices {
  try {
    return { ...FIRST, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PrintChoices>) };
  } catch {
    return FIRST;
  }
}

/** The dialog's choices, kept on this device for the next printout (Lars, 2026-12-11: "Valet sparas till nästa gång"). */
export function usePrintChoices(): [PrintChoices, (change: Partial<PrintChoices>) => void] {
  const [choices, setChoices] = useState(stored);
  const change = (c: Partial<PrintChoices>) =>
    setChoices((before) => {
      const next = { ...before, ...c };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // no storage: the choices hold until the dialog closes
      }
      return next;
    });
  return [choices, change];
}

// What a printout of a presentation reads (docs/printing.md): its event's details and the running order, gathered
// once from the editor's data, and the choices the print dialog keeps on this device.
import { entryText, type ItemSlides, type Overlay, type Presentation, type PresentationItem } from '@gp/core';
import { useState } from 'react';
import type { EventPage } from '../calendar/data.ts';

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
  texts: { key: string; label: string | null; text: string }[];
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

/** The printout's content: the event's details where it has one, the presentation's own where not. */
export function printSource(p: Presentation, event: EventPage | null, items: PresentationItem[], slides: Map<string, ItemSlides>, overlays: Overlay[]): PrintSource {
  return {
    title: p.name,
    date: event ? event.date : p.eventDate,
    time: event ? event.time : p.time,
    description: (event ? event.description : p.description) || null,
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
        texts: shown.map((s) => ({ key: s.key, label: s.label?.text ?? null, text: s.text })),
        credits: shown.find((s) => s.credits)?.credits ?? null,
      };
    }),
  };
}

export interface PrintChoices {
  kind: PrintKind;
  paper: Paper;
  /** A körschema's comments under its points. */
  comments: boolean;
  /** A programblad's song and Bible texts; without them, their titles only. */
  texts: boolean;
}

const KEY = 'print:choices';
const FIRST: PrintChoices = { kind: 'runSheet', paper: 'a5', comments: true, texts: true };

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

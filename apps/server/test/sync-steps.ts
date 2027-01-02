// The steps the sync properties (sync-properties.test.ts) generate and play: edits on three devices, from a small pool
// of ids so they collide, and the network failing between them. fast-check shrinks a failing list to the steps that matter.
import * as fc from 'fast-check';
import { blankPage, type MutatorArgs, type MutatorName } from '@gp/core';
import type { Device, Harness } from './harness.ts';

const items = ['I1', 'I2', 'I3', 'I4', 'I5'];
const presentations = ['P', 'Q'];
const songs = ['S1', 'S2', 'S3', 'S4'];
const parts = ['SP1', 'SP2', 'SP3', 'SP4'];
const langs = ['uk', 'am'];
const slides = ['CS1', 'CS2'];
const elements = ['a', 'b', 'c'];
const events = ['E1', 'E2'];
const fields = ['F1', 'F2', 'F3'];

/** A mutation as generated; `reorderItems` names its order by a rotation, resolved against the device's items. */
type Edit = { [N in MutatorName]: { name: N; args: MutatorArgs<N> } }[MutatorName] | { name: 'reorder'; presentationId: string; rotate: number; reverse: boolean };

export type Step =
  | { kind: 'edit'; device: number; edit: Edit }
  | { kind: 'online' | 'offline' | 'sync' | 'push' | 'pull' | 'losePush' | 'losePull' | 'pushTwice'; device: number }
  | { kind: 'restart' };

const pick = (xs: string[]) => fc.constantFrom(...xs);
// Text as people write it, with the odd emoji and accent, sometimes empty or blank (refused: still a step).
const text = fc.oneof(fc.constantFrom('Lovsång', 'Predikan', 'Kyrkkaffe', ' ', ''), fc.string({ unit: 'grapheme', maxLength: 12 }));
const at = fc.integer({ min: 1_800_000_000_000, max: 1_800_100_000_000 });
const after = fc.option(pick(items), { nil: null });
/** A slideshow's one page, with some of the texts. */
const slidePages = fc.uniqueArray(fc.record({ id: pick(elements), text }), { maxLength: 3, selector: (e) => e.id }).map((texts) => [
  { ...blankPage(), elements: texts.map((t) => ({ ...t, kind: 'text' as const, x: 0, y: 0, w: 800, h: 160, size: 96, bold: false, italic: false, align: 'center' as const, color: null })) },
]);
const slideText = fc.record({ kind: fc.constant('slide' as const), ownerId: pick(slides), elementId: pick(elements), lang: pick(langs), content: text, sourceText: text });

const edit: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ itemId: pick(items), presentationId: pick(presentations), songId: pick(songs), afterItemId: after }).map((args) => ({ name: 'addSongToPresentation' as const, args })),
  fc.record({ itemId: pick(items), presentationId: pick(presentations), title: text, afterItemId: after }).map((args) => ({ name: 'addHeaderToPresentation' as const, args })),
  fc.record({ itemId: pick(items) }).map((args) => ({ name: 'removeItem' as const, args })),
  fc.record({ itemId: pick(items), by: fc.integer({ min: -2, max: 2 }) }).map((args) => ({ name: 'moveItem' as const, args })),
  fc.record({ presentationId: pick(presentations), rotate: fc.nat(4), reverse: fc.boolean() }).map((r) => ({ name: 'reorder' as const, ...r })),
  fc.record({ itemId: pick(items), title: text }).map((args) => ({ name: 'renameItem' as const, args })),
  fc.record({ itemId: pick(items), note: fc.option(text, { nil: null }) }).map((args) => ({ name: 'setItemNote' as const, args })),
  fc.record({ id: pick(presentations), name: text }).map((args) => ({ name: 'createPresentation' as const, args })),
  fc.record({ id: pick(presentations), name: text }).map((args) => ({ name: 'renamePresentation' as const, args })),
  fc.record({ id: pick(presentations), at }).map((args) => ({ name: 'trashPresentation' as const, args })),
  fc.record({ id: pick(presentations) }).map((args) => ({ name: 'restorePresentation' as const, args })),
  fc.record({ id: pick(presentations) }).map((args) => ({ name: 'purgePresentation' as const, args })),
  fc.record({ id: pick(songs), name: text }).map((args) => ({ name: 'updateSong' as const, args })),
  fc.record({ id: pick(songs), at }).map((args) => ({ name: 'trashSong' as const, args })),
  fc.record({ id: pick(songs) }).map((args) => ({ name: 'restoreSong' as const, args })),
  fc.record({ id: pick(parts), songId: pick(songs), labelText: fc.option(fc.constantFrom('Vers', 'Refräng', ' vers'), { nil: null }), content: text }).map((args) => ({ name: 'addSongPart' as const, args })),
  fc.record({ id: pick(parts), content: text }).map((args) => ({ name: 'updateSongPart' as const, args })),
  fc.record({ id: pick(parts) }).map((args) => ({ name: 'removeSongPart' as const, args })),
  fc.record({ id: pick(parts), toIndex: fc.nat(3) }).map((args) => ({ name: 'moveSongPart' as const, args })),
  fc.record({ partId: pick(parts), lang: pick(langs), content: text, sourceText: text }).map((args) => ({ name: 'setPartTranslation' as const, args })),
  fc.record({ partId: pick(parts), lang: pick(langs), content: text, sourceText: text }).map((args) => ({ name: 'confirmPartTranslation' as const, args })),
  fc
    .record({ songId: pick(songs), lang: pick(langs), parts: fc.array(fc.record({ partId: pick(parts), content: text, sourceText: text }), { minLength: 1, maxLength: 3 }) })
    .map((args) => ({ name: 'pasteTranslation' as const, args })),
  fc.record({ id: pick(slides), name: text, pages: slidePages, at }).map((args) => ({ name: 'createCustomSlide' as const, args })),
  fc.record({ id: pick(slides), pages: slidePages, copies: fc.array(fc.record({ from: pick(elements), to: pick(elements) }), { maxLength: 2 }), at }).map((args) => ({ name: 'updateCustomSlide' as const, args })),
  fc.record({ id: pick(slides), pageSeconds: fc.constantFrom(3, 8, 600, null), at }).map((args) => ({ name: 'updateCustomSlide' as const, args })),
  fc.record({ id: pick(slides), at }).map((args) => ({ name: 'trashCustomSlide' as const, args })),
  fc.record({ id: pick(slides) }).map((args) => ({ name: 'purgeCustomSlide' as const, args })),
  slideText.chain((t) => fc.option(text, { nil: undefined }).map((replaces) => ({ name: 'setTextTranslation' as const, args: { ...t, replaces } }))),
  slideText.map((args) => ({ name: 'confirmTextTranslation' as const, args })),
  fc.record({ lang: pick(langs) }).map((args) => ({ name: 'addTranslationLanguage' as const, args })),
  fc.record({ lang: pick(langs) }).map((args) => ({ name: 'removeTranslationLanguage' as const, args })),
  fc.record({ text: fc.constantFrom('Jul', 'jul', 'Påsk'), color: fc.constantFrom('#ff0000', '#00ff00') }).map((args) => ({ name: 'createLabel' as const, args })),
  fc.record({ id: pick(events), title: text, date: fc.constantFrom('2026-12-20', '2026-12-24'), at }).map((args) => ({ name: 'createEvent' as const, args })),
  fc.record({ id: pick(events), title: text, at }).map((args) => ({ name: 'updateEvent' as const, args })),
  fc.record({ id: pick(events), at }).map((args) => ({ name: 'trashEvent' as const, args })),
  fc.record({ id: pick(events) }).map((args) => ({ name: 'restoreEvent' as const, args })),
  fc.record({ id: pick(fields), eventId: pick(events), name: fc.constantFrom('Predikant', 'Ljud') }).map((args) => ({ name: 'addEventField' as const, args })),
  fc.record({ id: pick(fields), entries: fc.array(fc.record({ text }), { maxLength: 2 }) }).map((args) => ({ name: 'updateEventField' as const, args })),
  fc.record({ id: pick(fields) }).map((args) => ({ name: 'removeEventField' as const, args })),
);

/**
 * A list of steps. `restart` only where the adapter can do one; `losePull: false` keeps every device's rows as they
 * would be without the faults, which a comparison with a run without them needs.
 */
export function steps(opts: { restart: boolean; losePull: boolean }, maxLength: number): fc.Arbitrary<Step[]> {
  const device = fc.nat(2);
  const kinds = ['online', 'offline', 'sync', 'push', 'pull', 'losePush', 'pushTwice', ...(opts.losePull ? ['losePull'] : [])] as const;
  const net = fc.constantFrom(...kinds) as fc.Arbitrary<Exclude<Step['kind'], 'edit' | 'restart'>>;
  const step: fc.Arbitrary<Step> = fc.oneof(
    { weight: 6, arbitrary: fc.record({ kind: fc.constant('edit' as const), device, edit }) },
    { weight: 4, arbitrary: fc.record({ kind: net, device }) },
    ...(opts.restart ? [{ weight: 1, arbitrary: fc.constant({ kind: 'restart' as const }) }] : []),
  );
  return fc.array(step, { minLength: 1, maxLength });
}

/** Errors the steps make on purpose (a restart resets the connections kept open); any other a sync rejects with is a failure. */
const INJECTED = ['offline', 'response lost', 'fetch failed'];

/** Runs a request that the injected faults may fail; rethrows anything else. */
export async function tolerate(run: () => Promise<void>) {
  try {
    await run();
  } catch (e) {
    if (!INJECTED.some((m) => String((e as Error).message).includes(m))) throw e;
  }
}

/** Runs a mutation on a device; a refusal there must be the core's (`code`), never a crash. */
async function mutate(d: Device, e: Edit) {
  let name: MutatorName = e.name as MutatorName;
  let args: unknown = (e as { args?: unknown }).args;
  if (e.name === 'reorder') {
    const own = (await d.client.dump()).presentation_items.filter((r) => r.presentation_id === e.presentationId);
    const ids = own.toSorted((a, b) => Number(a.sort) - Number(b.sort)).map((r) => String(r.id));
    const turned = [...ids.slice(e.rotate % (ids.length || 1)), ...ids.slice(0, e.rotate % (ids.length || 1))];
    [name, args] = ['reorderItems', { presentationId: e.presentationId, itemIds: e.reverse ? turned.toReversed() : turned }];
  }
  try {
    await d.client.mutate(name, args as never);
  } catch (err) {
    if (typeof (err as { code?: unknown }).code !== 'string') throw err;
  }
}

/** Plays the steps in order; with `faults: false`, a lost push response and a push sent twice are not. */
export async function play(h: Harness, ds: Device[], list: Step[], faults = true) {
  for (const s of list) {
    if (s.kind === 'restart') {
      await h.restart!();
      continue;
    }
    const d = ds[s.device]!;
    if (s.kind === 'edit') await mutate(d, s.edit);
    else if (s.kind === 'online' || s.kind === 'offline') d.net.online = s.kind === 'online';
    else if (s.kind === 'losePush') d.net.loseNextPushResponse = faults;
    else if (s.kind === 'losePull') d.net.loseNextPullResponse = true;
    else if (s.kind === 'pushTwice') d.net.sendNextPushTwice = faults;
    else {
      const kind = s.kind;
      await tolerate(() => d.client[kind]());
    }
  }
}

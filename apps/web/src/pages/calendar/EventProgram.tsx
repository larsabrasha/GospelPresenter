import { CLASSIC, type PresentationItem } from '@gp/core';
import { useState } from 'react';
import { useDataReading, useDb } from '../../db/react.tsx';
import { listTemplates } from '../../db/queries.ts';
import { presentationPage, PRESENTATION_PAGE_READS } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { leaveWhenSaved } from '../../leaving.ts';
import { addAfter } from '../../live/liveList.ts';
import { removeItemsAsk } from '../../live/removeItem.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { CAPTION } from '../../ui/Group.tsx';
import { ChevronRightIcon } from '../../ui/icons.tsx';
import { href } from '../../ui/router.ts';
import type { ItemMenuSource } from '../live/ItemContextMenu.tsx';
import { RunningOrder } from '../live/RunningOrder.tsx';
import { songPage } from '../live/songPage.ts';
import { AddItemDialog, type AddChoice, type AddKind } from '../presentation-editor/AddItemDialog.tsx';
import { useItemTexts } from '../presentation-editor/HeaderDialog.tsx';
import type { EventPage } from './data.ts';
import { useNewPresentationFor } from './NewPresentationFor.tsx';
import { ProgramEmpty } from './ProgramEmpty.tsx';

/**
 * Öppna presentation ›, on to the slides: by the Program's heading, as iOS puts "Visa alla" (Lars, 2026-11-30, variant
 * E of a mockup), a way on rather than a row of the list; a small tinted button, as Hantera mallar by its caption, so it
 * stands out from the heading (Lars, 2026-12-13).
 */
const openPresentation = (id: string) => (
  <AppButton variant="secondary" href={href({ page: 'presentation', id })} className="h-8! touch:h-11! px-3! text-[13px] inline-flex items-center gap-1">
    {t('event.openPresentation')}
    <ChevronRightIcon className="size-3.5" />
  </AppButton>
);

/**
 * An event's Program (Lars, 2026-11-29: planning writes the order of the service, edited as in the presentation): its
 * presentation's running order, the same list the presentation's page has (RunningOrder): Lägg till's every kind
 * through the same dialogs, rows dragged into order, each row's … (Lägg till efter, Kommentar, Arrangemang, Markera,
 * Ta bort). It is the presentation's own running order, not a list of its own: the first item added makes the
 * presentation, named for the event and linked; Börja från en mall… starts it from a presentation template instead.
 * Öppna presentation goes on to its slides, where a picture item's pictures are edited. Empty, it says what belongs
 * here (ProgramEmpty).
 */
export function EventProgram({ page }: { page: EventPage }) {
  const db = useDb();
  const trySave = useTrySave();
  const { dialog, ask } = useConfirm();
  // The presentation made here a moment ago, before the event's page has read it.
  const [made, setMade] = useState<string | null>(null);
  // Forgotten once the page has read it, so a presentation sent to the trash later leaves the Program empty.
  if (made && page.presentation?.id === made) setMade(null);
  const presentationId = page.presentation?.id ?? made;
  const data = useDataReading((d) => (presentationId ? presentationPage(d, presentationId) : Promise.resolve(null)), [presentationId ?? ''], PRESENTATION_PAGE_READS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ticking, setTicking] = useState(false);
  const [tickFirst, setTickFirst] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ presentationId: string; after: string | null; kind: AddKind } | null>(null);
  // What is added is selected, so the next addition follows it, Lägg till efter's item too: several keep their order.
  const added = (itemId: string) => {
    setSelectedId(itemId);
    setAdding((a) => a && { ...a, after: null });
  };
  const texts = useItemTexts(presentationId ?? '', added);
  const fromTemplate = useNewPresentationFor(page, false);
  // Börja från en mall… only where there is one to pick: without, it made an empty presentation and seemed to do nothing.
  const hasTemplates = !!useDataReading(listTemplates, [], ['presentations'])?.length;
  const items = data?.items ?? [];
  /** The presentation to add to: the event's, or a new one, named for the event and linked. */
  const ensure = async (): Promise<string | null> => {
    if (presentationId) return presentationId;
    const id = newId();
    const name = page.title.trim() || t('presentations.defaultName');
    if (!(await trySave(db.mutate('createPresentationForEvent', { eventId: page.id, presentationId: id, name, at: Date.now() })))) return null;
    setMade(id);
    return id;
  };
  // Where an addition goes (Lars, 2026-11-29): after the item Lägg till efter names, else after the selected one, else
  // last; the core's rule with nothing presented and no last addition of its own to follow.
  const afterFor = (chosen: string | null) => addAfter({ order: items.map((i) => i.id), shownId: null, lastAddedId: null, chosenId: chosen, selectedId });
  /** A choice of Lägg till, or of a row's Lägg till efter: a heading is named at once, a kind opens its dialog. */
  const choose = async (afterId: string | null, choice: AddChoice) => {
    const id = await ensure();
    if (!id) return;
    if (choice === 'header') texts.addHeader({ afterItemId: afterFor(afterId) });
    else setAdding({ presentationId: id, after: afterId, kind: choice });
  };
  const remove = async (item: PresentationItem) => {
    const ok = await ask(await removeItemsAsk(db, [item], menuSource.songs));
    if (ok) await trySave(db.mutate('removeItem', { itemId: item.id }));
  };
  const menuSource: ItemMenuSource = {
    songs: data?.songs ?? new Map(),
    arrangements: data?.arrangements ?? [],
    overlays: data?.overlays ?? [],
    shownId: null,
    editHref: (item) => {
      const route = data && songPage(item, data.songs);
      return route ? href(route) : undefined;
    },
    // A picture item's pictures are edited beside its slides, in the presentation.
    onEditImages: () => presentationId && void leaveWhenSaved(() => window.location.assign(href({ page: 'presentation', id: presentationId }))),
    onAddAfter: (item, choice) => void choose(item.id, choice),
    ...texts.menu,
    onTick: (item) => {
      setTickFirst(item.id);
      setTicking(true);
    },
    onRemove: (item) => void remove(item),
  };
  // Nothing in it yet, once read: the empty Program (ProgramEmpty).
  const empty = items.length === 0 && (!presentationId || data !== undefined);
  return (
    <section aria-label={t('event.program')} className="space-y-1.5">
      {dialog}
      <div className="flex items-center justify-between pr-4">
        <h2 className={CAPTION}>{t('event.program')}</h2>
        {presentationId && openPresentation(presentationId)}
      </div>
      {empty && <ProgramEmpty onAdd={(choice) => void choose(null, choice)} onTemplate={presentationId || !hasTemplates ? null : fromTemplate.start} />}
      {/* A white card as Medverkande's; nothing here cuts what overflows: Lägg till's menu reaches past it when it is short. */}
      {!empty && (
      <div className="rounded-xl bg-surface border-[0.5px] border-separator flex flex-col">
        <RunningOrder
          scrolls={false}
          inCard
          items={items}
          slides={data?.slides ?? new Map()}
          selectedId={selectedId}
          shownId={null}
          onSelect={setSelectedId}
          onAdd={(choice) => void choose(null, choice)}
          menuSource={menuSource}
          ticking={ticking}
          tickFirst={tickFirst}
          onTicking={(on) => {
            setTicking(on);
            if (!on) setTickFirst(null);
          }}
          overlays={data?.overlays ?? []}
        />
      </div>
      )}
      {texts.dialogs}
      {fromTemplate.picker}
      {adding && (
        <AddItemDialog
          presentationId={adding.presentationId}
          afterItemId={afterFor(adding.after)}
          kind={adding.kind}
          theme={data?.theme ?? CLASSIC}
          items={items}
          onAdded={added}
          onClose={() => setAdding(null)}
        />
      )}
    </section>
  );
}

import type { Presentation } from '@gp/core';
import { useState } from 'react';
import { useDb } from '../../db/react.tsx';
import { recentTemplates } from '../../db/queries.ts';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { navigate } from '../../ui/router.ts';
import { TemplatePicker } from '../TemplatePicker.tsx';

/**
 * Skapa presentation for an event (docs/planning.md, "The link"): the presentation templates to start from when there
 * are any, as Ny presentation offers them, else an empty one at once; named for the event, linked, then opened (not
 * with `open` false: the event's Program stays where it is). The templates are read on the tap, not by every row of a
 * list.
 */
export function useNewPresentationFor(e: { id: string; title: string }, open = true) {
  const db = useDb();
  const trySave = useTrySave();
  const [templates, setTemplates] = useState<Presentation[] | null>(null);
  const make = async (template: Presentation | null) => {
    setTemplates(null);
    const presentationId = newId();
    const name = e.title.trim() || t('presentations.defaultName');
    const from = template ? { template: template.id } : {};
    if ((await trySave(db.mutate('createPresentationForEvent', { eventId: e.id, presentationId, name, ...from, at: Date.now() }))) && open) navigate({ page: 'presentation', id: presentationId });
  };
  const start = async () => {
    const found = await recentTemplates(db);
    if (found.length) setTemplates(found);
    else await make(null);
  };
  const picker = templates && <TemplatePicker templates={templates} manage={false} onPick={(tp) => void make(tp)} onClose={() => setTemplates(null)} />;
  return { start: () => void start(), picker };
}

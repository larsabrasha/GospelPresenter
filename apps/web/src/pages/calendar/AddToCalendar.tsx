import type { Presentation } from '@gp/core';
import { useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { newId } from '../../ids.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useTrySave } from '../../ui/AutoSave.tsx';
import { SMALL_ACTION } from '../../ui/Group.tsx';
import { CalendarIcon } from '../../ui/icons.tsx';
import { markCreated } from '../../ui/justCreated.ts';
import { navigate } from '../../ui/router.ts';

/**
 * Lägg i kalendern (docs/planning.md, "The link"), in a presentation's info sheet when it has a date and no event: a new
 * event of its name, date, time and place, linked and opened. The event it has is shown by EventInfo.
 */
export function AddToCalendar({ presentation: p, manage }: { presentation: Presentation; manage: boolean }) {
  const db = useDb();
  const trySave = useTrySave();
  if (!manage || !p.eventDate) return null;
  return (
    <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-[1.375rem] bg-sheet-cell">
      <span className="text-xs text-stone-500 dark:text-stone-400">{t('presentation.notInCalendar')}</span>
      <AppButton
        variant="plain"
        className={SMALL_ACTION}
        onClick={async () => {
          const id = newId();
          if (!(await trySave(db.mutate('createEventFromPresentation', { presentationId: p.id, eventId: id, at: Date.now() })))) return;
          markCreated(id); // the focus on its heading (EventHeader)
          navigate({ page: 'event', id });
        }}
      >
        <CalendarIcon className="size-3.5" />
        {t('presentation.addToCalendar')}
      </AppButton>
    </div>
  );
}

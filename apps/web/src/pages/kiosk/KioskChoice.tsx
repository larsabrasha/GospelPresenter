import { useState } from 'react';
import { kioskChoice, type Presentation } from '@gp/core';
import { useData } from '../../db/react.tsx';
import { startPage } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { localDate } from '../../live/ccli.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Group } from '../../ui/Group.tsx';
import { loadingText } from '../../ui/playful.ts';

/** When a presentation's event is, as the choice shows it: the time alone today, else the date and the time. */
function whenOf(p: Presentation, today: string): string {
  if (!p.eventDate) return '';
  return p.eventDate === today ? (p.time ?? '') : [p.eventDate, p.time].filter(Boolean).join(' ');
}

/**
 * What a kiosk is to present (spec 04 §12): today's presentation nearest in time as one large button, its name and
 * time on it, and Visa fler under it, which opens every presentation, upcoming first; with no event today, the list at
 * once. `onChoose` sends the choice to the kiosk.
 */
export function KioskChoice({ onChoose }: { onChoose: (p: Presentation) => void }) {
  // The day and the minute when the page opened: the choice does not move under a finger.
  const [{ today, minutes }] = useState(() => {
    const now = new Date();
    return { today: localDate(now), minutes: now.getHours() * 60 + now.getMinutes() };
  });
  const page = useData((db) => startPage(db, today), [today]);
  const [more, setMore] = useState(false);
  if (!page) return <div className="loading-line px-4 py-4 text-stone-400">{loadingText()}</div>;
  const { first, all } = kioskChoice(page.months.flatMap((m) => m.rows), page.undated, today, minutes);
  return (
    <div className="space-y-6">
      {first && (
        <AppButton variant="primary" filled className="w-full flex flex-col items-center gap-1 py-5! text-lg" onClick={() => onChoose(first)} data-testid="kiosk-first">
          <span className="font-semibold">{first.name}</span>
          {first.time && <span className="text-sm opacity-80">{first.time}</span>}
        </AppButton>
      )}
      {first && !more ? (
        <div className="flex justify-center">
          <AppButton variant="secondary" onClick={() => setMore(true)}>
            {t('common.showMore')}
          </AppButton>
        </div>
      ) : (
        <Group>
          <ul aria-label={t('kiosk.page.all')} className="flex flex-col [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
            {all.map((p) => (
              <li key={p.id}>
                <AppButton variant="plain" className="flex items-center gap-3 w-full px-4 min-h-12 py-2 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]" onClick={() => onChoose(p)}>
                  <span className="flex-1 min-w-0 truncate">{p.name}</span>
                  <span className="text-sm text-stone-500 dark:text-stone-400 shrink-0">{whenOf(p, today)}</span>
                </AppButton>
              </li>
            ))}
          </ul>
        </Group>
      )}
    </div>
  );
}

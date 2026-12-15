import { useState } from 'react';
import { kioskChoice, type Presentation } from '@gp/core';
import { useData } from '../../db/react.tsx';
import { startPage } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import { localDate } from '../../live/ccli.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { ListLinkRow, ListSection } from '../../ui/List.tsx';
import { loadingText } from '../../ui/playful.ts';
import { byWeek, groupTitle } from '../calendar/week.ts';
import { fullDate } from '../dashboard.ts';
import { DateTile, withToday } from '../StartRows.tsx';

/**
 * Every presentation as the start page lists its events (Lars, 2026-12-15): a heading per week, Utan datum last, and
 * each row with its date tile, its name, and its time and place under it, "Idag" first on today's.
 */
function ChoiceList({ rows, today, onChoose }: { rows: Presentation[]; today: string; onChoose: (p: Presentation) => void }) {
  const weeks = byWeek(rows.map((p) => ({ p, date: p.eventDate })));
  return (
    <div className="space-y-5" aria-label={t('kiosk.page.all')} role="group">
      {weeks.map((w) => (
        <ListSection key={w.monday} title={groupTitle(w.monday, today)}>
          {w.rows.map(({ p }) => (
            <ListLinkRow
              key={p.id}
              onClick={() => onChoose(p)}
              start={<DateTile date={p.eventDate} month={false} />}
              title={p.name}
              subtitle={withToday(p.eventDate === today, p.time, p.location)}
              subtitleTitle={p.eventDate ? fullDate(p.eventDate) : undefined}
            />
          ))}
        </ListSection>
      ))}
    </div>
  );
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
        // As tall as its name and time, which a pill's fixed height cut off; a long name wraps.
        <AppButton variant="primary" filled className="w-full flex flex-col items-center gap-1 py-5! h-auto! whitespace-normal! rounded-2xl! text-lg" onClick={() => onChoose(first)} data-testid="kiosk-first">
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
        <ChoiceList rows={all} today={today} onChoose={onChoose} />
      )}
    </div>
  );
}

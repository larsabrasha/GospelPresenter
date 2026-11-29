import { FIELD_RULES, listThemes, PLAYFUL_THEME_IDS, type Presentation } from '@gp/core';
import { ownThemes } from '../../db/queries.ts';
import { useData, useDataReading, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AutoSaveField, useTrySave } from '../../ui/AutoSave.tsx';
import { Group, GROUP_ROW, PopUp } from '../../ui/Group.tsx';
import { playful } from '../../ui/playful.ts';
import { themeName } from '../../themes.ts';
import { CALENDAR_READS, presentationEvent } from '../calendar/data.ts';

/** A date's or a time's value at the right of its row, in a grey pill, as Calendar shows one. */
const PILL = 'h-9 px-3 rounded-lg bg-raised dark:bg-raised-2 tabular-nums outline-none focus:ring-2 focus:ring-sky-500 dark:scheme-dark';

/** A presentation's theme, the organisation's default first (`''`); in the info sheet's edit mode. */
function ThemePopUp({ value, onChange }: { value: string; onChange: (themeId: string) => void }) {
  const own = useData(ownThemes, []);
  return (
    <PopUp aria-label={t('presentation.theme')} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t('presentation.themeDefault')}</option>
      {listThemes(own ?? [])
        // The Terminal theme only while Lekfullt läge is on, or where it is chosen (ui/playful.ts).
        .filter((th) => !PLAYFUL_THEME_IDS.has(th.id) || playful() || th.id === value)
        .map((th) => (
          <option key={th.id} value={th.id}>
            {themeName(th)}
          </option>
        ))}
    </PopUp>
  );
}

/**
 * The info sheet's edit mode, behind its pen (Lars, 2026-11-29: "we'll try our way"), as fields that save as they are
 * changed. What is edited there is the event (EventInfo's EventForm, its title the presentation's name); the
 * presentation's own is its theme. One without an event has its own name and description, and a date to give, which
 * makes its event.
 */
export function InfoEdit({ presentation: p }: { presentation: Presentation }) {
  const db = useDb();
  const trySave = useTrySave();
  const event = useDataReading((d) => presentationEvent(d, p.id), [p.id], CALENDAR_READS);
  const save = (args: { name?: string; eventDate?: string | null; description?: string | null; themeId?: string | null }) =>
    trySave(db.mutate('updatePresentation', { id: p.id, ...args }));
  const theme = (
    <Group>
      <label className={GROUP_ROW}>
        <span className="shrink-0">{t('presentation.theme')}</span>
        <ThemePopUp value={p.themeId ?? ''} onChange={(v) => void save({ themeId: v || null })} />
      </label>
    </Group>
  );
  if (event === undefined) return null;
  if (event) return theme;
  return (
    <>
      <Group>
        <AutoSaveField bare showLabel label={t('presentation.name')} value={p.name} maxChars={FIELD_RULES.name.max} onSave={(v) => (v.trim() ? save({ name: v.trim() }) : Promise.resolve(false))} />
      </Group>
      <Group title={t('presentation.inCalendar')}>
        <label className={GROUP_ROW}>
          <span>{t('event.date')}</span>
          <input type="date" aria-label={t('event.date')} className={PILL} value="" onChange={(e) => e.target.value && void save({ eventDate: e.target.value })} />
        </label>
      </Group>
      {theme}
      <Group title={t('presentation.description')}>
        <AutoSaveField bare multiline rows={4} label={t('presentation.description')} value={p.description ?? ''} maxChars={FIELD_RULES.description.max} onSave={(v) => save({ description: v.trim() || null })} />
      </Group>
    </>
  );
}

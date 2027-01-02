import { useState } from 'react';
import { FIELD_RULES, listThemes, PLAYFUL_THEME_IDS, type Presentation } from '@gp/core';
import { ownThemes } from '../../db/queries.ts';
import { useData, useDb } from '../../db/react.tsx';
import { t } from '../../i18n.ts';
import { AutoSaveField, useFlushOnLeaving, useTrySave } from '../../ui/AutoSave.tsx';
import { FIELD_LABEL, Group, GROUP_ROW, PopUp } from '../../ui/Group.tsx';
import { playful } from '../../ui/playful.ts';
import { themeName } from '../../themes.ts';
import { PaintBrushIcon } from '../../ui/icons.tsx';
import { PickerInput } from '../../ui/PickerInput.tsx';
import { SHEET_ROW } from '../../ui/Sheet.tsx';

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

/** The presentation's theme, a row that saves as it is changed: the one thing of its own a presentation with an event has. */
function PresentationTheme({ presentation: p }: { presentation: Presentation }) {
  const db = useDb();
  const trySave = useTrySave();
  return (
    <Group>
      <label className={GROUP_ROW}>
        <span className={`shrink-0 ${FIELD_LABEL}`}>{t('presentation.theme')}</span>
        <ThemePopUp value={p.themeId ?? ''} onChange={(v) => void trySave(db.mutate('updatePresentation', { id: p.id, themeId: v || null }))} />
      </label>
    </Group>
  );
}

/**
 * The theme as a row of the info sheet's menu, its icon first as the rows under it (Lars, 2026-12-12: with Noter och
 * länkar and Historik, what the presentation has, rather than a box of its own).
 */
export function ThemeRow({ presentation: p }: { presentation: Presentation }) {
  const db = useDb();
  const trySave = useTrySave();
  return (
    <label className={`w-full ${SHEET_ROW} px-4 flex items-center gap-3.5`}>
      <span className="shrink-0 flex text-stone-500 dark:text-stone-400">
        <PaintBrushIcon className="size-5" />
      </span>
      <span className="flex-1">{t('presentation.theme')}</span>
      <ThemePopUp value={p.themeId ?? ''} onChange={(v) => void trySave(db.mutate('updatePresentation', { id: p.id, themeId: v || null }))} />
    </label>
  );
}

/**
 * The date that makes the presentation's event, and with it takes this field away: one chosen is given at once, one
 * typed only when the field is left, Enter is pressed or the sheet closes, as the 12th is typed by way of the 1st.
 */
function DateToGive({ onGive }: { onGive: (date: string) => Promise<boolean> }) {
  const [typed, setTyped] = useState('');
  const give = () => {
    if (!typed) return undefined;
    setTyped('');
    return onGive(typed);
  };
  useFlushOnLeaving(give);
  return (
    <PickerInput
      type="date"
      aria-label={t('event.date')}
      value={typed}
      onValue={(v, byKey) => {
        setTyped(byKey ? v : '');
        if (v && !byKey) void onGive(v);
      }}
      onKeyDown={(e) => e.key === 'Enter' && void give()}
      onBlur={(e) => document.activeElement !== e.target && void give()}
    />
  );
}

/**
 * The info sheet's edit mode, behind its pen, for a presentation without an event (Lars, 2026-12-12: an event is
 * changed on its own page only): its name, a date to give, which makes its event, its theme and its description, as
 * fields that save as they are changed.
 */
export function InfoEdit({ presentation: p }: { presentation: Presentation }) {
  const db = useDb();
  const trySave = useTrySave();
  const save = (args: { name?: string; eventDate?: string | null; description?: string | null }) => trySave(db.mutate('updatePresentation', { id: p.id, ...args }));
  return (
    <>
      <Group>
        <AutoSaveField bare showLabel label={t('presentation.name')} value={p.name} maxChars={FIELD_RULES.name.max} onSave={(v) => (v.trim() ? save({ name: v.trim() }) : Promise.resolve(false))} />
      </Group>
      <Group title={t('presentation.inCalendar')}>
        <label className={GROUP_ROW}>
          <span className={FIELD_LABEL}>{t('event.date')}</span>
          <DateToGive onGive={(eventDate) => save({ eventDate })} />
        </label>
      </Group>
      <PresentationTheme presentation={p} />
      <Group title={t('presentation.description')}>
        <AutoSaveField bare multiline rows={3} label={t('presentation.description')} value={p.description ?? ''} maxChars={FIELD_RULES.description.max} onSave={(v) => save({ description: v.trim() || null })} />
      </Group>
    </>
  );
}

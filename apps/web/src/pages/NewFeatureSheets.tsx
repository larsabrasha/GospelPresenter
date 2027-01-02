import { useEffect, useRef, useState } from 'react';
import type { NewFeatureChoices, NewFeatureTargets } from '@gp/core';
import { t } from '../i18n.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { CAPTION } from '../ui/Group.tsx';
import { CheckIcon, WarningIcon } from '../ui/icons.tsx';
import { matches } from '../ui/ListSearch.tsx';
import { SearchField, useFocusWhenShown } from '../ui/Picker.tsx';
import { PickerInput } from '../ui/PickerInput.tsx';
import { loadingText } from '../ui/playful.ts';
import { GROUP, SHEET_ROW, Sheet } from '../ui/Sheet.tsx';
import { deviceZone, startButton, startEffects, startFields, startOf, type Whom } from './newFeatureTexts.ts';
import { load } from './Orgs.tsx';

// The two steps of a choice on a new feature's page (NewFeatureDetail.tsx): whom it is for, and when it starts.

const ROW = `w-full ${SHEET_ROW} px-4 py-2 flex items-center gap-3 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]`;
const QUIET = 'text-stone-500 dark:text-stone-400';

/** Every organisation or every user, by name, those the feature has a choice for already with a tick; a search over them. */
export function PickTarget({ kind, taken, onPick, onClose }: { kind: 'org' | 'user'; taken: string[]; onPick: (picked: { id: string; name: string }) => void; onClose: () => void }) {
  const [targets, setTargets] = useState<NewFeatureTargets | string | null>(null);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  useFocusWhenShown(search, true);
  useEffect(() => {
    void load<NewFeatureTargets>('/api/new-feature-targets').then(setTargets);
  }, []);
  const isOrg = kind === 'org';
  const title = isOrg ? t('newFeatures.addOrg') : t('newFeatures.addUser');
  const all: { id: string; name: string; orgs?: string[] }[] = targets && typeof targets === 'object' ? (isOrg ? targets.orgs : targets.users) : [];
  const found = all.filter((o) => matches(query, o.name, o.orgs?.join(', ')));
  return (
    <Sheet title={title} onClose={onClose}>
      <div
        onKeyDown={(e) => {
          // One step at a time: Escape empties the search first, as in Lägg till språk.
          if (e.key === 'Escape' && query) {
            e.preventDefault();
            e.stopPropagation();
            setQuery('');
          }
        }}
      >
        <SearchField compact filled inputRef={search} value={query} onChange={setQuery} label={isOrg ? t('newFeatures.searchOrg') : t('newFeatures.searchUser')} />
      </div>
      {/* As high whatever the search finds, so the field stays where it is. */}
      <div className="h-[55svh] overflow-y-auto [scrollbar-gutter:auto] rounded-[1.375rem]">
        {targets === null && <p className="loading-line px-4 py-3 text-stone-400">{loadingText()}</p>}
        {typeof targets === 'string' && (
          <p role="alert" className="px-4 py-3 text-red-500 dark:text-red-400">
            {targets}
          </p>
        )}
        {!!found.length && (
          <ul className={GROUP} aria-label={title}>
            {found.map((o) => (
              <li key={o.id}>
                <AppButton variant="plain" disabled={taken.includes(o.id)} onClick={() => onPick(o)} className={`${ROW} disabled:text-stone-500 dark:disabled:text-stone-400 disabled:cursor-default disabled:hover:bg-transparent`}>
                  <span className="flex-1 min-w-0">
                    <span className="block truncate">{o.name}</span>
                    {!!o.orgs?.length && <span className={`block truncate text-secondary ${QUIET}`}>{o.orgs.join(', ')}</span>}
                  </span>
                  {taken.includes(o.id) && <CheckIcon className="size-4 shrink-0 text-sky-500" />}
                </AppButton>
              </li>
            ))}
          </ul>
        )}
        {!!all.length && !found.length && (
          <p role="status" className={`px-4 py-3 ${QUIET}`}>
            {t('search.none', { query: query.trim() })}
          </p>
        )}
      </div>
    </Sheet>
  );
}

/**
 * When the feature starts for `whom`: at once, or at a time on the device's own clock. Without a whole date and time
 * there is nothing to save. What saving also does, as turning it off for others, is said above the button. `onSave`
 * answers with what went wrong, which the sheet then says.
 */
export function StartSheet({ feature, whom, startsAt, isNew, back, onSave, onClose }: { feature: NewFeatureChoices; whom: Whom; startsAt: number | null; isNew: boolean; back: boolean; onSave: (startsAt: number | 'now') => Promise<string | null>; onClose: () => void }) {
  const zone = deviceZone();
  const [timed, setTimed] = useState(startsAt !== null);
  const [fields, setFields] = useState(() => startFields(startsAt, zone, Date.now()));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The time can pass while the sheet is open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);
  const start = timed ? startOf(fields.day, fields.time, zone) : 'now';
  const effects = start === null ? [] : startEffects(feature, whom, start, now);
  const save = async () => {
    if (start === null) return;
    setSaving(true);
    setError(await onSave(start));
    setSaving(false);
  };
  const choice = (checked: boolean, label: string, choose: () => void) => (
    <AppButton variant="plain" role="radio" aria-checked={checked} onClick={choose} className={ROW}>
      <span className="flex-1">{label}</span>
      {checked && <CheckIcon className="size-4 shrink-0 text-sky-500" />}
    </AppButton>
  );
  return (
    <Sheet title={whom.name} back={back} onClose={onClose}>
      <div className="space-y-1.5">
        <p className={CAPTION}>{t('newFeatures.when')}</p>
        <div className={GROUP} role="radiogroup" aria-label={t('newFeatures.when')}>
          {choice(!timed, t('newFeatures.atOnce'), () => setTimed(false))}
          {choice(timed, t('newFeatures.atTime'), () => setTimed(true))}
          {timed && (
            <div className={`${SHEET_ROW} px-4 py-2 flex flex-wrap items-center justify-between gap-2`}>
              <span className={QUIET}>{t('newFeatures.start')}</span>
              <span className="flex items-center gap-2">
                <PickerInput type="date" required aria-label={t('event.date')} value={fields.day} onValue={(day) => setFields({ ...fields, day })} />
                <PickerInput type="time" required aria-label={t('event.time')} value={fields.time} onValue={(time) => setFields({ ...fields, time })} />
              </span>
            </div>
          )}
        </div>
        {timed && <p className={`px-4 text-secondary ${QUIET}`}>{t('newFeatures.zone', { zone })}</p>}
      </div>
      {!!effects.length && (
        <div role="status" className="px-4 flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-300">
          <WarningIcon className="size-4 mt-0.5 shrink-0" />
          <div className="space-y-1.5">
            {effects.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="px-4 text-sm text-red-500 dark:text-red-400">
          {error}
        </p>
      )}
      <AppButton className="w-full" disabled={start === null} loading={saving} onClick={() => void save()}>
        {startButton(isNew, start, now)}
      </AppButton>
    </Sheet>
  );
}

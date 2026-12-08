import { useEffect, useState } from 'react';
import type { PublicCalendar as PublicCalendarState } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { copyText } from '../../ui/copyText.ts';
import { CopyField } from '../../ui/CopyField.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { ACTION_ROW, Group, GROUP_ROW, SwitchRow } from '../../ui/Group.tsx';
import { useServerBase } from '../../ui/serverBase.ts';
import { useToast } from '../../ui/Toast.tsx';
import { calendarsShown, useCalendars } from '../calendar/CalendarPill.tsx';
import { webcalOf } from './CalendarFeeds.tsx';
import { FeedCalendars } from './FeedCalendars.tsx';

/**
 * Publik kalender, under Organisationen for an Admin (docs/planning.md, "Calendar feeds"): the church's events that are
 * Publik as a feed anyone may subscribe to or the church's website may link to, off until turned on. Its address is
 * shown as often as asked; Byt adress gives it a new one, the old one then answered 404. Online only.
 */
export function PublicCalendar() {
  const toast = useToast();
  const confirm = useConfirm();
  const base = useServerBase();
  /** The link's path, null while off, an error's text, or undefined while loading. */
  const [state, setState] = useState<PublicCalendarState | { error: string } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const churchCalendars = useCalendars();
  useEffect(() => {
    api<PublicCalendarState>('GET', '/api/org/public-calendar').then(
      (r) => setState(r.error ? { error: errorText(r) } : r.body),
      () => setState({ error: t('auth.offline') }),
    );
  }, []);

  const set = async (on: boolean, replace = false, calendars?: string[] | null) => {
    setBusy(true);
    const r = await api<PublicCalendarState>('PUT', '/api/org/public-calendar', { on, replace, ...(calendars !== undefined ? { calendars } : {}) }).catch(() => null);
    setBusy(false);
    if (!r) return toast(t('auth.offline'));
    if (r.error) return toast(errorText(r));
    setState(r.body);
    if (replace) toast(t('publicCalendar.replaced'));
  };
  const replace = () =>
    void confirm.ask({
      title: t('publicCalendar.replace'),
      text: t('publicCalendar.confirmReplace'),
      confirm: t('publicCalendar.replaceConfirm'),
      busy: t('publicCalendar.replacing'),
      run: () => set(true, true),
    });

  if (state === undefined) return null;
  const url = 'path' in state && state.path ? base + state.path : null;
  return (
    <>
      <Group title={t('publicCalendar.title')} footer={t('publicCalendar.footer')}>
        {'error' in state ? (
          <div className={`${GROUP_ROW} text-red-500 dark:text-red-400`}>{state.error}</div>
        ) : (
          <SwitchRow title={t('publicCalendar.switch')} checked={!!url} disabled={busy} onChange={(on) => void set(on)} />
        )}
        {url && (
          <div className="p-3">
            <CopyField value={url} label={t('calendarFeeds.link')} copyLabel={t('calendarFeeds.copy')} onCopy={() => void copyText(url).then((copied) => copied && toast(t('calendarFeeds.copied')))} />
          </div>
        )}
        {url && (
          <a href={webcalOf(url)} className={ACTION_ROW}>
            {t('calendarFeeds.openInCalendar')}
          </a>
        )}
        {url && (
          <AppButton variant="plain" className={ACTION_ROW} disabled={busy} onClick={replace}>
            {t('publicCalendar.replace')}
          </AppButton>
        )}
      </Group>
      {/* Which calendars' events that are Publik it holds, while it is on and the church has two or more (docs/calendars.md). */}
      {url && 'path' in state && calendarsShown(churchCalendars) && (
        <Group title={t('calendarFeeds.which')} footer={t('publicCalendar.calendarsFooter')}>
          <FeedCalendars calendars={churchCalendars} value={state.calendars} onChange={(v) => void set(true, false, v)} />
        </Group>
      )}
      {confirm.dialog}
    </>
  );
}

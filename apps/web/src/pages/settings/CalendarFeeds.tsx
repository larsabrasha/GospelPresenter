import { useEffect, useState } from 'react';
import { CALENDAR_FEED_LIMITS, calendarFeedPath, type CalendarFeedCreated, type CalendarFeedRow, type CalendarFeedScope } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { language, locale, t, type TextKey } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { copyText } from '../../ui/copyText.ts';
import { CopyField } from '../../ui/CopyField.tsx';
import { Dialog, DialogButtons, useConfirm } from '../../ui/Dialog.tsx';
import { FloatingInput } from '../../ui/Floating.tsx';
import { ACTION_ROW, Group, GROUP_ROW, SMALL_DANGER } from '../../ui/Group.tsx';
import { CheckIcon } from '../../ui/icons.tsx';
import { useServerBase } from '../../ui/serverBase.ts';
import { useToast } from '../../ui/Toast.tsx';

const day = (ms: number) => new Date(ms).toLocaleDateString(locale());

/** The user's links, or why they cannot be shown. */
const fetchFeeds = (): Promise<CalendarFeedRow[] | string> =>
  api<CalendarFeedRow[]>('GET', '/api/auth/calendar-feeds').then(
    (r) => (r.error ? errorText(r) : r.body),
    () => t('auth.offline'),
  );

const SCOPES: { scope: CalendarFeedScope; label: TextKey; hint: TextKey }[] = [
  { scope: 'mine', label: 'calendarFeeds.mine', hint: 'calendarFeeds.mineHint' },
  { scope: 'all', label: 'calendarFeeds.all', hint: 'calendarFeeds.allHint' },
];

/** The address a calendar app subscribes to with `webcal:`, which opens the system's calendar app. */
export const webcalOf = (url: string) => url.replace(/^https?:/, 'webcal:');

/** Ny kalenderlänk: a name, and whether it holds the church's events or the ones one takes part in. */
function NewFeedDialog({ onCreated, onClose }: { onCreated: (secret: string) => void; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(t('calendarFeeds.defaultName'));
  const [scope, setScope] = useState<CalendarFeedScope>('mine');
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={t('calendarFeeds.create')} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          const r = await api<CalendarFeedCreated>('POST', '/api/auth/calendar-feeds', { name: name.trim(), scope, language: language() }).catch(() => null);
          setBusy(false);
          if (!r) toast(t('auth.offline'));
          else if (r.error) toast(errorText(r));
          else onCreated(r.body.secret);
        }}
      >
        <FloatingInput label={t('calendarFeeds.name')} autoFocus maxChars={CALENDAR_FEED_LIMITS.feedName} value={name} onChange={(e) => setName(e.target.value)} />
        <div role="radiogroup" aria-label={t('calendarFeeds.holds')} className="rounded-xl border border-stone-200 dark:border-stone-600 overflow-hidden [&>*+*]:border-t-[0.5px] [&>*+*]:border-separator">
          {SCOPES.map((s) => (
            <AppButton
              key={s.scope}
              variant="plain"
              role="radio"
              aria-checked={s.scope === scope}
              className="w-full flex items-start gap-3 px-4 py-2.5 text-left cursor-pointer hover:bg-stone-200/60 dark:hover:bg-white/[0.06]"
              onClick={() => setScope(s.scope)}
            >
              <span className="flex-1 min-w-0">
                <span className="block font-medium">{t(s.label)}</span>
                <span className="block text-xs text-stone-500 dark:text-stone-400">{t(s.hint)}</span>
              </span>
              {s.scope === scope && <CheckIcon className="size-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />}
            </AppButton>
          ))}
        </div>
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!name.trim()} loading={busy}>
            {t('common.create')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/** A calendar link to copy, or to open in the system's calendar app: a new one of one's own, shown this once (AUTH-R13). */
function FeedLinkDialog({ title, text, url, onClose }: { title: string; text: string; url: string; onClose: () => void }) {
  const toast = useToast();
  return (
    <Dialog title={title} onClose={onClose} maxWidthClass="max-w-xl">
      <div className="space-y-4">
        <p className="text-sm text-stone-600 dark:text-stone-300">{text}</p>
        <CopyField value={url} label={t('calendarFeeds.link')} copyLabel={t('calendarFeeds.copy')} onCopy={() => void copyText(url).then((copied) => copied && toast(t('calendarFeeds.copied')))} />
        <DialogButtons>
          <a href={webcalOf(url)} className="inline-flex items-center h-9 px-4 rounded-full text-sm font-medium text-sky-600 dark:text-sky-400 hover:bg-stone-200/60 dark:hover:bg-white/[0.06]">
            {t('calendarFeeds.openInCalendar')}
          </a>
          <AppButton onClick={onClose}>{t('common.close')}</AppButton>
        </DialogButtons>
      </div>
    </Dialog>
  );
}

/**
 * Kalenderlänkar, under Mina inställningar (docs/planning.md, "Calendar feeds"): one's own secret links that a calendar
 * app subscribes to, each to the church's events or to the ones one takes part in, in the organisation it was made in;
 * a new one in this organisation, and deleting one. Online only: links are not synced.
 */
export function CalendarFeeds() {
  const toast = useToast();
  const confirm = useConfirm();
  const base = useServerBase();
  const [feeds, setFeeds] = useState<CalendarFeedRow[] | string | null>(null);
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const load = () => fetchFeeds().then(setFeeds);
  useEffect(() => {
    void fetchFeeds().then(setFeeds);
  }, []);

  const remove = (f: CalendarFeedRow) =>
    void confirm.ask({
      title: t('calendarFeeds.delete'),
      text: t('calendarFeeds.confirmDelete', { name: f.name }),
      bold: f.name,
      confirm: t('common.delete'),
      busy: t('common.deleting'),
      run: async () => {
        const r = await api('DELETE', `/api/auth/calendar-feeds/${encodeURIComponent(f.id)}`).catch(() => null);
        toast(!r ? t('auth.offline') : r.error ? errorText(r) : t('calendarFeeds.deleted'));
        await load();
      },
    });

  const full = Array.isArray(feeds) && feeds.length >= CALENDAR_FEED_LIMITS.feedsPerUser;
  return (
    <>
      <Group title={t('calendarFeeds.title')} footer={t('calendarFeeds.footer')}>
        {typeof feeds === 'string' && <div className={`${GROUP_ROW} text-red-500 dark:text-red-400`}>{feeds}</div>}
        {Array.isArray(feeds) && feeds.length === 0 && <div className={`${GROUP_ROW} text-stone-500 dark:text-stone-400`}>{t('calendarFeeds.none')}</div>}
        {Array.isArray(feeds) && feeds.length > 0 && (
          <ul aria-label={t('calendarFeeds.title')} className="flex flex-col [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
            {feeds.map((f) => (
              <li key={f.id} className={GROUP_ROW}>
                <div className="flex-1 min-w-0">
                  <div className="truncate">
                    <span className="font-medium">{f.name}</span>{' '}
                    <span className="text-stone-500 dark:text-stone-400">
                      {t(f.scope === 'mine' ? 'calendarFeeds.mine' : 'calendarFeeds.all')} · {f.orgName}
                    </span>
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">
                    {f.lastUsedAt === null ? t('calendarFeeds.datesUnused', { created: day(f.createdAt) }) : t('calendarFeeds.dates', { created: day(f.createdAt), used: day(f.lastUsedAt) })}
                  </div>
                </div>
                <AppButton variant="plain" className={SMALL_DANGER} onClick={() => remove(f)}>
                  {t('common.delete')}
                </AppButton>
              </li>
            ))}
          </ul>
        )}
        <AppButton variant="plain" className={ACTION_ROW} disabled={!Array.isArray(feeds) || full} title={full ? t('error.limit') : undefined} onClick={() => setCreating(true)}>
          {t('calendarFeeds.create')}
        </AppButton>
      </Group>
      {creating && (
        <NewFeedDialog
          onClose={() => setCreating(false)}
          onCreated={(s) => {
            setCreating(false);
            setSecret(s);
            void load();
          }}
        />
      )}
      {secret && <FeedLinkDialog title={t('calendarFeeds.created')} text={t('calendarFeeds.shownOnce')} url={base + calendarFeedPath(secret)} onClose={() => setSecret(null)} />}
      {confirm.dialog}
    </>
  );
}

import { useEffect, useState } from 'react';
import type { AdminSession, AdminSessions } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { DANGER_ROW, Group, GROUP_ROW, SMALL_DANGER } from '../../ui/Group.tsx';
import { useGrowing } from '../../ui/growing.ts';
import { ToggleRow } from '../../ui/Toggle.tsx';
import { useToast } from '../../ui/Toast.tsx';

const day = (ms: number) => new Date(ms).toLocaleDateString(locale());
const MUTED = 'text-stone-500 dark:text-stone-400';

/** The sessions asked for, or why they cannot be shown. Online only, as one's own. */
async function fetchSessions(query: string): Promise<AdminSession[] | string> {
  try {
    const r = await api<AdminSessions>('GET', `/api/admin/sessions${query}`);
    return r.error ? errorText(r) : r.body.sessions;
  } catch {
    return t('auth.offline');
  }
}

/** A row's second line: its organisations, and when it was signed in and last used (an assistant's key never, maybe). */
function when(s: AdminSession): string {
  const used = s.lastUsedAt === null ? t('adminSessions.neverUsed') : day(s.lastUsedAt);
  return `${s.orgNames.join(', ')} · ${t('sessions.dates', { signedIn: day(s.createdAt), used })}`;
}

/**
 * Sessioner for a Superadmin (Lars, 2026-12-12; docs/accounts-and-roles.md): every way into an account, one user's
 * (`user`), one organisation's members' (`org`) or everyone's, as Inloggade enheter lists one's own; the active now
 * first and marked, a paired device and an assistant's key said so. Logga ut ends a sign-in as signing out there
 * would; the Superadmin's own is not ended here. Everyone's has Bara aktiva; one user's, Logga ut överallt; one
 * organisation's, Aktiva nu above its sessions. Drawn as far as they are seen (useGrowing): everyone's may be many.
 */
export function AdminSessionList({ user, org }: { user?: string; org?: string }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [onlyActive, setOnlyActive] = useState(false);
  const query = user ? `?user=${encodeURIComponent(user)}` : org ? `?org=${encodeURIComponent(org)}` : '';
  const everyone = !user && !org;
  // Fetched anew after each ending. An answer is kept with what it answered, so a page moved on to another user shows
  // nothing until its own comes, and an answer for a page left since is dropped.
  const [version, setVersion] = useState(0);
  const asked = `${query}#${version}`;
  const [answer, setAnswer] = useState<{ asked: string; list: AdminSession[] | string } | null>(null);
  const list = answer?.asked === asked ? answer.list : null;
  useEffect(() => {
    let left = false;
    void fetchSessions(query).then((l) => !left && setAnswer({ asked, list: l }));
    return () => {
      left = true;
    };
  }, [query, asked]);

  const ask = (title: string, text: string, bold: string | undefined, path: string, done: string) =>
    void confirm.ask({
      title,
      text,
      bold,
      confirm: title,
      busy: t('sessions.signingOut'),
      run: async () => {
        const r = await api('DELETE', path).catch(() => null);
        toast(!r ? t('auth.offline') : r.error ? errorText(r) : done);
        setVersion((v) => v + 1);
      },
    });
  const end = (s: AdminSession) =>
    s.kind === 'assistant'
      ? ask(t('adminSessions.removeKey'), t('adminSessions.removeKeyConfirm', { name: s.deviceName, who: s.userName }), s.deviceName, `/api/admin/assistants/${encodeURIComponent(s.id)}`, t('adminSessions.keyRemoved'))
      : ask(t('auth.signOut'), `${t('adminSessions.confirm', { name: s.deviceName, who: s.userName })}${s.orgNames.length > 1 ? ` ${t('adminSessions.allOrgs')}.` : ''}`, s.deviceName, `/api/admin/sessions/${encodeURIComponent(s.id)}`, t('sessions.signedOut'));

  const all = Array.isArray(list) ? list : [];
  const shown = onlyActive ? all.filter((s) => s.active) : all;
  const active = all.filter((s) => s.active).length;
  const { shown: drawn, list: drawnList, room } = useGrowing<HTMLUListElement>(shown.length);
  /** The people with a session used now, each once: an organisation's Aktiva nu (Lars, 2026-12-12). */
  const people = [...new Set(all.filter((s) => s.active).map((s) => s.userName))];
  return (
    <>
      {org && Array.isArray(list) && (
        <Group title={t('adminSessions.activeNow', { n: String(people.length) })}>
          {!people.length && <div className={`${GROUP_ROW} ${MUTED}`}>{t('adminSessions.nobodyActive')}</div>}
          <ul aria-label={t('adminSessions.activeNow', { n: String(people.length) })} className="flex flex-col empty:hidden [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
            {people.map((name) => (
              <li key={name} className={GROUP_ROW}>
                <span aria-hidden="true" className="inline-block size-2 rounded-full bg-green-500" />
                <span className="truncate">{name}</span>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {everyone && (
        <Group>
          <ToggleRow label={t('adminSessions.onlyActive')} checked={onlyActive} onChange={setOnlyActive} />
        </Group>
      )}
      <Group title={t('adminSessions.title')} footer={Array.isArray(list) ? t('adminSessions.footer', { n: String(active) }) : undefined}>
        {typeof list === 'string' && <div className={`${GROUP_ROW} text-red-500 dark:text-red-400`}>{list}</div>}
        {Array.isArray(list) && !shown.length && <div className={`${GROUP_ROW} ${MUTED}`}>{t('adminSessions.none')}</div>}
        <ul ref={drawnList} aria-label={t('adminSessions.title')} className="flex flex-col empty:hidden [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
          {shown.slice(0, drawn).map((s) => (
            <li key={s.id} className={GROUP_ROW} data-active={s.active || undefined}>
              <div className="flex-1 min-w-0">
                <div className="truncate">
                  {s.active && <span aria-label={t('adminSessions.active')} className="inline-block size-2 mr-1.5 rounded-full bg-green-500 align-middle" />}
                  <span className="font-medium">{s.deviceName}</span>
                  {!user && <span> · {s.userName}</span>}
                  {s.kind !== 'device' && <span className={MUTED}> · {t(s.kind === 'paired' ? 'adminSessions.paired' : 'adminSessions.assistant')}</span>}
                </div>
                <div className={`text-xs ${MUTED} truncate`}>{when(s)}</div>
                {/* Logga ut ends the whole sign-in (Q11), so a row of several organisations says so. */}
                {s.kind !== 'assistant' && !s.current && s.orgNames.length > 1 && <div className="text-xs text-amber-600 dark:text-amber-400">{t('adminSessions.allOrgs')}</div>}
              </div>
              {s.current ? (
                <span className="shrink-0 text-xs text-green-600 dark:text-green-400">{t('sessions.current')}</span>
              ) : (
                <AppButton variant="plain" className={SMALL_DANGER} onClick={() => end(s)}>
                  {s.kind === 'assistant' ? t('adminSessions.remove') : t('auth.signOut')}
                </AppButton>
              )}
            </li>
          ))}
        </ul>
        <div ref={room} aria-hidden="true" />
      </Group>
      {user && all.some((s) => s.kind !== 'assistant' && !s.current) && (
        <Group footer={t('adminSessions.everywhereFooter')}>
          <AppButton
            variant="plain"
            className={DANGER_ROW}
            onClick={() => ask(t('adminSessions.everywhere'), t('adminSessions.everywhereConfirm'), undefined, `/api/admin/users/${encodeURIComponent(user)}/sessions`, t('adminSessions.everywhereDone'))}
          >
            {t('adminSessions.everywhere')}
          </AppButton>
        </Group>
      )}
      {confirm.dialog}
    </>
  );
}

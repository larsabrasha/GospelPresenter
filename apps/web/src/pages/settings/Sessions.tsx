import { useEffect, useState } from 'react';
import type { OwnSession, OwnSessions } from '@gp/core';
import { api } from '../../auth/api.ts';
import { errorText } from '../../auth/errors.ts';
import { locale, t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { useConfirm } from '../../ui/Dialog.tsx';
import { Group, GROUP_ROW, TAP_ROW } from '../../ui/Group.tsx';
import { ChevronRightIcon } from '../../ui/icons.tsx';
import { useToast } from '../../ui/Toast.tsx';

const day = (ms: number) => new Date(ms).toLocaleDateString(locale());

/** The user's sign-ins, or why they cannot be shown. Online only: sessions are the server's, not synced. */
async function fetchSessions(): Promise<OwnSessions | string> {
  try {
    const r = await api<OwnSessions>('GET', '/api/auth/sessions');
    return r.error ? errorText(r) : r.body;
  } catch {
    return t('auth.offline');
  }
}

/**
 * Inloggade enheter, under Mina inställningar (D23, docs/sign-in-and-pairing.md): every device signed in as the user,
 * with the organisations it acts in, this one first; Logga ut on another ends its sign-in, as signing out there would.
 * This device signs out from the profile menu, as ever; a device paired at a desktop host signs no other out.
 */
export function Sessions() {
  const toast = useToast();
  const confirm = useConfirm();
  const [list, setList] = useState<OwnSessions | string | null>(null);
  const load = () => fetchSessions().then(setList);
  useEffect(() => {
    void fetchSessions().then(setList);
  }, []);

  const signOut = (s: OwnSession) =>
    void confirm.ask({
      title: t('auth.signOut'),
      text: t('sessions.confirm', { name: s.deviceName }),
      bold: s.deviceName,
      confirm: t('auth.signOut'),
      busy: t('sessions.signingOut'),
      run: async () => {
        const r = await api('DELETE', `/api/auth/sessions/${encodeURIComponent(s.id)}`).catch(() => null);
        toast(!r ? t('auth.offline') : r.error ? errorText(r) : t('sessions.signedOut'));
        await load();
      },
    });

  const mayEnd = typeof list === 'object' && list?.mayEnd;
  return (
    <>
      <Group title={t('sessions.title')} footer={mayEnd || list === null ? t('sessions.footer') : t('sessions.footerPaired')}>
        {typeof list === 'string' && <div className={`${GROUP_ROW} text-red-500 dark:text-red-400`}>{list}</div>}
        {typeof list === 'object' && list && (
          <ul aria-label={t('sessions.title')} className="flex flex-col [&>li+li]:border-t-[0.5px] [&>li+li]:border-separator">
            {list.sessions.map((s) => {
              const text = (
                <div className="flex-1 min-w-0">
                  <div className="truncate">
                    <span className="font-medium">{s.deviceName}</span> <span className="text-stone-500 dark:text-stone-400">{s.orgNames.join(', ')}</span>
                  </div>
                  <div className="text-xs text-stone-500 dark:text-stone-400">{t('sessions.dates', { signedIn: day(s.createdAt), used: day(s.lastUsedAt) })}</div>
                </div>
              );
              // Another device is a row that asks to sign it out, as iOS's list of devices opens one: no red button on
              // every row (Lars, 2026-12-13).
              return (
                <li key={s.id} aria-label={s.deviceName}>
                  {s.current || !mayEnd ? (
                    <div className={GROUP_ROW}>
                      {text}
                      {s.current && <span className="shrink-0 text-xs text-green-600 dark:text-green-400">{t('sessions.current')}</span>}
                    </div>
                  ) : (
                    <AppButton variant="plain" className={TAP_ROW} onClick={() => signOut(s)}>
                      {text}
                      <ChevronRightIcon className="size-4 shrink-0 text-stone-400 dark:text-stone-600" />
                    </AppButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Group>
      {confirm.dialog}
    </>
  );
}

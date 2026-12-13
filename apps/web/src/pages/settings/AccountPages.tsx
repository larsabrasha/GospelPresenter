import { useEffect, useState } from 'react';
import type { Me } from '@gp/core';
import { t } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { Group, OpeningRow, TAP_ROW } from '../../ui/Group.tsx';
import { ChevronRightIcon } from '../../ui/icons.tsx';
import { PageContainer, PageHeader } from '../../ui/PageContainer.tsx';
import { href } from '../../ui/router.ts';
import { initials } from '../../ui/syncState.ts';
import { CalendarFeeds, fetchFeeds } from './CalendarFeeds.tsx';
import { fetchKeys, McpKeys } from './McpKeys.tsx';
import { Profile } from './Profile.tsx';
import { Sessions } from './Sessions.tsx';

// Mina inställningar's pages of their own (Lars, 2026-12-13: the page was busy): one's account, as iOS's Settings opens
// the account at its top, and one's calendar links and MCP keys, each a row with its count on Mina inställningar.

/** The account at the top of Mina inställningar: initials, name and address, opening the account's page. */
export function AccountRow({ me }: { me: Me }) {
  return (
    <Group>
      <AppButton variant="plain" href={href({ page: 'account' })} data-testid="account-row" className={`${TAP_ROW} gap-3.5! py-3!`}>
        <span aria-hidden className="shrink-0 size-13 rounded-full bg-indigo-500 text-white flex items-center justify-center text-xl font-semibold">
          {initials(me.name)}
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-lg font-semibold truncate">{me.name}</span>
          <span className="block text-sm text-stone-500 dark:text-stone-400 truncate">{me.email ?? t('profile.noEmail')}</span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-stone-400 dark:text-stone-600" />
      </AppButton>
    </Group>
  );
}

/** One's account: name and address, the ways to sign in, and the devices signed in. */
export function Account({ me, onMe }: { me: Me; onMe: (m: Me) => void }) {
  return (
    <PageContainer>
      <PageHeader title={me.name} />
      <div className="space-y-6">
        <Profile me={me} onMe={onMe} />
        <Group>
          <OpeningRow label={t('logins.title')} href={href({ page: 'logins', error: null })} />
        </Group>
        <Sessions />
      </div>
    </PageContainer>
  );
}

export function CalendarLinks({ me }: { me: Me }) {
  return (
    <PageContainer>
      <PageHeader title={t('calendarFeeds.title')} />
      <CalendarFeeds orgId={me.orgId} />
    </PageContainer>
  );
}

export function AiKeys() {
  return (
    <PageContainer>
      <PageHeader title={t('mcp.title')} />
      <McpKeys />
    </PageContainer>
  );
}

/** A row opening one's list of `load`, with how many it holds: "Inga" for none, nothing while unknown or offline. */
function CountRow({ label, load, to }: { label: string; load: () => Promise<unknown[] | string>; to: string }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    void load().then((r) => setN(typeof r === 'string' ? null : r.length));
  }, [load]);
  return <OpeningRow label={label} value={n === null ? undefined : n === 0 ? t('account.none') : String(n)} href={to} />;
}

/** Kalenderlänkar and, for someone with the experiment, MCP: each a row with its count, opening its page. */
export function ListRows({ me }: { me: Me }) {
  return (
    <Group>
      <CountRow label={t('calendarFeeds.title')} load={fetchFeeds} to={href({ page: 'calendarLinks' })} />
      {me.mcp && <CountRow label={t('mcp.title')} load={fetchKeys} to={href({ page: 'aiKeys' })} />}
    </Group>
  );
}

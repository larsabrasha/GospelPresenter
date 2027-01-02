import { useState } from 'react';
import type { RemoteControlPolicy } from '@gp/core';
import { orgGuestControl, orgRemoteControl } from '../db/queries.ts';
import { useData, useDataReading, useDb } from '../db/react.tsx';
import { t, type TextKey } from '../i18n.ts';
import { useTrySave } from '../ui/AutoSave.tsx';
import { GROUP_ROW, Group, PopUp, SwitchRow } from '../ui/Group.tsx';
import { orgTimeZone, rentalsOn } from './calendar/data.ts';
import { PageContainer, PageHeader } from '../ui/PageContainer.tsx';
import { useToast } from '../ui/Toast.tsx';
import { LegacyImport } from './LegacyImport.tsx';
import { OrgExport } from './OrgExport.tsx';
import { PublicCalendar } from './settings/PublicCalendar.tsx';
import { TranslationLanguages } from './settings/TranslationLanguages.tsx';
import { WatchBibles } from './settings/WatchBibles.tsx';
import { DEMO } from '../demo/demo.ts';
import { NotInDemoGroup } from '../demo/NotInDemo.tsx';

const POLICIES: { value: RemoteControlPolicy; label: TextKey; description: TextKey }[] = [
  { value: 'never', label: 'orgSettings.remoteNever', description: 'orgSettings.remoteNeverDescription' },
  { value: 'presenter', label: 'orgSettings.remotePresenter', description: 'orgSettings.remotePresenterDescription' },
  { value: 'always', label: 'orgSettings.remoteAlways', description: 'orgSettings.remoteAlwaysDescription' },
];

/**
 * The organisation's settings (`/admin/settings`, TODO.md "Remote control for
 * the whole organisation"): remote control, the songs' languages, the guests' Bibles, the time zone, the public calendar, the export, and the import of an export (docs/import-from-1x.md). There is no such page in
 * the current app; it looks like "Mina inställningar" (Pages/Settings.razor).
 */
export function OrgSettings({ orgName, experiments }: { orgName: string; experiments: boolean }) {
  const db = useDb();
  const toast = useToast();
  const saved = useData(orgRemoteControl, []);
  const [saving, setSaving] = useState<RemoteControlPolicy | null>(null);
  if (saved === undefined)
    return (
      <PageContainer>
        {/* The intro card while loading too, so the bar's name does not show and go (ui/PageContainer.tsx). */}
        <PageHeader title={t('orgSettings.title')} />
        <p className="loading-line px-7 py-4 text-stone-400">{t('auth.loading')}</p>
      </PageContainer>
    );
  const current = saving ?? saved; // optimistic while saving

  const choose = async (policy: RemoteControlPolicy) => {
    if (policy === current) return;
    setSaving(policy);
    try {
      await db.mutate('setRemoteControl', { policy });
      toast(t('orgSettings.saved'));
    } catch {
      toast(t('orgSettings.saveFailed'));
    } finally {
      setSaving(null);
    }
  };

  // As macOS's System Settings has a choice of a few: a row with a pop-up menu, what the chosen one means under it
  // (Lars, 2026-11-02: not three boxes in a box).
  const chosen = POLICIES.find((p) => p.value === current) ?? POLICIES[1]!;
  return (
    <PageContainer>
      <PageHeader title={t('orgSettings.title')} />
      <div className="space-y-6">
        <Group footer={t(chosen.description)}>
          <label className={GROUP_ROW}>
            <span>{t('orgSettings.remote')}</span>
            <PopUp value={current} disabled={saving !== null} onChange={(e) => void choose(e.target.value as RemoteControlPolicy)}>
              {POLICIES.map(({ value, label }) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </PopUp>
          </label>
        </Group>
        <GuestControl />
        <TranslationLanguages />
        <WatchBibles />
        <TimeZone />
        {/* The server's parts: the demo has none (docs/demo.md). */}
        {DEMO ? <NotInDemoGroup title={t('publicCalendar.title')} /> : <PublicCalendar />}
        {experiments && <Experiments />}
        {DEMO ? <NotInDemoGroup title={t('orgExport.title')} /> : <OrgExport orgName={orgName} />}
        {DEMO ? <NotInDemoGroup title={t('legacy.title')} /> : <LegacyImport />}
      </div>
    </PageContainer>
  );
}

/**
 * Styrning utan konto (spec 04 LIVE-R63), under remote control: off by default; on, a guest may present what is
 * planned in a kiosk's room now. Under Aldrig it does nothing either way, as no phone controls a kiosk then.
 */
function GuestControl() {
  const db = useDb();
  const trySave = useTrySave();
  const on = useDataReading(orgGuestControl, [], ['org_settings']);
  if (on === undefined) return null;
  return (
    <Group footer={t('orgSettings.guestControlHint')}>
      <SwitchRow title={t('orgSettings.guestControl')} checked={on} onChange={(v) => void trySave(db.mutate('setGuestControl', { on: v }))} />
    </Group>
  );
}

/** The zones this platform knows, by IANA name; the chosen one too should this platform not list it. */
const zones = (chosen: string) => {
  const all = Intl.supportedValuesOf('timeZone');
  return all.includes(chosen) ? all : [chosen, ...all];
};

/**
 * Tidszon (docs/planning.md, "Time zone"): where the wall clock of the church's events hangs, which a calendar link
 * needs to give each time as an instant. The zones by their IANA names, as a phone's or a computer's settings list them.
 */
function TimeZone() {
  const db = useDb();
  const trySave = useTrySave();
  const zone = useDataReading(orgTimeZone, [], ['org_settings']);
  if (zone === undefined) return null;
  return (
    <Group footer={t('orgSettings.timeZoneHint')}>
      <label className={GROUP_ROW}>
        <span>{t('orgSettings.timeZone')}</span>
        <PopUp value={zone} onChange={(e) => void trySave(db.mutate('setTimeZone', { zone: e.target.value }))}>
          {zones(zone).map((z) => (
            <option key={z} value={z}>
              {z.replaceAll('_', ' ')}
            </option>
          ))}
        </PopUp>
      </label>
    </Group>
  );
}

/**
 * Experiment: what a Superadmin, in superadminläge, turns on for this church alone (Lars, 2026-11-30): Uthyrning
 * (docs/planning.md, "Rentals"). Nobody else sees the group.
 */
function Experiments() {
  const db = useDb();
  const trySave = useTrySave();
  const on = useDataReading(rentalsOn, [], ['org_settings']);
  if (on === undefined) return null;
  return (
    <Group title={t('orgSettings.experiments')} footer={t('orgSettings.rentalsHint')}>
      <SwitchRow title={t('orgSettings.rentals')} checked={on} onChange={(v) => void trySave(db.mutate('setRentals', { on: v }))} />
    </Group>
  );
}

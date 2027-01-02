import { useEffect, useState } from 'react';
import { BUG_REPORT_LIMITS, type Me } from '@gp/core';
import { api } from '../auth/api.ts';
import { useDbStatus } from '../db/react.tsx';
import { t } from '../i18n.ts';
import type { LiveChannel } from '../live/live.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { withMaxChars } from '../ui/maxChars.ts';
import { useAppCommand } from '../ui/appKeys.ts';
import { Dialog, DialogButtons } from '../ui/Dialog.tsx';
import { Group } from '../ui/Group.tsx';
import { ReportShots } from './ReportShots.tsx';
import { reportState, type ReportState } from './reportState.ts';
import { captureShot, chosenSizes, type Shot } from './shots.ts';
import { note } from './trail.ts';
import { refreshUnread } from './unread.ts';

// "Rapportera fel" (docs/bug-reports.md; Lars, 2026-11-05): what happened in the user's words, the window as it showed
// (the desktop app takes it; anywhere one may add screenshots), and the app's state and last steps, all shown before it
// is sent. As hovstaspelet's: short, one field, the pictures to leave out, and a clear thanks.

function BugReportDialog({ me, state, shot: taken, onClose }: { me: Me; state: ReportState; shot: Shot | null; onClose: () => void }) {
  const [text, setText] = useState('');
  const [shots, setShots] = useState<Shot[]>(taken ? [taken] : []);
  // What is shown and what is sent, one and the same.
  const urls = chosenSizes(shots);
  const [reading, setReading] = useState(false);
  const [phase, setPhase] = useState<'write' | 'sending' | 'sent' | 'failed'>('write');
  const send = async () => {
    setPhase('sending');
    try {
      const [shot = null, ...moreShots] = urls;
      // No time limit: screenshots on a slow network may take longer than a call's 30 s to send.
      const r = await api('POST', '/api/reports', { text: text.trim(), shot, moreShots, state }, { timeoutMs: null });
      setPhase(r.error ? 'failed' : 'sent');
    } catch {
      setPhase('failed');
    }
  };
  if (phase === 'sent')
    return (
      <Dialog title={t('report.thanks')} onClose={onClose}>
        <p className="text-sm">{t('report.sent')}</p>
        <DialogButtons>
          <AppButton autoFocus onClick={onClose}>
            {t('report.done')}
          </AppButton>
        </DialogButtons>
      </Dialog>
    );
  // Everything sent, as the server gets it, apart from the pictures, shown after it: who, then the state.
  const sent = { reporter: { name: me.name, email: me.email, organisation: me.orgName }, ...state };
  return (
    <Dialog title={t('report.title')} onClose={onClose} maxWidthClass="max-w-lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !reading && phase !== 'sending') void send();
        }}
      >
        <p className="text-sm text-stone-600 dark:text-stone-300">{t('report.lead')}</p>
        <Group>
          <textarea
            aria-label={t('report.what')}
            placeholder={t('report.what')}
            rows={5}
            autoFocus
            className="block w-full min-w-0 resize-none bg-transparent px-4 py-3 text-sm outline-none placeholder:text-stone-400 dark:placeholder:text-stone-500"
            value={text}
            onChange={withMaxChars(BUG_REPORT_LIMITS.text, (e) => setText(e.target.value))}
          />
        </Group>
        <ReportShots shots={shots} urls={urls} onShots={setShots} busy={reading || phase === 'sending'} onBusy={setReading} />
        <details className="text-sm">
          <summary className="cursor-pointer text-sky-700 dark:text-sky-400">{t('report.showSent')}</summary>
          <p className="mt-2 text-stone-500 dark:text-stone-400">{t('report.never')}</p>
          {/* Focusable, so the keys scroll it. */}
          <pre tabIndex={0} role="region" aria-label={t('report.showSent')} data-testid="report-sent" className="mt-2 max-h-64 overflow-auto rounded-lg bg-stone-100 dark:bg-raised/50 p-3 text-xs whitespace-pre-wrap break-all select-text">
            {JSON.stringify(sent, null, 2)}
          </pre>
          {/* As large as they are read: what one of them shows is seen here before it is sent. */}
          {shots.map((shot, i) => (
            <img key={shot.id} src={urls[i]} alt={t('report.shot', { n: i + 1 })} className="mt-3 block w-full rounded-lg border border-separator" data-testid="report-sent-shot" />
          ))}
        </details>
        {phase === 'failed' && (
          <p className="text-sm text-red-600 dark:text-red-400" role="alert">
            {t('report.failed')}
          </p>
        )}
        <DialogButtons>
          <AppButton variant="cancel" onClick={onClose}>
            {t('common.cancel')}
          </AppButton>
          <AppButton type="submit" disabled={!text.trim() || reading} loading={phase === 'sending'}>
            {t('report.send')}
          </AppButton>
        </DialogButtons>
      </form>
    </Dialog>
  );
}

/**
 * Opens the report on the `report` command (the profile menu, the desktop app's Hjälp menu), with the window as it
 * showed and the state at that moment, not as they are when it is sent. Notes what goes live in the trail.
 */
export function BugReportHost({ me, live }: { me: Me; live: LiveChannel }) {
  const status = useDbStatus();
  const [open, setOpen] = useState<{ state: ReportState; shot: Shot | null } | null>(null);
  useAppCommand('report', () => {
    if (open) return;
    const state = reportState(me, status, live.pointer);
    void captureShot().then((shot) => setOpen({ state, shot }));
  });
  // Answers to the user's reports: asked for at the start and whenever the app comes back into view (unread.ts).
  useEffect(() => {
    void refreshUnread();
    const onVisible = () => document.visibilityState === 'visible' && void refreshUnread();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  useEffect(() => {
    let last = '';
    return live.subscribe((p) => {
      const now = !p.presentationId ? 'stopped' : p.black ? 'black' : `${p.presentationId.slice(0, 8)}/${(p.itemId ?? '-').slice(0, 8)} #${p.partIndex + 1}${p.overlayId ? ' +overlay' : ''}`;
      if (now !== last && (last || now !== 'stopped')) note('live', now);
      last = now;
    });
  }, [live]);
  return open && <BugReportDialog me={me} state={open.state} shot={open.shot} onClose={() => setOpen(null)} />;
}

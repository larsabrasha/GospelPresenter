import { useSyncExternalStore } from 'react';
import { t } from '../../i18n.ts';
import type { LiveControl, LiveLink } from '../../live/remote.ts';
import { KioskOutputRows } from './KioskOutputs.tsx';
import type { OutputsOwner } from './NoOutputLine.tsx';
import { AppButton } from '../../ui/AppButton.tsx';
import { CloseIcon, DesktopIcon, PlusIcon, QrCodeIcon } from '../../ui/icons.tsx';
import { ToggleRow } from '../../ui/Toggle.tsx';
import { viewersText } from '../Displays.tsx';
import { GROUP_LIST, PanelGroup, SHEET_LIST } from './PanelGroup.tsx';
import { useOutputs } from './useOutputs.ts';
import { OUTPUT_WINDOW } from '../../live/outputWindow.ts';
import { SoundOutputRow } from './SoundOutputRow.tsx';
import { SMALL_ACTION } from '../../ui/Group.tsx';
import { DEMO } from '../../demo/demo.ts';
import { NotInDemoRow } from '../../demo/NotInDemo.tsx';
import { MenuRow } from './phone/MenuRows.tsx';

/** Anslut tillfällig utgång, where there is no output to switch: the way on from "Välj utgång" (LIVE-R78). */
function ConnectRow({ onClick }: { onClick: () => void }) {
  if (DEMO) return <NotInDemoRow label={t('pairScreen.title')} />;
  return (
    <MenuRow icon={<PlusIcon className="size-5" />} onClick={onClick}>
      <span className="block pt-2">{t('pairScreen.title')}</span>
      <span className="block pb-2 text-[13px] text-stone-500 dark:text-stone-400">{t('pairScreen.withCode')}</span>
    </MenuRow>
  );
}

/**
 * Utgångar (spec 04 §1) in the live column, a group as iOS's Settings has (Lars, 2026-11-02): this computer's own, one
 * row for each display the app's window is not on, named as the operating system names it (or Annan skärm, a window of
 * its own, LIVE-R78; none on a phone); public outputs, each with how many watch; saved screens, which can be switched on
 * only while their page is open (LIVE-A21), an output gone saying so on its row; and temporary screens paired, with ✕ to
 * let one go (Anslut tillfällig utgång is in the info sheet from the bar's name, PresentationInfo; Lars, 2026-11-29; and
 * here on a phone with no output at all, `onPairScreen`). Taking an output from another presentation asks first
 * (LIVE-R23). Under this computer's own, Ljud: where the sound goes (SoundOutputRow), on a computer. Last the
 * organisation's kiosks, to hand the presentation over to (KioskOutputRows, LIVE-R62).
 */
export function OutputsPanel({ link, live, owner, sheet, onPairScreen }: { link: LiveLink; live: LiveControl; owner: OutputsOwner; sheet?: boolean; onPairScreen?: () => void }) {
  const { dialog, own, rows, temporary, askScreens, empty } = useOutputs(link, owner.sessionId);
  const windowOpen = useSyncExternalStore(owner.outputWindows.subscribe, owner.outputWindows.anyOpen);
  // A window of its own: where it goes, and once it is open what to do with it.
  const windowHint = (on: boolean) => t(window.gpDesktop ? 'live.noOtherScreen' : on ? 'live.moveWindow' : 'live.opensWindow');
  return (
    <>
      {dialog}
      <PanelGroup title={t('live.outputs')} hint={t('live.outputsHint')} sheet={sheet}>
        {own.map((x) => {
          // Chrome can put the output on a screen by name, once it may see them: asked first, in place of the switch.
          // Not while a window is open, as one is after a reload, which only the switch finds again.
          const ask = x.id === OUTPUT_WINDOW && !x.on && !windowOpen ? askScreens : undefined;
          return (
            <ToggleRow
              key={x.id}
              cell
              noSwitch={!!ask}
              label={x.name}
              checked={x.on}
              onChange={x.turn}
              icon={<DesktopIcon className={`size-4 shrink-0 ${x.on ? 'text-green-500' : 'text-stone-500 dark:text-stone-400'}`} />}
              sub={x.id === OUTPUT_WINDOW && !ask ? windowHint(x.on) : undefined}
              extra={
                ask && (
                  // Its own name, as the row, a label, would name it Annan skärm.
                  <AppButton variant="plain" aria-label={t('live.chooseScreen')} onClick={ask} className={SMALL_ACTION}>
                    {t('live.chooseScreen')}
                  </AppButton>
                )
              }
            />
          );
        })}
        {!sheet && <SoundOutputRow />}
        <ul className={sheet ? SHEET_LIST : GROUP_LIST} aria-label={t('live.outputs')}>
          {rows.map(({ display: d, chosen, sending, offline, elsewhere, viewers, toggle }) => (
            <li key={d.id}>
              <ToggleRow
                cell
                label={d.name}
                checked={sending}
                disabled={offline}
                noSwitch={offline}
                onChange={(v) => void toggle(v)}
                icon={
                  d.kind === 'public' ? (
                    <QrCodeIcon className={`size-4 shrink-0 ${sending ? 'text-green-500' : 'text-stone-400 dark:text-stone-500'}`} />
                  ) : (
                    <DesktopIcon off={offline} className={`size-4 shrink-0 ${sending ? 'text-green-500' : offline ? 'text-stone-300 dark:text-stone-500' : 'text-stone-500 dark:text-stone-400'}`} />
                  )
                }
                // An output gone says so on its own row, in orange while it is one chosen for this presentation.
                sub={offline ? t('screens.offline') : elsewhere !== null ? t('displays.sending', { name: elsewhere }) : undefined}
                warn={offline && chosen}
                extra={
                  d.kind === 'public' &&
                  sending &&
                  viewers !== undefined && <span className={`text-[11px] ${viewers > 0 ? 'text-green-600 dark:text-green-400' : 'text-stone-400 dark:text-stone-500'}`}>{viewersText(viewers)}</span>
                }
              />
            </li>
          ))}
          {temporary.map((x) => (
            <li key={x.id} className={`flex items-center justify-between gap-2 py-1.5 ${sheet ? 'px-4 min-h-12' : 'px-3 min-h-11'}`} aria-label={t('screens.temporary', { n: x.n })}>
              <span className={`flex items-center ${sheet ? 'gap-3.5 text-[17px] text-stone-900 dark:text-stone-100' : 'gap-2 text-sm text-stone-700 dark:text-stone-200'}`}>
                <DesktopIcon className={`${sheet ? 'size-5' : 'size-4'} shrink-0 text-green-500`} />
                {t('screens.temporary', { n: x.n })}
              </span>
              <AppButton
                variant="plain"
                aria-label={t('screens.disconnect', { n: x.n })}
                title={t('screens.disconnectShort')}
                onClick={x.disconnect}
                className="cursor-pointer touch:size-11 touch:-m-3 flex items-center justify-center text-stone-400 dark:text-stone-500 hover:text-red-500 dark:hover:text-red-400"
              >
                <CloseIcon className="size-4" />
              </AppButton>
            </li>
          ))}
          <KioskOutputRows link={link} live={live} sheet={sheet} otherwise={empty && onPairScreen && <li><ConnectRow onClick={onPairScreen} /></li>} />
        </ul>
      </PanelGroup>
    </>
  );
}

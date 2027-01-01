import type { ReactNode } from 'react';
import { t } from '../../../i18n.ts';
import { outputsNow } from '../../../live/anyOutputOn.ts';
import type { LiveLink } from '../../../live/remote.ts';
import { AppButton } from '../../../ui/AppButton.tsx';
import { QrCodeIcon, SquaresOverlapIcon, ToScreenIcon } from '../../../ui/icons.tsx';
import { GREY_TINT } from '../../../ui/glass.ts';
import { WARNING_TEXT } from '../../../ui/Toggle.tsx';
import { useNoOutput, type OutputsOwner } from '../NoOutputLine.tsx';

const QUIET = 'text-stone-500 dark:text-stone-400';
/** WARNING_TEXT for words on the button's grey, a step darker on light to be read there. */
const WARNING_WORDS = 'text-orange-800 dark:text-orange-500';
/** On the smallest phone lying down the words have no room beside an icon (LivePicture's Släck the same). */
const ICON = 'size-5 shrink-0 max-sm:lying:hidden';
/** There the words are orange in the icon's place. */
const WARNING_WITHOUT_ICON = 'max-sm:lying:text-orange-800 dark:max-sm:lying:text-orange-500';

interface Pressed {
  /** An overlay is shown: a sky dot, as the overlays are in the sheet the button opens. */
  overlayOn: boolean;
  onClick: () => void;
}

/**
 * A button under Släck on a phone, as wide as it, that opens Visning's sheet. Flat and grey, its words in the usual
 * weight: Släck is the one to find at once, and alone is lifted (Lars, 2027-01-01).
 */
function UnderClear({ overlayOn, onClick, icon, children }: Pressed & { icon: ReactNode; children: ReactNode }) {
  return (
    <AppButton
      variant="plain"
      onClick={onClick}
      className={`relative w-full lying:w-auto lying:flex-1 min-w-0 h-11 px-2 rounded-full flex items-center justify-center gap-2 text-[15px]/5 text-stone-600 dark:text-stone-300 cursor-pointer ${GREY_TINT}`}
    >
      {icon}
      <span className="min-w-0 text-left">{children}</span>
      {overlayOn && <span className="absolute top-1 right-2 size-2.5 rounded-full bg-sky-500 ring-2 ring-ground" aria-hidden="true" />}
    </AppButton>
  );
}

/**
 * Visning on the phone that presents (issue 115, LIVE-R77): the outputs and the overlays behind one button that says
 * where the picture goes, the output's name or how many they are, its icon green while it shows there; "Välj utgång"
 * once none is on, its icon in the orange of the line on a computer (NoOutputLine) and its words darker; a chosen
 * screen that is offline the same, saying so in orange. A name too long is cut short to the eye only.
 */
export function DisplayButton({ link, owner, ...pressed }: Pressed & { link: LiveLink; owner: OutputsOwner }) {
  const { outputs, none } = useNoOutput(link, owner);
  const { showing, offline } = outputsNow(outputs);
  const named = showing.length ? showing : offline;
  const words = named.length > 1 ? t('live.outputsOn', { n: named.length }) : (named[0]?.name ?? t(outputs.elsewhereToo ? 'live.outputs' : 'live.chooseOutput'));
  const colour = showing.length ? 'text-green-700 dark:text-green-500' : offline.length || none ? WARNING_TEXT : QUIET;
  const Icon = named.length === 1 && named[0]!.isPublic ? QrCodeIcon : ToScreenIcon;
  return (
    <UnderClear {...pressed} icon={<Icon className={`${ICON} ${colour}`} />}>
      <span className="sr-only">{t('live.display')}: </span>
      <span className={`block truncate ${none ? `text-stone-900 dark:text-stone-100 ${WARNING_WITHOUT_ICON}` : ''}`}>{words}</span>
      {!!offline.length && <span className={`block truncate text-[11px]/3 font-medium ${WARNING_WORDS}`}>{showing.length ? t('live.outputsOffline', { n: offline.length }) : t('screens.offline')}</span>}
    </UnderClear>
  );
}

/** The same on a phone that controls another's session, which does not know that computer's outputs: its overlays alone. */
export function OverlaysButton(pressed: Pressed) {
  return (
    <UnderClear {...pressed} icon={<SquaresOverlapIcon className={`${ICON} ${QUIET}`} />}>
      <span className="block truncate">{t('overlays.title')}</span>
    </UnderClear>
  );
}

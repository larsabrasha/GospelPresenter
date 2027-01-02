import { useDataReading } from '../../db/react.tsx';
import { liveSlide } from '../../db/views.ts';
import { t } from '../../i18n.ts';
import type { LiveControl } from '../../live/remote.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { GREY_TINT } from '../../ui/glass.ts';
import { ChevronRightIcon } from '../../ui/icons.tsx';
import { href } from '../../ui/router.ts';
import { useEndPresentation } from './useEndPresentation.ts';

/**
 * In Starta's place while this browser shows another presentation (LIVE-R85): that one is, its name, and the way to it,
 * where Avsluta is. A button in the bar on a computer; with `row` a line of its own, as a phone's bar has room for an
 * icon only. The name is this window's own database's, so never another organisation's; without one (not synced here
 * yet, deleted for good) the line says it without. Keyed by `id`, so a name never stands for the one shown after it.
 */
export function OtherShown({ id, row }: { id: string; row?: boolean }) {
  const name = useDataReading((d) => liveSlide(d, { presentationId: id, itemId: null, partIndex: 0, overlayId: null }).then((s) => s.name?.trim() ?? ''), [id], ['presentations']);
  if (name === undefined) return null; // for a moment, rather than the line without its name first
  return (
    <AppButton
      variant="plain"
      href={href({ page: 'presentation', id })}
      title={name || undefined} // whole, where it is cut short
      data-testid="other-shown"
      className={`flex items-center gap-2 text-stone-800 dark:text-stone-100 ${GREY_TINT} ${row ? 'min-h-12 rounded-2xl px-4 py-1.5' : 'h-9 touch:h-11 max-w-64 rounded-full pl-4 pr-3'}`}
    >
      <span className="flex-1 min-w-0 flex flex-col">
        <span className={`truncate ${!name ? 'text-[13px] font-semibold' : `text-stone-600 dark:text-stone-300 ${row ? 'text-[13px]/4' : 'text-[11px]/3.5'}`}`}>{t('live.otherShown')}</span>
        {name && <span className={`truncate font-semibold ${row ? 'text-[15px]/5' : 'text-[13px]/4'}`}>{name}</span>}
      </span>
      <ChevronRightIcon className="size-3.5 shrink-0 text-stone-500 dark:text-stone-400" />
    </AppButton>
  );
}

/**
 * Avsluta where the line leads when what is shown is in the trash or deleted: "Presentationen hittades inte" has no bar
 * to end it from, and no other presentation could be started until it was (LIVE-R85).
 */
export function EndGone({ id, live }: { id: string; live: LiveControl }) {
  const { dialog, end } = useEndPresentation(id, live);
  return (
    <div className="flex justify-center pt-4">
      {dialog}
      <AppButton variant="danger" filled onClick={() => void end()}>
        {t('live.end')}
      </AppButton>
    </div>
  );
}

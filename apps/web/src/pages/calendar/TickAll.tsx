import { t } from '../../i18n.ts';
import { TICK_ROW } from '../../ui/filterChip.ts';

/**
 * Markera alla over a dropdown's boxes to tick (Kalendrar, Lokaler; Lars, 2026-12-09), a line under it: ticked while
 * all are, half while some are. A tick turns them all on; with all on, off, so one is then picked alone.
 */
export function TickAll({ all, none, onAll }: { all: boolean; none: boolean; onAll: (on: boolean) => void }) {
  return (
    <>
      <label className={TICK_ROW}>
        <input
          type="checkbox"
          className="size-4 cursor-pointer"
          checked={all}
          ref={(box) => {
            if (box) box.indeterminate = !all && !none;
          }}
          onChange={() => onAll(!all)}
        />
        <span className="truncate">{t('filters.tickAll')}</span>
      </label>
      <div role="separator" className="h-px bg-separator" />
    </>
  );
}

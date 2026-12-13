import { t, type TextKey } from '../../i18n.ts';
import { AppButton } from '../../ui/AppButton.tsx';
import { CheckIcon } from '../../ui/icons.tsx';
import { toneOf } from './tones.ts';

/** The colours' names, for screen readers and as the swatches' tooltips. */
const COLOR_NAMES: TextKey[] = ['calendars.color0', 'calendars.color1', 'calendars.color2', 'calendars.color3', 'calendars.color4', 'calendars.color5', 'calendars.color6', 'calendars.color7'];

/** Färg: a calendar's colour (docs/calendars.md), a swatch of each of the eight to choose, a subscription's too. */
export function ColorSwatches({ color, onColor }: { color: number; onColor: (c: number) => void }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{t('calendars.color')}</p>
      <div role="radiogroup" aria-label={t('calendars.color')} className="flex flex-wrap gap-2.5">
        {COLOR_NAMES.map((key, i) => (
          <AppButton
            key={key}
            variant="plain"
            role="radio"
            aria-checked={i === color}
            aria-label={t(key)}
            title={t(key)}
            className={`size-9 touch:size-10 rounded-full grid place-items-center cursor-pointer text-white ${toneOf(i).dot} ${i === color ? 'ring-2 ring-offset-2 ring-stone-900 dark:ring-white ring-offset-surface' : ''}`}
            onClick={() => onColor(i)}
          >
            {i === color && <CheckIcon className="size-4" />}
          </AppButton>
        ))}
      </div>
    </div>
  );
}

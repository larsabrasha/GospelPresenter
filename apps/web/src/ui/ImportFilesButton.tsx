import { t } from '../i18n.ts';
import { useRoundAdd } from './AddButton.tsx';
import { FileButton } from './FileButton.tsx';
import { ArrowDownTrayIcon, PlusIcon } from './icons.tsx';

/**
 * Importera: the system's file picker for any number of files of `accept`; the same files can be picked again. `round`
 * draws it as a heading row's + (ui/AddButton.tsx), named Importera for screen readers and as its tooltip.
 */
export function ImportFilesButton(props: { accept: string; busy: boolean; testId: string; secondary?: boolean; round?: boolean; /** Its word for screen readers only on a phone, where the row is narrow. */ short?: boolean; /** Instead of Importera. */ label?: string; onFiles: (files: File[]) => void }) {
  const roundAdd = useRoundAdd((className) => <Picker {...props} className={className} />);
  return props.round ? roundAdd : <Picker {...props} />;
}

function Picker({ accept, busy, testId, secondary, round, short, label, className, onFiles }: { accept: string; busy: boolean; testId: string; secondary?: boolean; round?: boolean; short?: boolean; label?: string; className?: string; onFiles: (files: File[]) => void }) {
  return (
    <FileButton
      variant={round ? 'plain' : secondary ? 'secondary' : undefined}
      accept={accept}
      multiple
      busy={busy}
      testId={testId}
      onFiles={onFiles}
      // The library's own, the + or an empty one's button, is what `n` presses (ui/appKeys.ts); not one beside a search.
      data-new={secondary ? undefined : ''}
      aria-label={round ? t('images.import') : undefined}
      title={round ? t('images.import') : undefined}
      className={className ?? 'inline-flex items-center gap-1.5'}
    >
      {round ? <PlusIcon className="size-5" strokeWidth={2.25} /> : <ArrowDownTrayIcon className="size-4 shrink-0" />}
      {!round && <span className={short ? 'max-sm:sr-only' : undefined}>{label ?? t('images.import')}</span>}
    </FileButton>
  );
}

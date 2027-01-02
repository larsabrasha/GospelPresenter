import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { BUG_REPORT_LIMITS } from '@gp/core';
import { t } from '../i18n.ts';
import { newId } from '../ids.ts';
import { IMAGE_ACCEPT, imageFailure } from '../media/imports.ts';
import { AppButton } from '../ui/AppButton.tsx';
import { FileButton } from '../ui/FileButton.tsx';
import { CloseIcon, PhotoIcon } from '../ui/icons.tsx';
import { readShot } from './shots.ts';

/** A screenshot in the report being written: its data URL, and an id of its own, as two may be the same picture. */
export interface Shot {
  id: string;
  url: string;
}

/**
 * The screenshots of the report being written (docs/bug-reports.md, issue 158): small, each with a ✕, and a button that
 * takes several files at once, up to five in all. A file it cannot take is named with why, and the others stay. `busy`
 * while files are read (`onBusy`) or the report is being sent: nothing is added or removed then.
 */
export function ReportShots({ shots, onShots, busy, onBusy }: { shots: Shot[]; onShots: Dispatch<SetStateAction<Shot[]>>; busy: boolean; onBusy: (on: boolean) => void }) {
  const max = BUG_REPORT_LIMITS.shots;
  const box = useRef<HTMLDivElement>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const full = shots.length >= max;
  const add = async (files: File[]) => {
    setProblems([]);
    onBusy(true);
    const failed: string[] = [];
    const leftOut: string[] = [];
    let room = max - shots.length;
    for (const file of files) {
      if (!room) {
        leftOut.push(file.name);
        continue;
      }
      try {
        const shot = { id: newId(), url: await readShot(file) };
        onShots((all) => [...all, shot]);
        room--;
      } catch (e) {
        failed.push(imageFailure(file, e));
      }
    }
    if (leftOut.length) failed.push(t('report.shotsLeftOut', { max, names: leftOut.join(', ') }));
    setProblems(failed);
    onBusy(false);
  };
  const remove = (i: number) => {
    // Drawn at once, so the focus goes on to the next picture's ✕, the last one's, or the button under them.
    flushSync(() => {
      setProblems([]);
      onShots((all) => all.filter((_, j) => j !== i));
    });
    const buttons = [...box.current!.querySelectorAll<HTMLElement>('button')];
    buttons[Math.min(i, Math.max(0, buttons.length - 2))]?.focus();
  };
  return (
    <div ref={box} className="space-y-3">
      {!!shots.length && (
        <ul aria-label={t('report.shots')} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {shots.map((shot, i) => (
            <li key={shot.id} className="relative">
              <img
                src={shot.url}
                alt={t('report.shot', { n: i + 1 })}
                className="block w-full aspect-4/3 object-contain rounded-lg bg-stone-100 dark:bg-raised/50 border-[0.5px] border-separator"
                data-testid="report-shot"
              />
              <AppButton
                variant="plain"
                className="absolute top-2 right-2 before:absolute before:-inset-2.5 bg-red-500 hover:bg-red-600 text-white rounded-full size-6 flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-default"
                title={t('common.remove')}
                aria-label={t('report.removeShot', { n: i + 1 })}
                disabled={busy}
                onClick={() => remove(i)}
              >
                <CloseIcon className="size-3.5" />
              </AppButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <FileButton variant="secondary" accept={IMAGE_ACCEPT} multiple busy={busy || full} testId="report-file" onFiles={(files) => void add(files)}>
          <PhotoIcon className="size-4 shrink-0" />
          {t('report.addShots')}
        </FileButton>
        <p role="status" className="text-sm text-stone-500 dark:text-stone-400">
          {full ? t('report.shotsFull', { max }) : t('report.shotCount', { n: shots.length, max })}
        </p>
      </div>
      {!!problems.length && (
        <div role="alert" className="text-sm text-red-600 dark:text-red-400 space-y-1 break-words">
          {problems.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
      )}
    </div>
  );
}

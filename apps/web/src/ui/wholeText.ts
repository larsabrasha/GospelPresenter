import { useRef, useState } from 'react';
import { useFlushOnLeaving } from './AutoSave.tsx';

/**
 * The text of a field whose text is written whole, by Enter or once the field is left, not while it is typed as
 * AutoSaveField's: half a name would be a name of its own. Until then it is only here, so it is written too as the
 * page leaves or the component goes, by `write`, and counts as not saved (leaving.ts). Written, the field is empty for
 * the next one; refused, it has its text again. The newest text is in a ref: several of the leaving page's questions
 * may come before React draws, and one text is written once.
 */
export function useWholeText(write: (text: string) => Promise<boolean>) {
  const [text, setText] = useState('');
  const newest = useRef('');
  const writing = useRef<Promise<boolean> | undefined>(undefined);
  const type = (value: string) => {
    newest.current = value;
    setText(value);
  };
  /** Empties the field and runs `by`, which writes what was in it, or what was picked for it. */
  const take = (by: () => Promise<boolean>): Promise<boolean> => {
    const was = newest.current;
    type('');
    const ends = by().then((ok) => {
      if (writing.current === ends) writing.current = undefined;
      if (!ok && !newest.current) type(was);
      return ok;
    });
    writing.current = ends;
    return ends;
  };
  /** Writes what is typed, if anything is. */
  const done = (): Promise<boolean> | undefined => {
    const whole = newest.current.trim();
    if (whole) return take(() => write(whole));
    if (newest.current) type(''); // only spaces; an empty one draws nothing, as Tabell has one in every cell
    return writing.current;
  };
  useFlushOnLeaving(done);
  return { text, type, take, done };
}

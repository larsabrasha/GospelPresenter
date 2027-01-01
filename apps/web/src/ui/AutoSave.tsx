import { beforeLeaving, type Flush } from '../leaving.ts';
import { useCallback, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { t } from '../i18n.ts';
import { AppButton } from './AppButton.tsx';
import { Debounced, SaveBaseline } from './debounce.ts';
import { FloatingInput, FloatingTextarea } from './Floating.tsx';
import { TickIcon } from './icons.tsx';
import { useToast } from './Toast.tsx';

/** Tells the user a save was refused: a warning toast "Kunde inte spara". The current app shows nothing (spec 02, open question 10). */
export function useSaveFailed(): () => void {
  const toast = useToast();
  return useCallback(() => toast(t('common.saveFailed'), 'warning'), [toast]);
}

/** Waits for a write the next step depends on: true once it went through; false, logged and "Kunde inte spara" when it was refused. */
export function useTrySave(): (write: Promise<unknown>) => Promise<boolean> {
  const saveFailed = useSaveFailed();
  return useCallback(
    async (write) => {
      try {
        await write;
        return true;
      } catch (e) {
        console.error('save failed', e);
        saveFailed();
        return false;
      }
    },
    [saveFailed],
  );
}

/**
 * Writes what is not yet written when the page is left or the component goes: a sheet closed by Escape, a click beside
 * it or Back. Also when the page goes out of sight (`hidden`), as a phone may end it there without a word. `flush`
 * answers whether what was there to write is stored, which a closing window waits for (leaving.ts).
 */
export function useFlushOnLeaving(flush: (why: 'gone' | 'hidden') => ReturnType<Flush>) {
  const now = useEffectEvent(flush);
  useEffect(() => {
    const run = () => now('gone');
    const hide = () => void (document.visibilityState === 'hidden' && now('hidden'));
    // On its way down (`true`), so before the database lets go of its file at the same event (db.ts).
    addEventListener('visibilitychange', hide, true);
    // On leaving, before the database worker ends (leaving.ts `beforeLeaving`); `beforeunload` too, where a browser sends it.
    beforeLeaving.add(run);
    addEventListener('beforeunload', run);
    return () => {
      beforeLeaving.delete(run);
      removeEventListener('beforeunload', run);
      removeEventListener('visibilitychange', hide, true);
      void run();
    };
  }, []);
}

/**
 * The fading "✓ Sparad" at the right of a detail page's header
 * (Components/AutoSaveIndicator.razor): shown at each `show()`, faded after 2 s
 * over 300 ms. `node` goes into the header.
 */
export function useSavedIndicator(): { node: ReactNode; show: () => void } {
  const [state, setState] = useState<'hidden' | 'shown' | 'fading'>('hidden');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const show = useCallback(() => {
    for (const id of timers.current) clearTimeout(id);
    setState('shown');
    timers.current = [setTimeout(() => setState('fading'), 2000), setTimeout(() => setState('hidden'), 2300)];
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const node =
    state === 'hidden' ? null : (
      <span
        data-testid="saved"
        className={`text-xs text-stone-400 dark:text-stone-500 transition-opacity duration-300 ${state === 'fading' ? 'opacity-0' : 'opacity-100'} absolute right-0`}
      >
        <TickIcon strokeWidth={2} className="size-3.5 inline -mt-0.5 mr-0.5" />
        {t('common.saved')}
      </span>
    );
  return { node, show };
}

/** What the page can ask of an AutoSaveField. */
export interface AutoSaveControl {
  /** Saves what is typed now, and answers with the field's text once it is stored; null while it is not (refused, or a clash waits for a choice). */
  settle: () => Promise<string | null>;
}

/**
 * A field that saves 500 ms after the last keystroke, and at once when it
 * loses focus, unmounts or the window closes. While it has focus, and after
 * that until the stored value changes, it shows what the user typed rather
 * than the stored value, so neither its own save nor a sync arriving
 * meanwhile moves the cursor or takes back a letter. `onSave` returns the
 * write, or nothing when the value is not to be written (a blank name, say):
 * the field then shows the stored value again once the user leaves it.
 * `onSaved` hears of each write that succeeded; a refused write shows
 * "Kunde inte spara", and the field keeps what the user typed. What `check` finds wrong is not written either: the
 * field keeps it, with what is wrong under it (a year that could not be used went without a word).
 * With `warnOnClash` (a song part, D18, and its translations), a stored value that changes from elsewhere while the
 * user is typing in the field, or has text in it that was refused, to something else than they have, stops the saving
 * and shows a warning with the other text, and the choice to keep theirs (written at once) or take the other. One that
 * changes before they have typed is shown, so they go on from it rather than write over it unseen.
 * `onSave` is also told the text the user had before them as they began, or their own last save since: what the new
 * one takes the place of. After "Behåll min text" that is not the other's text, which they chose away.
 */
export function AutoSaveField({
  label,
  value,
  onSave,
  check,
  onSaved,
  multiline,
  warnOnClash,
  rows = 8,
  showLabel,
  bare,
  className,
  maxChars,
  type,
  inputMode,
  error,
  autoSelect,
  placeholder,
  inputClassName,
  lang,
  dir,
  control,
}: {
  label: string;
  value: string;
  onSave: (v: string, replaces: string) => Promise<unknown> | undefined;
  /** What is wrong with a value, in words; null for one to write. */
  check?: (v: string) => string | null;
  onSaved?: () => void;
  multiline?: boolean;
  /** Warns when another device changes the value while the user types in it (D18). */
  warnOnClash?: boolean;
  /** A multiline field's height in rows. */
  rows?: number;
  /** Shows a multiline field's label in the box, as other fields do; a part's text has none. */
  showLabel?: boolean;
  /** Written straight into its card, without a box of its own: a part's text, or a row of a card of fields. */
  bare?: boolean;
  className?: string;
  /** The field's most characters (AppConstraints; ui/maxChars.ts). */
  maxChars?: number;
  type?: 'text' | 'email';
  /** The keyboard a phone shows, digits for a year. */
  inputMode?: 'numeric';
  /** An error the page finds itself, shown under the field (an e-mail that is taken). */
  error?: string | null;
  /** Focused with its text picked as it first shows, to type over: the name of what was just made. */
  autoSelect?: boolean;
  /**
   * A one-line field without its floating name, this text shown while it is empty (an event's title as its heading);
   * in a bare multiline one, what to write there.
   */
  placeholder?: string;
  /** Classes for the input itself, after its own. */
  inputClassName?: string;
  /** A multiline field's language and direction, where its text is in another than the page's. */
  lang?: string;
  dir?: 'auto';
  control?: Ref<AutoSaveControl>;
}) {
  // What the user has typed, shown in place of `value`; null shows `value`.
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [saver] = useState(() => new Debounced<string>());
  const [baseline] = useState(() => new SaveBaseline());
  const saveFailed = useSaveFailed();
  // Whether `onSave` turned down the last value; read after a flush, so refs rather than state.
  const refused = useRef(false);
  const hasFocus = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  // Picked once, after it shows: a focus event of React's own autoFocus comes too early to pick the text.
  useEffect(() => {
    if (!autoSelect) return;
    input.current?.focus();
    input.current?.select();
  }, [autoSelect]);
  // Whether the user typed since the field got focus, and the other text while a clash waits for their choice.
  const [typed, setTyped] = useState(false);
  const [clash, setClash] = useState<string | null>(null);
  // What the typed text takes the place of: what the field showed before the first key, then this field's own saves.
  const replaces = useRef<string | null>(null);
  useEffect(() => {
    saver.use(
      (v) => {
        // Typed back to what is stored (or to this field's last write): nothing to write.
        if (baseline.unchanged(v, value)) {
          refused.current = false;
          return undefined;
        }
        if (check?.(v)) {
          refused.current = false; // the field keeps it, with what is wrong
          return undefined;
        }
        const write = onSave(v, replaces.current ?? value);
        refused.current = !write;
        if (write) {
          baseline.wrote(v);
          write.then(
            () => (replaces.current = v),
            () => undefined, // `settled` below tells of a refusal
          );
        }
        return write;
      },
      (result) => {
        if (result === 'saved') onSaved?.();
        else if (result === 'failed') {
          // Saves run one at a time, so the next one has not yet compared against this refused write.
          baseline.refused();
          saveFailed();
        }
      },
    );
  });

  // A new stored value (this field's own save coming back, or a sync) shows once the user has left the field.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    const own = baseline.stored(value);
    if (warnOnClash && !own && (focused || saver.busy || saver.failed || clash !== null) && typed && draft !== null && draft !== value) {
      // Changed elsewhere while the user types here: nothing more is written until they choose.
      saver.cancel();
      setClash(value);
    } else if (!focused && !saver.busy && clash === null && !(warnOnClash && saver.failed)) setDraft(null);
    // In the field, but nothing typed yet: the new text, or the first key would write over it unseen.
    else if (warnOnClash && focused && !typed && !saver.busy && clash === null) setDraft(value);
  }

  // Text that was refused, or waits for a choice, is only here: leaving loses it.
  useFlushOnLeaving(() => (saver.busy || saver.failed || clash !== null ? saver.flush().then(() => !saver.failed && clash === null) : undefined));

  const shown = draft ?? value;
  const onFocus = () => {
    hasFocus.current = true;
    setFocused(true);
    setDraft(shown);
    // Text of theirs that is not stored yet is still being typed, left and come back to or not.
    if (clash === null && !saver.busy && !saver.failed) {
      baseline.allBack();
      replaces.current = null;
      setTyped(false);
    }
  };
  const onChange = (e: { currentTarget: { value: string } }) => {
    replaces.current ??= shown;
    setDraft(e.currentTarget.value);
    setTyped(true);
    if (clash === null) saver.schedule(e.currentTarget.value);
  };
  const onBlur = () => {
    hasFocus.current = false;
    setFocused(false);
    const waiting = clash !== null;
    void saver.flush().then(() => {
      if (refused.current && !hasFocus.current && !waiting) setDraft(null);
    });
  };
  const keepMine = () => {
    setClash(null);
    saver.schedule(shown);
    void saver.flush();
  };
  const takeTheirs = () => {
    setClash(null);
    setTyped(false);
    replaces.current = null;
    saver.cancel();
    setDraft(focused ? value : null);
  };
  useImperativeHandle(control, () => ({
    settle: async () => {
      await saver.flush();
      return clash !== null || saver.failed ? null : shown;
    },
  }));
  // A part's text has no visible label, as in the current app; its name is for screen readers and tests.
  const field = multiline ? (
    <FloatingTextarea
      label={showLabel ? label : ''}
      aria-label={showLabel ? undefined : label}
      bare={bare}
      rows={rows}
      maxChars={maxChars}
      placeholder={placeholder}
      inputClassName={inputClassName}
      lang={lang}
      dir={dir}
      value={shown}
      onFocus={onFocus}
      onChange={onChange}
      onBlur={onBlur}
      className={className}
    />
  ) : (
    <FloatingInput
      label={label}
      bare={bare}
      type={type}
      inputMode={inputMode}
      maxChars={maxChars}
      error={error ?? (draft === null ? null : check?.(draft))}
      hideLabel={placeholder !== undefined}
      placeholder={placeholder}
      inputClassName={inputClassName}
      value={shown}
      ref={input}
      onFocus={onFocus}
      onChange={onChange}
      onBlur={onBlur}
      className={className}
    />
  );
  if (clash === null) return field;
  return (
    <>
      {field}
      <div role="alert" className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2 text-sm text-amber-800 dark:text-amber-200">
        <p className="font-medium">{t('autosave.clash')}</p>
        <p className="max-h-32 overflow-y-auto whitespace-pre-line text-stone-700 dark:text-stone-300" data-testid="clash-theirs">
          {clash}
        </p>
        <div className="flex flex-wrap gap-2">
          <AppButton variant="secondary" onClick={keepMine}>
            {t('autosave.keepMine')}
          </AppButton>
          <AppButton variant="neutral" onClick={takeTheirs}>
            {t('autosave.takeTheirs')}
          </AppButton>
        </div>
      </div>
    </>
  );
}

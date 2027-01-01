// Saving while the user types, 500 ms after the last change (Utils/Debouncer.cs in
// the current app). Unlike the current app, a pending save is never dropped:
// it is written at once when the field loses focus, the page goes away or the
// window closes (spec 02, "500 ms debounced auto-save").

/** How long after the last key a field saves. */
export const SAVE_AFTER_MS = 500;

/** How a save ended: written, not needed (`run` returned nothing), or refused. */
export type SaveResult = 'saved' | 'skipped' | 'failed';

/**
 * Runs `run` with the latest scheduled value once `delay` ms have passed
 * without a new one. Saves run one after another, in the order they were
 * flushed, and `settled` hears how each ended. `run` returns undefined when
 * there was nothing to write (a blank name, say).
 */
export class Debounced<T> {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private next: { value: T } | undefined;
  private running = 0;
  /** Whether the last save was refused, so what was typed is stored nowhere yet. */
  failed = false;
  private chain: Promise<void> = Promise.resolve();
  private run: (value: T) => Promise<unknown> | undefined;
  private settled: (result: SaveResult) => void;
  private readonly delay: number;

  constructor(run: (value: T) => Promise<unknown> | undefined = () => undefined, settled: (result: SaveResult) => void = () => {}, delay = SAVE_AFTER_MS) {
    this.run = run;
    this.settled = settled;
    this.delay = delay;
  }

  /** Swaps the functions, for a component whose callbacks change at each render; a waiting value then goes to the new `run`. */
  use(run: (value: T) => Promise<unknown> | undefined, settled: (result: SaveResult) => void): void {
    this.run = run;
    this.settled = settled;
  }

  /** Remembers `value` and starts the wait again. */
  schedule(value: T): void {
    this.next = { value };
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  /** Saves the waiting value now, if there is one; resolves when every save so far has ended. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    const next = this.next;
    this.next = undefined;
    if (next) {
      this.running++;
      this.chain = this.chain.then(async () => {
        let result: SaveResult;
        try {
          const write = this.run(next.value);
          if (write) await write;
          result = write ? 'saved' : 'skipped';
        } catch (e) {
          console.error('save failed', e);
          result = 'failed';
        }
        this.running--;
        this.failed = result === 'failed';
        this.settled(result);
      });
    }
    return this.chain;
  }

  /** Drops the waiting value, unsaved, and the refused one. */
  cancel(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.next = undefined;
    this.failed = false;
  }

  /** True while a value waits or a save runs. */
  get busy(): boolean {
    return this.next !== undefined || this.running > 0;
  }
}

/**
 * Tells whether a field's value differs from what is stored, counting the
 * field's own last write until it is the stored value: a save queued behind
 * another one sees the stored value from before the first, so typing "ab" and
 * back to "a" would otherwise look like nothing to write and leave "ab".
 * And tells a write of the field's own that comes back as the stored value from
 * another's change: each comes back once, so the same text again later is
 * another's, and what the field wrote before it is no longer what is stored.
 */
export class SaveBaseline {
  /** The field's last write, until it has come back or another's change has. */
  private last: string | undefined;
  /** The writes that have not come back yet, oldest first. */
  private coming: string[] = [];
  /** The last answer of `stored`, which React may ask for twice. */
  private answer: { value: string; own: boolean } | undefined;

  /** True when `value` is what is stored, or what was written last and is about to be. */
  unchanged(value: string, stored: string): boolean {
    return value === (this.last ?? stored);
  }

  /** Remembers a write of `value`. */
  wrote(value: string): void {
    this.last = value;
    this.coming.push(value);
  }

  /** The stored value is now `value`, another than before: whether that is a write of the field's own coming back. One may come back for several. */
  stored(value: string): boolean {
    if (this.answer?.value === value) return this.answer.own;
    const at = this.coming.indexOf(value);
    this.coming.splice(0, at + 1);
    if (at < 0 || !this.coming.length) this.last = undefined;
    this.answer = { value, own: at >= 0 };
    return at >= 0;
  }

  /** Drops the last write, once it was refused: the same value is then written again rather than taken as stored. */
  refused(): void {
    this.last = undefined;
    this.coming.pop();
  }

  /** Waits for no write any more: what changes from here on is another's. */
  allBack(): void {
    this.coming = [];
  }
}

/**
 * Calls `onSaved` once a write that is not debounced (a choice in a menu, say)
 * has gone through, and `onFailed` when it is refused; a refused write is
 * logged as `Debounced` logs one.
 */
export function afterWrite(write: Promise<unknown>, onSaved: () => void, onFailed: () => void): void {
  write.then(onSaved, (e: unknown) => {
    console.error('save failed', e);
    onFailed();
  });
}

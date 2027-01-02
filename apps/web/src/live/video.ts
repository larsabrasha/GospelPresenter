import { liveReconnectDelay, type LibraryVideo, type LiveVideo, type LiveVideoState, type VideoCodec, type VideoCommand, type VideoType } from '@gp/core';
import { holdVideo } from '../db/videoFolders.ts';
import { playUrl } from '../media/video.ts';
import type { LiveLink } from './remote.ts';
import { usePlayerState } from './usePlayerState.ts';

// Video during live (TODO.md "Video on the outputs"). The primary output plays
// it (playback.ts): one element, unmuted, picture and sound together, whose
// clock everything else follows; with no output window open, the presenting
// window plays it. The other output windows, and the presenting window's own
// picture, play it muted from the state the presenting window posts on the
// live channel; a paired screen does the same from the state in the canvas the
// server sends; a public output shows the still. Each follower works out where
// the video should be now and nudges its speed, or seeks when it is more than
// a fraction of a second off (`follow`).

/** What the outputs need of a video: which one, and what plays it. */
export interface VideoRef {
  hash: string;
  type: VideoType;
  codec: VideoCodec;
}

/** The presenting window's video now: the item, the video, playing or not, where, and how long. */
export interface VideoState extends VideoRef {
  itemId: string;
  playing: boolean;
  position: number;
  duration: number | null;
}

export type { VideoCommand } from '@gp/core';

/** What the live page drives: the engine in the presenting window. */
export interface VideoControl {
  state(): VideoState | null;
  subscribe(fn: () => void): () => void;
  command(c: VideoCommand): void;
  /** Where the video is at `now`, for a muted copy to follow; a controller, which plays nothing, has none. */
  live?(now?: number): LiveVideo | null;
}

/** What the output window follows: the video and where it was at `at` (this machine's clock), and the next one to buffer. */
export interface OutputVideo {
  video: LiveVideo | null;
  /** The video of the item after the live one: buffered now, so it starts at once when it goes live. */
  next: VideoRef | null;
}

/** A follower this far off seeks rather than nudging its speed: "more than a fraction of a second". */
export const SEEK_DRIFT_S = 0.3;
/** A follower within this of where it should be plays at normal speed. */
const IN_STEP_S = 0.04;
/** The most a follower changes its speed by to catch up or wait: 5 %, which nobody hears in a muted picture. */
const MAX_NUDGE = 0.05;

/** Where a video should be at `now`: its position at `at`, moved on while it plays, never past its end. */
export function expectedPosition(v: Pick<LiveVideo, 'playing' | 'position' | 'at'>, now: number, duration: number | null = null): number {
  const position = v.playing ? v.position + Math.max(0, now - v.at) / 1000 : v.position;
  return duration !== null && Number.isFinite(duration) ? Math.min(duration, position) : position;
}

/**
 * How a follower gets in step: seek when it is more than SEEK_DRIFT_S off
 * (or paused anywhere but where it should be), else play a little faster or
 * slower until it is within IN_STEP_S.
 */
export function follow(expected: number, actual: number, playing: boolean): { seekTo: number | null; rate: number } {
  const diff = expected - actual;
  if (!playing) return { seekTo: Math.abs(diff) > IN_STEP_S ? expected : null, rate: 1 };
  if (Math.abs(diff) > SEEK_DRIFT_S) return { seekTo: expected, rate: 1 };
  if (Math.abs(diff) <= IN_STEP_S) return { seekTo: null, rate: 1 };
  return { seekTo: null, rate: 1 + Math.max(-MAX_NUDGE, Math.min(MAX_NUDGE, diff / 2)) };
}

/**
 * Puts an element where `video` says, now; `now` is the clock `video.at` is on. `refused` hears whether the
 * browser would not let it play without a tap (true), or played it (false).
 */
export function keepInStep(el: HTMLVideoElement, video: LiveVideo, now: number, refused?: (r: boolean) => void) {
  const duration = Number.isFinite(el.duration) ? el.duration : null;
  const expected = expectedPosition(video, now, duration);
  const playing = video.playing && (duration === null || expected < duration);
  const seeks = seeksOf(el);
  if (!playing) seeks.last = null;
  else if (seeks.last && settling(el, seeks, expected, now)) {
    if (el.paused) play(el, refused);
    return;
  }
  const step = follow(expected, el.currentTime, playing);
  if (step.seekTo !== null && !el.seeking) {
    const target = playing ? Math.min(step.seekTo + seeks.lead, duration ?? Infinity) : step.seekTo;
    el.currentTime = target;
    if (playing) seeks.last = { target, at: now };
  }
  if (el.playbackRate !== step.rate) el.playbackRate = step.rate;
  if (playing && el.paused) play(el, refused);
  if (!playing && !el.paused) el.pause();
}

/**
 * Plays a follower, telling `refused` whether the browser wants a tap first. Any other refusal (an AbortError
 * when a seek or a new source cuts a play short) is tried again at the next check.
 */
function play(el: HTMLVideoElement, refused?: (r: boolean) => void) {
  void el.play().then(
    () => refused?.(false),
    (e: unknown) => notAllowed(e) && refused?.(true),
  );
}

// A playing follower's seek takes a moment before its clock moves again: half a second in Safari on an iPad,
// where every check found it more than SEEK_DRIFT_S behind and seeked anew, and the picture stood still (Lars,
// 2026-11-06). So after a seek it waits until the video moves, and the next seek aims ahead by what the last ones lost.

/** A follower's last seek while playing, until its clock moves, and how far ahead its seeks aim. */
interface Seeks {
  last: { target: number; at: number } | null;
  lead: number;
}
const followerSeeks = new WeakMap<HTMLVideoElement, Seeks>();
/** Past this a seek that has not moved the clock is given up, and the follower may seek again. */
const SETTLE_MS = 3000;
/** The most a seek aims ahead of where the video should be. */
const MAX_LEAD_S = 2;
/** How far past its target a seek's clock has to come to have moved: Safari lands a frame or so past it. */
const MOVED_S = 0.1;

function seeksOf(el: HTMLVideoElement): Seeks {
  let s = followerSeeks.get(el);
  if (!s) followerSeeks.set(el, (s = { last: null, lead: 0 }));
  return s;
}

/** Whether the last seek is still waiting for the clock to move; once it moves, how far behind it came out sets the lead. */
function settling(el: HTMLVideoElement, seeks: Seeks, expected: number, now: number): boolean {
  const last = seeks.last!;
  if (!el.seeking && el.currentTime > last.target + MOVED_S) {
    // Further off than any seek loses, the presenting window moved meanwhile (a seek by hand): nothing to learn.
    const lag = expected - el.currentTime;
    if (Math.abs(lag) <= MAX_LEAD_S) seeks.lead = Math.max(0, Math.min(MAX_LEAD_S, seeks.lead + lag));
    seeks.last = null;
    return false;
  }
  if (now - last.at < SETTLE_MS) return true;
  seeks.last = null;
  return false;
}

/** Whether a play() was refused for want of a tap. */
export const notAllowed = (e: unknown) => (e as Error | null)?.name === 'NotAllowedError';

/** Whether an element is advancing: playing, and not waiting for data. */
const advancing = (el: HTMLVideoElement) => !el.paused && !el.ended && el.readyState >= 3;

/** One element and the video it holds. */
interface Slot {
  el: HTMLVideoElement;
  ref: VideoRef | null;
  /** Lets go of the video's file, which stays where it is while the element has it (`holdVideo`). */
  release: () => void;
}

/** Takes the video out of the element, which is paused, and lets go of its file. */
function empty(slot: Slot) {
  slot.ref = null;
  slot.el.removeAttribute('src');
  slot.release();
  slot.release = () => {};
}

function newSlot(onEvent: (e: Event) => void): Slot {
  const el = document.createElement('video');
  el.preload = 'auto';
  el.playsInline = true;
  for (const e of ['play', 'pause', 'playing', 'waiting', 'seeked', 'loadedmetadata', 'durationchange', 'ended', 'ratechange']) el.addEventListener(e, onEvent);
  return { el, ref: null, release: () => {} };
}

/**
 * The presenting window's video: the item shown, playing in an element of its
 * own, with sound. A second element buffers the next video item, so it starts
 * at once when it goes live. Leaving the item stops it.
 */
export class VideoEngine implements VideoControl {
  private current: Slot;
  private spare: Slot;
  private itemId: string | null = null;
  private listeners = new Set<() => void>();
  /** Changes of item, so a URL that arrives late never loads into a newer one. */
  private turn = 0;

  constructor(
    private urlOf: (hash: string) => Promise<string | null> = playUrl,
    private hold: (hash: string) => () => void = holdVideo,
  ) {
    const onEvent = (e: Event) => {
      if (e.type === 'pause') this.notePause(e.target as HTMLVideoElement);
      this.notify();
    };
    this.current = newSlot(onEvent);
    this.spare = newSlot(onEvent);
    // Shown again: the video Safari paused while the page was hidden goes on from where it should be now.
    document.addEventListener('visibilitychange', () => {
      const held = this.hidden;
      if (document.hidden || !held) return;
      this.hidden = null;
      const el = this.current.el;
      el.currentTime = expectedPosition({ playing: true, ...held }, Date.now(), Number.isFinite(el.duration) ? el.duration : null);
      void this.start(el);
    });
  }

  /** Whether the video should play: started, and not paused by a hand, the black screen or another item. */
  private wanted = false;
  /** The browser would play the video only muted, or not at all, until someone taps this window. */
  private held = false;
  /**
   * Where the video was when the browser paused it because the page was hidden (Lars, 2026-11-06: Safari on an iPad
   * pauses a hidden tab's video, which the output tab in front of it opened, and the outputs stood still with it).
   * Meanwhile it is reported as playing on from there, so the outputs play on.
   */
  private hidden: { position: number; at: number } | null = null;

  private notePause(el: HTMLVideoElement) {
    if (el === this.current.el && this.wanted && !el.ended && document.hidden) this.hidden = { position: el.currentTime, at: Date.now() };
  }

  /** Our own pause: nothing to go on with when the page shows again. */
  private halt(el: HTMLVideoElement) {
    this.wanted = false;
    this.hidden = null;
    this.setHeld(false);
    el.pause();
  }

  /** Whether the browser holds the video back, or its sound, until someone taps this window. */
  refused(): boolean {
    return this.held;
  }

  private setHeld(held: boolean) {
    if (held === this.held) return;
    this.held = held;
    this.notify();
  }

  /**
   * A tap in this window (Safari lets an element play, and play sound, only once it has played inside a tap): the
   * video held back plays, with its sound, and the element buffering the next one plays a moment, muted, so it may start later.
   */
  unlock() {
    const el = this.current.el;
    if (this.wanted) {
      el.muted = false;
      void el.play().then(
        () => this.setHeld(false),
        () => undefined,
      );
    }
    const spare = this.spare.el;
    if (!this.spare.ref || !spare.paused) return;
    spare.muted = true;
    void spare.play().then(
      () => {
        spare.pause();
        spare.muted = false;
      },
      () => (spare.muted = false),
    );
  }

  state(): VideoState | null {
    const ref = this.current.ref;
    if (!this.itemId || !ref) return null;
    const el = this.current.el;
    const duration = Number.isFinite(el.duration) ? el.duration : null;
    if (this.hidden) {
      const position = expectedPosition({ playing: true, ...this.hidden }, Date.now(), duration);
      return { ...ref, itemId: this.itemId, playing: duration === null || position < duration, position, duration };
    }
    return { ...ref, itemId: this.itemId, playing: advancing(el), position: el.currentTime, duration };
  }

  /** The state as the outputs take it: where it is at this moment. */
  live(now = Date.now()): LiveVideo | null {
    const s = this.state();
    return s && { hash: s.hash, type: s.type, codec: s.codec, playing: s.playing, position: s.position, at: now };
  }

  /** Its elements, the one playing and the one buffering, for the sound to go where it is sent (soundOutput.ts). */
  elements(): HTMLVideoElement[] {
    return [this.current.el, this.spare.el];
  }

  /** The element playing the item's video, for the primary output to show. */
  picture(): HTMLVideoElement | null {
    return this.itemId && this.current.ref ? this.current.el : null;
  }

  /** The video buffered for the next item. */
  next(): VideoRef | null {
    return this.itemId ? (this.spare.ref ?? null) : (this.current.ref ?? null);
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * The item now live: a video item starts from its beginning, at once if it
   * was buffered; anything else stops the video. The same item again changes nothing.
   * `from` resumes it where it was instead (a reloaded window, Lars 2026-10-31), playing or not.
   */
  async show(item: { itemId: string; video: LibraryVideo } | null, from?: { position: number; playing: boolean }, attempt = 0) {
    if ((item?.itemId ?? null) === this.itemId) return;
    const turn = ++this.turn;
    this.halt(this.current.el);
    if (!item) {
      this.itemId = null;
      return this.notify();
    }
    const ref = { hash: item.video.hash, type: item.video.contentType, codec: item.video.codec };
    if (this.spare.ref?.hash === ref.hash && this.current.ref?.hash !== ref.hash) [this.current, this.spare] = [this.spare, this.current];
    this.itemId = item.itemId;
    if (this.current.ref?.hash !== ref.hash) {
      // The video before must not show under this item meanwhile (the review, 2026-11-09).
      empty(this.current);
      const release = this.hold(ref.hash);
      const url = await this.urlOf(ref.hash);
      if (turn !== this.turn) {
        release();
        return this.notify();
      }
      if (!url) {
        release();
        // Not to be had now (offline, the server busy): asked for again while the item stays live, a little later each
        // time, as a live socket reconnects (LIVE-R51).
        this.itemId = null;
        setTimeout(() => turn === this.turn && void this.show(item, from, attempt + 1), liveReconnectDelay(attempt + 1));
        return this.notify();
      }
      this.current.ref = ref;
      this.current.release = release;
      this.current.el.src = url;
    }
    this.pausedByBlack = false;
    this.current.el.currentTime = from ? Math.min(from.position, Math.max(0, item.video.duration / 1000 - 0.05)) : 0;
    if (!from || from.playing) await this.start(this.current.el);
    this.notify();
  }

  /** Paused by the black screen, so showing the picture again resumes it. */
  private pausedByBlack = false;

  /**
   * The black screen (B, Släck) pauses a playing video, picture and sound; the picture shown again resumes
   * it where it was (Lars, 2026-10-31). A video paused by hand stays paused.
   */
  setBlack(black: boolean) {
    const el = this.current.el;
    if (!this.itemId) return;
    if (black && !el.paused && !el.ended) {
      this.pausedByBlack = true;
      this.halt(el);
    } else if (!black && this.pausedByBlack) {
      this.pausedByBlack = false;
      void this.start(el);
    }
  }

  /** Buffers the next item's video, so its start is there when it goes live. */
  async buffer(video: LibraryVideo | null) {
    const slot = this.itemId ? this.spare : this.current;
    if (!video || slot.ref?.hash === video.hash || this.current.ref?.hash === video.hash) return;
    const turn = this.turn;
    const release = this.hold(video.hash);
    const url = await this.urlOf(video.hash);
    // Another item meanwhile, or the presentation ended: what comes next is no longer this.
    if (!url || turn !== this.turn || slot.ref?.hash === video.hash) return release();
    slot.release();
    slot.release = release;
    slot.ref = { hash: video.hash, type: video.contentType, codec: video.codec };
    slot.el.src = url;
    slot.el.load();
    this.notify();
  }

  command(c: VideoCommand): void {
    if (c.itemId !== this.itemId) return;
    const el = this.current.el;
    if (c.action === 'play') {
      if (el.ended) el.currentTime = 0;
      void this.start(el);
    } else if (c.action === 'pause') this.halt(el);
    else if (c.action === 'seek') {
      el.currentTime = c.position;
      if (this.hidden) this.hidden = { position: c.position, at: Date.now() };
    }
    if (c.action !== 'seek') this.pausedByBlack = false; // a choice by hand: black no longer decides
    this.notify();
  }

  /**
   * The presentation ended: the video stops with it, and its file, and the next one's, may go. Told also when only the
   * next one's was here, as the other outputs hold that one too.
   */
  stop() {
    this.turn++;
    const playing = this.itemId !== null;
    const had = playing || this.current.ref !== null || this.spare.ref !== null;
    this.itemId = null;
    if (playing) this.halt(this.current.el);
    empty(this.current);
    empty(this.spare);
    if (had) this.notify();
  }

  /** Another window plays from here on: the video stops, and where it was goes with it. */
  release(): VideoState | null {
    const s = this.state();
    this.stop();
    return s;
  }

  /**
   * Plays; a browser that refuses sound without a tap gets the picture going muted, and says it holds the sound
   * back. A play cut short by a pause or another item (an AbortError) is no refusal.
   */
  private async start(el: HTMLVideoElement) {
    this.wanted = true;
    el.muted = false;
    try {
      await el.play();
      this.setHeld(false);
    } catch (e) {
      if (!notAllowed(e) || !this.wanted || el !== this.current.el) return;
      el.muted = true;
      await el.play().catch(() => undefined);
      if (this.wanted && el === this.current.el) this.setHeld(true);
    }
  }

  private notify() {
    for (const fn of this.listeners) fn();
  }
}

/**
 * A session's video elsewhere, on a controller: what the owner last reported, its position moved on by
 * the time since the report while it plays. Commands go to the owner; nothing plays here.
 */
export class RemoteVideo implements VideoControl {
  private received = Date.now();
  private last: string | null = null;

  constructor(
    private link: Pick<LiveLink, 'sessions' | 'subscribe' | 'videoCommand'>,
    private sessionId: string,
    private onNotSent: () => void,
  ) {}

  private reported(): LiveVideoState | null {
    const v = this.link.sessions.find((s) => s.id === this.sessionId)?.video ?? null;
    const key = JSON.stringify(v);
    if (key !== this.last) {
      this.last = key;
      this.received = Date.now();
    }
    return v;
  }

  state(): VideoState | null {
    const v = this.reported();
    if (!v) return null;
    const position = v.playing ? v.position + (Date.now() - this.received) / 1000 : v.position;
    // The hash, type and codec are the presenting computer's concern: a controller only drives.
    return { itemId: v.itemId, playing: v.playing, position: v.duration === null ? position : Math.min(v.duration, position), duration: v.duration, hash: '', type: 'video/mp4', codec: 'h264' };
  }

  subscribe(fn: () => void): () => void {
    return this.link.subscribe(fn);
  }

  command(c: VideoCommand): void {
    if (!this.link.videoCommand(this.sessionId, c)) this.onNotSent();
  }
}

/** The video state, and while it plays, a fresh position four times a second. */
export const useVideo = (control: VideoControl): VideoState | null => usePlayerState(control);

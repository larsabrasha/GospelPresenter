// The size of the song on a visitor's phone (watchTextSize.ts): its steps, and the choice kept on the device.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTextSize, nextTextSize, setTextSize } from '../src/watchTextSize.ts';

const store = new Map<string, string>();
const working = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
const refuse = () => {
  throw new DOMException('refused', 'SecurityError');
};

describe('the text size on a public output', () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', working);
  });

  it('is the normal size until one is chosen', () => {
    expect(getTextSize()).toBe(1);
  });

  it('goes from normal to one and a half, to double, and back', () => {
    expect([nextTextSize(1), nextTextSize(1.5), nextTextSize(2)]).toEqual([1.5, 2, 1]);
  });

  it('is the chosen one the next time', () => {
    setTextSize(2);

    expect(getTextSize()).toBe(2);
  });

  it('is the normal size where what is kept is no step', () => {
    store.set('watch-text-size', '40');

    expect(getTextSize()).toBe(1);
  });

  it('is the normal size where the storage refuses', () => {
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });

    expect(getTextSize()).toBe(1);
  });

  it('is chosen without an error where the storage refuses', () => {
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });

    expect(() => setTextSize(1.5)).not.toThrow();
  });
});

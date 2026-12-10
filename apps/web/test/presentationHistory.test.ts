import { describe, expect, it } from 'vitest';
import type { PresentationSnapshot } from '@gp/core';
import { changesBetween, historyEntries, movedItems, type Names } from '../src/pages/presentation-editor/presentationHistory.ts';
import type { Version } from '../src/pages/versionHistory.ts';

const item = (id: string, title: string, more: Partial<PresentationSnapshot['items'][number]> = {}): PresentationSnapshot['items'][number] => ({
  id,
  type: 'song',
  title,
  sourceId: `s-${id}`,
  arrangementId: null,
  content: null,
  overlayId: null,
  note: null,
  ...more,
});

const base: PresentationSnapshot = {
  name: 'Söndag',
  eventDate: null,
  time: null,
  location: null,
  description: null,
  themeId: null,
  items: [item('a', 'Välkommen'), item('b', 'Psalm 1'), item('c', 'Läsning')],
};

const names: Names = {
  theme: (id) => (id ? `Tema ${id}` : 'Standard'),
  arrangement: (id) => (id ? `Arr ${id}` : ''),
  overlay: (id) => (id ? `Överlägg ${id}` : ''),
};

const version = (id: string, userId: string, createdAt: number, s: PresentationSnapshot): Version => ({ id, userId, createdAt, data: JSON.stringify(s) });

describe('the changes a presentation version shows', () => {
  it('names an item added by its title', () => {
    const after = { ...base, items: [...base.items, item('d', 'Härlig är jorden')] };

    expect(changesBetween(base, after, names)).toEqual([{ label: 'Lagt till', before: '', after: 'Härlig är jorden' }]);
  });

  it('names an item taken away by its title, struck out', () => {
    const after = { ...base, items: base.items.filter((i) => i.id !== 'c') };

    expect(changesBetween(base, after, names)).toEqual([{ label: 'Tagit bort', before: 'Läsning', after: '' }]);
  });

  it('names only the item dragged, not each it passed', () => {
    const after = { ...base, items: [base.items[1]!, base.items[2]!, base.items[0]!] };

    expect(changesBetween(base, after, names)).toEqual([{ label: 'Flyttat', before: '', after: 'Välkommen' }]);
  });

  it("shows an item's note before and after, under the item's name", () => {
    const before = { ...base, items: [item('b', 'Psalm 1', { note: 'Solo' })] };
    const after = { ...base, items: [item('b', 'Psalm 1', { note: 'Kör' })] };

    expect(changesBetween(before, after, names)).toEqual([{ label: 'Anteckning på Psalm 1', before: 'Solo', after: 'Kör' }]);
  });

  it('shows the theme by name, none as the default', () => {
    const after = { ...base, themeId: 'x' };

    expect(changesBetween(base, after, names)).toEqual([{ label: 'Tema', before: 'Standard', after: 'Tema x' }]);
  });

  it('shows nothing for two equal versions', () => {
    expect(changesBetween(base, structuredClone(base), names)).toEqual([]);
  });
});

describe('moved items', () => {
  it('finds none when the order is the same with items added and taken away', () => {
    expect(movedItems(['a', 'b', 'c'], ['x', 'a', 'c'])).toEqual([]);
  });

  it('finds the one moved up', () => {
    expect(movedItems(['a', 'b', 'c', 'd'], ['d', 'a', 'b', 'c'])).toEqual(['d']);
  });
});

describe('the list of a presentation history', () => {
  it("names who made each state, the newest version's person the present one's", () => {
    const v1 = version('v1', 'bertil', 2000, { ...base, name: 'Mitten' });
    const v2 = version('v2', 'anna', 1000, base);

    const entries = historyEntries({ ...base, name: 'Nu' }, [v1, v2], names);

    expect(entries.map((e) => [e.versionId, e.userId, e.changes.map((c) => c.after)])).toEqual([
      [null, 'bertil', ['Nu']],
      ['v1', 'anna', ['Mitten']],
      ['v2', null, []],
    ]);
  });
});

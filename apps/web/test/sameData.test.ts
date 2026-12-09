// A data hook keeps its value when a reload gives the same data (db/react.tsx `sameData`): a page draws nothing again
// for a change that did not touch what it shows.
import { describe, expect, it } from 'vitest';
import { keepSame, sameData } from '../src/db/react.tsx';

describe('sameData', () => {
  it('takes two loads of the same rows as the same', () => {
    const load = () => ({ items: [{ id: 'i1', title: 'Psalm', sort: 0, note: null }], theme: { name: 'Mörkt' } });

    expect(sameData(load(), load())).toBe(true);
  });

  it('tells a changed field apart', () => {
    const before = { items: [{ id: 'i1', title: 'Psalm' }] };

    expect(sameData(before, { items: [{ id: 'i1', title: 'Psalm 2' }] })).toBe(false);
  });

  it('tells a row more or less apart', () => {
    expect(sameData([1, 2], [1, 2, 3])).toBe(false);
  });

  it('compares maps by their entries', () => {
    const labels = () => new Map([['l1', { text: 'Vers', color: '#00f' }]]);

    expect([sameData(labels(), labels()), sameData(labels(), new Map([['l1', { text: 'Refräng', color: '#00f' }]]))]).toEqual([true, false]);
  });

  it('tells undefined from a first load apart', () => {
    expect(sameData(undefined, [])).toBe(false);
  });
});

describe('keepSame', () => {
  const rows = () => [
    { id: 'e1', title: 'Gudstjänst', fields: [{ name: 'Predikan', text: 'Anna' }] },
    { id: 'e2', title: 'Bön', fields: [] },
  ];

  it('keeps the value it had when a reload gives the same data', () => {
    const was = rows();

    expect(keepSame(was, rows())).toBe(was);
  });

  it('keeps the rows that did not change when one did', () => {
    const was = rows();
    const next = rows();
    next[1]!.title = 'Bönemöte';

    const kept = keepSame(was, next);

    expect([kept === was, kept[0] === was[0], kept[1] === was[1], kept[1]!.title]).toEqual([false, true, false, 'Bönemöte']);
  });

  it('matches rows by id when one comes before them', () => {
    const was = rows();
    const next = [{ id: 'e0', title: 'Ny', fields: [] }, ...rows()];

    const kept = keepSame(was, next);

    expect([kept[1] === was[0], kept[2] === was[1]]).toEqual([true, true]);
  });

  it('keeps the parts of an object that did not change', () => {
    const was = { columns: ['Predikan'], rows: rows() };
    const next = { columns: ['Predikan', 'Musik'], rows: rows() };

    const kept = keepSame(was, next);

    expect([kept.rows === was.rows, kept.columns === was.columns, kept.columns]).toEqual([true, false, ['Predikan', 'Musik']]);
  });
});

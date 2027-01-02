// What the Superadmin's page of new features says of a feature's choices, and what its date and time mean.
import { describe, expect, it } from 'vitest';
import type { NewFeatureChoices } from '@gp/core';
import { changeText, onForAny, onText, plannedText, startButton, startEffects, startFields, startOf, timeText, type Whom } from '../src/pages/newFeatureTexts.ts';

const SWEDEN = 'Europe/Stockholm';
const SOON = Date.UTC(2027, 0, 11, 8);
const LATER = Date.UTC(2027, 0, 18, 7);

const feature = (over: Partial<NewFeatureChoices>): NewFeatureChoices => ({ id: 'singingFish', feature: null, everyone: null, orgs: [], users: [], ...over });
const on = (name: string, startsAt: number | null = null) => ({ id: name, name, startsAt });

describe('whom a new feature is on for', () => {
  it.each<[string, Partial<NewFeatureChoices>]>([
    ['Av', {}],
    ['Av', { orgs: [on('Exempelkyrkan', SOON)] }],
    ['På för alla', { everyone: { startsAt: null, bySetting: false }, orgs: [on('Exempelkyrkan')] }],
    ['På för 1 organisation', { everyone: { startsAt: SOON, bySetting: false }, orgs: [on('Exempelkyrkan')] }],
    ['På för 2 användare', { users: [on('Anna'), on('Bo')] }],
    ['På för 2 organisationer och 1 användare', { orgs: [on('A'), on('B'), on('C', SOON)], users: [on('Anna')] }],
  ])('reads "%s"', (text, choices) => {
    expect([onText(feature(choices)), onForAny(feature(choices))]).toEqual([text, text !== 'Av']);
  });
});

describe('when a new feature starts for the next', () => {
  it('says nothing when none is planned', () => {
    expect(plannedText(feature({ orgs: [on('Exempelkyrkan')] }))).toBeNull();
  });

  it('names the only one', () => {
    expect(plannedText(feature({ users: [on('Anna', SOON)] }))).toBe(`Slås på för Anna ${timeText(SOON)}`);
  });

  it('names the first to come and counts the rest', () => {
    const choices = { everyone: { startsAt: LATER, bySetting: false }, orgs: [on('Exempelkyrkan', SOON)] };

    expect(plannedText(feature(choices))).toBe(`Slås på för Exempelkyrkan ${timeText(SOON)}, och 1 till`);
  });
});

describe('a change of a new feature', () => {
  const change = { at: SOON, by: 'Sam', startsAt: null };

  it.each([
    ['Slog på för alla', { ...change, what: 'on', kind: 'everyone', name: null }],
    ['Tog bort Anna', { ...change, what: 'off', kind: 'user', name: 'Anna' }],
    [`Planerade start för Exempelkyrkan ${timeText(LATER)}`, { ...change, what: 'planned', kind: 'org', name: 'Exempelkyrkan', startsAt: LATER }],
    ['Slog på för en raderad användare', { ...change, what: 'on', kind: 'user', name: null }],
    ['Tog bort en raderad organisation', { ...change, what: 'off', kind: 'org', name: null }],
  ] as const)('reads "%s"', (text, made) => {
    expect(changeText(made)).toBe(text);
  });
});

describe('what saving a start also does', () => {
  const NOW = Date.UTC(2027, 0, 2, 12);
  const PASSED = Date.UTC(2026, 0, 11, 8);
  const all: Whom = { kind: 'everyone', name: 'Alla' };
  const church: Whom = { kind: 'org', id: 'Exempelkyrkan', name: 'Exempelkyrkan' };
  const anna: Whom = { kind: 'user', id: 'Anna', name: 'Anna' };
  const bySetting = { everyone: { startsAt: null, bySetting: true } };
  const onForAll = { everyone: { startsAt: null, bySetting: false } };
  const time = timeText(SOON);
  const passed = 'Tiden har passerat, så funktionen slås på direkt.';

  it.each<[string, Partial<NewFeatureChoices>, Whom, number | 'now', string[]]>([
    ['at once for one, on by the setting: off for the others', bySetting, church, 'now', ['Funktionen är på för alla nu. Den slås av direkt för alla andra.']],
    ['planned for one, on by the setting: off for that one too', bySetting, church, SOON, [`Funktionen är på för alla nu. Den slås av direkt för alla, även för Exempelkyrkan, som får den ${time}.`]],
    ['planned for everyone, on by the setting: off until then', bySetting, all, SOON, [`Funktionen är på för alla nu. Den slås av direkt och slås på igen ${time}.`]],
    ['planned for everyone, on for everyone: off until then', onForAll, all, SOON, [`Funktionen är på för alla nu. Den slås av direkt och slås på igen ${time}.`]],
    ['planned for everyone, on for one too: that one keeps it', { ...onForAll, users: [on('Anna')] }, all, SOON, [`Funktionen är på för alla nu. Den slås av direkt och slås på igen ${time}. De som har ett eget val som är på behåller den.`]],
    ['planned for one that has it: off until then', { orgs: [on('Exempelkyrkan')] }, church, SOON, [`Valet för Exempelkyrkan är på nu. Det slås av direkt och slås på igen ${time}.`]],
    ['planned for one whose start came while the page was open: off until then', { users: [on('Anna', NOW - 1)] }, anna, SOON, [`Valet för Anna är på nu. Det slås av direkt och slås på igen ${time}.`]],
    ['planned for one, on for everyone by a choice: nothing', onForAll, anna, SOON, []],
    ['planned for one, off for that one: nothing', { orgs: [on('Exempelkyrkan')] }, anna, SOON, []],
    ['planned anew for one still to come: nothing', { users: [on('Anna', LATER)] }, anna, SOON, []],
    ['at once for one: nothing', {}, church, 'now', []],
    ['at once for everyone, on by the setting: nothing', bySetting, all, 'now', []],
    ['a time that has been: on at once', {}, church, PASSED, [passed]],
    ['a time that has been, on by the setting: on at once, and off for the others', bySetting, church, PASSED, [passed, 'Funktionen är på för alla nu. Den slås av direkt för alla andra.']],
  ])('%s', (_what, choices, whom, start, said) => {
    expect(startEffects(feature(choices), whom, start, NOW)).toEqual(said);
  });

  it.each<[string, boolean, number | 'now' | null]>([
    ['Slå på', true, 'now'],
    ['Planera', true, SOON],
    ['Planera', true, null],
    ['Spara', false, SOON],
    ['Spara', false, 'now'],
    ['Slå på', true, PASSED],
    ['Slå på', false, PASSED],
    ['Slå på', true, NOW],
  ])('is behind the button "%s" (new: %s, start: %s)', (text, isNew, start) => {
    expect(startButton(isNew, start, NOW)).toBe(text);
  });
});

describe('the start time’s fields', () => {
  it('start at the next whole hour for a new choice', () => {
    expect(startFields(null, SWEDEN, Date.UTC(2027, 0, 11, 22, 40))).toEqual({ day: '2027-01-12', time: '00:00' });
  });

  it('start at the time already planned', () => {
    expect(startFields(SOON, SWEDEN, 0)).toEqual({ day: '2027-01-11', time: '09:00' });
  });

  it.each([
    ['in winter', '2027-01-11', '09:00', Date.UTC(2027, 0, 11, 8)],
    ['in summer', '2027-07-11', '09:00', Date.UTC(2027, 6, 11, 7)],
    ['skipped as summer time starts', '2027-03-28', '02:30', Date.UTC(2027, 2, 28, 1, 30)],
    ['shown twice as it ends', '2027-10-31', '02:30', Date.UTC(2027, 9, 31, 1, 30)],
  ])('mean the instant the zone’s clock shows them: %s', (_what, day, time, instant) => {
    expect(startOf(day, time, SWEDEN)).toBe(instant);
  });

  it.each([
    ['an empty date', '', '09:00'],
    ['an empty time', '2027-01-11', ''],
    ['both empty', '', ''],
    ['a year half written', '0002-01-11', '09:00'],
    ['a year far off', '2727-01-11', '09:00'],
    ['a day that is not there', '2027-02-31', '09:00x'],
  ])('mean nothing that can be saved with %s', (_what, day, time) => {
    expect(startOf(day, time, SWEDEN)).toBeNull();
  });
});

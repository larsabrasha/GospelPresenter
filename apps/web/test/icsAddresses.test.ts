import { describe, expect, it } from 'vitest';
import { icsAddresses } from '../src/pages/calendar/icsAddresses.ts';

const ics = (id: string) => `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`;

describe('the calendar addresses a pasted address names', () => {
  it('is the address itself when it is a plain one', () => {
    expect(icsAddresses('  https://kyrkan.se/kalender.ics ')).toEqual(['https://kyrkan.se/kalender.ics']);
  });

  it('reads webcal as https', () => {
    expect(icsAddresses('webcal://kyrkan.se/kalender.ics')).toEqual(['https://kyrkan.se/kalender.ics']);
  });

  it("is each calendar a Google embed link names, at its public address, once each", () => {
    const link = 'https://calendar.google.com/calendar/u/0/embed?src=a%40group.calendar.google.com&src=sv.swedish%23holiday%40group.v.calendar.google.com&src=a%40group.calendar.google.com';

    expect(icsAddresses(link)).toEqual([ics('a@group.calendar.google.com'), ics('sv.swedish#holiday@group.v.calendar.google.com')]);
  });

  it("reads an add-calendar link's base64 id", () => {
    const link = `https://calendar.google.com/calendar/u/0?cid=${btoa('kyrkan@gmail.com').replace(/=+$/, '')}`;

    expect(icsAddresses(link)).toEqual([ics('kyrkan@gmail.com')]);
  });

  it('is none for what is not an address', () => {
    expect([icsAddresses('Gudstjänst söndag'), icsAddresses('ftp://kyrkan.se/a.ics')]).toEqual([[], []]);
  });
});

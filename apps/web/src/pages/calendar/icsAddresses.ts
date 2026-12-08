// The calendar addresses a pasted address names, for Importera från kalender (docs/planning.md, "Import from a
// calendar"): what is pasted is often not the `.ics` itself but a Google Calendar link shown on a church's web page.

/**
 * The `.ics` addresses a pasted address names: `webcal://` read as `https://`, and a Google Calendar link (an embed
 * or an "add this calendar" link) as each calendar it names (`src`, `cid`; plain or in base64) at its public address.
 * Empty when it is no address.
 */
export function icsAddresses(input: string): string[] {
  let url: URL;
  try {
    url = new URL(input.trim().replace(/^webcal:\/\//i, 'https://'));
  } catch {
    return [];
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return [];
  const ids = url.hostname === 'calendar.google.com' ? [...url.searchParams.getAll('src'), ...url.searchParams.getAll('cid')] : [];
  if (!ids.length) return [url.href];
  return [...new Set(ids.map(googleId))].map((id) => `https://calendar.google.com/calendar/ical/${encodeURIComponent(id)}/public/basic.ics`);
}

/** A Google calendar's id from a link: as it is when it holds an @, else read from base64 (the links' own form). */
function googleId(value: string): string {
  if (value.includes('@')) return value;
  try {
    const read = atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
    return read.includes('@') ? read : value;
  } catch {
    return value;
  }
}

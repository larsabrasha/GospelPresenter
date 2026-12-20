// The people of a synthetic Sunday on the demo (docs/synthetic-sunday.md): who they are, their goal in their own
// words (never a page's or a button's name), and how the run checks from the app's state that the goal was reached.
// Only the pastor so far: the first step.

/** The Sunday after `today` (a week on, if today is one), as the pastor would say it. */
function nextSunday(today = new Date()) {
  const day = new Date(today);
  day.setDate(day.getDate() + (7 - day.getDay() || 7));
  return day;
}

const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const SONGS = ['Tryggare kan ingen vara', 'Blott en dag', 'Den blomstertid nu kommer'];
const SERMON = 'Gud ger inte upp';

/**
 * The events and presentations the start page lists, by address, with the text of their row; the folded ones without
 * a date opened first. A presentation is the event's, so a new event with nothing in it yet has no presentation.
 */
async function listed(page) {
  const fold = page.getByRole('button', { name: /utan datum/i, expanded: false });
  if (await fold.count()) await fold.first().click();
  return page.locator('a[href^="/calendar/"], a[href^="/presentations/"]').evaluateAll((all) =>
    all.map((a) => ({ href: a.getAttribute('href'), row: ((a.closest('li') ?? a.parentElement)?.innerText ?? a.innerText).replace(/\s+/g, ' ').trim() })),
  );
}

/** The slideshows of the library (Bildspel), by name: where a slide of one's own text is made (docs/custom-slides.md). */
async function slideshows(page, base) {
  await page.goto(base + '/admin/custom-slides');
  await page.getByRole('heading', { name: 'Bildspel' }).first().waitFor({ timeout: 10_000 }).catch(() => {});
  return page.locator('a[href^="/admin/custom-slides/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')));
}

/** What the run compares with afterwards, read before the agent starts; the page is back on the start page after. */
export async function before(page, base) {
  const shows = await slideshows(page, base);
  await page.goto(base + '/');
  await page.getByTestId('demo-band').waitFor();
  const links = await listed(page);
  await page.goto(base + '/');
  await page.getByTestId('demo-band').waitFor();
  return { links, shows };
}

/** What a presentation holds as text: its items, and every item's slides. */
async function read(page, base, href) {
  await page.goto(base + href);
  const items = page.getByRole('list', { name: 'Programpunkter' }).getByRole('button');
  await items.first().waitFor({ timeout: 10_000 }).catch(() => {});
  const names = await items.allInnerTexts();
  let text = await page.locator('body').innerText();
  for (let i = 0; i < names.length; i++) {
    await items.nth(i).click().catch(() => {});
    text += '\n' + (await page.locator('body').innerText());
  }
  return { items: names, text };
}

export const PEOPLE = {
  pastor: {
    title: 'Pastorn som planerar',
    budget: 100,
    // A guess, not proved: the first trial run's way (Ny, the template Gudstjänst, its date, Skapa, three songs found
    // by typing, the Bible reading) took 24 actions with 3 steps back, and the slide adds a few.
    shortest: 25,
    viewport: { width: 1280, height: 800 },
    persona: [
      'Du är Maria, 54, pastor i en liten församling. Du skriver predikningar i Word och planerar i mejl.',
      'Du öppnar programmet en gång i veckan och har aldrig använt det förut; en kollega sa bara att "allt finns där".',
      'Du är vänlig men har ont om tid. Du läser rubriker och knappar, inte långa texter. Du provar det som verkar rimligt,',
      'öppnar en meny eller två, men går inte systematiskt igenom allt. Fastnar du länge ger du upp, som Maria skulle.',
    ].join(' '),
    goal() {
      const day = nextSunday();
      return [
        `Planera gudstjänsten söndag ${day.getDate()} ${MONTHS[day.getMonth()]} klockan 11.`,
        'Den ska ha tre sånger: "Tryggare kan ingen vara", sången med raden "Allt ju vilar i min Faders händer"',
        '(du minns inte vad den heter), och "Den blomstertid nu kommer". Johannes 3:16 ska läsas.',
        `Och du vill ha en bild med predikans rubrik: "${SERMON}".`,
      ].join(' ');
    },
    /** Each part of the goal, checked on the new presentation that holds the most of it. */
    async check(page, base, was) {
      const newShows = (await slideshows(page, base)).filter((h) => !was.shows.includes(h));
      await page.goto(base + '/');
      await page.getByTestId('demo-band').waitFor();
      const known = new Set(was.links.map((l) => l.href));
      const added = (await listed(page)).filter((l) => !known.has(l.href));
      const day = nextSunday().getDate();
      const when = (row) => ({ what: `Söndagen den ${day}, kl. 11:00 (enligt raden på startsidan)`, ok: new RegExp(`\\b${day}\\b`).test(row) && row.includes('11:00'), seen: row });
      const presentations = added.filter((l) => l.href.startsWith('/presentations/'));
      if (presentations.length === 0) {
        const event = added.find((l) => l.href.startsWith('/calendar/'));
        return { presentation: null, criteria: [{ what: 'En ny händelse', ok: !!event }, ...(event ? [when(event.row)] : []), { what: 'En presentation till den', ok: false }] };
      }
      const judged = [];
      for (const l of presentations) {
        const p = await read(page, base, l.href);
        const criteria = [
          { what: 'En ny presentation', ok: true },
          when(l.row),
          ...SONGS.map((s) => ({ what: `Sången ${s}`, ok: p.items.some((i) => i.includes(s)) })),
          { what: 'Johannes 3:16', ok: /Joh(annes)?\.?\s*3:16/.test(p.text) || p.text.includes('Ty så älskade Gud världen') },
          { what: `Texten "${SERMON}" i presentationen, som vad som helst (en programpunkt räknas)`, ok: p.text.includes(SERMON) },
          // A slide of one's own is a slideshow (Bildspel); a canvas draws its text, so only that a new one exists is checked.
          { what: 'Ett nytt bildspel (en egen slide) i biblioteket', ok: newShows.length > 0 },
        ];
        judged.push({ presentation: l.href, items: p.items, criteria });
      }
      return judged.toSorted((a, b) => b.criteria.filter((c) => c.ok).length - a.criteria.filter((c) => c.ok).length)[0];
    },
  },
};

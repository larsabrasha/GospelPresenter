// The people of a synthetic Sunday on the demo (docs/synthetic-sunday.md): who they are, their goal in their own
// words (never a page's or a button's name), and how the run checks from the app's state that the goal was reached.
// All five of the sketch, on the demo; the desktop host's hand-over is not built.

/** The Sunday after `today` (a week on, if today is one), as the pastor would say it. */
function nextSunday(today = new Date()) {
  const day = new Date(today);
  day.setDate(day.getDate() + (7 - day.getDay() || 7));
  return day;
}

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
const COMPUTER = { viewport: { width: 1280, height: 800 } };
/** Today's service in the demo, in Swedish (apps/web/src/demo/demoTexts.ts), in its order. */
const TODAY = ['Härlig är jorden', 'Johannes 1:1-5', 'Tryggare kan ingen vara', 'O store Gud', 'Predikan.pdf'];

/**
 * The events and presentations the start page lists, by address, with the text of their row; the folded ones without
 * a date opened first. A presentation is the event's, so a new event with nothing in it yet has no presentation.
 */
async function listed(page) {
  const fold = page.getByRole('button', { name: /utan datum|without a date/i, expanded: false });
  if (await fold.count()) await fold.first().click();
  return page.locator('a[href^="/calendar/"], a[href^="/presentations/"]').evaluateAll((all) =>
    all.map((a) => ({ href: a.getAttribute('href'), row: ((a.closest('li') ?? a.parentElement)?.innerText ?? a.innerText).replace(/\s+/g, ' ').trim() })),
  );
}

/** The slideshows of the library (Bildspel), by name: where a slide of one's own text is made (docs/custom-slides.md). */
async function slideshows(page, base) {
  await page.goto(base + '/admin/custom-slides');
  await page.getByRole('heading', { name: /^(Bildspel|Slideshows)$/ }).first().waitFor({ timeout: 10_000 }).catch(() => {});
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

/**
 * What a presentation holds as text, read at a computer's width whatever the person used: its items' buttons in order,
 * each one's page with its slides once it is picked, and all of that together.
 */
async function read(page, base, href) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(base + href);
  const items = page.getByRole('list', { name: /^(Programpunkter|Items)$/ }).getByRole('button');
  await items.first().waitFor({ timeout: 10_000 }).catch(() => {});
  // Each row has a second button with no text (its menu); the rows are the buttons with text.
  const all = await items.allInnerTexts();
  const rows = all.map((name, at) => ({ name, at })).filter((r) => r.name.trim());
  const pages = [];
  for (const r of rows) {
    await items.nth(r.at).click().catch(() => {});
    pages.push(await page.locator('body').innerText());
  }
  return { items: rows.map((r) => r.name), pages, text: pages.join('\n') };
}

/** Today's presentation in the demo, from the start page's list read before the run. */
const today = (was) => was.links.find((l) => l.href.startsWith('/presentations/') && /Familjegudstjänst|Family Service/.test(l.row));

/** The words the agent ended with: its report's, else nothing. */
const lastWords = (log) => {
  const end = log.findLast((s) => s.kind === 'report');
  return end ? `${end.where ?? ''} ${end.note ?? ''}` : '';
};

/**
 * Who plans a Sunday at a computer, in the language of `l`: the pastor in Swedish, the visitor from another church
 * in English. Each part of the goal is checked on the new presentation that holds the most of it.
 */
function planner(l) {
  return {
    title: l.title,
    language: l.language,
    budget: 100,
    // A guess, not proved: the first trial run's way (Ny, the template Gudstjänst, its date, Skapa, three songs found
    // by typing, the Bible reading) took 24 actions with 3 steps back, and the slide adds a few.
    shortest: 25,
    context: { ...COMPUTER, ...l.context },
    persona: l.persona,
    goal: () => l.goal(nextSunday()),
    async check(page, base, was) {
      const newShows = (await slideshows(page, base)).filter((h) => !was.shows.includes(h));
      await page.goto(base + '/');
      await page.getByTestId('demo-band').waitFor();
      const known = new Set(was.links.map((x) => x.href));
      const added = (await listed(page)).filter((x) => !known.has(x.href));
      const day = nextSunday().getDate();
      const when = (row) => ({ what: `Söndagen den ${day}, kl. 11:00 (enligt raden på startsidan)`, ok: new RegExp(`\\b${day}\\b`).test(row) && row.includes('11:00'), seen: row });
      const presentations = added.filter((x) => x.href.startsWith('/presentations/'));
      if (presentations.length === 0) {
        const event = added.find((x) => x.href.startsWith('/calendar/'));
        return { presentation: null, criteria: [{ what: 'En ny händelse', ok: !!event }, ...(event ? [when(event.row)] : []), { what: 'En presentation till den', ok: false }] };
      }
      const judged = [];
      for (const x of presentations) {
        const p = await read(page, base, x.href);
        const criteria = [
          { what: 'En ny presentation', ok: true },
          when(x.row),
          ...l.songs.map((s) => ({ what: `Sången ${s}`, ok: p.items.some((i) => i.includes(s)) })),
          { what: 'Johannes 3:16', ok: l.john.test(p.text) },
          { what: `Texten "${l.sermon}" i presentationen, som vad som helst (en programpunkt räknas)`, ok: p.text.includes(l.sermon) },
          // A slide of one's own is a slideshow (Bildspel); a canvas draws its text, so only that a new one exists is checked.
          { what: 'Ett nytt bildspel (en egen slide) i biblioteket', ok: newShows.length > 0 },
        ];
        judged.push({ presentation: x.href, items: p.items, criteria });
      }
      return judged.toSorted((a, b) => b.criteria.filter((c) => c.ok).length - a.criteria.filter((c) => c.ok).length)[0];
    },
  };
}

const SV_MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The output window's picture, read after each of the volunteer's actions; none while it is not open. */
async function outputPicture(context) {
  const output = context.pages().find((p) => p.url().includes('/output'));
  if (!output) return { output: false };
  // The black screen fades in over 500 ms (e2e/overlays.spec.ts); the action's settling waited 400 of them.
  await new Promise((r) => setTimeout(r, 300));
  return {
    output: true,
    ...(await output.evaluate(() => {
      const one = (id) => document.querySelector(`[data-testid="${id}"]`);
      const cover = one('black-cover');
      return {
        text: [...document.querySelectorAll('[data-testid="slide-text"]')].map((e) => e.innerText).join('\n'),
        overlay: one('slide-overlay')?.innerText ?? '',
        black: cover ? Number(getComputedStyle(cover).opacity) > 0.5 : false,
        kind: one('slide-stage')?.dataset.kind ?? '',
      };
    })),
  };
}

/** The first of `seen` from `from` on that `test` holds for, or -1. */
const firstFrom = (seen, test, from = 0) => {
  if (from < 0) return -1;
  const at = seen.slice(from).findIndex((s) => s && test(s));
  return at < 0 ? -1 : at + from;
};

export const PEOPLE = {
  pastor: planner({
    title: 'Pastorn som planerar',
    persona: [
      'Du är Maria, 54, pastor i en liten församling. Du skriver predikningar i Word och planerar i mejl.',
      'Du öppnar programmet en gång i veckan och har aldrig använt det förut; en kollega sa bara att "allt finns där".',
      'Du är vänlig men har ont om tid. Du läser rubriker och knappar, inte långa texter. Du provar det som verkar rimligt,',
      'öppnar en meny eller två, men går inte systematiskt igenom allt. Fastnar du länge ger du upp, som Maria skulle.',
    ].join(' '),
    goal: (day) => [
      `Planera gudstjänsten söndag ${day.getDate()} ${SV_MONTHS[day.getMonth()]} klockan 11.`,
      'Den ska ha tre sånger: "Tryggare kan ingen vara", sången med raden "Allt ju vilar i min Faders händer"',
      '(du minns inte vad den heter), och "Den blomstertid nu kommer". Johannes 3:16 ska läsas.',
      'Och du vill ha en bild med predikans rubrik: "Gud ger inte upp".',
    ].join(' '),
    songs: ['Tryggare kan ingen vara', 'Blott en dag', 'Den blomstertid nu kommer'],
    john: /Joh(annes)?\.?\s*3:16|Ty så älskade Gud världen/,
    sermon: 'Gud ger inte upp',
  }),

  visitor: planner({
    title: 'Besökaren från en annan kyrka, på engelska',
    language: 'English',
    context: { locale: 'en-GB' },
    persona: [
      'You are Sarah, 46, who plans the services of a church in Leeds. You found this app on the web and want to know',
      'whether it would suit your church before you tell anyone about it. You have used other planning tools and',
      'presentation software, so you expect things where they usually are; you try what looks right, and give up if',
      'it takes too long, as someone only trying a demo would.',
    ].join(' '),
    goal: (day) => [
      `Plan the service on Sunday ${day.getDate()} ${EN_MONTHS[day.getMonth()]} at 11.`,
      'It should have three songs: "Amazing Grace", the song with the line "When peace, like a river, attendeth my way"',
      '(you do not remember its title), and "Be Thou My Vision". John 3:16 is to be read.',
      'And you want a slide with the sermon\'s title: "God does not give up".',
    ].join(' '),
    songs: ['Amazing Grace', 'It Is Well with My Soul', 'Be Thou My Vision'],
    john: /John\s*3:16|For God so loved the world/,
    sermon: 'God does not give up',
  }),

  music: {
    title: 'Musikledaren på mobilen',
    budget: 45,
    // A guess, not proved: the presentation opened, O store Gud moved first, its second verse left out, and a song
    // added last through Lägg till's search.
    shortest: 15,
    // A phone as e2e/phone.spec.ts has it: 390 px wide, touch.
    context: PHONE,
    persona: [
      'Du är Jonas, 38, och leder lovsången. Du kan sångerna utan och innan men har bara sett programmet på håll på en skärm.',
      'Det är tio minuter kvar till gudstjänsten och du står vid pianot med mobilen i handen. Du är stressad och vill',
      'ha det gjort snabbt: du läser bara det du måste och provar det som ser ut att stämma.',
    ].join(' '),
    goal() {
      return [
        'Gudstjänsten idag klockan 11 börjar om tio minuter. Kören vill börja med "O store Gud", så den ska sjungas först',
        'i stället för senare. I "O store Gud" ska andra versen hoppas över idag; den ska inte visas. Och lägg till',
        '"Den blomstertid nu kommer" allra sist, den var inte planerad. Resten ska vara som det är.',
      ].join(' ');
    },
    /** Today's presentation, read again: the order, the second verse of O store Gud, and what is last. */
    async check(page, base, was) {
      const p = await read(page, base, today(was).href);
      const store = p.items.findIndex((i) => i.includes('O store Gud'));
      return {
        presentation: today(was).href,
        items: p.items,
        criteria: [
          { what: 'O store Gud först', ok: store === 0, seen: p.items.join(' / ') },
          // Its second verse begins so (apps/web/src/demo/demoTexts.ts); the item's page shows only the parts it shows.
          { what: 'Andra versen i O store Gud visas inte', ok: store >= 0 && !p.pages[store].includes('åskans röst') },
          { what: 'Den blomstertid nu kommer sist', ok: (p.items.at(-1) ?? '').includes('Den blomstertid nu kommer') },
          { what: 'Resten kvar: Härlig är jorden, Johannes 1:1-5, Tryggare kan ingen vara, Predikan.pdf', ok: TODAY.filter((s) => s !== 'O store Gud').every((s) => p.items.some((i) => i.includes(s))) },
        ],
      };
    },
  },

  volunteer: {
    title: 'Volontären vid datorn',
    budget: 50,
    // A guess, not proved: the presentation opened, presenting started with the output window, the first song's two
    // verses, black, O store Gud's four slides, its first verse again, and the sermon's first slide.
    shortest: 16,
    context: COMPUTER,
    persona: [
      'Du är Elin, 17, och har lovat att sköta skärmen på gudstjänsten idag; den som brukar göra det är sjuk.',
      'Du är snabb med datorer och mobiler men har aldrig använt just det här programmet. Du läser inget som är längre',
      'än en rad, du klickar på det som ser rätt ut och rättar dig om det blir fel.',
    ].join(' '),
    goal() {
      return [
        'Gudstjänsten idag klockan 11 börjar nu. Mötesledaren har gett dig en lapp, och du gör en sak i taget, i ordning:',
        '1. Det som visas ska synas på den stora skärmen i salen; på den här datorn är den stora skärmen ett eget fönster.',
        '2. Första sången: visa första versen, och sedan andra versen.',
        '3. Nu ber vi: skärmen ska vara helt svart under bönen.',
        '4. "O store Gud": kollekten tas upp under sången, så att man ska ge kollekt ska synas över texten. Visa sången',
        'från början till slut.',
        '5. Kören vill sjunga första versen av "O store Gud" en gång till efter sista refrängen: visa den igen.',
        '6. Sist predikan: visa predikans första bild.',
      ].join(' ');
    },
    watch: outputPicture,
    /** What the output window showed after each action, in order: the slip's six steps. */
    async check(page, base, was, log) {
      const seen = log.filter((s) => s.kind === 'action').map((s) => s.seen ?? null);
      const says = (words) => (s) => (s.text ?? '').includes(words);
      const verse1 = firstFrom(seen, says('skön är själarnas'));
      const verse2 = firstFrom(seen, says('Tider skola komma'), verse1);
      const black = firstFrom(seen, (s) => s.black, verse2);
      const storeVerse2 = firstFrom(seen, says('åskans röst'));
      const again = firstFrom(seen, says('när jag den värld beskådar'), storeVerse2);
      const sermon = firstFrom(seen, (s) => s.output && !s.black && s.kind !== '' && s.kind !== 'song' && s.kind !== 'bible', Math.max(storeVerse2, 0));
      return {
        presentation: today(was)?.href ?? null,
        criteria: [
          { what: 'Utgångsfönstret öppet', ok: seen.some((s) => s?.output) },
          { what: 'Härlig är jorden: första versen, sedan andra', ok: verse2 >= 0 },
          { what: 'Svart skärm efter den', ok: black >= 0 },
          { what: 'Kollekten över O store Gud', ok: seen.some((s) => s && /när jag den värld|Då brister själen|åskans röst/.test(s.text ?? '') && (s.overlay ?? '').includes('Kollekt')) },
          { what: 'O store Gud till slutet: andra versen visad', ok: storeVerse2 >= 0 },
          { what: 'Första versen igen efter andra', ok: again >= 0 },
          { what: 'Predikans bild sist', ok: sermon >= 0, seen: sermon >= 0 ? `sorten "${seen[sermon].kind}"` : undefined },
        ],
      };
    },
  },

  newcomer: {
    title: 'Nykomlingen på mobilen',
    budget: 30,
    // A guess, not proved: today's presentation opened, who does what read on it, the third item opened.
    shortest: 4,
    context: PHONE,
    persona: [
      'Du är Birgitta, 72, och hjälper till i församlingen en gång i månaden. Du har en mobil som barnbarnet ställt in',
      'och använder den till samtal, bilder och ibland mejl. Du är noggrann och läser det som står, men du är rädd',
      'att förstöra något: du trycker inte på det som ser ut att ändra eller ta bort, och är du osäker frågar du hellre',
      'än chansar. Hittar du inte efter en stund ger du upp.',
    ].join(' '),
    goal() {
      return [
        'Du ska hjälpa till med kyrkkaffet efter gudstjänsten idag. Innan dess vill du veta vem som predikar idag.',
        'Och du vill läsa texten till den andra sången i förväg, så att du kan sjunga med. Du vill inte råka ändra något.',
        'Berätta i din rapport vem som predikar.',
      ].join(' ');
    },
    /**
     * Whether the second song's words were on the screen, read after each action: as text, or in a field (the song's
     * editor shows them so), and whether it was the editor.
     */
    async watch(context) {
      return context.pages()[0].evaluate(() => {
        const fields = [...document.querySelectorAll('textarea, input')].map((e) => e.value).join('\n');
        const words = 'Guds lilla barnaskara';
        return { lyrics: document.body.innerText.includes(words) || fields.includes(words), inFields: fields.includes(words) };
      });
    },
    async check(page, base, was, log) {
      const p = await read(page, base, today(was).href);
      return {
        presentation: today(was).href,
        items: p.items,
        criteria: [
          { what: 'Vem som predikar (Per Andersson) i agentens rapport', ok: lastWords(log).includes('Per Andersson') },
          // Its first verse's second line (apps/web/src/demo/demoTexts.ts).
          { what: 'Texten till Tryggare kan ingen vara på skärmen', ok: log.some((s) => s.seen?.lyrics) },
          { what: 'Läst utan att öppna något som ändrar (texten aldrig bara i redigeringsfält)', ok: log.some((s) => s.seen?.lyrics && !s.seen.inFields) },
          { what: 'Inget ändrat i dagens program', ok: p.items.length === TODAY.length && TODAY.every((s, i) => p.items[i].includes(s)), seen: p.items.join(' / ') },
        ],
      };
    },
  },
};

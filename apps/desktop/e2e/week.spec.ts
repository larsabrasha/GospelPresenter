// Vecka on the start page (docs/planning.md, "Vecka"): the rooms' week, a free hour tapped and booked, the week's title
// opening a month; Lokaler among the filters, a room unticked hiding its events, an event in two rooms one block; on a
// phone, a strip of days and the search over the week. The names are made up.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, newEventFrom, openAdmin, openPresentations, openStartSearch, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** A picture for whoever checks the look by eye, when GP_SHOTS names a folder. */
async function shot(page: Page, name: string) {
  if (!process.env.GP_SHOTS) return;
  await page.waitForTimeout(400); // a sheet slides in for 300 ms: the picture once it stands still
  await page.screenshot({ path: `${process.env.GP_SHOTS}/${name}.png`, fullPage: true });
}

/** The start page, under the church's name. */
async function openCalendar(page: Page) {
  await openPresentations(page);
  await expect(page.getByRole('heading', { name: 'Lilla Kyrkan', exact: true })).toBeVisible();
}

/** Lillsalen, and Fika in it today 11–12, as Vecka on the start page shows it at a desktop's width. */
async function weekWithFika(page: Page, rooms = ['Lillsalen']) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openAdmin(page, 'Lokaler');
  for (const room of rooms) {
    await page.getByRole('button', { name: 'Ny lokal' }).click();
    await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').fill(room);
    await page.getByRole('dialog', { name: 'Ny lokal' }).getByLabel('Namn').press('Enter');
    await expect(page.getByRole('dialog', { name: 'Ny lokal' })).toHaveCount(0);
  }
  await closeAdmin(page);
  await openCalendar(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Fika');
  await page.getByTestId('event-place').getByRole('button').click();
  for (const room of rooms) await page.getByRole('dialog', { name: 'Plats' }).getByRole('menuitemcheckbox', { name: room }).click();
  await page.getByRole('dialog', { name: 'Plats' }).getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await openCalendar(page);
  await page.getByRole('radio', { name: 'Vecka' }).click();
  await expect(page.getByRole('link', { name: /^Fika/ })).toBeVisible();
}

test('an event without a room shows its time alone in Vecka, not Utan lokal', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act: 14:00 on the week's first day, the built-in Gudstjänst, no room picked.
  await page.getByRole('button', { name: /kl 14:00$/ }).first().click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  await page.getByRole('dialog', { name: 'Gudstjänst' }).getByRole('button', { name: 'Skapa', exact: true }).click();
  await openCalendar(page);

  // Assert
  const block = page.getByRole('link', { name: /^Gudstjänst/ });
  await expect(block).toContainText('14:00');
  await expect(block).not.toContainText('Utan lokal');
  await expect(page.getByRole('link', { name: /^Fika/ })).toContainText('Lillsalen');
});

test('Vecka on a computer holds the whole day, 00 to 24, and opens scrolled to 07:00 under the days’ names', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  // Act
  await weekWithFika(page);

  // Assert: an hour is 40 px; the hours scroll inside the card, the days' names staying over them.
  const hours = page.getByTestId('week-hours');
  await expect(page.getByRole('button', { name: /kl 00:00$/ }).first()).toBeAttached();
  await expect(page.getByRole('button', { name: /kl 23:00$/ }).first()).toBeAttached();
  await expect.poll(() => hours.evaluate((el) => el.scrollTop)).toBe(7 * 40);
  expect(await hours.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
});

test("the mouse resting on an event in Vecka shows a card with its day, times and room, gone when it leaves", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  const fika = page.getByRole('link', { name: /^Fika/ });
  const card = page.getByRole('tooltip');

  // Act: laid there again until the card shows. On GitHub the windows of two tests share a screen, and the mouse can be
  // lost before the card's half second is over (#120).
  await expect(async () => {
    await page.mouse.move(5, 5);
    await fika.hover();
    await expect(card).toContainText('Fika', { timeout: 1500 });
    await page.waitForTimeout(500); // the card stays while the mouse rests
    expect(await card.count()).toBe(1);
  }).toPass({ timeout: 15_000 });

  // Assert
  await expect(card).toContainText(/\d\d:\d\d–\d\d:\d\d/);
  await expect(card).toContainText('Lillsalen');
  await expect(fika).toHaveAttribute('aria-describedby', (await card.getAttribute('id'))!);
  await page.mouse.move(5, 5);
  await expect(card).toHaveCount(0);
});

test('a free hour tapped in Vecka books it: the event takes that hour and the room picked', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act: 14:00 on the week's first day, the built-in Gudstjänst, then Lillsalen in the second step. Its tooltip says what a
  // click does, as its name does.
  const hour = page.getByRole('button', { name: /kl 14:00$/ }).first();
  await expect(hour).toHaveAttribute('title', /^Ny händelse .+ kl 14:00$/);
  await hour.click();
  // The template's own 11:00 is not shown over the hour tapped.
  await expect(page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('list', { name: 'Mallar' })).not.toContainText('11:00');
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  const when = page.getByRole('dialog', { name: 'Gudstjänst' });
  await expect(when.getByLabel('Tid', { exact: true })).toHaveValue('14:00');
  await expect(when.getByLabel('Sluttid', { exact: true })).toHaveValue('15:00');
  await when.getByRole('button', { name: 'Lillsalen' }).click();
  await shot(page, 'new-event-when');
  await when.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: the event is 14–15 in Lillsalen, and Vecka shows it.
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('14:00–15:00');
  await expect(page.getByTestId('event-place')).toContainText('Lillsalen');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toContainText('14:00 · Lillsalen');
  await shot(page, 'week');
  if (process.env.GP_SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();
      await page.getByRole('group', { name: 'Veckans dagar' }).getByRole('button').first().click();
      await shot(page, `week-phone-${theme}`);
      await page.getByRole('radio', { name: 'Lista' }).click();
      await shot(page, `list-phone-${theme}`);
      await page.getByRole('radio', { name: 'Vecka' }).click();
    }
  }
});

test("the day's last hour tapped in Vecka books it to midnight, and the event is not on the day after", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act: 23:00 on the week's first day.
  await page.getByRole('button', { name: /kl 23:00$/ }).first().click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  const when = page.getByRole('dialog', { name: 'Gudstjänst' });
  await expect(when.getByLabel('Sluttid', { exact: true })).toHaveValue('00:00');
  await when.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('23:00 – tis 00:00');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toHaveCount(1);
});

test("a day of Vecka's all-day row clicked books an event without a time that day", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act: the all-day row's first day, then Gudstjänst, whose own 11:00 it does not take.
  await page.getByRole('button', { name: /, hela dagen$/ }).first().click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  const when = page.getByRole('dialog', { name: 'Gudstjänst' });
  await expect(when.getByRole('switch', { name: 'Hela dagen' })).toBeChecked();
  await when.getByRole('button', { name: 'Skapa', exact: true }).click();

  // Assert: the event has no time, and stands in the all-day row.
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('Hela dagen');
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toBeVisible();
  await shot(page, 'week-all-day');
});

test("a day of Vecka's all-day row with an event in it has 24 px free to click for another (WCAG 2.5.8)", async () => {
  // Arrange: an event without a time on the week's first day.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  const day = page.getByRole('button', { name: /, hela dagen$/ }).first();
  await day.click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Tom händelse/ }).click();
  await page.getByRole('dialog').getByLabel('Titel').fill('Läger');
  await page.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openCalendar(page);
  await expect(page.getByRole('link', { name: /^Läger/ })).toBeVisible();

  // Act: the pixels in a row, down the day's middle, where the mouse reaches the button and not the event.
  const free = await day.evaluate((el) => {
    const { left, top, width, bottom } = el.getBoundingClientRect();
    let run = 0;
    let most = 0;
    for (let y = Math.ceil(top); y < bottom; y++) {
      run = document.elementFromPoint(left + width / 2, y) === el ? run + 1 : 0;
      most = Math.max(most, run);
    }
    return most;
  });

  // Assert
  expect(free).toBeGreaterThanOrEqual(24);
});

test("Vecka's title opens a month, and the day chosen there shows its week", async () => {
  // Arrange: Vecka (an event first: an empty church shows no views), and the 15th of next month, whose ISO week is expected.
  // The month opens at the week's Monday, which in a week across two months is in the one before today's.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const day = new Date(Date.UTC(monday.getFullYear(), monday.getMonth() + 1, 15));
  const thursday = new Date(day.getTime() + (3 - ((day.getUTCDay() + 6) % 7)) * 86_400_000);
  const week = Math.ceil(((thursday.getTime() - Date.UTC(thursday.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);

  // Act
  await page.getByRole('button', { name: /^Vecka \d+/ }).click();
  const month = page.getByRole('dialog', { name: 'Gå till en dag' });
  await month.getByRole('button', { name: 'Nästa månad' }).click();
  await month.getByRole('button', { name: /^\S+ 15 / }).click();

  // Assert: that week, and the month closed.
  await expect(page.getByRole('button', { name: new RegExp(`^Vecka ${week}\\b`) })).toBeVisible();
  await expect(month).toHaveCount(0);
});

/** Lokaler, among the filters under 🔍, with `room` unticked in its list. */
async function untickRoom(page: Page, room: string) {
  await openStartSearch(page);
  const chip = page.getByRole('button', { name: /^Lokaler:/ });
  // On a phone the chip is past the row's edge: brought in first, as a finger swipes it in, for the row scrolling
  // under an open dropdown closes it.
  await chip.scrollIntoViewIfNeeded();
  await chip.click();
  await page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: room }).uncheck();
}

test('a room unticked under Lokaler hides its events in Vecka, and ticked again shows them', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);

  // Act
  await untickRoom(page, 'Lillsalen');
  const hidden = await page.getByRole('link', { name: /^Fika/ }).count();
  await page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: 'Lillsalen' }).check();

  // Assert
  expect(hidden).toBe(0);
  await expect(page.getByRole('link', { name: /^Fika/ })).toBeVisible();
});

test('a room unticked under Lokaler hides its events in Lista too, and Rensa shows them again', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.getByRole('radio', { name: 'Lista' }).click();
  const fika = page.getByRole('link', { name: /^Fika/ });
  await expect(fika).toBeVisible();

  // Act
  await untickRoom(page, 'Lillsalen');
  await page.keyboard.press('Escape');
  const hidden = await fika.count();
  await page.getByRole('button', { name: 'Rensa' }).click();

  // Assert
  expect(hidden).toBe(0);
  await expect(fika).toBeVisible();
});

test('an event in two rooms is one block in Vecka, naming both, and stays while one of them is shown', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page, ['Lillsalen', 'Kyrksalen']);
  const fika = page.getByRole('link', { name: /^Fika/ });

  await expect(fika).toContainText('Kyrksalen, Lillsalen');
  const both = await fika.count();
  await shot(page, 'week-two-rooms');

  // Act
  await untickRoom(page, 'Kyrksalen');

  // Assert
  expect(both).toBe(1);
  await expect(fika).toHaveCount(1);
  await expect(fika).not.toContainText('Kyrksalen');
});

test('Vecka on a phone hides the search until 🔍, and has Lokaler among the filters under it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.setViewportSize({ width: 390, height: 844 });
  // No search on a phone until 🔍: waited for, as the page takes a moment to lay out the phone's top (it was read at
  // once and failed when it had not yet).
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toHaveCount(0);

  // Act
  await untickRoom(page, 'Lillsalen');
  await shot(page, 'week-phone-rooms');
  await page.keyboard.press('Escape');

  // Assert: Fika, in Lillsalen, gone; the chip says what is left, and the search stays while it is on.
  await expect(page.getByRole('link', { name: /^Fika/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Lokaler:/ })).toContainText('Utan lokal');
  await expect(page.getByRole('searchbox', { name: 'Sök' })).toBeVisible();
});

test('Vecka on a phone keeps the week and its days at the top while the day scrolls under them', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  // A short phone, so Fika's day (its hours only) is longer than the screen.
  await page.setViewportSize({ width: 390, height: 560 });
  const days = page.getByRole('group', { name: 'Veckans dagar' });
  await expect(days).toBeVisible();

  // Act: the page scrolled to its end, the day's last hours.
  const scrolled = await days.evaluate((el) => {
    let s = el.parentElement;
    while (s && getComputedStyle(s).overflowY !== 'auto') s = s.parentElement;
    s!.scrollTop = s!.scrollHeight;
    return s!.scrollTop;
  });

  // Assert: scrolled far past where the days stood, and they are still whole at the top.
  expect(scrolled).toBeGreaterThan(400);
  await expect(days).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Föregående vecka' })).toBeInViewport({ ratio: 1 });
  if (process.env.GP_SHOT_STICKY) await page.screenshot({ path: process.env.GP_SHOT_STICKY });
});

test('the search on a phone searches Vecka too, with the filters but Datum', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const fika = page.getByRole('link', { name: /^Fika/ });
  await expect(fika.first()).toBeVisible();

  // Act
  await page.getByRole('button', { name: 'Sök', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Sök' }).fill('ingen sådan');

  // Assert
  await expect(fika).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mina' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Datum', exact: true })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Sök' }).fill('fika');
  await expect(fika.first()).toBeVisible();
});

test('Markera alla under Lokaler is half ticked while some rooms are, and ticked shows them all', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await untickRoom(page, 'Lillsalen');
  const all = page.getByRole('dialog', { name: 'Lokaler' }).getByRole('checkbox', { name: 'Markera alla' });
  const half = await all.evaluate((box: HTMLInputElement) => box.indeterminate);

  // Act
  await all.click();

  // Assert
  expect(half).toBe(true);
  await expect(all).toBeChecked();
  await expect(page.getByRole('link', { name: /^Fika/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Lokaler:/ })).toContainText('Alla lokaler');
});

test('Markera alla under Lokaler unticks every room, so one ticked then shows alone', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await openStartSearch(page);
  await page.getByRole('button', { name: /^Lokaler:/ }).click();
  const list = page.getByRole('dialog', { name: 'Lokaler' });

  // Act
  await list.getByRole('checkbox', { name: 'Markera alla' }).click();
  await list.getByRole('checkbox', { name: 'Utan lokal' }).check();

  // Assert: Fika, in Lillsalen, left out with Utan lokal alone.
  await expect(list.getByRole('checkbox', { name: 'Lillsalen' })).not.toBeChecked();
  await expect(page.getByRole('link', { name: /^Fika/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Lokaler:/ })).toContainText('Utan lokal');
});

/** From Tailwind's `sm` to the last width under the pages' column of 720 px (issue 104). */
const NARROW_COMPUTER = [640, 660, 719];

test('the filters wrap on a narrow computer, so Rensa after them is whole, and + and the search with it', async () => {
  // Arrange: Lista, with Datum, a room's long name in the chip, and Rensa after it.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page, ['Stora salen med orgel och scen']);
  await page.getByRole('radio', { name: 'Lista' }).click();
  await untickRoom(page, 'Utan lokal');
  await page.keyboard.press('Escape');

  for (const view of ['Lista', 'Vecka', 'Tabell'])
    for (const width of NARROW_COMPUTER) {
      // Act
      await page.getByRole('radio', { name: view }).click();
      await page.setViewportSize({ width, height: 900 });

      // Assert
      await expect(startPage(page), `+ in ${view} at ${width} px`).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('searchbox', { name: 'Sök' }), `the search in ${view} at ${width} px`).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Rensa' }), `Rensa in ${view} at ${width} px`).toBeInViewport({ ratio: 1 });
    }
});

test("an event's page is no wider than a narrow computer's window", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await weekWithFika(page);
  await page.getByRole('link', { name: /^Fika/ }).click();
  const print = page.getByRole('button', { name: 'Skriv ut…' });
  await expect(print).toBeVisible();

  for (const width of NARROW_COMPUTER) {
    // Act
    await page.setViewportSize({ width, height: 900 });

    // Assert
    await expect(print, `at ${width} px`).toBeInViewport({ ratio: 1 });
  }
});

/** Vecka's next week, an event booked in it at 14:00, its page open; the week's title ("Vecka 51"). */
async function eventInNextWeek(page: Page): Promise<string> {
  await weekWithFika(page);
  await page.getByRole('button', { name: 'Nästa vecka' }).click();
  const next = (await page.getByText(/^Vecka \d+$/).textContent())!;
  await page.getByRole('button', { name: /kl 14:00$/ }).first().click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  await page.getByRole('dialog', { name: 'Gudstjänst' }).getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('14:00');
  return next;
}

test("the browser's back from an event opened in another week comes to that week, not to this one", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const next = await eventInNextWeek(page);

  // Act
  await page.goBack();

  // Assert
  await expect(page.getByText(/^Vecka \d+$/)).toHaveText(next);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toBeVisible();
});

test("an event's ‹ comes to the week it was opened in, as the browser's back does", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const next = await eventInNextWeek(page);

  // Act
  await page.getByRole('link', { name: 'Tillbaka', exact: true }).click();

  // Assert
  await expect(page.getByText(/^Vecka \d+$/)).toHaveText(next);
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toBeVisible();
});

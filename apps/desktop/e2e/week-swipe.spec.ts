// Vecka on a phone swiped as iOS's Calendar is (docs/planning.md, "Vecka"; Lars, 2026-12-10): the day to the next or
// the one before, the strip of days to the next week or the one before, the finger taking them along so what comes is
// seen while it moves (ui/swipe.ts). A mouse drags as a finger does, as these tests drag.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { newEventFrom, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** Vecka on a phone, with Fika today. */
async function phoneWeek(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Fika');
  await openPresentations(page);
  await page.getByRole('radio', { name: 'Vecka' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(strip(page)).toBeVisible();
}

const strip = (page: Page) => page.getByRole('group', { name: 'Veckans dagar' });
/** The day picked, by its name in the strip ("torsdag 10 december"). */
const picked = (page: Page) => strip(page).getByRole('button', { pressed: true });

/** A day `by` days from the one picked, named as the strip names it. */
async function dayFrom(page: Page, by: number): Promise<string> {
  const now = (await picked(page).getAttribute('aria-label'))!;
  return page.evaluate(
    (a) => {
      // The picked day's date from its name: this year's, or the next's or the last's near the turn of the year.
      const year = new Date().getFullYear();
      const name = (d: Date) => d.toLocaleDateString('sv', { weekday: 'long', day: 'numeric', month: 'long' });
      for (const y of [year, year + 1, year - 1])
        for (let d = new Date(y, 0, 1); d.getFullYear() === y; d.setDate(d.getDate() + 1))
          if (name(d) === a.now) return name(new Date(d.getFullYear(), d.getMonth(), d.getDate() + a.by));
      throw new Error(`no day named ${a.now}`);
    },
    { now, by },
  );
}

/** A drag sideways from x by dx at height y, let go unless `hold`. */
async function drag(page: Page, x: number, y: number, dx: number, hold = false) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 12 });
  if (!hold) await page.mouse.up();
}

test('a day swiped left shows the next day under the finger, and goes on to it once let go', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  const next = await dayFrom(page, 1);

  // Act: dragged half way, held.
  await drag(page, 330, 600, -180, true);

  // Assert: the next day is in view beside the one going, then picked once let go.
  const coming = page.locator(`section[aria-label="${next}"]`);
  expect((await coming.boundingBox())!.x).toBeLessThan(390);
  if (process.env.GP_SHOT_SWIPE) await page.screenshot({ path: process.env.GP_SHOT_SWIPE });
  await page.mouse.up();
  await expect(picked(page)).toHaveAccessibleName(next);
  await expect(page.getByRole('region', { name: next })).toBeInViewport();
});

test('a short drag of the day goes back to it, and books no hour', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  const today = (await picked(page).getAttribute('aria-label'))!;

  // Act
  await drag(page, 200, 600, 40);

  // Assert
  await expect(picked(page)).toHaveAccessibleName(today);
  await expect(page.getByRole('dialog', { name: 'Ny händelse' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: today })).toBeInViewport();
});

test('the strip swiped right goes to the week before, the same weekday picked in it', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  const before = await dayFrom(page, -7);
  const y = (await strip(page).boundingBox())!.y + 30;

  // Act
  await drag(page, 60, y, 200);

  // Assert
  await expect(picked(page)).toHaveAccessibleName(before);
  await expect(page.getByRole('region', { name: before })).toBeVisible();
});

test('a day swiped left from Sunday goes on to Monday, in the next week', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  await strip(page).getByRole('button').last().click();
  const monday = await dayFrom(page, 1);

  // Act
  await drag(page, 330, 600, -250);

  // Assert
  await expect(picked(page)).toHaveAccessibleName(monday);
  await expect(strip(page).getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
});

test('a finger swipes the day as the mouse does: touch events, the page left to scroll up and down', async () => {
  // Arrange: touch on, as a phone has it.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const next = await dayFrom(page, 1);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 600 }] });

  // Act
  await touch('touchStart', 330);
  for (let x = 320; x >= 120; x -= 20) await touch('touchMove', x);
  await touch('touchEnd', 120);

  // Assert
  await expect(picked(page)).toHaveAccessibleName(next);
});

test('Idag picks today, not only its week, when another day of the week is picked', async () => {
  // Arrange: another day of this week picked.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await phoneWeek(page);
  const today = await dayFrom(page, 0);
  await strip(page).getByRole('button', { pressed: false }).first().click();
  await expect(picked(page)).not.toHaveAccessibleName(today);

  // Act
  await page.getByRole('button', { name: 'Idag' }).click();

  // Assert
  await expect(picked(page)).toHaveAccessibleName(today);
});

/** Tomorrow, swiped to, an event booked on it at 14:00, its page open; tomorrow's name in the strip. */
async function eventOnTomorrow(page: Page): Promise<string> {
  await phoneWeek(page);
  const tomorrow = await dayFrom(page, 1);
  await drag(page, 330, 600, -250);
  await expect(picked(page)).toHaveAccessibleName(tomorrow);
  await page.getByRole('region', { name: tomorrow }).getByRole('button', { name: /kl 14:00$/ }).click();
  await page.getByRole('dialog', { name: 'Ny händelse' }).getByRole('button', { name: /^Gudstjänst/ }).click();
  await page.getByRole('dialog', { name: 'Gudstjänst' }).getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Tid: / })).toContainText('14:00');
  return tomorrow;
}

test("the browser's back from an event booked on a day swiped to comes to that day, not to today", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const tomorrow = await eventOnTomorrow(page);

  // Act
  await page.goBack();

  // Assert
  await expect(picked(page)).toHaveAccessibleName(tomorrow);
});

test("an event's ‹ comes to the day swiped to, as the browser's back does", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const tomorrow = await eventOnTomorrow(page);

  // Act
  await page.getByRole('link', { name: 'Tillbaka', exact: true }).click();

  // Assert
  await expect(picked(page)).toHaveAccessibleName(tomorrow);
});

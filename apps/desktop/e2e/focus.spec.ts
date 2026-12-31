// Where the keyboard's focus is while presenting, and that it is seen (issue 76, PLAT-R26): a slide reached by Tab has
// the lists' blue ring and is the one Enter shows; who never presses Tab sees no ring, and Enter is the next slide, as
// before; Starta, Avsluta and a new event put the focus where one goes on from.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, endPresentation, newEventFrom, openPresentations, pickItem, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const start = (page: Page) => page.getByRole('button', { name: 'Starta presentation' });
const end = (page: Page) => page.getByRole('button', { name: 'Avsluta presentation' });
const tile = (page: Page, n: number) => page.getByRole('button', { name: `Sång A ${n}` });
/** The slide shown, by its number. */
const expectShown = (page: Page, n: number) => expect(page.locator('[data-current="true"]')).toHaveAttribute('data-slide', new RegExp(`/${n - 1}$`));

/** The focus on nothing, as the page opens. */
const expectNoFocus = (page: Page) => expect(page.locator('body')).toBeFocused();

/** The blue of a list's focused row (sky-500), as the browser writes it in a shadow. */
const ringOf = (slide: Locator) =>
  slide.evaluate((el) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--color-sky-500)';
    document.body.append(probe);
    const sky = getComputedStyle(probe).color;
    probe.remove();
    return getComputedStyle(el).boxShadow.includes(sky);
  });

/** A song of four slides in a presentation, its page open. */
async function song(): Promise<Page> {
  host = await launch();
  const { page } = host;
  await setUpHost(host);
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Verse 2', 'A två'],
    ['Verse 3', 'A tre'],
    ['Verse 4', 'A fyra'],
  ]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await expect(tile(page, 4)).toBeVisible();
  return page;
}

test('a slide reached by Tab has a blue ring outside its own outline, and Enter shows that slide', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 1).click();
  await expectShown(page, 1);

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');

  await expect(tile(page, 3)).toBeFocused();
  expect(await ringOf(tile(page, 3))).toBe(true);
  // The one shown keeps its red and has no ring; the ring is no outline, so a slide made ready is told from it.
  expect(await ringOf(tile(page, 1))).toBe(false);
  await expect(tile(page, 3)).toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  await page.keyboard.press('Enter');
  await expectShown(page, 3);
  // Again: still that slide, as the ring still stands there.
  await page.keyboard.press('Enter');
  await expectShown(page, 3);
});

test('Enter shows the slide reached by Tab, not one made ready before it, and what says so moves along', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 1).click();
  await page.keyboard.press('ArrowRight');
  await expect(tile(page, 2).getByText('Tryck Enter för att visa')).toBeVisible();

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(tile(page, 3)).toBeFocused();
  await expect(tile(page, 2).getByText('Tryck Enter för att visa')).toBeHidden();
  await page.keyboard.press('Enter');

  await expectShown(page, 3);
});

test('the arrows after Tab take over: Enter shows the slide they made ready, then the next', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 1).click();
  await page.keyboard.press('Tab');
  await expect(tile(page, 2)).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(tile(page, 3)).toHaveAttribute('data-picked', 'true');
  expect(await ringOf(tile(page, 2))).toBe(false);
  await page.keyboard.press('Enter');
  await expectShown(page, 3);
  await page.keyboard.press('Enter');

  await expectShown(page, 4);
});

test('a slide clicked gets no ring when the arrows are used, and Enter is the next slide', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 1).click();

  await page.keyboard.press('ArrowRight');
  expect(await ringOf(tile(page, 1))).toBe(false);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');

  await expectShown(page, 2);
});

test('Enter presses a button reached by Tab, though a slide is made ready', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 4).click();
  await page.keyboard.press('ArrowLeft');
  await expect(tile(page, 3)).toHaveAttribute('data-picked', 'true');

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Släck' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.locator('[data-rested]')).toHaveAttribute('data-slide', /\/3$/);
});

test('Starta by the keyboard puts the focus on Avsluta, and once ended it is on Starta', async () => {
  const page = await song();
  await pickItem(page, 'Sång A');
  await start(page).focus();

  await page.keyboard.press('Enter');
  await expect(end(page)).toBeFocused();
  // Enter goes on as before: it shows a slide, and never asks to end what was just started.
  await page.keyboard.press('Enter');
  await expectShown(page, 1);
  // Left and come back to by Tab, Avsluta is pressed by Enter as any button.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(end(page)).toBeFocused();
  await page.keyboard.press('Enter');
  const asked = page.getByRole('dialog', { name: 'Avsluta presentation' });
  await expect(asked.getByRole('button', { name: 'Avsluta presentation' })).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(start(page)).toBeFocused();
});

test('Starta and Avsluta pressed on a phone move no focus', async () => {
  const page = await song();
  await page.setViewportSize({ width: 390, height: 844 });

  await start(page).click();
  await expect(end(page)).toBeVisible();
  await expectNoFocus(page);
  await endPresentation(page);

  await expect(start(page)).toBeVisible();
  await expectNoFocus(page);
});

/** What `key` held down does: the press, and its repeats as a Mac sends them. */
async function hold(page: Page, key: string) {
  for (let i = 0; i <= 8; i++) {
    await page.keyboard.down(key);
    await page.waitForTimeout(90); // between two repeats, as a Mac's keyboard sends them
  }
  await page.keyboard.up(key);
}

/** Presented still, and no question asked. */
async function expectGoesOn(page: Page) {
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(end(page)).toBeVisible();
}

const startBy = {
  mouse: (page: Page) => start(page).click(),
  keyboard: (page: Page) => start(page).press('Enter'),
};

for (const by of ['mouse', 'keyboard'] as const) {
  for (const key of ['Enter', 'Space']) {
    test(`${key} held after Starta by the ${by} shows one slide, and the presentation goes on`, async () => {
      const page = await song();
      await startBy[by](page);
      await expect(end(page)).toBeVisible();

      await hold(page, key);

      await expectGoesOn(page);
      await expectShown(page, 1);
    });
  }

  for (const [dialog, key, button] of [['Kortkommandon', '?', 'Stäng'], ['Avsluta presentation', 'ControlOrMeta+.', 'Avbryt']] as const) {
    test(`after Starta by the ${by}, the dialog ${dialog} closed by a click on ${button} and Enter twice show two slides`, async () => {
      const page = await song();
      await startBy[by](page);
      await expect(end(page)).toBeVisible();
      await page.keyboard.press(key);
      await page.getByRole('dialog', { name: dialog }).getByRole('button', { name: button, exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');

      await expectGoesOn(page);
      await expectShown(page, 2);
    });
  }
}

test('Enter held on Starta starts the presentation, and does nothing more', async () => {
  const page = await song();
  await start(page).focus();

  await hold(page, 'Enter');

  await expectGoesOn(page);
  await expect(page.locator('[data-current="true"]')).toHaveCount(0);
});

test('Enter held on Avsluta asks, and held in the question ends the presentation and does not start it again', async () => {
  const page = await song();
  await start(page).click();
  await tile(page, 1).click();
  await end(page).focus();

  await hold(page, 'Enter');
  const asked = page.getByRole('dialog', { name: 'Avsluta presentation' });
  await expect(asked).toBeVisible();
  await expectShown(page, 1);
  await hold(page, 'Enter');

  await expect(asked).toHaveCount(0);
  await expect(start(page)).toBeVisible();
});

test('after Avsluta by the mouse, Enter and Space start nothing', async () => {
  const page = await song();
  await start(page).click();
  await endPresentation(page);
  await expect(start(page)).toBeVisible();
  await expectNoFocus(page);

  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');

  // An arrow comes after them, and still only makes a slide ready.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-picked="true"]')).toHaveCount(1);
  await expect(start(page)).toBeVisible();
});

test('Avsluta by the mouse and its question answered by Enter: one Enter more starts nothing', async () => {
  const page = await song();
  await start(page).click();
  await end(page).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Avsluta presentation' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(start(page)).toBeVisible();

  await page.keyboard.press('Enter');

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-picked="true"]')).toHaveCount(1);
  await expect(start(page)).toBeVisible();
});

for (const [how, leave] of [
  ['Avbryt', (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Avbryt' }).click()],
  ['Escape', (page: Page) => page.keyboard.press('Escape')],
] as const) {
  test(`Avsluta by the mouse, its question left by ${how}, and Enter twice show two slides`, async () => {
    const page = await song();
    await start(page).click();
    await end(page).click();
    await expect(page.getByRole('dialog', { name: 'Avsluta presentation' })).toBeVisible();
    await leave(page);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');

    await expectGoesOn(page);
    await expectShown(page, 2);
  });
}

test('Avsluta by the keyboard has the focus back when its question is left', async () => {
  const page = await song();
  await start(page).click();
  await end(page).press('Enter');
  await expect(page.getByRole('dialog', { name: 'Avsluta presentation' })).toBeVisible();

  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(end(page)).toBeFocused();
});

test('a new event has the focus on its heading, not in a text field, and Tab goes on to its title', async () => {
  host = await launch();
  const { page } = host;
  await setUpHost(host);
  await openPresentations(page);
  await startPage(page).click();

  await newEventFrom(page, /^Tom händelse/, 'Städdag');

  await expect(page.getByRole('heading', { name: 'Städdag', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Titel')).toBeFocused();
});

test('a new event without a title has the focus in its title, to name it at once', async () => {
  host = await launch();
  const { page } = host;
  await setUpHost(host);
  await openPresentations(page);
  await startPage(page).click();

  await newEventFrom(page, /^Tom händelse/);

  await expect(page.getByLabel('Titel')).toBeFocused();
});

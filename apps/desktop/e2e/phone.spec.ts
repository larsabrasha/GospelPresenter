// The presentation on a phone (390×844), one view before and while presenting (docs/layout-2-0.md): the running
// order, each item a row opened to its parts' text, and Lägg till's song preview over the add dialog; presenting adds
// the picture and Släck.
import { expect, test, type Locator } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, ANNA, closeInfo, createPresentation, createSong, dragTo, editInfo, newEventFrom, newPresentation, openInfo, openPresentations, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

const PHONE = { width: 390, height: 844 };

/** A sheet once it has slid in (`sheet-in`), so its box is where it stays. */
async function settled(sheet: Locator) {
  await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return sheet;
}

/** The box of an element, which must lie wholly within the phone's screen. */
async function onScreen(l: Locator) {
  const box = (await l.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(PHONE.width);
  expect(box.y + box.height).toBeLessThanOrEqual(PHONE.height);
  return box;
}

test('on a phone the presentation is one column before and while presenting; Lägg till previews a song over the dialog; presenting adds the picture and Släck', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createSong(page, 'Sång C', [['Verse 1', 'C ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  const details = await editInfo(page);
  await details.getByRole('textbox', { name: 'Beskrivning' }).fill('Med nattvard');
  await details.getByRole('textbox', { name: 'Beskrivning' }).blur();
  await closeInfo(page);
  await page.setViewportSize(PHONE);
  await page.reload();

  // Before presenting: the running order, each item one row as the computer's running order has it (Lars, 2026-11-26:
  // an overview, for someone given a link to control it too); a tap opens its parts. ▶ in the bar, and no picture yet.
  const live = page.getByTestId('phone-live');
  const picture = page.getByTestId('phone-live-picture');
  const liveOrder = page.getByTestId('live-order');
  const start = live.getByRole('button', { name: 'Starta presentation' });
  await expect(liveOrder.getByText('A två')).toHaveCount(0);
  await liveOrder.getByRole('button', { name: 'Sång A', exact: true }).click();
  await expect(liveOrder.getByText('A två')).toBeVisible();
  // The description is in the info sheet from the bar's name, not over the list (Lars, 2026-11-29).
  await expect(liveOrder.getByTestId('description')).toHaveCount(0);
  await expect(picture).toHaveCount(0);
  await onScreen(start);

  // Lägg till asks which kind first, as a menu, Sånger first; that kind's dialog has no tabs (Lars, 2026-11-04).
  await live.getByRole('button', { name: 'Lägg till', exact: true }).click();
  const kinds = page.getByRole('dialog', { name: 'Lägg till' });
  await expect(kinds.getByRole('button').filter({ hasText: /\S/ })).toHaveText(['Sång', 'Bibeltext', 'Bild', 'Ljud', 'Video', 'Bildspel', 'Programpunkt']);
  await kinds.getByRole('button', { name: 'Sång', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Lägg till sång' });
  await expect(picker.getByRole('tablist')).toBeHidden();
  // The songs' preview is not beside the list; a tapped song opens it over the dialog.
  await picker.getByRole('list', { name: 'Sånger' }).getByRole('button', { name: /Sång B/ }).click();
  const preview = page.getByRole('dialog', { name: 'Sång B' });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole('list', { name: 'Sång B' }).getByRole('listitem')).toHaveCount(1);
  // It covers the add dialog, a sheet over the dimmed page, not the whole screen (SongTab.razor).
  const sheet = await onScreen(preview);
  expect(sheet).toEqual((await picker.locator('[data-dialog-box]').first().boundingBox())!);
  expect(sheet.height).toBeLessThan(PHONE.height);
  // Escape (or ✕) closes the preview only; the add dialog stays.
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(picker).toBeVisible();
  await picker.getByRole('list', { name: 'Sånger' }).getByRole('button', { name: /Sång B/ }).click();
  // Its pencil opens the song's editor, and back returns to the preview, one step, not to the list.
  await preview.getByRole('button', { name: 'Redigera', exact: true }).click();
  await page.getByRole('button', { name: 'Tillbaka' }).click();
  await expect(preview).toBeVisible();
  await preview.getByRole('button', { name: 'Stäng' }).click();
  await expect(preview).toBeHidden();
  // Added from the preview: it closes, and the dialog stays for the next song.
  await picker.getByRole('list', { name: 'Sånger' }).getByRole('button', { name: /Sång B/ }).click();
  await preview.getByRole('button', { name: 'Lägg till Sång B' }).click();
  await expect(page.getByRole('status').getByText('"Sång B" har lagts till')).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(picker).toBeVisible();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(liveOrder.locator('section')).toHaveCount(2);

  // Presenting: one column, the picture with Släck under it, and every part of every item as its slide, a computer's
  // tile. The list
  // slides down to make room as the block with the picture comes (liveMotion.ts): an animation runs on it at once.
  await start.click();
  await expect.poll(() => liveOrder.evaluate((el) => el.getAnimations().length), { intervals: [0, 20, 40] }).toBeGreaterThan(0);
  // Presenting, the description is in the info sheet from the bar's name.
  await expect((await openInfo(page)).getByTestId('description-sheet')).toHaveText('Med nattvard');
  await closeInfo(page);
  await expect(live).toBeVisible();
  // The title sits in the middle of the room between the back button and the buttons at the right, never under them.
  const title = (await live.getByTestId('presentation-info').boundingBox())!;
  const back = (await live.getByRole('link', { name: 'Tillbaka till presentationerna' }).boundingBox())!;
  const right = (await live.getByRole('link', { name: 'Inställningar', exact: true }).boundingBox())!;
  expect(title.x).toBeGreaterThanOrEqual(back.x + back.width);
  expect(title.x + title.width).toBeLessThanOrEqual(right.x);
  await onScreen(picture);
  await onScreen(page.getByRole('button', { name: 'Släck' }));
  await expect(liveOrder.locator('section')).toHaveCount(2);
  // Sång B, just added, opened, and Sång A, opened before, stayed open beside it; opening shows nothing.
  await expect(liveOrder.getByRole('button', { name: 'Sång A 2', exact: true })).toBeAttached();
  await expect(liveOrder.getByRole('button', { name: 'Sång B 1', exact: true })).toBeAttached();
  await expect(picture).not.toContainText('A ett');

  // A tap on a part shows it: VISAS on it (no NÄSTA on the next: Lars, 2026-11-25), the picture on the outputs.
  await liveOrder.getByRole('button', { name: 'Sång A 1', exact: true }).click();
  await expect(picture).toContainText('A ett');
  await expect(liveOrder.getByRole('button', { name: 'Sång A 1', exact: true })).toContainText('VISAS');
  await expect(liveOrder).not.toContainText('NÄSTA');
  // No arrows beside Släck (Lars, 2026-11-03): a tap on the next part shows it.
  await expect(page.getByRole('button', { name: 'Nästa bild' })).toHaveCount(0);
  await liveOrder.getByRole('button', { name: 'Sång A 2', exact: true }).click();
  await expect(picture).toContainText('A två');

  // Släck blacks the outputs and then rests until a part is shown again: nothing is marked as shown meanwhile, not
  // VISAS, nor the item's dot. The bar has ■ to end it, and no LIVE beside the name.
  await page.getByRole('button', { name: 'Släck' }).click();
  await expect(page.getByRole('button', { name: 'Släck', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Visa igen' })).toHaveCount(0);
  await expect(live.getByTestId('presentation-info')).not.toContainText('LIVE');
  await expect(live.getByRole('button', { name: 'Avsluta presentation' })).toBeVisible();
  await expect(liveOrder).not.toContainText('VISAS');
  await expect(liveOrder.getByLabel('LIVE')).toHaveCount(0);
  // Only a grey border says where → goes on from.
  await expect(liveOrder.getByRole('button', { name: 'Sång A 2', exact: true })).toHaveAttribute('data-rested', 'true');
  await liveOrder.getByRole('button', { name: 'Sång A 2', exact: true }).click();
  await expect(liveOrder.getByRole('button', { name: 'Sång A 2', exact: true })).toContainText('VISAS');
  await expect(page.getByRole('button', { name: 'Släck', exact: true })).toBeEnabled();

  // Lägg till while presenting adds right after the item shown, not at the end; nothing changes on the outputs.
  await live.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await kinds.getByRole('button', { name: 'Sång', exact: true }).click();
  await picker.getByRole('list', { name: 'Sånger' }).getByRole('button', { name: /Sång C/ }).click();
  await page.getByRole('dialog', { name: 'Sång C' }).getByRole('button', { name: 'Lägg till Sång C' }).click();
  await expect(page.getByRole('dialog', { name: 'Sång C' })).toBeHidden();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(liveOrder.locator('section')).toHaveCount(3);
  expect(await liveOrder.locator('section').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))).toEqual(['Sång A', 'Sång C', 'Sång B']);
  await expect(picture).toContainText('A två');

  // Markera in an item's … opens the computer's running order in select mode, that item ticked, each row moved by ≡;
  // the shown item cannot be ticked, so it cannot be removed.
  await expect(live.getByRole('button', { name: 'Redigera', exact: true })).toHaveCount(0); // no Edit button, as iOS 27
  await liveOrder.getByRole('button', { name: 'Mer om Sång C' }).click();
  await page.getByRole('button', { name: 'Markera', exact: true }).click();
  const edit = live.getByRole('list', { name: 'Programpunkter' });
  await expect(edit.getByRole('listitem')).toHaveText([/Sång A/, /Sång C/, /Sång B/]);
  await expect(edit.getByRole('button', { name: /Sång A/ })).toBeDisabled();
  await expect(edit.getByRole('button', { name: /Sång C/ })).toHaveAttribute('aria-pressed', 'true');
  // The ≡ is named in the accessibility tree, as a screen reader and an agent find it (docs/synthetic-sunday.md).
  await dragTo(page, edit.getByRole('img', { name: 'Flytta Sång C' }), edit.getByRole('listitem').nth(2), 'below');
  await expect(edit.getByRole('listitem')).toHaveText([/Sång A/, /Sång B/, /Sång C/]);
  await live.getByRole('button', { name: 'Klar' }).click();
  expect(await liveOrder.locator('section').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))).toEqual(['Sång A', 'Sång B', 'Sång C']);

  // Redigera in an item's … opens the song alone in Inställningar's dialog, titled Sång: no list, no way back,
  // only Stäng.
  await liveOrder.getByRole('button', { name: 'Mer om Sång B' }).click();
  await page.getByRole('button', { name: 'Redigera', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Sång', exact: true });
  await expect(settings.getByRole('heading', { name: 'Sång B', exact: true })).toBeVisible();
  await expect(settings.getByRole('navigation', { name: 'Administration' })).toHaveCount(0);
  await expect(settings.getByRole('link', { name: /Inställningar|Tillbaka/ })).toHaveCount(0);
  await settings.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(settings).toHaveCount(0);
  await expect(live).toBeVisible();

  // At desktop size the editor and the live column are back; on the phone again, the one column.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(live).toBeHidden();
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await page.setViewportSize(PHONE);
  await expect(live).toBeVisible();

  // Lying down, the running order is at the left and the picture at the right, beside it.
  await page.setViewportSize({ width: 844, height: 390 });
  const order = (await liveOrder.boundingBox())!;
  const lying = (await picture.boundingBox())!;
  expect(lying.x).toBeGreaterThanOrEqual(order.x + order.width - 1);
  expect(lying.y).toBeLessThan(order.y + order.height / 2);
  // Lägg till floats left of the picture's column, over the running order.
  const add = (await live.getByRole('button', { name: 'Lägg till', exact: true }).boundingBox())!;
  expect(add.x + add.width).toBeLessThanOrEqual(lying.x);
  await page.setViewportSize(PHONE);

  // A sheet is pulled down by its bar to close it, as on iOS: Visning's (outputs and overlays), from its button under Släck.
  await live.getByRole('button', { name: 'Visning' }).click();
  // Settled is the sheet's own box, which slides in; the dialog element round it is the browser's modal (ui/modal.tsx).
  const more = page.getByRole('dialog', { name: 'Visning' });
  await settled(more.locator('[data-dialog-box]'));
  const bar = (await more.getByRole('heading', { name: 'Visning' }).boundingBox())!;
  await page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2, bar.y + 400, { steps: 8 });
  await page.mouse.up();
  await expect(more).toBeHidden();

  // On an iPad held upright the same sheet is centred, as iPadOS's form sheet.
  await page.setViewportSize({ width: 820, height: 1180 });
  await live.getByRole('button', { name: 'Visning' }).click();
  // The sheet's own box: the dialog element is the browser's modal, as large as the window (ui/modal.tsx).
  const centred = (await (await settled(page.getByRole('dialog', { name: 'Visning' }).locator('[data-dialog-box]'))).boundingBox())!;
  expect(Math.abs(centred.y + centred.height / 2 - 590)).toBeLessThan(10);
  await page.getByRole('dialog', { name: 'Visning' }).getByRole('button', { name: 'Stäng' }).click();
  await page.setViewportSize(PHONE);

  // Its sheet holds the computer's Utgångar group: this phone's external screen among the switches. Ending is ■ at the far
  // right of the bar, and asks first.
  await live.getByRole('button', { name: 'Visning' }).click();
  await expect(page.getByRole('dialog', { name: 'Visning' }).getByLabel('Annan skärm')).toBeVisible();
  await page.getByRole('dialog', { name: 'Visning' }).getByRole('button', { name: 'Stäng' }).click();
  await live.getByRole('button', { name: 'Avsluta presentation' }).click();
  await page.getByRole('dialog', { name: 'Avsluta presentation' }).getByRole('button', { name: 'Avsluta presentation' }).click();
  // The same view stays, without the picture, ▶ back in the bar.
  await expect(picture).toHaveCount(0);
  await expect(start).toBeVisible();
});

test("on the narrowest phone Skapa presentation's title ends before its button", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize({ width: 320, height: 568 });
  await openPresentations(page);

  await newPresentation(page);

  const sheet = page.getByRole('dialog', { name: 'Skapa presentation' });
  const title = sheet.getByRole('heading', { name: 'Skapa presentation' });
  await settled(sheet.locator('[data-dialog-box]'));
  const words = (await title.boundingBox())!;
  const button = (await sheet.getByRole('button', { name: 'Skapa', exact: true }).boundingBox())!;
  expect(words.x + words.width).toBeLessThanOrEqual(button.x);
  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("in a phone-wide Mac window the church's name is cut short beside Beta, never under it", async () => {
  // Arrange: an event's page, a long church name in the bar, the traffic lights taking the bar's left.
  host = await launch();
  const page = host.page;
  await setUpHost(host, { name: 'Anna', org: 'Pingstförsamlingen i Stora Kyrkbyn med omnejd', google: ANNA });
  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/);

  // Act: the window as wide as a phone.
  await page.setViewportSize(PHONE);
  await page.reload();

  // Assert: the name ends before the badge begins, and is cut short.
  const bar = page.locator('[data-window-bar]');
  const home = bar.getByTestId('church-name');
  const name = (await home.boundingBox())!;
  const beta = (await bar.getByText('Beta', { exact: true }).boundingBox())!;
  expect(name.x + name.width).toBeLessThanOrEqual(beta.x);
  expect(await home.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test("on a phone an event's page has no cog: Inställningar is in the picture's menu, as on the start page", async () => {
  // Arrange: an event's page as wide as a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/);
  await page.setViewportSize(PHONE);
  await page.reload();

  // Act
  await page.getByTestId('me').click();

  // Assert
  const bar = page.locator('[data-window-bar]');
  await expect(bar.getByRole('link', { name: 'Inställningar', exact: true })).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Inställningar', exact: true })).toBeVisible();
});

test("on a phone the start page's bar has Beta, as every page has", async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize(PHONE);

  // Act
  await openPresentations(page);

  // Assert
  await expect(page.locator('[data-window-bar]').getByText('Beta', { exact: true })).toBeVisible();
});

// Safari on an iPhone colours the bar over the time after the dimming at once, without fading: a dimming that faded
// made the top blink against the page under it (Lars, 2026-12-13). So on a phone it comes and goes at once.
test('on a phone a sheet dims the page at once, without fading in', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize(PHONE);
  await openPresentations(page);

  // Act
  await startPage(page).click();

  // Assert
  const shade = page.locator('[data-overlay]');
  expect(await shade.evaluate((el) => ({ fading: el.getAnimations().length, colour: getComputedStyle(el).backgroundColor }))).toEqual({ fading: 0, colour: 'oklab(0 0 0 / 0.3)' }); // bg-black/30, as Tailwind writes it
});

test('on a phone a closed sheet takes its dimming away at once, while it still slides down', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize(PHONE);
  await openPresentations(page);
  await startPage(page).click();
  const sheet = await settled(page.getByRole('dialog', { name: 'Ny händelse' }));

  // Act
  await sheet.getByRole('button', { name: 'Stäng' }).click();

  // Assert
  expect(await page.locator('[data-overlay]').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
});

test("on a phone an opened item's row sticks at the top while its slides scroll under it", async () => {
  // Arrange: a song of four parts, opened, as wide as a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två'], ['Verse 3', 'A tre'], ['Verse 4', 'A fyra']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.setViewportSize(PHONE);
  await page.reload();
  const liveOrder = page.getByTestId('live-order');
  const row = liveOrder.getByRole('button', { name: 'Sång A', exact: true });
  await row.click();
  await expect(liveOrder.getByRole('button', { name: 'Sång A 4', exact: true })).toBeAttached();

  // Act: the list scrolled past the song's first two slides.
  await liveOrder.evaluate((el) => el.scrollTo(0, 500));

  // Assert: the row is at the list's top, not scrolled away.
  const [top, rowBox] = [(await liveOrder.boundingBox())!.y, (await row.boundingBox())!];
  expect(Math.abs(rowBox.y - top)).toBeLessThan(20);
});

test('on a phone the round button at the bottom left opens every item, then closes every one', async () => {
  // Arrange: three songs, none open, as wide as a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  for (const name of ['Sång A', 'Sång B', 'Sång C']) await createSong(page, name, [['Verse 1', `${name} ett`]]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B', 'Sång C']);
  await page.setViewportSize(PHONE);
  await page.reload();
  const liveOrder = page.getByTestId('live-order');
  const tiles = ['Sång A 1', 'Sång B 1', 'Sång C 1'].map((name) => liveOrder.getByRole('button', { name, exact: true }));
  await expect(tiles[0]!).toHaveCount(0);

  // Act and assert: Fäll ut alla opens all three; then it is Fäll ihop alla, which closes them.
  await page.getByRole('button', { name: 'Fäll ut alla' }).click();
  for (const tile of tiles) await expect(tile).toBeAttached();
  await page.getByRole('button', { name: 'Fäll ihop alla' }).click();
  for (const tile of tiles) await expect(tile).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fäll ut alla' })).toBeVisible();
});

test('on a phone an item opened stays open when another is opened', async () => {
  // Arrange: two songs, none open, as wide as a phone.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  for (const name of ['Sång A', 'Sång B']) await createSong(page, name, [['Verse 1', `${name} ett`]]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B']);
  await page.setViewportSize(PHONE);
  await page.reload();
  const liveOrder = page.getByTestId('live-order');

  // Act
  await liveOrder.getByRole('button', { name: 'Sång A', exact: true }).click();
  await liveOrder.getByRole('button', { name: 'Sång B', exact: true }).click();

  // Assert
  await expect(liveOrder.getByRole('button', { name: 'Sång A 1', exact: true })).toBeAttached();
  await expect(liveOrder.getByRole('button', { name: 'Sång B 1', exact: true })).toBeAttached();
});

test("on a phone lying down an opened item's row sticks flush with the list's top, so no slide shows above it", async () => {
  // Arrange: a song of four parts, opened, on a phone lying down.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två'], ['Verse 3', 'A tre'], ['Verse 4', 'A fyra']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.setViewportSize({ width: 932, height: 430 });
  await page.reload();
  const liveOrder = page.getByTestId('live-order');
  await liveOrder.getByRole('button', { name: 'Sång A', exact: true }).click();
  await expect(liveOrder.getByRole('button', { name: 'Sång A 4', exact: true })).toBeAttached();

  // Act: the list scrolled past the song's first slides.
  await liveOrder.evaluate((el) => el.scrollTo(0, 400));

  // Assert: the row's backing starts at the list's top, with no gap for the slides under it to show through.
  const top = (await liveOrder.boundingBox())!.y;
  const heading = (await liveOrder.locator('[data-heading]').first().boundingBox())!;
  expect(heading.y).toBeLessThanOrEqual(top);
});

test('on a phone lying down, before presenting, Lägg till floats at the bottom right, not where the picture will be', async () => {
  // Arrange: a presentation on a phone lying down, not presented, so there is no picture column at the right.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  const viewport = { width: 932, height: 430 };
  await page.setViewportSize(viewport);

  // Act
  await page.reload();

  // Assert: the + is in the right quarter of the screen.
  const add = (await page.getByTestId('phone-live').getByRole('button', { name: 'Lägg till', exact: true }).boundingBox())!;
  expect(add.x).toBeGreaterThan(viewport.width * 0.75);
});

test("on a phone lying down while presenting, an opened item's slides are two to a row across the running order", async () => {
  // Arrange: a song of two parts, presented on a phone lying down, so the picture takes the right of the screen.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett'], ['Verse 2', 'A två']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.setViewportSize({ width: 932, height: 430 });
  await page.reload();
  const live = page.getByTestId('phone-live');
  await live.getByRole('button', { name: 'Starta presentation' }).click();
  const liveOrder = page.getByTestId('live-order');

  // Act
  await liveOrder.getByRole('button', { name: 'Sång A', exact: true }).click();
  await liveOrder.getByRole('button', { name: 'Sång A 2', exact: true }).waitFor();

  // Assert: two tiles side by side fill the running order's width, less its padding, margins and gap.
  const order = (await liveOrder.boundingBox())!;
  const first = (await liveOrder.getByRole('button', { name: 'Sång A 1', exact: true }).boundingBox())!;
  const second = (await liveOrder.getByRole('button', { name: 'Sång A 2', exact: true }).boundingBox())!;
  expect(second.y).toBe(first.y);
  expect(first.width + second.width).toBeGreaterThan(order.width - 80);
});

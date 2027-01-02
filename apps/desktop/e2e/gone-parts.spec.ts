// SONG-R24: a text written in a part of a song that someone else has removed meanwhile. Its writer is told which song
// and part, in the yellow strip until they close it, and the text is in the song's history.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { createSong, createUser, openAdmin, pair, setUpHost } from './flows.ts';
import { link, type Link } from './network.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
let net: Link | undefined;
test.afterEach(async () => {
  await second?.app.close();
  await host?.app.close();
  await net?.close();
  host = second = net = undefined;
});

// Two starts, and a reconnect of up to 30 s (LIVE-R51).
test.setTimeout(120_000);

const openSong = async (page: Page) => {
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Båten vid bron' }).click();
};
const verse = (page: Page) => page.getByLabel('Delar 1', { exact: true });
const chorus = (page: Page) => page.getByLabel('Delar 2', { exact: true });
const strip = (page: Page) => page.getByTestId('sync-warnings');

/** Anna's host and Bo's computer, each in the editor of the same song; Bo's reaches the host through `net`. */
async function bothInTheSong(): Promise<{ anna: Page; bo: Page }> {
  host = await launch();
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@example.org');
  await createSong(host.page, 'Båten vid bron', [
    ['Verse 1', 'En båt låg still'],
    ['Chorus', 'Ro mot ljuset'],
  ]);
  net = await link(host.base);
  second = await launch({ server: net.base });
  await pair(host.page, second.page, 'Bos dator', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  for (const page of [host.page, second.page]) {
    await openSong(page);
    await expect(chorus(page)).toHaveValue('Ro mot ljuset');
  }
  return { anna: host.page, bo: second.page };
}

/** Removes the Chorus as far as the question; `confirm` answers it. */
async function askToRemoveChorus(page: Page): Promise<{ confirm: () => Promise<void> }> {
  await page.locator('[data-part-id]').nth(1).getByRole('button', { name: 'Chorus' }).last().click();
  await page.getByRole('menuitem', { name: 'Ta bort del' }).click();
  return { confirm: () => page.getByRole('dialog').getByRole('button', { name: 'Ta bort', exact: true }).click() };
}

test('a text written offline in a part removed meanwhile is told of once, and comes back from the history', async () => {
  const { anna, bo } = await bothInTheSong();
  net!.cut();
  await expect(bo.getByTestId('status')).toContainText('Offline', { timeout: 15_000 });
  for (const text of ['Ro hem', 'Ro hem till land']) {
    await chorus(bo).fill(text);
    await chorus(bo).blur();
    await expect(bo.getByTestId('saved')).toBeVisible();
  }
  await verse(bo).fill('En båt låg still vid bryggan'); // after the Chorus: a restore is to leave it
  await verse(bo).blur();
  await (await askToRemoveChorus(anna)).confirm();
  await expect(chorus(anna)).toHaveCount(0);

  net!.restore();

  await expect(strip(bo)).toHaveText(/^Texten du skrev i Chorus \(del 2\) i ”Båten vid bron” sparades inte, för delen är borttagen\. Texten finns i sångens historik\.Visa historikenStäng$/, { timeout: 45_000 });
  await strip(bo).getByRole('button', { name: 'Visa historiken' }).click();
  await expect(strip(bo)).toHaveCount(0);
  // Marked in the list, in the row's own name, so that a screen reader says it too; the song as it was is not (issue 151).
  // The newest has the text with the verse written after it.
  const versions = bo.getByTestId('version');
  await expect(versions.first()).toHaveAccessibleName(/^Båten vid bron \d\d:\d\d Text till borttagen del$/);
  await expect(versions.last()).toHaveAccessibleName(/^Ny sång \d\d:\d\d$/);
  await versions.first().click();
  await expect(bo.getByRole('region', { name: 'Förhandsvisning' })).toContainText('Ro hem till land');
  await bo.getByRole('button', { name: 'Återställ version' }).click();
  await bo.getByRole('dialog', { name: 'Återställ version' }).getByRole('button', { name: 'Återställ', exact: true }).click();
  await expect(chorus(bo)).toHaveValue('Ro hem till land');
  await expect(chorus(anna)).toHaveValue('Ro hem till land', { timeout: 10_000 });
  for (const page of [bo, anna]) await expect(verse(page)).toHaveValue('En båt låg still vid bryggan');
});

test('where the song is in the trash too, the line says so and leads there', async () => {
  const { anna, bo } = await bothInTheSong();
  net!.cut();
  await expect(bo.getByTestId('status')).toContainText('Offline', { timeout: 15_000 });
  await chorus(bo).fill('Ro hem');
  await chorus(bo).blur();
  await expect(bo.getByTestId('saved')).toBeVisible();
  await (await askToRemoveChorus(anna)).confirm();
  await expect(chorus(anna)).toHaveCount(0);
  await anna.getByRole('button', { name: 'Radera sång' }).click();
  await anna.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();

  net!.restore();

  await expect(strip(bo)).toContainText('Sången ligger i papperskorgen. Återställ den först.', { timeout: 45_000 });
  await strip(bo).getByRole('button', { name: 'Visa papperskorgen' }).click();
  await expect(bo.getByRole('list', { name: 'Papperskorg' }).getByRole('listitem')).toContainText('Båten vid bron');
});

test('someone online who is writing in the part as it is removed is told too, and nothing says that the text was saved', async () => {
  const { anna, bo } = await bothInTheSong();
  const removal = await askToRemoveChorus(anna);
  await chorus(bo).click();

  const removed = removal.confirm();
  // A key at a time, never half a second apart, until the field is gone under them.
  while (await chorus(bo).count()) await chorus(bo).press('a', { timeout: 1_000 }).catch(() => undefined);
  await removed;

  await expect(strip(bo)).toContainText('Texten du skrev i Chorus (del 2) i ”Båten vid bron” sparades inte', { timeout: 10_000 });
  await expect(bo.getByTestId('saved')).toHaveCount(0);
  await strip(bo).getByRole('button', { name: 'Stäng' }).click();
  await expect(strip(bo)).toHaveCount(0);
});

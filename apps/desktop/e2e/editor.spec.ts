// The presentation editor as the current app has it (Sidebar.razor, SlideGrid.razor): the last selected item again
// on return, and Markera to remove several items.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, createPresentation, createSong, endPresentation, openAdmin, openPresentations, pickItem, setUpHost, startRow } from './flows.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;

test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('the item selected again on return, and Markera removes a range', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  for (const name of ['Sång A', 'Sång B', 'Sång C']) await createSong(page, name, [['Verse 1', `${name} ett`]]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B', 'Sång C']);
  const order = page.getByRole('list', { name: 'Programpunkter' });

  // The add dialog selected what it added; opened again, the page selects it again.
  await order.getByRole('button', { name: 'Sång B', exact: true }).click();
  await openPresentations(page);
  await (await startRow(page, /Söndag/)).click();
  await expect(order.getByRole('button', { name: 'Sång B', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Markera, in A's …, ticks A; Shift+click C ticks the range, and the three go together after the question.
  await order.getByRole('listitem').first().hover();
  await order.getByRole('button', { name: 'Fler val för Sång A' }).click();
  await page.getByRole('menuitem', { name: 'Markera' }).click();
  await expect(order.getByRole('button', { name: 'Sång A' })).toHaveAttribute('aria-pressed', 'true');
  await order.getByRole('button', { name: 'Sång C' }).click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Ta bort markerade (3)' }).click();
  const confirm = page.getByRole('dialog', { name: 'Ta bort' });
  await expect(confirm).toContainText('Vill du ta bort 3 objekt?');
  await confirm.getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByRole('status').getByText('3 objekt borttagna')).toBeVisible();
  await expect(order.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lägg till', exact: true })).toBeVisible();
});

test('presenting keeps the running order: items are added and removed while live, and the selection follows the live slide', async () => {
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
  const order = page.getByRole('list', { name: 'Programpunkter' });

  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await expect(order).toBeVisible();
  await page.getByRole('button', { name: 'Sång A 1' }).click();

  // Added while live: the item comes in, and what is shown stays.
  await addSongs(page, ['Sång B', 'Sång C']);
  await expect(order.getByRole('listitem')).toHaveText([/Sång A/, /Sång B/, /Sång C/]);
  await expect(page.getByTestId('live-panel')).toBeVisible();

  // PageDown, a clicker's key, past Sång A's last slide shows Sång B's first, and selects Sång B.
  await pickItem(page, 'Sång A');
  await expect(page.getByRole('button', { name: 'Sång A 1' })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await expect(order.getByRole('button', { name: 'Sång B', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Sång B 1' })).toHaveAttribute('aria-pressed', 'true');

  // Removed while live: Delete on a selected item that is not shown, after the question.
  await pickItem(page, 'Sång C');
  await page.keyboard.press('Delete');
  const remove = page.getByRole('dialog', { name: 'Ta bort' });
  await expect(remove).toContainText('Vill du ta bort Sång C? Sången finns kvar i Sånger.');
  await remove.getByRole('button', { name: 'Ta bort' }).click();
  await expect(order.getByRole('listitem')).toHaveText([/Sång A/, /Sång B/]);
  await pickItem(page, 'Sång B');
  await expect(page.getByRole('button', { name: 'Sång B 1' })).toHaveAttribute('aria-pressed', 'true');
});

test('a reload while presenting goes on presenting the same slide; only Avsluta presentation stops it', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await page.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A två');

  await page.reload();

  // Still presenting, on the same slide, and the keys still step it.
  await expect(page.getByTestId('live-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Avsluta presentation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Starta presentation' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(output.getByTestId('slide-text')).toHaveText('A två');
  await page.keyboard.press('PageUp');
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');

  // Avsluta ends it, and a reload after that does not start it again.
  await Promise.all([output.waitForEvent('close'), endPresentation(page)]);
  await expect(page.getByTestId('live-panel')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Starta presentation' })).toBeVisible();
  await expect(page.getByTestId('live-panel')).toHaveCount(0);
});

test('several pictures make one image item; Redigera removes one and adds more', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Bilder');
  await page.getByTestId('image-file').setInputFiles([
    { name: 'Röd.png', mimeType: 'image/png', buffer: solidPng(320, 180, [200, 30, 30]) },
    { name: 'Blå.png', mimeType: 'image/png', buffer: solidPng(320, 180, [30, 30, 200]) },
    { name: 'Grön.png', mimeType: 'image/png', buffer: solidPng(320, 180, [30, 200, 30]) },
  ]);
  await expect(page.locator('[data-library-item]')).toHaveCount(3);
  await createPresentation(page, 'Söndag');

  // Two picked in the Bilder tab go in as one item, "2 bilder", a slide each.
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bild', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByRole('button', { name: 'Röd.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Blå.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Lägg till 2 bilder' }).click();
  await expect(page.getByRole('status').getByText('2 bilder har lagts till')).toBeVisible();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  const order = page.getByRole('list', { name: 'Programpunkter' });
  await expect(order.getByRole('listitem')).toHaveText([/2 bilder/]);
  await expect(page.getByRole('list', { name: '2 bilder' }).getByRole('listitem')).toHaveCount(2);

  // Redigera, in the item's …: the ✕ on the first asks, then removes it; the dashed tile adds Grön last.
  await page.getByRole('region', { name: '2 bilder' }).getByRole('button', { name: 'Fler val för 2 bilder' }).click();
  await page.getByRole('menuitem', { name: 'Redigera' }).click();
  await page.getByRole('button', { name: 'Ta bort bild 1' }).click();
  await page.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' }).click();
  await expect(page.getByTestId('image-order').getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Lägg till bilder' }).click();
  await picker.getByRole('button', { name: 'Grön.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Lägg till Grön.png' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(page.getByTestId('image-order').getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Klar', exact: true }).click();
  await expect(order.getByRole('listitem')).toHaveCount(1);
});

test('Skapa in Lägg till opens a draft named as the search: Skapa makes it a song chosen in the list, Avbryt throws it away, a left draft comes back', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  // A library with a song: an empty one shows Skapa without a search.
  await createSong(page, 'Härlig är jorden', [['Verse 1', 'Härlig är jorden']]);
  await createPresentation(page, 'Söndag');
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  const search = picker.getByLabel('Sök på titel, författare eller textrad');

  // Not found: Skapa opens the editor, named as the search, typing in its first part; Ctrl+Enter (Skapa) makes the song
  // and goes back to the list with it chosen, not yet added (Lars, 2026-11-25); then it is added as any song.
  await search.fill('Blott en dag');
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toBeVisible();
  await expect(picker.getByRole('textbox', { name: 'Namn', exact: true })).toHaveValue('Blott en dag');
  await expect(picker.getByLabel('Delar 1')).toBeFocused();
  await page.keyboard.type('Blott en dag, ett ögonblick i sänder');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('"Blott en dag" har skapats')).toBeVisible();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toHaveCount(0);
  await expect(search).toHaveValue('Blott en dag');
  const order = page.getByRole('list', { name: 'Programpunkter' });
  await expect(order.getByRole('button', { name: 'Blott en dag', exact: true })).toHaveCount(0);
  await picker.getByRole('button', { name: 'Lägg till Blott en dag' }).click();
  await expect(order.getByRole('button', { name: 'Blott en dag', exact: true })).toBeVisible();

  // A draft is in no list until Skapa; one left behind (the window reloaded) is offered again at the next Skapa.
  await search.fill('Halvfärdig');
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(picker.getByLabel('Delar 1')).toBeFocused();
  await page.keyboard.type('Första raden');
  await expect(picker.getByText('Sparad')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click();
  await search.fill('Halvfärdig');
  await expect(picker.getByText('Inga sånger hittades')).toBeVisible();
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await page.getByRole('dialog', { name: 'Fortsätta på den osparade sången?' }).getByRole('button', { name: 'Fortsätt' }).click();
  await expect(picker.getByRole('textbox', { name: 'Namn', exact: true })).toHaveValue('Halvfärdig');
  await expect(picker.getByLabel('Delar 1')).toHaveValue('Första raden');
  // Taken up again it has text: Avbryt asks before it goes.
  await picker.getByRole('button', { name: 'Avbryt' }).click();
  await page.getByRole('dialog', { name: 'Släng sången?' }).getByRole('button', { name: 'Släng' }).click();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toHaveCount(0);

  // Avbryt after typing asks, then the song is gone: not in the library, not in the trash.
  await search.fill('Kastad');
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(picker.getByLabel('Delar 1')).toBeFocused();
  await page.keyboard.type('Något');
  await picker.getByRole('button', { name: 'Avbryt' }).click();
  await page.getByRole('dialog', { name: 'Släng sången?' }).getByRole('button', { name: 'Släng' }).click();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toHaveCount(0);

  // Escape goes back one step: from a new song (asking, as Avbryt, once something was typed) to the list.
  await search.fill('Med Esc');
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(picker.getByLabel('Delar 1')).toBeFocused();
  await page.keyboard.type('Text');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Släng sången?' }).getByRole('button', { name: 'Släng' }).click();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toHaveCount(0);
  await expect(picker).toBeVisible();

  // With nothing searched it starts in the name; untouched, Escape goes back without asking, and a second closes.
  await search.fill('');
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  const name = picker.getByRole('textbox', { name: 'Namn', exact: true });
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Ny sång');
  await page.keyboard.press('Escape');
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toHaveCount(0);
  await expect(search).toBeVisible();
  await search.focus();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);

  // A new song's step has the dialog's one bar (Lars, 2026-11-03): no ✕, but Avbryt, which throws it away; then ✕ is
  // back to close the dialog.
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click(); // + is a menu (spec 03 2f)
  await picker.getByRole('button', { name: 'Skapa', exact: true }).click();
  await expect(picker.getByRole('heading', { name: 'Ny sång' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Stäng' })).toHaveCount(0);
  await picker.getByRole('button', { name: 'Avbryt' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await expect(picker).toHaveCount(0);

  await openAdmin(page, 'Sånger');
  await expect(page.locator('[data-library-item]')).toHaveCount(2);
  // Thrown away, not trashed.
  await page.getByRole('link', { name: 'Papperskorg' }).click();
  await expect(page.getByText('Papperskorgen är tom.')).toBeVisible();
});

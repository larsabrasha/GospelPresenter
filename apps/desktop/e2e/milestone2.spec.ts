// Milestone 2: songs and presentations as spec 02 and 03 describe them, and
// the output window when the operator's database has no shared file.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, backToPresentation, backToSong, checkAccessibility, closeInfo, createPresentation, createSong, dragTo, editInfo, fromInfo, newPresentation, openAdmin, openArrangement, openEventOf, openInfo, openPresentations, setUpHost, startRow, typePastLimit } from './flows.ts';

let host: Desktop | undefined;

test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test("the host's own window keeps its database in memory, and the output still shows the slide, read through it", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  // In memory by design (docs/media-and-files.md, "The host's own window"): no file in OPFS, and no warning.
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/);
  await expect(page.getByTestId('sync-warnings')).toHaveCount(0);
  expect(
    await page.evaluate(async () => {
      const names: string[] = [];
      for await (const name of (await navigator.storage.getDirectory() as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
      return names.filter((n) => n.endsWith('.db'));
    }),
  ).toEqual([]);
  await createSong(page, 'Blott en dag', [
    ['Verse 1', 'Blott en dag'],
    ['Chorus', 'Ett ögonblick i sänder'],
  ]);
  await createPresentation(page, 'Kväll');
  await addSongs(page, ['Blott en dag']);
  // Before presenting a slide clicked is only outlined in blue, to point at it (Lars, 2026-11-03); Starta presentation
  // still starts black (spec 04) and lets go of it.
  const second = page.getByRole('button', { name: 'Blott en dag 2' });
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveClass(/outline-sky-500/);
  // The keys that step while presenting move it too (Lars, 2026-11-03): ← to the first slide, → back.
  const first = page.getByRole('button', { name: 'Blott en dag 1' });
  await page.keyboard.press('ArrowLeft');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(second).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await expect(second).toHaveAttribute('aria-pressed', 'false');
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Utgångsfönster' }).check()]);
  await output.getByTestId('output').waitFor();
  await expect(output.getByTestId('slide-text')).toHaveCount(0);
  await second.click();
  await expect(output.getByTestId('slide-text')).toHaveText('Ett ögonblick i sänder');

  // An edit in the operator's in-memory database reaches the output too (D7).
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Blott en dag' }).click();
  await page.getByLabel('Delar 2', { exact: true }).fill('Varje dag och varje stund');
  await page.getByLabel('Delar 2', { exact: true }).blur();
  await expect(output.getByTestId('slide-text')).toHaveText('Varje dag och varje stund');
});

test('the label and Lägg till del menus work from the keyboard alone', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Tangenter', [
    ['Verse 1', 'Ett'],
    ['Chorus', 'Två'],
  ]);
  const picker = page.getByRole('combobox', { name: 'Etikett' }).first();
  const list = page.getByRole('listbox', { name: 'Etikett' });

  // ↓ opens on the chosen label, which the button names as active; focus stays on the button.
  await picker.focus();
  await page.keyboard.press('ArrowDown');
  await expect(list).toBeVisible();
  await expect(picker).toHaveAttribute('aria-expanded', 'true');
  const verse = list.getByRole('option', { name: 'Verse 1', exact: true });
  await expect(verse).toHaveAttribute('aria-selected', 'true');
  await expect(picker).toHaveAttribute('aria-activedescendant', (await verse.getAttribute('id'))!);
  await expect(picker).toBeFocused();

  // Escape closes it, changes nothing, and leaves focus on the button.
  await page.keyboard.press('Escape');
  await expect(list).toBeHidden();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveText('Verse 1');

  // Enter opens; Home and ↓ move; Enter picks the one moved to.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  const second = list.getByRole('option').nth(1);
  await expect(picker).toHaveAttribute('aria-activedescendant', (await second.getAttribute('id'))!);
  const picked = (await second.getAttribute('aria-label'))!;
  await page.keyboard.press('Enter');
  await expect(list).toBeHidden();
  await expect(picker).toHaveText(picked);
  await expect(picker).toBeFocused();

  // Space opens too; Home and Enter take the first, no label.
  await page.keyboard.press(' ');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(picker).toHaveText('Välj...');

  // Lägg till del, the same way: End is the last part, appended to the arrangement.
  // The arrangement's ⊕ beside a part adds it last, and stays to add it again.
  await openArrangement(page);
  const arrangement = page.getByRole('group', { name: 'Arrangemang' });
  await arrangement.getByRole('button', { name: 'Lägg till Chorus' }).click();
  await expect(arrangement.getByRole('list', { name: 'Delar i arrangemanget' }).getByRole('listitem')).toHaveText([/Ett/, /Chorus/, /Chorus/]);
});

test('the song saves 500 ms after typing, says "Sparad", and keeps what was typed when left at once', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sparas', [['Verse 1', 'Ett']]);
  const saved = page.getByTestId('saved');
  await expect(saved).toHaveCount(0); // gone 2.3 s after the last save of creating the song
  const author = page.getByLabel('Upphovspersoner');

  // Typing, then a pause with focus still in the field: saved, and the header says so before it fades.
  await author.pressSequentially('Lina ');
  await expect(saved).toHaveText('Sparad');
  await expect(author).toBeFocused();
  // The stored value is trimmed ("Lina"), but the field keeps the space and the cursor, so typing goes on.
  await author.pressSequentially('Sandell');
  await expect(author).toHaveValue('Lina Sandell');
  await expect(saved).toHaveCount(0, { timeout: 5000 });
  await page.reload();
  await expect(page.getByLabel('Upphovspersoner')).toHaveValue('Lina Sandell');

  // A part typed in and left at once, by the back button: nothing lost.
  const part = page.getByLabel('Delar 1', { exact: true });
  await part.focus();
  await part.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(e.value.length, e.value.length));
  await page.keyboard.type(', två, tre');
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  await page.getByRole('link', { name: 'Sparas' }).click();
  await expect(page.getByLabel('Delar 1', { exact: true })).toHaveValue('Ett, två, tre');

  // A blank name is not saved, and not called saved.
  const name = page.getByLabel('Namn', { exact: true });
  await expect(saved).toHaveCount(0, { timeout: 5000 });
  await name.fill('');
  await page.waitForTimeout(700); // nothing may happen: past the 500 ms autosave, with time for a save to show
  await expect(saved).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Sparas', exact: true })).toBeVisible();
  await name.fill('Sparad sång');
  await expect(page.getByRole('heading', { name: 'Sparad sång', exact: true })).toBeVisible();

  // A reload at once, before the 500 ms are up and with focus still in the field: written as the page goes.
  await page.getByLabel('CCLI').pressSequentially('12345');
  await page.reload();
  await expect(page.getByLabel('CCLI')).toHaveValue('12345');
  await checkAccessibility(page, 'song');
});

test('a blank name or a year out of range is not saved, and the field shows the stored value again when left', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Behålls', [['Verse 1', 'Ett']]);
  const name = page.getByLabel('Namn', { exact: true });
  const year = page.getByLabel('År');
  await year.fill('1998');
  await year.blur();

  await name.fill('');
  await name.blur();
  await year.fill('12345');
  await year.blur();

  await expect(name).toHaveValue('Behålls');
  await expect(year).toHaveValue('1998');
});

test('a refused save says "Kunde inte spara", not "Sparad", and the field keeps what was typed', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Avvisas', [['Verse 1', 'Ett']]);
  const saved = page.getByTestId('saved');
  await expect(saved).toHaveCount(0); // gone 2.3 s after the last save of creating the song
  const ccli = page.getByLabel('CCLI');

  // A CCLI number is at most 20 characters; past the field's own limit, the write is refused.
  await ccli.focus();
  await typePastLimit(ccli, '1'.repeat(21));
  await ccli.blur();

  const failed = page.getByRole('alert').getByText('Kunde inte spara');
  await expect(failed).toBeVisible();
  // Checked once, not retried: a "Sparad" from the same save would still show (it stays 2.3 s).
  expect(await saved.count()).toBe(0);
  await expect(ccli).toHaveValue('1'.repeat(21));

  // The same text again, after a letter typed and taken back: tried again, and refused again. Typed keys would be
  // cut to the limit, so each change goes past it as the first did.
  await expect(failed).toHaveCount(0, { timeout: 6000 });
  await ccli.focus();
  await typePastLimit(ccli, '1'.repeat(21) + '2');
  await typePastLimit(ccli, '1'.repeat(21));
  await ccli.blur();
  await expect(failed).toBeVisible();

  // Refused once more while the warning shows: still one warning, not two.
  await ccli.focus();
  await typePastLimit(ccli, '1'.repeat(21) + '3');
  await ccli.blur();
  await page.waitForTimeout(300); // nothing may happen: time for a second warning to show
  expect(await failed.count()).toBe(1);
  await page.reload();
  await expect(page.getByLabel('CCLI')).toHaveValue('');
});

test('a refused rename of a presentation says "Kunde inte spara"', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createPresentation(page, 'Söndag');
  const failed = page.getByRole('alert').getByText('Kunde inte spara');
  const tooLong = 'x'.repeat(201);

  // A name is at most 200 characters; past the field's own limit, the write is refused.
  const info = await editInfo(page);
  const name = info.getByLabel('Namn');
  await typePastLimit(name, tooLong);
  await name.blur();
  await expect(failed).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Söndag' })).toBeVisible();
});

test('a refused create says "Kunde inte spara", and the dialog stays to try again', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openPresentations(page);
  await newPresentation(page);
  const dialog = page.getByRole('dialog', { name: 'Skapa presentation' });
  const name = dialog.getByLabel('Namn');

  // A name is at most 200 characters; past the field's own limit, the write is refused.
  await typePastLimit(name, 'x'.repeat(201));
  await name.press('Enter');
  await expect(page.getByRole('alert').getByText('Kunde inte spara')).toBeVisible();
  await expect(dialog).toBeVisible();

  await name.fill('Söndag');
  await name.press('Enter');
  await expect(dialog).toHaveCount(0);
});

test('arrangements: made in the song, chosen per item, and shown live in their order', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Pilgrimsfärd', [
    ['Verse 1', 'Härlig är jorden'],
    ['Chorus', 'Pilgrimsfärd'],
    ['Verse 2', 'Tidevarv komma'],
  ]);

  // SONG-A9: the first arrangement, made from the parts' own order on Arrangemang, holds every part once, in order, and
  // has no name field.
  await expect(page.getByRole('link', { name: /^Arrangemang/ })).toHaveText('ArrangemangVerse 1 · Chorus · Verse 2');
  await openArrangement(page);
  const first = page.getByRole('group', { name: 'Arrangemang' });
  await expect(first.getByRole('list', { name: 'Delar i arrangemanget' }).getByRole('listitem')).toHaveText([/Verse 1/, /Chorus/, /Verse 2/]);
  await expect(first.getByLabel('Namn')).toHaveCount(0);
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  // SONG-R58: Original, the parts' own order, is first beside the song's arrangements, and not opened.
  await expect(page.getByTestId('original-row')).toHaveText('OriginalVerse 1 · Chorus · Verse 2');

  // A second one gets names (SONG-A11); edit it to Chorus, Verse 1, Chorus (SONG-A10).
  await page.getByRole('button', { name: 'Nytt arrangemang' }).click();
  const second = page.getByRole('group', { name: 'Arrangemang 2' });
  await second.getByLabel('Namn').fill('Kort');
  await second.getByLabel('Namn').blur();
  const kort = page.getByRole('group', { name: 'Kort' });
  await kort.getByRole('button', { name: 'Ta bort Verse 2 ur arrangemanget' }).click();
  await kort.getByRole('button', { name: 'Lägg till Chorus' }).click();
  const kortChips = kort.getByRole('list', { name: 'Delar i arrangemanget' }).getByRole('listitem');
  await expect(kortChips).toHaveText([/Verse 1/, /Chorus/, /Chorus/]);
  // The chip is dragged, as in the current app: Verse 1 below the first Chorus.
  await dragTo(page, kortChips.nth(0), kortChips.nth(1), 'below');
  await expect(kortChips).toHaveText([/Chorus/, /Verse 1/, /Chorus/]);
  // From the keyboard, Alt+↑/↓ moves the focused chip, and focus stays on it.
  await kortChips.nth(1).focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(kortChips).toHaveText([/Chorus/, /Chorus/, /Verse 1/]);
  await expect(kortChips.nth(2)).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(kortChips).toHaveText([/Chorus/, /Verse 1/, /Chorus/]);
  await expect(kortChips.nth(1)).toBeFocused();
  await backToSong(page);
  // The row on the song's page says how many there are.
  await expect(page.getByRole('link', { name: /^Arrangemang/ })).toHaveText('Arrangemang2 arrangemang');

  await createSong(page, 'Blott en dag', [['Verse 1', 'Blott en dag']]);

  // A dated presentation; the songs go in through the picker, Kort chosen for the first.
  await createPresentation(page, 'Gudstjänst', '2026-11-01');
  await expect(page.getByTestId('schedule')).toHaveText('2026-11-01');
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sång', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  const search = picker.getByLabel('Sök på titel, författare eller textrad');
  await search.fill('pilgrim');
  await expect(picker.getByRole('group', { name: 'Arrangemang' }).getByRole('button')).toHaveText(['Original', 'Arrangemang 1', 'Kort']);
  await picker.getByRole('button', { name: 'Kort' }).click();
  await expect(picker.getByRole('list', { name: 'Pilgrimsfärd' }).getByRole('listitem')).toHaveCount(3);
  // The preview marks the search's words in the slides' text too (SongTab.razor's Highlight(part.Content)).
  await expect(picker.getByRole('list', { name: 'Pilgrimsfärd' }).getByTestId('slide-text').locator('mark')).toHaveText(['Pilgrim', 'Pilgrim']);
  await search.press('Enter'); // a plain Enter does not add (D15) ...
  await search.press('Shift+Enter'); // ... nor Shift+Enter
  await expect(page.getByRole('status').getByText('har lagts till')).toHaveCount(0);
  await search.press('Control+Enter'); // D15: adds, stays open, starts over
  await expect(page.getByRole('status').getByText('"Pilgrimsfärd" har lagts till')).toBeVisible();
  // Lägg till itself says so, green with a tick, where the eye is (Lars, 2026-11-25).
  await expect(picker.getByRole('button', { name: 'Tillagd' })).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await search.fill('blott');
  await search.press('Control+Enter');
  await expect(page.getByRole('status').getByText('"Blott en dag" har lagts till')).toBeVisible();
  // A song there already says so, and its button adds it again.
  await search.fill('pilgrim');
  await expect(picker.getByText('Finns redan i presentationen')).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Lägg till Pilgrimsfärd' })).toHaveText(/Lägg till igen/);
  await picker.getByRole('button', { name: 'Stäng' }).click();
  const order = page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');
  await expect(order).toHaveText([/Pilgrimsfärd/, /Blott en dag/]);
  // The two added light up where they landed as the dialog closes.
  await expect(order.locator('.added-glow')).toHaveCount(2);

  // Reorder by dragging the row with the mouse, then by Alt+↑/↓ on the selected item; the order is saved either way.
  await dragTo(page, order.nth(1), order.nth(0), 'above');
  await expect(order).toHaveText([/Blott en dag/, /Pilgrimsfärd/]);
  await page.getByRole('button', { name: 'Pilgrimsfärd', exact: true }).click();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(order).toHaveText([/Pilgrimsfärd/, /Blott en dag/]);
  await page.keyboard.press('Alt+ArrowDown');
  await expect(order).toHaveText([/Blott en dag/, /Pilgrimsfärd/]);
  await page.reload();
  await expect(order).toHaveText([/Blott en dag/, /Pilgrimsfärd/]);

  // Look at the first item: Kort, chosen when it was added, three slides. Not in plain sight among the slides, the
  // arrangement is changed in the item's … (Lars, 2026-11-02); the first, unnamed, shows the parts' own order.
  await page.getByRole('button', { name: 'Pilgrimsfärd', exact: true }).click();
  const tiles = page.getByRole('list', { name: 'Pilgrimsfärd' }).getByTestId('slide-text');
  await expect(tiles).toHaveText(['Pilgrimsfärd', 'Härlig är jorden', 'Pilgrimsfärd']);
  await expect(page.getByRole('button', { name: 'Kort', exact: true })).toHaveCount(0);
  const itemMenu = page.getByTestId('live-slides').getByRole('button', { name: 'Fler val för Pilgrimsfärd' });
  await itemMenu.click();
  await page.getByRole('menuitem', { name: /^Arrangemang/ }).click();
  await page.getByRole('menuitemradio', { name: 'Arrangemang 1' }).click();
  await expect(tiles).toHaveText(['Härlig är jorden', 'Pilgrimsfärd', 'Tidevarv komma']);
  await itemMenu.click();
  await page.getByRole('menuitem', { name: /^Arrangemang/ }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Arrangemang 1' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitemradio', { name: 'Original' }).click();
  await expect(tiles).toHaveText(['Härlig är jorden', 'Pilgrimsfärd', 'Tidevarv komma']);
  await itemMenu.click();
  await page.getByRole('menuitem', { name: /^Arrangemang/ }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Original' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('menuitemradio', { name: 'Kort' }).click();
  await expect(tiles).toHaveText(['Pilgrimsfärd', 'Härlig är jorden', 'Pilgrimsfärd']);

  // The date, time, place and description change after create; the side menu and the start page show them.
  // Its event, all day, is changed on its own page, from the info sheet's box (Lars, 2026-12-12).
  await openEventOf(page);
  await page.getByRole('button', { name: /^Tid: / }).click();
  const when = page.getByRole('dialog', { name: 'Tid' });
  // Years ahead, so it stays among the planned on the start page.
  await when.getByLabel('Datum', { exact: true }).fill('2036-11-08');
  await when.getByRole('switch', { name: 'Hela dagen' }).click();
  await when.getByLabel('Tid', { exact: true }).fill('10:00');
  await expect(when.getByLabel('Tid', { exact: true })).toHaveValue('10:00');
  await when.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await page.getByTestId('event-place').getByRole('button').click();
  const where = page.getByRole('dialog', { name: 'Plats' });
  await where.getByLabel('Plats').fill('Stora salen');
  await where.getByLabel('Plats').blur();
  await where.getByRole('button', { name: 'Stäng', exact: true }).first().click();
  await expect(where).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Beskrivning' }).fill('Med nattvard');
  await page.getByRole('textbox', { name: 'Beskrivning' }).blur();
  await backToPresentation(page);
  await expect(page.getByTestId('schedule')).toHaveText('2036-11-08 10:00 · Stora salen');
  await expect(await openInfo(page)).toContainText('Med nattvard');
  await closeInfo(page);
  await openPresentations(page);
  // Hela dagen turned off gave it an hour, as iOS does; the start time moved, the end with it.
  await expect(page.getByRole('link', { name: /^Gudstjänst/ })).toContainText('10:00–11:00 · Stora salen');
  await (await startRow(page, 'Gudstjänst')).click();

  // Live, the item shows Kort's order on the output.
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Utgångsfönster' }).check()]);
  await output.getByTestId('output').waitFor();
  await page.getByRole('button', { name: 'Pilgrimsfärd 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('Pilgrimsfärd');
  await page.keyboard.press('PageDown');
  await expect(output.getByTestId('slide-text')).toHaveText('Härlig är jorden');
  await page.keyboard.press('PageDown');
  await expect(output.getByTestId('slide-text')).toHaveText('Pilgrimsfärd');
});

test('trash: a song in use is flagged and restored from the presentation; presentations and songs restore and purge', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Amazing Grace', [['Verse 1', 'Amazing grace, how sweet the sound']]);
  await createPresentation(page, 'Kväll');
  await addSongs(page, ['Amazing Grace']);

  // D17: trashing a song in use says where it is used.
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Amazing Grace' }).click();
  await page.getByRole('button', { name: 'Ta bort sång' }).click();
  const confirm = page.getByRole('dialog', { name: 'Radera' });
  await expect(confirm).toContainText('Sången raderas permanent efter 30 dagar. Sången används i: Kväll.');
  await confirm.getByRole('button', { name: 'Radera' }).click();
  await expect(page.getByRole('status').getByText('Amazing Grace flyttad till papperskorgen')).toBeVisible();
  await expect(page.getByText('Inga sånger i biblioteket ännu')).toBeVisible();

  // The presentation flags the item and restores the song (D17).
  await openPresentations(page);
  await (await startRow(page, 'Kväll')).click();
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: /^Amazing Grace/ }).click();
  await expect(page.getByText('Sången ligger i papperskorgen och visas inte live.')).toBeVisible();
  await page.getByRole('button', { name: 'Återställ' }).click();
  await expect(page.getByText('Sången ligger i papperskorgen och visas inte live.')).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Amazing Grace' }).getByTestId('slide-text')).toHaveText(['Amazing grace, how sweet the sound']);

  // Trash the song again, and the presentation (no dialog, a toast: PRES-A22).
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Amazing Grace' }).click();
  await page.getByRole('button', { name: 'Ta bort sång' }).click();
  await page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();
  await openPresentations(page);
  await (await startRow(page, 'Kväll')).click();
  await fromInfo(page, 'Radera presentation');
  // Every deletion asks first (Lars, 2026-11-03), saying it goes to the trash.
  await expect(page.getByRole('dialog', { name: 'Radera' })).toContainText('Vill du flytta Kväll till papperskorgen?');
  await page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();
  await expect(page.getByRole('status').getByText('Kväll flyttad till papperskorgen')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Kväll' })).toHaveCount(0);

  // The start page has no trash link: the one trash is in Inställningar (Lars, 2026-11-02).
  await expect(page.getByRole('link', { name: 'Papperskorg' })).toHaveCount(0);
  await openAdmin(page, 'Sånger');
  await page.getByRole('link', { name: 'Papperskorg' }).click();
  await page.getByRole('radio', { name: 'Presentationer' }).click();
  // One of two, with 30 days left.
  const rows = page.getByRole('list', { name: 'Papperskorg' }).getByRole('listitem');
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('trash-count')).toHaveText('1 sak av 2');
  await expect(rows.first()).toContainText('Presentation · 30 dagar kvar');
  await page.getByRole('radio', { name: 'Allt' }).click();
  await expect(page.getByTestId('trash-count')).toHaveText('2 saker');

  // Restore the presentation; purge the song for good.
  await page.getByRole('listitem', { name: 'Kväll' }).getByRole('button', { name: 'Återställ' }).click();
  await expect(page.getByRole('status').getByText('Kväll återställd')).toBeVisible();
  await page.getByRole('button', { name: 'Radera permanent Amazing Grace' }).click();
  const purge = page.getByRole('dialog', { name: 'Radera permanent' });
  await expect(purge).toContainText('Vill du ta bort Amazing Grace permanent?');
  await purge.getByRole('button', { name: 'Radera' }).click();
  await expect(page.getByText('Papperskorgen är tom.')).toBeVisible();

  // The presentation is back, and its item says the song is gone.
  await openPresentations(page);
  await (await startRow(page, 'Kväll')).click();
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: /^Amazing Grace/ }).click();
  await expect(page.getByText('Sången finns inte längre.')).toBeVisible();

  // The item's ⋯ menu removes it, after asking (Sidebar.razor): its row's, at the left (its heading's is the same menu).
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: 'Fler val för Amazing Grace' }).click();
  await page.getByRole('menuitem', { name: 'Radera' }).click();
  await page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();
  await expect(page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem')).toHaveCount(0);
});

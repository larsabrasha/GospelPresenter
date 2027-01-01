// The languages an Admin has the songs translated to (spec 02 SONG-R71, issue 68), under Organisationens inställningar: the
// whole way from there by a song's page to a visitor's phone, and the setting itself. Every song and translation is made up.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { launch, MUTED, type Desktop } from './apps.ts';
import { addSongs, adminMenu, backToSong, checkAccessibility, closeAdmin, createPresentation, createSong, createUser, openAdmin, pair, setUpHost } from './flows.ts';
import { push } from './timing.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await second?.app.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
  browser = undefined;
});

/** Organisationens inställningar, as its row in Inställningar has it. */
const SETTINGS = 'Organisationen';
const group = (page: Page) => page.getByRole('region', { name: 'Översättningar' });
const languages = (page: Page) => page.getByTestId('translation-language');
const addButton = (page: Page) => group(page).getByRole('button', { name: 'Lägg till språk' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Lägg till språk' });
const question = (page: Page) => page.getByRole('dialog', { name: 'Ta bort språk' });

/** Lilla Kyrkan's computer on the page with the setting. */
async function openSetting(): Promise<Page> {
  host = await launch();
  await setUpHost(host);
  await openAdmin(host.page, SETTINGS);
  await expect(group(host.page)).toBeVisible();
  return host.page;
}

/** Adds a language as an Admin does: looked for by its name, and pressed. */
async function addLanguage(page: Page, name: string) {
  await addButton(page).click();
  await sheet(page).getByRole('searchbox', { name: 'Sök språk' }).fill(name);
  await sheet(page).getByRole('button', { name }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(languages(page).filter({ hasText: name })).toBeVisible();
}

async function removeLanguage(page: Page, name: string) {
  await group(page).getByRole('button', { name: `Fler val för ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Ta bort språk' }).click();
  await question(page).getByRole('button', { name: 'Ta bort', exact: true }).click();
  await expect(languages(page).filter({ hasText: name })).toHaveCount(0);
}

test('a language chosen in the settings is written on the song’s page and read on a visitor’s phone; removed it is gone from both, and added again it is back', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await push(page, [{ name: 'createDisplay', args: { id: 'D1', name: 'Kyrkkaffet', code: 'abcdefg', kind: 'public' } }], 'an-output');
  browser = await chromium.launch({ args: MUTED });
  const phone = await browser.newPage({ locale: 'sv-SE' });
  await phone.goto(`${host.base}/watch/abcdefg`);
  await expect(phone.getByTestId('watch-waiting')).toBeVisible();
  await expect(phone.getByTestId('watch-language')).toHaveCount(0); // no language is chosen from the start

  // The setting, and the song's page.
  await openAdmin(page, SETTINGS);
  await addLanguage(page, 'Ukrainska');
  await expect(phone.getByTestId('watch-language')).toBeVisible();
  await closeAdmin(page);
  await createSong(page, 'Lyktorna', [['Verse 1', 'Lyktorna tänds i byn']]);
  await page.getByTestId('translation-row').filter({ hasText: 'Ukrainska' }).click();
  await page.getByRole('textbox', { name: 'Verse 1, ukrainska', exact: true }).fill('Ліхтарі світять у селі');
  await page.getByRole('textbox', { name: 'Verse 1, ukrainska', exact: true }).blur();
  await expect(page.getByTestId('saved')).toBeVisible();
  await backToSong(page);
  await expect(page.getByTestId('translation-row')).toHaveText(/Ukrainska.*Klar/);
  await closeAdmin(page);

  // The song shown, and the language the visitor chooses.
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Lyktorna']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrkkaffet').check();
  await page.getByRole('button', { name: 'Lyktorna 1' }).click();
  await expect(phone.getByTestId('watch-text')).toHaveText('Lyktorna tänds i byn', { timeout: 5_000 });
  await phone.getByTestId('watch-language').click(); // closed from the start on a phone in the songs' language
  await expect(phone.getByRole('radio')).toHaveText(['Svenska', 'Українська']);
  await phone.getByRole('radio', { name: 'Українська' }).click();
  await expect(phone.getByTestId('watch-text')).toHaveText('Ліхтарі світять у селі');

  // Removed while the song is shown, then added again: nothing was lost.
  await openAdmin(page, SETTINGS);
  await removeLanguage(page, 'Ukrainska');
  await expect(phone.getByTestId('watch-text')).toHaveText('Lyktorna tänds i byn', { timeout: 10_000 });
  await expect(phone.getByTestId('watch-language')).toHaveCount(0);
  await addLanguage(page, 'Ukrainska');
  await closeAdmin(page);
  await page.getByRole('button', { name: 'Lyktorna 1' }).click();
  await expect(phone.getByTestId('watch-text')).toHaveText('Ліхтарі світять у селі', { timeout: 10_000 });
});

test('the setting starts in Swedish with no language, says who answers for the right to the texts, and keeps what is chosen', async () => {
  const page = await openSetting();
  const songs = group(page).getByRole('combobox', { name: 'Sångernas språk' });
  await expect(songs).toHaveValue('sv');
  await expect(languages(page)).toHaveCount(0);
  await expect(group(page)).toContainText('Organisationen ansvarar för att ha rätt att översätta och visa texterna.');

  await addLanguage(page, 'Ukrainska');
  await addLanguage(page, 'Engelska');
  await expect(languages(page)).toHaveText(['UkrainskaУкраїнська', 'EngelskaEnglish']);
  await songs.selectOption({ label: 'Engelska' }); // the songs' own is none to translate to
  await expect(languages(page)).toHaveText(['UkrainskaУкраїнська']);
  await page.reload();

  await expect(songs).toHaveValue('en');
  await songs.selectOption({ label: 'Svenska' });
  await expect(languages(page)).toHaveText(['UkrainskaУкраїнська', 'EngelskaEnglish']);
});

test('the list to add from leaves the songs’ own language out, ticks those there already and says when a search finds none', async () => {
  const page = await openSetting();
  await addLanguage(page, 'Ukrainska');

  await addButton(page).click();
  const search = sheet(page).getByRole('searchbox', { name: 'Sök språk' });
  await expect(sheet(page).getByRole('button', { name: 'Svenska' })).toHaveCount(0);
  await expect(sheet(page).getByRole('button', { name: 'Ukrainska' })).toBeDisabled();
  await expect(sheet(page).getByRole('button', { name: 'Ukrainska' })).toHaveAttribute('aria-pressed', 'true');
  await search.fill('xyz');

  await expect(sheet(page).getByText('Inga språk matchar ”xyz”.')).toBeVisible();
});

test('an eleventh language is refused, and the page says why', async () => {
  const page = await openSetting();
  const ten = ['uk', 'am', 'ar', 'en', 'fi', 'nl', 'fa', 'pl', 'ti', 'de'];
  await push(page, ten.map((lang) => ({ name: 'addTranslationLanguage', args: { lang } })), 'ten-languages');
  await expect(languages(page)).toHaveCount(10);

  await addButton(page).click();
  await sheet(page).getByRole('button', { name: 'Franska' }).click();

  // A warning, without the tick of what went well.
  await expect(page.getByRole('alert').getByText('Högst 10 språk kan läggas till. Ta bort ett språk och försök igen.')).toBeVisible();
  await expect(languages(page)).toHaveCount(10);
});

test('the keyboard adds a language and removes it, Escape goes back one step at a time, and the focus stays in the group', async () => {
  const page = await openSetting();
  await addButton(page).focus();
  await page.keyboard.press('Enter');
  const search = sheet(page).getByRole('searchbox', { name: 'Sök språk' });
  await expect(search).toBeFocused();
  await page.keyboard.type('polska');
  await page.keyboard.press('Escape');
  await expect(search).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.type('polska');
  await page.keyboard.press('Tab'); // the search's ✕
  await page.keyboard.press('Tab');
  await expect(sheet(page).getByRole('button', { name: 'Polska' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(languages(page)).toHaveText(['PolskaPolski']);
  await expect(addButton(page)).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // Ta bort språk, the menu's one choice
  await expect(question(page)).toContainText('Vill du ta bort polska? Översättningarna sparas och kommer tillbaka om språket läggs till igen.');
  await page.keyboard.press('Enter');
  await expect(languages(page)).toHaveCount(0);
  await expect(addButton(page)).toBeFocused();
});

test('a member neither sees the setting nor opens its page', async () => {
  const page = await openSetting();
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host!.base });
  await pair(page, second.page, 'Andra datorn', 'Bo');

  await expect((await adminMenu(second.page)).getByRole('link', { name: SETTINGS, exact: true })).toHaveCount(0);
  await second.page.goto(`${host!.base}/admin/settings`);

  await expect(second.page.getByText('Bara administratörer kan ändra organisationens inställningar.')).toBeVisible();
  await expect(group(second.page)).toHaveCount(0);
});

test('the setting, the list to add from and the question fit a narrow phone with large text, and pass the accessibility check', async () => {
  const page = await openSetting();
  await addLanguage(page, 'Kurdiska (sorani)');
  await checkAccessibility(page, 'the languages of the songs', 'section[aria-label="Översättningar"]');
  await addButton(page).click();
  await checkAccessibility(page, 'adding a language', 'dialog:not([data-page-dialog])');

  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const wider = () => page.evaluate(() => [...document.querySelectorAll('main *, dialog *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.outerHTML.slice(0, 120)));
  await expect.poll(wider).toEqual([]);
  await sheet(page).getByRole('button', { name: 'Stäng' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(wider).toEqual([]);
});

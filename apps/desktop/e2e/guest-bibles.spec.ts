// What an Admin says of a Bible, its language and abbreviation (spec 05 BIBLE-R18), and the Bible chosen for each language a
// guest reads in, under Organisationens inställningar (spec 04 LIVE-R84). The way from there to a phone: watch-bibles.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { checkAccessibility, openAdmin, reloadSaved, setUpHost } from './flows.ts';
import { bibleZip, DOUAY_RHEIMS_MATTHEW, SWEDISH_1917, WORLD_ENGLISH } from './free-bibles.ts';
import { push } from './timing.ts';

let host: Desktop;
test.beforeEach(async () => {
  host = await launch();
  await setUpHost(host);
});
test.afterEach(async () => {
  await host?.app.close();
});

const SWEDISH = ['Svenska 1917', 'SV1917', 'swe', SWEDISH_1917] as const;
const ENGLISH = ['World English Bible', 'WEB', 'eng', WORLD_ENGLISH] as const;
/** As a file from eBible.org may be: it says neither its language nor an abbreviation. */
const NAMELESS = ['World English Bible', '', '', WORLD_ENGLISH] as const;

async function importBible(page: Page, ...[name, ...file]: Readonly<Parameters<typeof bibleZip>>) {
  await openAdmin(page, 'Biblar');
  await page.getByTestId('bible-file').setInputFiles({ name: 'bible.zip', mimeType: 'application/zip', buffer: bibleZip(name, ...file) });
  await expect(page.getByTestId('bible-import-message')).toContainText(name);
}
const row = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(name) });
const language = (page: Page) => page.getByRole('combobox', { name: 'Språk', exact: true });
const group = (page: Page) => page.getByRole('region', { name: 'Bibel i Följ med' });
const choice = (page: Page, lang: string) => group(page).getByRole('combobox', { name: lang });
const translateTo = (page: Page, ...langs: string[]) => push(page, langs.map((lang) => ({ name: 'addTranslationLanguage', args: { lang } })), 'languages');

test('a Bible whose file says neither is given its language and abbreviation, which stay when it is imported again', async () => {
  const { page } = host;
  await importBible(page, ...NAMELESS);
  await expect(row(page, 'World English Bible')).toContainText('Språk inte angivet · 28 verser');
  await expect(page.getByText('Importera bara en översättning som organisationen har rätt att använda.')).toBeVisible();

  await row(page, 'World English Bible').click();
  const abbreviation = page.getByRole('textbox', { name: 'Förkortning' });
  await expect(abbreviation).toHaveValue('');
  await expect(language(page)).toHaveValue('');
  await expect(page.getByText('Ange språket för att kunna visa bibeln i Följ med.')).toBeVisible();
  await abbreviation.fill('WEB');
  await abbreviation.blur();
  await expect(page.getByTestId('saved')).toBeVisible();
  await language(page).selectOption({ label: 'Engelska' });
  await expect(page.getByText('Ange språket för att kunna visa bibeln i Följ med.')).toHaveCount(0);
  await importBible(page, ...NAMELESS);

  await expect(row(page, 'World English Bible')).toHaveCount(1);
  await expect(row(page, 'World English Bible')).toContainText('WEB · Engelska · 28 verser');
});

test('no Bible is chosen from the start; one is chosen for a language, and kept', async () => {
  const { page } = host;
  await importBible(page, ...SWEDISH); // the file says `swe`
  await importBible(page, ...ENGLISH);
  await openAdmin(page, 'Organisationen');
  await expect(page.getByRole('region', { name: 'Översättningar' })).toBeVisible();
  await expect(group(page)).toHaveCount(0); // a guest has no languages to choose between

  await translateTo(page, 'en');
  await expect(group(page).getByRole('combobox')).toHaveCount(2);
  for (const lang of ['Svenska', 'Engelska']) await expect(choice(page, lang)).toHaveValue('');
  await expect(choice(page, 'Engelska').locator('option')).toHaveText(['Ingen', 'World English Bible']);
  await expect(group(page)).toContainText('Sidan är öppen för alla som har länken. Organisationen ansvarar för att bibeln får visas där.');
  await choice(page, 'Engelska').selectOption({ label: 'World English Bible' });
  await reloadSaved(host);

  await expect(choice(page, 'Engelska').locator('option:checked')).toHaveText('World English Bible');
  await expect(choice(page, 'Svenska').locator('option:checked')).toHaveText('Ingen');
});

test('a language with no Bible says so and leads to Biblar; a Bible said to be in another language, or removed, is chosen no more', async () => {
  const { page } = host;
  await importBible(page, ...SWEDISH);
  await importBible(page, ...ENGLISH);
  await translateTo(page, 'en', 'ar');
  await openAdmin(page, 'Organisationen');
  await choice(page, 'Svenska').selectOption({ label: 'Svenska 1917' });
  await choice(page, 'Engelska').selectOption({ label: 'World English Bible' });

  await group(page).getByRole('link', { name: /Arabiska\s*Bibel saknas/ }).click();
  await row(page, 'World English Bible').click();
  await language(page).selectOption({ label: 'Arabiska' });
  await openAdmin(page, 'Organisationen');
  await expect(choice(page, 'Arabiska').locator('option:checked')).toHaveText('Ingen');
  await expect(group(page).getByRole('link', { name: /Engelska\s*Bibel saknas/ })).toBeVisible();

  await openAdmin(page, 'Biblar');
  await row(page, 'Svenska 1917').click();
  await page.getByRole('button', { name: 'Ta bort bibel' }).click();
  await page.getByRole('dialog', { name: 'Ta bort bibel' }).getByRole('button', { name: 'Ta bort bibel' }).click();
  await importBible(page, ...SWEDISH);
  await openAdmin(page, 'Organisationen');
  await expect(choice(page, 'Svenska').locator('option:checked')).toHaveText('Ingen');
});

test('a Bible that orders verses in its own way cannot be chosen, and the row says why', async () => {
  const { page } = host;
  await importBible(page, 'Douay-Rheims', 'DRA', 'eng', DOUAY_RHEIMS_MATTHEW, 'MAT');
  await importBible(page, ...ENGLISH);
  await translateTo(page, 'en');

  await openAdmin(page, 'Organisationen');

  await expect(group(page)).toContainText('Douay-Rheims kan inte visas i Följ med. Den delar in verserna på ett eget sätt');
  await expect(choice(page, 'Engelska').locator('option:disabled')).toHaveText(['Douay-Rheims']);
  await expect(choice(page, 'Engelska')).toHaveAccessibleDescription(/Douay-Rheims kan inte visas/);
});

test('the choices and a Bible’s page fit a narrow phone with large text, and pass the accessibility check', async () => {
  const { page } = host;
  await importBible(page, ...SWEDISH);
  await translateTo(page, 'en');
  await row(page, 'Svenska 1917').click();
  await expect(language(page)).toHaveValue('sv');
  await checkAccessibility(page, 'a Bible’s name, abbreviation and language', 'section:has(select)');
  await openAdmin(page, 'Organisationen');
  await expect(group(page)).toBeVisible();
  await checkAccessibility(page, 'the guests’ Bibles', 'section[aria-label="Bibel i Följ med"]');

  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

  const wider = () => page.evaluate(() => [...document.querySelectorAll('main *, dialog *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.outerHTML.slice(0, 120)));
  await expect.poll(wider).toEqual([]);
});

// A date and a time typed a key at a time (ui/PickerInput.tsx, issue 186), in Chromium and in WebKit, Safari's engine,
// on a computer in Swedish and one in English: the browser writes the field in the computer's language, the year first
// or last and the hours in 24 or 12. Filling a field at once, as other tests do, goes past all of it.
import { expect, test, webkit, type Browser, type Locator, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { pair, setUpHost } from './flows.ts';

const WORDS = {
  sv: { new: 'Ny', newEvent: 'Ny händelse', empty: /^Tom händelse/, title: 'Titel', create: 'Skapa', date: 'Datum', time: 'Tid', endDate: 'Slutdatum', endTime: 'Sluttid', only: /^Bara en presentation/, newPresentation: 'Skapa presentation', name: 'Namn', edit: 'Redigera', open: 'Öppna händelsen' },
  en: { new: 'New', newEvent: 'New event', empty: /^Empty event/, title: 'Title', create: 'Create', date: 'Date', time: 'Time', endDate: 'End date', endTime: 'End time', only: /^Just a presentation/, newPresentation: 'Create presentation', name: 'Name', edit: 'Edit', open: 'Open the event' },
};
const OLD = '2030-10-31';
/** Longer than a field waits before it saves what is typed (SAVE_AFTER_MS). */
const A_PAUSE_MS = 900;

for (const lang of ['sv', 'en'] as const) {
  const words = WORDS[lang];
  const locale = lang === 'sv' ? 'sv-SE' : 'en-US';
  /** A date's parts in the order the field has them. */
  const dateParts = (date: string) => {
    const [y, m, d] = date.split('-') as [string, string, string];
    return lang === 'sv' ? [y, m, d] : [m, d, y];
  };

  for (const engine of ['Chromium', 'WebKit'] as const) {
    test.describe(`${engine}, ${lang === 'sv' ? 'Swedish' : 'English'}`, () => {
      test.skip(engine === 'WebKit' && process.platform !== 'darwin', "GitHub's machines install Chromium alone, and WebKit's date field on Linux is not Safari's");
      let host: Desktop | undefined;
      let browser: Browser | undefined;
      let page: Page;

      test.beforeAll(async () => {
        host = await launch({ lang: locale });
        await setUpHost(host);
        page = host.page;
        if (engine === 'WebKit') {
          browser = await webkit.launch();
          page = await browser.newPage({ locale });
          await page.goto(host.base);
          await pair(host.page, page, 'Safari');
        }
        await page.evaluate((l) => localStorage.setItem('language', l), lang);
      });
      test.afterAll(async () => {
        await browser?.close();
        await host?.app.close();
      });
      test.beforeEach(() => page.goto(new URL('/', page.url()).href));

      /** Types a field's parts from its first; Chromium goes on to the next by itself, in WebKit → does. */
      async function type(field: Locator, parts: string[]) {
        await field.focus();
        for (const [i, part] of parts.entries()) {
          if (i && engine === 'WebKit') await page.keyboard.press('ArrowRight');
          for (const key of part) await page.keyboard.press(key);
        }
      }

      /** Ny händelse's second step, on the old date. */
      async function newEvent() {
        await page.getByRole('button', { name: words.new, exact: true }).click();
        await page.getByRole('dialog', { name: words.newEvent }).getByRole('button', { name: words.empty }).click();
        const form = page.getByRole('dialog');
        await form.getByLabel(words.title).fill('Kvällssamling');
        await form.getByLabel(words.date, { exact: true }).fill(OLD);
        return form;
      }

      const chip = () => page.getByRole('button', { name: new RegExp(`^${words.time}: `) });

      /** An event on the old date, 18:00 to 22:00, its Tid open. */
      async function openWhen() {
        const form = await newEvent();
        await form.getByLabel(words.time, { exact: true }).fill('18:00');
        await form.getByLabel(words.endTime).fill('22:00');
        await form.getByRole('button', { name: words.create, exact: true }).click();
        await expect(chip()).toContainText('18:00–22:00');
        await chip().click();
        const sheet = page.getByRole('dialog', { name: words.time });
        return { sheet, date: sheet.getByLabel(words.date, { exact: true }), time: sheet.getByLabel(words.time, { exact: true }), saved: (await chip().textContent())! };
      }

      test('a date whose day and month begin with a zero is the one a new event gets', async () => {
        const form = await newEvent();

        await type(form.getByLabel(words.date, { exact: true }), dateParts('2031-03-01'));
        await form.getByRole('button', { name: words.create, exact: true }).click();

        await chip().click();
        await expect(page.getByRole('dialog', { name: words.time }).getByLabel(words.date, { exact: true })).toHaveValue('2031-03-01');
      });

      test("a date and a time typed in an event's Tid are saved", async () => {
        const { date, time } = await openWhen();

        await type(date, dateParts('2031-02-09'));
        await type(time, lang === 'sv' ? ['09', '05'] : ['09', '05', 'A']);
        await expect(chip()).toContainText('09:05–13:05');
        await page.reload();

        await chip().click();
        await expect(date).toHaveValue('2031-02-09');
        await expect(time).toHaveValue('09:05');
      });

      test('a date left with its year half typed is not saved, not at a pause either, and has its old value back', async () => {
        const { sheet, date, saved } = await openWhen();

        await type(date, lang === 'sv' ? ['20'] : ['03', '01', '20']);
        await page.waitForTimeout(A_PAUSE_MS); // a field saves after a pause: nothing is to be seen where it does not

        await expect(date).toHaveValue(/^0020-/);
        await expect(chip()).toHaveText(saved);
        await sheet.getByLabel(words.endTime).focus();
        await expect(date).toHaveValue(OLD);
        await page.reload();
        await expect(chip()).toHaveText(saved);
      });

      test('a date whose first part was saved at a pause is the old one again when it is left half typed', async () => {
        const { sheet, date, saved } = await openWhen();
        await type(date, [dateParts('2031-03-01')[0]!]);
        await expect(chip()).not.toHaveText(saved);

        if (engine === 'WebKit') await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Backspace');
        await expect(date).toHaveValue('');
        await sheet.getByLabel(words.endTime).focus();

        await expect(date).toHaveValue(OLD);
        await expect(chip()).toHaveText(saved);
      });

      test('a time left half typed is not saved and has its old value back', async () => {
        const { sheet, time, saved } = await openWhen();
        await time.focus();
        await page.keyboard.press('Backspace');
        await page.waitForTimeout(A_PAUSE_MS); // as above
        await expect(time).toHaveValue('');
        await sheet.getByLabel(words.endTime).focus();
        await expect(time).toHaveValue('18:00');
        await expect(chip()).toHaveText(saved);
      });

      test('a start with every part emptied makes the event all day once it is left', async () => {
        const { sheet, time } = await openWhen();

        await time.focus();
        for (const key of ['Backspace', 'ArrowRight', 'Backspace', ...(lang === 'en' ? ['ArrowRight', 'Backspace'] : [])]) await page.keyboard.press(key);
        await time.blur();

        await expect(sheet.getByRole('switch')).toBeChecked();
      });

      test('an end date typed and then left half typed is none again', async () => {
        const { sheet, date, saved } = await openWhen();
        const end = sheet.getByLabel(words.endDate);
        await type(end, [dateParts('2031-12-01')[0]!]);
        await expect(chip()).not.toHaveText(saved);

        if (engine === 'WebKit') await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Backspace');
        await date.focus();

        await expect(end).toHaveValue(OLD);
        await expect(chip()).toHaveText(saved);
      });

      for (const way of ['the field is left', 'Enter is pressed', 'the sheet closes']) test(`a date typed for a presentation makes its event once ${way}, on the day typed and not its first digit's`, async () => {
        await page.getByRole('button', { name: words.new, exact: true }).click();
        await page.getByRole('dialog', { name: words.newEvent }).getByRole('button', { name: words.only }).click();
        const dialog = page.getByRole('dialog', { name: words.newPresentation });
        await dialog.getByLabel(words.name).fill('Kvällssamling');
        await dialog.getByLabel(words.name).press('Enter');
        await page.locator('[data-testid="presentation-info"]:visible').first().click();
        const info = page.getByRole('dialog').filter({ has: page.getByTestId('info-sheet') });
        await info.getByRole('button', { name: words.edit, exact: true }).click();
        const date = info.getByLabel(words.date, { exact: true });

        // In Swedish the day is last, so the date is whole from its first digit.
        await type(date, dateParts('2031-03-12'));
        await expect(date).toHaveValue('2031-03-12');
        if (way === 'the field is left') await info.getByLabel(words.name, { exact: true }).focus();
        else if (way === 'Enter is pressed') await page.keyboard.press('Enter');
        else {
          await page.mouse.click(5, 5);
          await expect(info).toHaveCount(0);
          await page.locator('[data-testid="presentation-info"]:visible').first().click();
        }

        await info.getByRole('link', { name: words.open }).click();
        await chip().click();
        await expect(page.getByRole('dialog', { name: words.time }).getByLabel(words.date, { exact: true })).toHaveValue('2031-03-12');
      });
    });
  }
}

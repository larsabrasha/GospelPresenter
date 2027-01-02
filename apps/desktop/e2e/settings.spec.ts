// The start page's bar and Inställningar in the 2.0 layout (docs/layout-2-0.md): the bar holds + and the user's
// picture, whose menu has the rest; Inställningar opens in a dialog over the page the user is on, so a running
// presentation goes on under it, and only Stäng closes it. On a computer the list is at the left and the page at the
// right; on a phone the list is alone, and a row opens its page with ‹ Inställningar.
import { expect, test } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { addSongs, adminDialog, checkAccessibility, closeAdmin, createPresentation, createSong, openAdmin, setUpHost, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('the start page bar holds the cog and the picture, whose menu tells the sync and opens Mina inställningar by the name; + is in the heading row', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  const bar = page.getByRole('navigation').first();
  await expect(bar.getByRole('button', { name: 'Ny', exact: true })).toHaveCount(0);
  await expect(startPage(page)).toBeVisible();
  // The cog, as a presentation's bar has it (Lars, 2026-11-02).
  await bar.getByRole('link', { name: 'Inställningar' }).click();
  await expect(page.getByRole('navigation', { name: 'Administration' })).toBeVisible();
  await closeAdmin(page);
  await expect(page.getByTestId('status')).toHaveText('Sparat på den här datorn', { timeout: 5_000 });
  await expect(page.getByRole('button', { name: /Synka nu/ })).toHaveCount(0); // the cloud shows only when something is wrong

  await page.getByTestId('me').click();
  await expect(page.getByTestId('sync-state')).toHaveCount(0); // all synced: the menu says nothing of it
  await expect(page.getByRole('menuitem', { name: 'Synka nu' })).toHaveCount(0);
  // The name opens Mina inställningar, as the account at the top of iOS's Inställningar does (Lars, 2026-11-25).
  await page.getByRole('menuitem', { name: /Mina inställningar/ }).click();
  await expect(page.getByRole('heading', { name: 'Mina inställningar', exact: true })).toBeVisible();
  await closeAdmin(page);
  await openAdmin(page, 'Mina inställningar');
  await expect(page.getByRole('heading', { name: 'Mina inställningar', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: 'Mina inställningar' })).toHaveAttribute('aria-current', 'page');
  await checkAccessibility(page, 'Inställningar');
});

test('Mina inställningar is rows, the account first and the colour theme next; the account, its devices and the calendar links are pages of their own', async () => {
  // Arrange
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  // Act
  await openAdmin(page, 'Mina inställningar');

  // Assert: no list and no red button on the page itself (Lars, 2026-12-13: it was busy).
  await expect(page.getByTestId('account-row')).toHaveText(/^Konto\s*Ingen adress$/);
  await expect(page.getByRole('radiogroup', { name: 'Färgtema' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Kalenderlänkar\s*Inga/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Inloggade enheter' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Kalenderlänkar' })).toHaveCount(0);
  await page.getByTestId('account-row').click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: 'Mina inställningar' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('list', { name: 'Inloggade enheter' }).getByRole('listitem').first()).toContainText('Den här enheten');
  await page.getByRole('link', { name: 'Inloggningsmetoder' }).click();
  await expect(page).toHaveURL(/\/logins$/);
});

test('the start page shows what this window presents at the top, and its row a red dot and no number of items', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();

  await page.getByTestId('presentation-bar').getByRole('link', { name: 'Tillbaka till presentationerna' }).click();

  await expect(page.getByRole('link', { name: 'Visas just nu: Söndag' })).toBeVisible();
  await page.getByRole('button', { name: /1 utan datum/ }).click();
  const row = page.getByRole('list', { name: 'Utan datum' }).getByRole('link', { name: /^Söndag/ });
  await expect(row.getByRole('img', { name: 'Live' })).toBeVisible();
  await expect(row).not.toContainText('inslag');
});

test('Inställningar opens over a running presentation, which goes on presenting and shows the edits made there', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  const presenting = page.url();

  await openAdmin(page, 'Sånger');
  await expect(page).toHaveURL(/\/admin\/songs$/);
  await page.getByRole('link', { name: 'Sång A' }).click();
  const part = page.getByLabel('Delar 1', { exact: true });
  await part.fill('A nytt');
  await part.blur();
  await closeAdmin(page);

  await expect(page).toHaveURL(presenting);
  await expect(page.getByRole('button', { name: 'Avsluta presentation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sång A 1' })).toContainText('A nytt');
});

test('neither Escape nor a press outside closes Inställningar', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Sånger');
  const settings = adminDialog(page);

  await settings.getByText('Inga sånger i biblioteket ännu').click();
  await page.keyboard.press('Escape');
  await page.mouse.click(2, 2);

  await expect(settings).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/songs$/);
});

test('Escapes in a row keep Inställningar open and the focus in its search field', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Sånger');
  const search = adminDialog(page).getByRole('searchbox', { name: 'Sök i inställningar' });
  await search.fill('sång');

  for (let i = 0; i < 4; i++) await page.keyboard.press('Escape');

  await expect(adminDialog(page)).toBeVisible();
  await expect(search).toBeFocused();
});

test('a link straight to a page of Inställningar opens it over the start page, which Stäng then shows', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  await page.goto(`${host.base}/admin/themes`);
  const settings = adminDialog(page);
  await expect(settings.getByRole('heading', { name: 'Teman', exact: true })).toBeVisible();
  await expect(settings.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: 'Teman' })).toHaveAttribute('aria-current', 'page');
  await closeAdmin(page);

  await expect(page).toHaveURL(`${host.base}/`);
  await expect(startPage(page)).toBeVisible();
});

test('on a phone Inställningar fills the screen with its list, and a row opens its page alone with ‹ Inställningar back to it', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${host.base}/admin`);

  const list = page.getByRole('navigation', { name: 'Administration' });
  await expect(adminDialog(page)).toBeVisible();
  await expect(list.getByRole('region', { name: 'Bibliotek' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sånger', exact: true })).toBeHidden(); // the list alone
  await list.getByRole('link', { name: 'Teman', exact: true }).click();

  await expect(list).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Teman', exact: true })).toBeVisible();
  await adminDialog(page).getByRole('link', { name: 'Tillbaka' }).click();
  await expect(list).toBeVisible();
  await closeAdmin(page);
  await expect(startPage(page)).toBeVisible();
});

test('Om Gospel Presenter, at the foot of the list for everyone, tells the version and links out in new tabs', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  await openAdmin(page, 'Om Gospel Presenter');

  await expect(page).toHaveURL(/\/admin\/about$/);
  await expect(page.getByTestId('about-version')).toHaveText('okänd'); // the e2e build is given no commit
  const links = page.getByRole('navigation', { name: 'Länkar' });
  await expect(links.getByRole('link', { name: 'Webbplats' })).toHaveAttribute('href', 'https://www.gospelpresenter.com');
  await expect(links.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/larsabrasha/GospelPresenter');
  await expect(links.getByRole('link', { name: 'GitHub' })).toHaveAttribute('target', '_blank');
});

test('the one Papperskorg is a row in Inställningar, marked while open; the lists have none of their own', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Sånger');
  const nav = adminDialog(page).getByRole('navigation', { name: 'Administration' });
  await expect(adminDialog(page).getByRole('link', { name: 'Papperskorg' })).toHaveCount(1);
  await nav.getByRole('link', { name: 'Papperskorg' }).click();
  await expect(adminDialog(page).getByRole('heading', { name: 'Papperskorg', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'Papperskorg' })).toHaveAttribute('aria-current', 'page');
});

test('the bar’s logo, Beta and the church’s name each lead to the start page', async () => {
  // Arrange: Presentationsmallar, away from the start page, each time.
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const bar = page.locator('[data-window-bar]');
  for (const part of [bar.getByText('Beta', { exact: true }), bar.getByTestId('church-name')]) {
    await page.goto(new URL('/templates', page.url()).href);
    await expect(page).toHaveURL(/\/templates$/);

    // Act
    await part.click();

    // Assert
    await expect(page).toHaveURL(/\/$/);
  }
});

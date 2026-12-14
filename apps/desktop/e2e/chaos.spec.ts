// Chaos on a Sunday (docs/robustness-testing.md): the Sunday of journeys.spec.ts, presented from a laptop, with
// things breaking mid-service. The church computer is the host; the operator's laptop and the TV in the hall reach
// it each through a link of their own (network.ts) that the test can cut.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED, testPort } from './apps.ts';
import { addSongs, closeAdmin, createPresentation, createSong, createUser, endPresentation, openAdmin, openPresentations, pair, pickItem, setUpHost, startRow } from './flows.ts';
import { link, type Link } from './network.ts';

let host: Desktop | undefined;
let laptop: Desktop | undefined;
let browser: Browser | undefined;
const links: Link[] = [];
test.afterEach(async () => {
  await browser?.close();
  await laptop?.app.close();
  await host?.app.close();
  for (const l of links.splice(0)) await l.close();
  host = laptop = browser = undefined;
});

// Two network drops of 30 s, the waits for the reconnects after them (up to 30 s apart, LIVE-R51), and three starts.
test.setTimeout(300_000);

/** How long a device may take to find the host again: its sockets retry after 0, 2, 5, 10 s and then every 30 s. */
const BACK = 45_000;

/** The running order on a page, as the rows' texts. */
const order = (page: Page) => page.getByRole('list', { name: 'Programpunkter' }).getByRole('listitem');

test('a Sunday where the host restarts, the network drops, a screen reloads and the operator restarts: the outputs keep their slide and the edits arrive', async () => {
  const port = testPort();
  host = await launch({ port });
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@kyrkan.se', 'Admin');
  await createSong(host.page, 'Amazing Grace', [
    ['Verse 1', 'Amazing grace'],
    ['Verse 2', 'Twas grace'],
    ['Verse 3', 'Through many dangers'],
    ['Verse 4', 'When we have been there'],
  ]);
  for (const name of ['Psalm 1', 'Psalm 2', 'Psalm 3']) await createSong(host.page, name, [['Verse 1', `${name} ett`]]);
  // The TV in the hall: a saved screen, its link opened through the TV's own network.
  await openAdmin(host.page, 'Utgångar');
  await host.page.getByRole('button', { name: 'Lägg till utgång', exact: true }).click();
  const add = host.page.getByRole('dialog', { name: 'Lägg till utgång' });
  await add.getByLabel('Namn').fill('Kyrksal');
  await add.getByRole('button', { name: 'Lägg till' }).click();
  const tvPath = new URL(await host.page.getByRole('dialog', { name: 'Kyrksal' }).getByLabel('Länk').inputValue());
  await host.page.getByRole('dialog', { name: 'Kyrksal' }).getByRole('button', { name: 'Stäng' }).click();
  await closeAdmin(host.page);
  await createPresentation(host.page, 'Gudstjänst');
  await addSongs(host.page, ['Amazing Grace', 'Psalm 1', 'Psalm 2']);

  const laptopNet = await link(host.base);
  const tvNet = await link(host.base);
  links.push(laptopNet, tvNet);
  laptop = await launch({ server: laptopNet.base });
  await pair(host.page, laptop.page, 'Bos dator', 'Bo');
  let page = laptop.page;
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  browser = await chromium.launch({ args: MUTED });
  const tv = await browser.newPage({ locale: 'sv-SE' });
  await tv.goto(`${tvNet.base}${tvPath.pathname}${tvPath.search}`);
  await expect(tv.getByTestId('display-idle')).toContainText('Kyrksal');

  // The service starts on the laptop: its projector, and the TV.
  await openPresentations(page);
  await (await startRow(page, 'Gudstjänst')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [projector] = await Promise.all([laptop.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Utgångsfönster' }).check()]);
  await projector.getByTestId('output').waitFor();
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal').check();
  await pickItem(page, 'Amazing Grace');
  await page.getByRole('button', { name: 'Amazing Grace 1' }).click();
  await expect(projector.getByTestId('slide-text')).toContainText('Amazing grace');
  await expect(tv.getByTestId('slide-text')).toContainText('Amazing grace', { timeout: 5_000 });

  // 1. The church computer stops. The TV keeps its slide; the laptop goes on alone, and takes Psalm 2 out.
  const hostData = host.dataDir;
  await host.app.close();
  host = undefined;
  await expect(page.getByTestId('status')).toContainText('Offline', { timeout: 10_000 });
  await page.keyboard.press('PageDown');
  await expect(projector.getByTestId('slide-text')).toContainText('Twas grace');
  await page.getByRole('list', { name: 'Programpunkter' }).getByRole('button', { name: 'Psalm 2', exact: true }).click();
  await page.keyboard.press('Delete');
  await page.getByRole('dialog', { name: 'Radera' }).getByRole('button', { name: 'Radera' }).click();
  await expect(order(page)).toHaveText([/Amazing Grace/, /Psalm 1/]);
  await expect(tv.getByTestId('slide-text')).toContainText('Amazing grace');
  // It starts again on its port: the TV catches up, and the laptop's edit is there.
  host = await launch({ port, dataDir: hostData });
  await expect(tv.getByTestId('slide-text')).toContainText('Twas grace', { timeout: BACK });
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: BACK });
  await openPresentations(host.page);
  await (await startRow(host.page, 'Gudstjänst')).click();
  await expect(order(host.page)).toHaveText([/Amazing Grace/, /Psalm 1/]);

  // 2. The laptop's network drops for 30 s. It goes on to verse 3 alone; at the church computer, Psalm 3 is added.
  laptopNet.cut();
  await expect(page.getByTestId('status')).toContainText('Offline', { timeout: 10_000 });
  await page.keyboard.press('PageDown');
  await expect(projector.getByTestId('slide-text')).toContainText('Through many dangers');
  await addSongs(host.page, ['Psalm 3']);
  await page.waitForTimeout(30_000); // the drop the plan asks for: longer than any retry before the 30 s ones
  await expect(tv.getByTestId('slide-text')).toContainText('Twas grace');
  laptopNet.restore();
  await expect(tv.getByTestId('slide-text')).toContainText('Through many dangers', { timeout: BACK });
  await expect(order(page)).toHaveText([/Amazing Grace/, /Psalm 1/, /Psalm 3/], { timeout: BACK });
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: BACK });

  // 3. The TV's network drops for 30 s: it keeps its slide meanwhile.
  tvNet.cut();
  await page.keyboard.press('PageDown');
  await expect(projector.getByTestId('slide-text')).toContainText('When we have been there');
  await tv.waitForTimeout(30_000); // the drop the plan asks for, past the 15 s a screen is kept on without its page (SCREEN_GRACE_MS)
  await expect(tv.getByTestId('slide-text')).toContainText('Through many dangers');
  // Away past SCREEN_GRACE_MS, the screen was switched off; back within SCREEN_REJOIN_MS, it is bound to its session
  // again (LIVE-R24): it shows the slide the laptop moved to meanwhile, and the laptop has it switched on.
  tvNet.restore();
  await expect(tv.getByTestId('slide-text')).toContainText('When we have been there', { timeout: BACK });
  await expect(page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal')).toBeChecked({ timeout: BACK });

  // 4. The TV's page reloads: it shows the slide again.
  await tv.reload();
  await expect(tv.getByTestId('slide-text')).toContainText('When we have been there', { timeout: 10_000 });

  // 5. The laptop's window closes (the app quits with it) and opens again. The TV keeps its slide meanwhile.
  const laptopData = laptop.dataDir;
  await laptop.app.close();
  laptop = undefined;
  await expect(tv.getByTestId('slide-text')).toContainText('When we have been there');
  laptop = await launch({ server: laptopNet.base, dataDir: laptopData });
  page = laptop.page;
  await expect(page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: BACK });
  await expect(tv.getByTestId('slide-text')).toContainText('When we have been there');
  // The session the closed window owned is frozen (LIVE-R50), and the app asks to go on with it: yes opens the
  // presentation at its slide, with the TV still its own, so nothing asks "Ta över" (LIVE-R23).
  await page.getByRole('dialog', { name: 'Fortsätta presentationen?' }).getByRole('button', { name: 'Fortsätt' }).click();
  const outputs = page.getByRole('list', { name: 'Utgångar' });
  await expect(outputs.getByLabel('Kyrksal')).toBeChecked({ timeout: 10_000 });
  await expect(page.getByRole('dialog', { name: 'Ta över utgången?' })).toHaveCount(0);
  await expect(tv.getByTestId('slide-text')).toContainText('When we have been there');
  await pickItem(page, 'Psalm 3');
  await page.getByRole('button', { name: 'Psalm 3 1' }).click();
  await expect(tv.getByTestId('slide-text')).toContainText('Psalm 3 ett', { timeout: 10_000 });
  await Promise.all([expect(tv.getByTestId('display-black')).toBeVisible({ timeout: 10_000 }), endPresentation(page)]);
  await expect(page.getByText('En ändring kunde inte synkas.')).toHaveCount(0);
});

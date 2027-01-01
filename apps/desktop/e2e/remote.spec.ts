// Remote control (spec 04 §2, ADR 0004): a second computer drives what the
// host presents. The host's outputs follow its own state; commands travel
// through the server, and losing the presenter freezes the session.
import { chromium, expect, test, type Browser } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addSongs, allowRemote, closeInfo, createPresentation, createSong, createUser, endPresentation, infoSheet, openAdmin, openPresentations, pair, pickItem, remoteSwitch, setUpHost, startPage, startRow } from './flows.ts';
import { link, type Link } from './network.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;
let second: Desktop | undefined;
let phoneNet: Link | undefined;
let chrome: Browser | undefined;
test.afterEach(async () => {
  await chrome?.close();
  await second?.app.close();
  await phoneNet?.close();
  await host?.app.close();
  host = undefined;
  second = undefined;
  phoneNet = undefined;
  chrome = undefined;
});

async function hostWithSecond(): Promise<{ owner: Desktop; other: Desktop }> {
  host = await launch();
  await setUpHost(host);
  await createUser(host.page, 'Bo', 'bo@kyrkan.se');
  second = await launch({ server: host.base });
  await pair(host.page, second.page, 'Andra datorn', 'Bo');
  await expect(second.page.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  return { owner: host, other: second };
}

test('a second computer takes control of what the host presents (LIVE-A22, A23, A27, A37)', async () => {
  const { owner: hostApp, other: secondApp } = await hostWithSecond();
  const page = hostApp.page;
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([hostApp.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');

  // Remote control is off: Bo's computer offers nothing to take.
  await openPresentations(secondApp.page);
  await expect(await startRow(secondApp.page, 'Söndag')).toBeVisible();
  await expect(secondApp.page.getByText('Visas just nu')).toHaveCount(0);

  // Anna allows it; the card appears on Bo's computer without a reload.
  // Switched on, the QR code shows in its place under the switch, in the same sheet, which keeps its size.
  const info = page.getByRole('region', { name: 'Fjärrstyr presentationen' });
  await (await remoteSwitch(page)).scrollIntoViewIfNeeded();
  const qr = info.getByRole('img', { name: 'QR-kod för fjärrstyrning' });
  await expect(qr).toHaveCount(0);
  await (await remoteSwitch(page)).check();
  await expect(info.getByText('Skanna med kameran.')).toBeVisible();
  // The code is the link, which Kopiera länk puts on the clipboard.
  await expect(qr).toHaveAttribute('data-value', /\/presentations\/[\w-]+\?remote=true&session=[\w-]+$/);
  const sheet = infoSheet(page);
  await sheet.getByRole('button', { name: 'Kopiera länk' }).click();
  await expect(sheet.getByRole('button', { name: 'Länk kopierad' })).toBeVisible();
  await closeInfo(page);
  const card = secondApp.page.getByRole('list', { name: 'Visas just nu' }).getByRole('listitem');
  await expect(card).toContainText('Söndag', { timeout: 5_000 });
  await card.getByRole('link', { name: 'Ta kontroll' }).click();
  await expect(secondApp.page.getByText('Fjärrstyrningsläge – du styr en aktiv presentation')).toBeVisible();
  await expect(secondApp.page.getByText('Bara datorn som presenterar kan stoppa presentationen.')).toBeVisible();
  await expect(secondApp.page.getByRole('checkbox', { name: 'Annan skärm' })).toHaveCount(0);
  await expect(secondApp.page.getByRole('button', { name: 'Sång A 1' })).toHaveAttribute('aria-pressed', 'true');

  // Bo picks the chorus: Anna's output and her tile follow.
  await secondApp.page.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A två', { timeout: 5_000 });
  await expect(page.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(secondApp.page.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true');
  // And the black screen.
  await secondApp.page.getByRole('button', { name: 'Släck' }).click();
  await expect(output.getByTestId('slide-text')).toHaveCount(0, { timeout: 5_000 });
  await secondApp.page.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A två', { timeout: 5_000 });

  // Anna switches it off: Bo's page says so, and his clicks go nowhere.
  await (await remoteSwitch(page)).uncheck();
  await expect(secondApp.page.getByTestId('remote-state')).toHaveText('Fjärrstyrning är inte aktiverad av presentatören', { timeout: 5_000 });

  // Anna ends the presentation: nothing left to control.
  await (await remoteSwitch(page)).check();
  await expect(secondApp.page.getByRole('button', { name: 'Sång A 1' })).toBeVisible({ timeout: 5_000 });
  await endPresentation(page);
  await expect(secondApp.page.getByTestId('remote-state')).toHaveText('Ingen aktiv presentation just nu', { timeout: 5_000 });
});

test('a controller with nothing to control can go back to the presentations', async () => {
  host = await launch();
  await setUpHost(host);
  const page = host.page;
  await page.goto(new URL('/presentations/none?remote=true', page.url()).href);
  await expect(page.getByTestId('remote-state')).toHaveText('Ingen aktiv presentation just nu', { timeout: 5_000 });

  await page.getByRole('link', { name: 'Tillbaka till presentationerna' }).click();

  await expect(startPage(page)).toBeVisible();
});

test('when the presenting computer drops out, the session freezes and someone else may end it (LIVE-R50)', async () => {
  const { owner: hostApp, other: secondApp } = await hostWithSecond();
  await createSong(hostApp.page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(hostApp.page, 'Söndag');
  await addSongs(hostApp.page, ['Sång A']);

  // Bo's computer presents, with remote control on.
  await openPresentations(secondApp.page);
  await (await startRow(secondApp.page, 'Söndag')).click();
  await secondApp.page.getByRole('button', { name: 'Starta presentation' }).click();
  await allowRemote(secondApp.page);
  await pickItem(secondApp.page, 'Sång A');
  await secondApp.page.getByRole('button', { name: 'Sång A 1' }).click();

  await openPresentations(hostApp.page);
  const card = hostApp.page.getByRole('list', { name: 'Visas just nu' }).getByRole('listitem');
  await card.getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 5_000 });
  await expect(hostApp.page.getByRole('button', { name: 'Sång A 1' })).toHaveAttribute('aria-pressed', 'true');
  // Bo switches remote control off before his computer drops out.
  await (await remoteSwitch(secondApp.page)).uncheck();
  await expect(hostApp.page.getByTestId('remote-state')).toHaveText('Fjärrstyrning är inte aktiverad av presentatören', { timeout: 5_000 });

  // Gone wins over "inte aktiverad" (Presentation.razor), with the hint above the button.
  await secondApp.app.close();
  second = undefined; // closed already
  await expect(hostApp.page.getByTestId('remote-state')).toContainText('Datorn som presenterar har tappat kontakten', { timeout: 5_000 });
  await expect(hostApp.page.getByText('Kommer datorn inte tillbaka kan du avsluta här.', { exact: false })).toBeVisible();
  await hostApp.page.getByRole('button', { name: 'Avsluta presentationen' }).click();
  await expect(hostApp.page.getByTestId('remote-state')).toHaveText('Ingen aktiv presentation just nu', { timeout: 5_000 });
});

test('after Avsluta nothing is left to control, though two more tabs on the computer had the presentation open and were closed (LIVE-A81)', async () => {
  host = await launch();
  const phone = host.page;
  await setUpHost(host);
  await createSong(phone, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createPresentation(phone, 'Söndag');
  await addSongs(phone, ['Sång A']);
  chrome = await chromium.launch({ args: MUTED });
  const computer = await chrome.newContext({ locale: 'sv-SE' });
  const first = await computer.newPage();
  await first.goto(host.base);
  await pair(phone, first, 'Datorn');
  await openPresentations(first);
  await (await startRow(first, 'Söndag')).click();
  await first.getByRole('button', { name: 'Starta presentation' }).click();
  await first.getByRole('button', { name: 'Sång A 1' }).click();
  await allowRemote(first);
  const more = [await computer.newPage(), await computer.newPage()];
  for (const tab of more) await tab.goto(first.url());
  // Each tab reports the presentation as its own: the server has all three once the phone may choose between them.
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(new URL(`${new URL(first.url()).pathname}?remote=true`, phone.url()).href);
  await expect(phone.getByRole('button', { name: /^(Macintosh|Windows|Linux)$/ })).toHaveCount(3, { timeout: 5_000 });

  for (const tab of more) await tab.close();
  await openPresentations(phone);
  await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 5_000 });
  await phone.getByTestId('live-order').getByRole('button', { name: 'Sång A 2', exact: true }).click();
  await expect(first.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true', { timeout: 5_000 });
  await first.reload(); // what it knows of the closed tabs is the computer's, not the page's
  await expect(first.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true');
  await endPresentation(first);

  await expect(phone.getByTestId('remote-state')).toHaveText('Ingen aktiv presentation just nu', { timeout: 5_000 });
});

/** Bo's phone, reaching the host through a network of its own, controls what the host presents: Sång A, its first slide. */
async function phoneControls() {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await createUser(page, 'Bo', 'bo@kyrkan.se');
  phoneNet = await link(host.base);
  second = await launch({ server: phoneNet.base });
  const phone = second.page;
  await pair(page, phone, 'Telefonen', 'Bo');
  await expect(phone.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 5_000 });
  await createSong(page, 'Sång A', [
    ['Verse 1', 'A ett'],
    ['Chorus', 'A två'],
  ]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  const [output] = await Promise.all([host.app.waitForEvent('window'), page.getByRole('checkbox', { name: 'Annan skärm' }).check()]);
  await output.getByTestId('output').waitFor();
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await allowRemote(page);
  await phone.setViewportSize({ width: 390, height: 844 });
  await openPresentations(phone);
  await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 5_000 });
  const slide = (n: number) => phone.getByTestId('live-order').getByRole('button', { name: `Sång A ${n}`, exact: true });
  const usual = phone.getByTestId('phone-live').getByText('Fjärrstyrningsläge – du styr en aktiv presentation');
  const noContact = phone.getByText('Ingen kontakt – ändringar når inte skärmen');
  await expect(slide(1)).toContainText('VISAS', { timeout: 5_000 });
  await expect(usual).toBeVisible();
  return { page, phone, output, net: phoneNet, slide, usual, noContact };
}

test('a phone on a network gone silent says so within seconds though nobody presses, and shows the right slide once it is back (LIVE-A70)', async () => {
  const { page, output, net, slide, usual, noContact } = await phoneControls();

  // The computer goes on to the next slide, which the phone never hears of.
  net.silence();
  await page.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A två');
  await expect(noContact).toBeVisible({ timeout: 11_000 }); // 9 s at most: a ping every 5 s, and 4 s for its answer
  await expect(slide(1)).toContainText('VISAS');

  net.restore();
  await expect(usual).toBeVisible({ timeout: 10_000 });
  await expect(slide(2)).toContainText('VISAS');
});

test('a phone whose network was gone for 20 s is back within seconds though nobody presses (LIVE-A72)', async () => {
  const { phone, net, usual, noContact } = await phoneControls();

  net.cut();
  await expect(noContact).toBeVisible({ timeout: 5_000 });
  await phone.waitForTimeout(20_000); // past the tries after 0, 2, 7 and 17 s, the next of any other page being at 47 s
  net.restore();

  await expect(usual).toBeVisible({ timeout: 8_000 }); // 5 s at most, and the time to connect
  await expect(noContact).toHaveCount(0);
});

test('a phone that loses its network says so for as long as it lasts, and a press meanwhile is told and never sent (LIVE-A69)', async () => {
  const { phone, output, net, slide, usual, noContact } = await phoneControls();
  const notSent = phone.getByText('Ändringen nådde inte skärmen.');

  // The network goes: the line at the top says so, and each press is told and changes nothing.
  net.cut();
  await expect(noContact).toBeVisible({ timeout: 5_000 });
  await expect(usual).toHaveCount(0);
  for (const _ of [1, 2, 3]) {
    await slide(2).click();
    await expect(notSent).toBeVisible();
    await expect(slide(1)).toContainText('VISAS');
    await expect(slide(2)).not.toContainText('VISAS');
    await expect(notSent).toHaveCount(0, { timeout: 5_000 });
  }
  await expect(noContact).toBeVisible();
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');

  // It is back: none of the presses before is sent, and the next one is.
  net.restore();
  await expect(usual).toBeVisible({ timeout: 8_000 });
  await expect(noContact).toHaveCount(0);
  await expect(output.getByTestId('slide-text')).toHaveText('A ett');
  await slide(2).click();
  await expect(output.getByTestId('slide-text')).toHaveText('A två', { timeout: 5_000 });
});

test('a phone on the LAN, over plain http (no secure context), pairs and takes control', async () => {
  const { networkInterfaces } = await import('node:os');
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
  test.skip(!lan, 'this machine has no LAN address');
  host = await launch({ lan: true });
  await setUpHost(host);
  const browser = await chromium.launch({ args: MUTED });
  try {
    const phone = await browser.newPage();
    const errors: string[] = [];
    phone.on('pageerror', (e) => errors.push(e.message));
    await phone.goto(`http://${lan}:${host.port}/`);
    expect(await phone.evaluate(() => isSecureContext)).toBe(false); // as on a real phone over the LAN
    await pair(host.page, phone, 'Telefonen');
    await expect(phone.getByTestId('status')).toContainText('Synkad', { timeout: 10_000 });

    // A picture imported on the host reaches the phone: fetched and checked without Web Crypto.
    await openAdmin(host.page, 'Bilder');
    await host.page.getByTestId('image-file').setInputFiles({ name: 'Kors.png', mimeType: 'image/png', buffer: solidPng(800, 600, [20, 60, 200]) });
    await expect(host.page.locator('[data-library-item]')).toHaveCount(1);
    await openAdmin(phone, 'Bilder');
    const thumb = phone.getByTestId('image-card').getByRole('img', { name: 'Kors.png' });
    await expect(thumb).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

    await createSong(host.page, 'Sång A', [
      ['Verse 1', 'A ett'],
      ['Chorus', 'A två'],
    ]);
    await createPresentation(host.page, 'Söndag');
    await addSongs(host.page, ['Sång A']);
    await host.page.getByRole('button', { name: 'Starta presentation' }).click();
    await allowRemote(host.page);

    await openPresentations(phone);
    await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 10_000 });
    await pickItem(phone, 'Sång A');
    await phone.getByRole('button', { name: 'Sång A 2' }).click();
    await expect(host.page.getByRole('button', { name: 'Sång A 2' })).toHaveAttribute('aria-pressed', 'true', { timeout: 5_000 });
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
});

test('the organisation\'s remote control policy: "Alltid" needs no switch, "Aldrig" takes control away at once', async () => {
  const { owner: hostApp, other: secondApp } = await hostWithSecond();
  const page = hostApp.page;
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);

  // Anna, an admin, lets everyone take control.
  await openAdmin(page, 'Organisationen');
  await expect(page.getByRole('heading', { name: 'Organisationens inställningar' })).toBeVisible();
  const policy = page.getByRole('combobox', { name: 'Fjärrstyrning av presentationer' });
  await expect(policy).toHaveValue('presenter');
  await policy.selectOption({ label: 'Alltid' });
  await expect(page.getByText('Alla i organisationen kan ta kontroll över en pågående presentation.')).toBeVisible();

  // She presents without switching anything on; Bo may take control.
  await openPresentations(page);
  await (await startRow(page, 'Söndag')).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await remoteSwitch(page);
  await expect(page.getByText('Alla i organisationen kan fjärrstyra presentationen.')).toBeVisible();
  await expect(page.getByLabel('Tillåt fjärrstyrning')).toHaveCount(0);
  // Always on, so the QR code shows in the sheet at once.
  await expect(page.getByRole('img', { name: 'QR-kod för fjärrstyrning' })).toBeVisible();
  await closeInfo(page);
  await openPresentations(secondApp.page);
  const card = secondApp.page.getByRole('list', { name: 'Visas just nu' }).getByRole('listitem');
  await expect(card.getByRole('link', { name: 'Ta kontroll' })).toBeVisible({ timeout: 5_000 });

  // "Aldrig", set while she presents: the card goes on Bo's computer without a reload.
  await openAdmin(page, 'Organisationen');
  await page.getByRole('combobox', { name: 'Fjärrstyrning av presentationer' }).selectOption({ label: 'Aldrig' });
  await expect(secondApp.page.getByText('Visas just nu')).toHaveCount(0, { timeout: 5_000 });
});

test('a phone controlling remotely sees each item as a row, the shown one open and following, and keeps open the one it opened', async () => {
  const { owner: hostApp, other: secondApp } = await hostWithSecond();
  const page = hostApp.page;
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createSong(page, 'Sång B', [['Verse 1', 'B ett']]);
  await createSong(page, 'Sång C', [['Verse 1', 'C ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A', 'Sång B', 'Sång C']);
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await pickItem(page, 'Sång A');
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  await (await remoteSwitch(page)).check();
  await closeInfo(page);
  const phone = secondApp.page;
  await phone.setViewportSize({ width: 390, height: 844 });
  await openPresentations(phone);
  await phone.getByRole('list', { name: 'Visas just nu' }).getByRole('link', { name: 'Ta kontroll' }).click({ timeout: 5_000 });
  const order = phone.getByTestId('live-order');

  // The shown item open, the others a row each (Lars, 2026-11-26).
  await expect(order.getByRole('button', { name: 'Sång A 1', exact: true })).toBeVisible({ timeout: 5_000 });
  await expect(order.getByRole('button', { name: 'Sång B 1', exact: true })).toHaveCount(0);
  await expect(order.getByRole('button', { name: 'Sång C', exact: true })).toBeVisible();

  // The phone opens Sång C to be ready; the host shows Sång B: B opens, A closes, C stays open.
  await order.getByRole('button', { name: 'Sång C', exact: true }).click();
  await pickItem(page, 'Sång B');
  await page.getByRole('button', { name: 'Sång B 1' }).click();
  await expect(order.getByRole('button', { name: 'Sång B 1', exact: true })).toContainText('VISAS', { timeout: 5_000 });
  await expect(order.getByRole('button', { name: 'Sång C 1', exact: true })).toBeVisible();
  await expect(order.getByRole('button', { name: 'Sång A 1', exact: true })).toHaveCount(0);
});

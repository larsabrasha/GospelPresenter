// Paired screens (spec 04 §5, §7, §8): a TV on the LAN opens /display at the
// host, with no sign-in and no pairing as a device, and shows the session.
// Played by Playwright's Chromium beside the desktop app.
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { type Desktop, launch, MUTED } from './apps.ts';
import { addScreen, addSongs, createPresentation, createSong, endPresentation, fromInfo, openAdmin, openPresentations, pair, pickItem, setUpHost, startRow } from './flows.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;
let browser: Browser | undefined;
test.afterEach(async () => {
  await browser?.close();
  await host?.app.close();
  host = undefined;
  browser = undefined;
});

/** A host presenting "Sång A" on its live page. */
async function presenting(): Promise<Page> {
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
  await page.getByRole('button', { name: 'Sång A 1' }).click();
  return page;
}

async function tv(url: string): Promise<Page> {
  browser ??= await chromium.launch({ args: MUTED });
  const page = await browser.newPage({ locale: 'sv-SE' });
  await page.goto(url);
  return page;
}

async function typeCode(page: Page, code: string) {
  const dialog = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' });
  for (const [i, d] of [...code].entries()) await dialog.getByLabel(`Siffra ${i + 1}`).fill(d);
}

test('a saved screen added by its code is online while its page is open, shows the slide when switched on, and goes off when the page closes (LIVE-A20, A21, A65)', async () => {
  const page = await presenting();
  const origin = new URL(page.url()).origin;
  await openAdmin(page, 'Utgångar');
  // Empty, Enheter says so above its row that adds one; + in the bar adds one too.
  const devices = page.getByRole('region', { name: 'Enheter' });
  await expect(devices.getByText('Inga enheter än')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lägg till enhet', exact: true })).toHaveCount(2);
  const screen = await tv(`${origin}/display`);
  await addScreen(page, screen, 'Kyrksal');
  const row = page.getByRole('list', { name: 'Enheter' }).getByRole('listitem', { name: 'Kyrksal' });
  // Online and showing nothing: no word under its name, nor a kind (LIVE-R69).
  await expect(row.getByRole('button')).toHaveAccessibleName('Visa Kyrksal');
  await expect(row).not.toContainText('Offline');
  await expect(row).not.toContainText('Kiosk');
  await expect(screen.getByTestId('display-pin')).toHaveCount(0);

  // A reload opens it as Kyrksal, from the code it keeps, at /display with no id.
  await screen.reload();
  await expect(screen.getByTestId('display-idle')).toContainText('Kyrksal');
  await expect(screen).toHaveURL(`${origin}/display`);

  // Switched on under Utgångar, it shows what the host shows. Back past Utgångar and the admin menu's first page, Sånger.
  await page.goBack();
  await page.goBack();
  const outputs = page.getByRole('list', { name: 'Utgångar' });
  await outputs.getByLabel('Kyrksal').check();
  await expect(screen.getByTestId('output').getByTestId('slide-text')).toHaveText('A ett', { timeout: 5_000 });
  await page.getByRole('button', { name: 'Sång A 2' }).click();
  await expect(screen.getByTestId('slide-text')).toHaveText('A två', { timeout: 5_000 });
  // Black (B): the screen draws a black stage, as the output window, rather than its name.
  await page.keyboard.press('b');
  await expect(screen.getByTestId('slide-text')).toHaveCount(0, { timeout: 5_000 });
  await expect(screen.getByTestId('display-idle')).toHaveCount(0);

  // The TV's page closes: after the 15 s a Wi-Fi blink is given, the toggle goes off and cannot be switched on.
  await screen.close();
  await expect(outputs.getByLabel('Kyrksal')).not.toBeChecked({ timeout: 20_000 });
  await expect(outputs.getByLabel('Kyrksal')).toBeDisabled();
});

test('a screen back from a break is switched off at the first try, when the window was loaded anew meanwhile (LIVE-A82)', async () => {
  const page = await presenting();
  await endPresentation(page); // another computer presents it here
  await openAdmin(page, 'Utgångar');
  const hall = await tv(`${host!.base}/display`);
  await addScreen(page, hall, 'Kyrksal');
  const admin = page.getByRole('list', { name: 'Enheter' }).getByRole('listitem', { name: 'Kyrksal' });
  const computer = await tv(host!.base);
  await pair(page, computer, 'Datorn');
  await openPresentations(computer);
  await (await startRow(computer, 'Söndag')).click();
  await computer.getByRole('button', { name: 'Starta presentation' }).click();
  await computer.getByRole('button', { name: 'Sång A 1' }).click();
  const screen = computer.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal');
  await screen.check();
  await expect(hall.getByTestId('slide-text')).toHaveText('A ett', { timeout: 5_000 });
  // The window is away as the server switches the screen off, so it never hears of it and has it chosen still.
  const live = computer.url();
  await computer.goto('about:blank');
  await hall.goto('about:blank');
  await openAdmin(page, 'Utgångar');
  await expect(admin).toContainText('Offline', { timeout: 20_000 });
  await computer.goto(live);
  await expect(computer.getByTestId('status')).toHaveText(/^Synkad$/, { timeout: 10_000 });
  await hall.goto(`${host!.base}/display`);
  await expect(hall.getByTestId('slide-text')).toHaveText('A ett', { timeout: 5_000 });
  await expect(screen).toBeChecked();

  await screen.uncheck();

  await expect(hall.getByTestId('display-idle')).toContainText('Kyrksal', { timeout: 5_000 });
  await computer.waitForTimeout(1_000); // that it does not come on again has no event to wait for
  await expect(hall.getByTestId('display-idle')).toBeVisible();
  await expect(screen).not.toBeChecked();
});

test("a saved screen's page has Namn and Ta bort enhet, and no Kiosk row; removed, its TV shows a code again (LIVE-A67)", async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  const screen = await tv(`${new URL(page.url()).origin}/display`);
  await addScreen(page, screen, 'Foajén');
  await page.getByRole('button', { name: 'Visa Foajén' }).click();
  const device = page.getByRole('dialog', { name: 'Foajén' });

  await expect(device.getByTestId('device-status')).toHaveText('Online');
  await expect(device.getByLabel('Namn')).toHaveValue('Foajén');
  await expect(device.getByText('Den behöver vara en kiosk.', { exact: false })).toBeVisible();
  await expect(device.getByText('Kiosk', { exact: true })).toHaveCount(0);
  await device.getByRole('button', { name: 'Ta bort enhet' }).click();
  await page.getByRole('dialog', { name: 'Ta bort' }).getByRole('button', { name: 'Ta bort' }).click();

  await expect(page.getByRole('list', { name: 'Enheter' })).toHaveCount(0);
  // The TV asks three times, 5 s apart, before it forgets its code (stillGone in Display.tsx): 15 s and more.
  await expect(screen.getByTestId('display-pin')).toHaveText(/^\d{6}$/, { timeout: 30_000 });
});

test('a wrong code under Lägg till enhet says so and empties the boxes (LIVE-A68)', async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  const screen = await tv(`${new URL(page.url()).origin}/display`);
  const code = (await screen.getByTestId('display-pin').textContent())!;
  await page.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till enhet' });

  // The sixth digit sends it.
  for (const [i, d] of [...(code === '100000' ? '100001' : '100000')].entries()) await dialog.getByLabel(`Siffra ${i + 1}`).fill(d);

  await expect(dialog.getByRole('alert')).toHaveText('Ogiltig eller utgången kod');
  await expect(dialog.getByLabel('Siffra 1')).toHaveValue('');
  await expect(dialog.getByLabel('Siffra 6')).toHaveValue('');
});

test('Backspace in an empty box empties the one before it and keeps the focus (LIVE-R69)', async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  await page.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till enhet' });
  await dialog.getByLabel('Siffra 1').click();

  await page.keyboard.type('12345');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('9');

  await expect(dialog.getByLabel('Siffra 4')).toHaveValue('9');
  await expect(dialog.getByLabel('Siffra 5')).toHaveValue('');
});

test('a digit typed into a clicked full box replaces it, and Lägg till waits for every box (LIVE-R69)', async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  await page.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till enhet' });
  await dialog.getByLabel('Siffra 1').click();
  await page.keyboard.type('48127');

  await dialog.getByLabel('Siffra 4').click();
  await page.keyboard.type('9');

  await expect(dialog.getByLabel('Siffra 4')).toHaveValue('9');
  await expect(dialog.getByLabel('Siffra 5')).toHaveValue('7');
  await expect(dialog.getByRole('button', { name: 'Lägg till', exact: true })).toBeDisabled();
});

test("a device saved as a screen pairs for a session all the same when an operator's QR link is opened on it (LIVE-A18)", async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  const screen = await tv(`${new URL(page.url()).origin}/display`);
  await addScreen(page, screen, 'Kyrksal');
  await page.goBack();
  await page.goBack();
  await fromInfo(page, 'Anslut tillfällig utgång');
  const qr = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' }).getByRole('img', { name: 'QR-kod för att ansluta en skärm' });

  await screen.goto((await qr.getAttribute('data-value'))!);

  await expect(screen.getByTestId('output').getByTestId('slide-text')).toHaveText('A ett', { timeout: 10_000 });
  // Let go as the session ends, it is its saved screen again.
  await page.getByRole('dialog', { name: 'Anslut tillfällig utgång' }).getByRole('button', { name: 'Stäng' }).click();
  await endPresentation(page);
  await expect(screen.getByTestId('display-idle')).toContainText('Kyrksal', { timeout: 10_000 });
});

test('Esc before Klar adds no screen, and the TV shows a new code at once (LIVE-R70)', async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  const screen = await tv(`${new URL(page.url()).origin}/display`);
  const code = (await screen.getByTestId('display-pin').textContent())!;
  await page.getByRole('button', { name: 'Lägg till enhet', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lägg till enhet' });
  await dialog.getByLabel('Siffra 1').click();
  await page.keyboard.type(code);
  await expect(dialog.getByLabel('Namn')).toBeVisible();
  // Held for the dialog, the TV shows no code (the next ask, at most 3 s).
  await expect(screen.getByTestId('display-pin')).toHaveCount(0, { timeout: 10_000 });

  await page.keyboard.press('Escape');

  await expect(dialog).toHaveCount(0);
  await expect(screen.getByTestId('display-pin')).toHaveText(/^\d{6}$/, { timeout: 10_000 });
  await expect(page.getByRole('list', { name: 'Enheter' })).toHaveCount(0);
});

test('a saved screen whose session ended draws black, and its name again once its page is opened anew (Display.razor)', async () => {
  const page = await presenting();
  await openAdmin(page, 'Utgångar');
  const screen = await tv(`${new URL(page.url()).origin}/display`);
  await addScreen(page, screen, 'Kyrksal');
  await page.goBack();
  await page.goBack();
  await page.getByRole('list', { name: 'Utgångar' }).getByLabel('Kyrksal').check();
  await expect(screen.getByTestId('slide-text')).toHaveText('A ett', { timeout: 5_000 });

  await endPresentation(page);

  await expect(screen.getByTestId('display-black')).toBeVisible({ timeout: 5_000 });
  await expect(screen.getByTestId('display-idle')).toHaveCount(0);
  await screen.reload();
  await expect(screen.getByTestId('display-idle')).toContainText('Kyrksal');
});

test('a TV shows a code; typed in "Anslut tillfällig utgång" it shows the session; ✕ gives it a new code (LIVE-A17, A19)', async () => {
  const page = await presenting();
  const origin = new URL(page.url()).origin;
  const screen = await tv(`${origin}/display`);
  const pin = screen.getByTestId('display-pin');
  await expect(pin).toHaveText(/^\d{6}$/);
  const code = (await pin.textContent())!;
  await expect(screen.getByText('Ange denna kod i Gospel Presenter för att ansluta denna skärm')).toBeVisible();

  await fromInfo(page, 'Anslut tillfällig utgång');
  const dialog = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' });
  await expect(dialog.getByLabel('Adress för skärmen')).toHaveText(`${origin}/display`);
  // A wrong code: the message, and empty boxes.
  await typeCode(page, code === '100000' ? '100001' : '100000');
  await expect(dialog.getByText('Ogiltig eller utgången kod')).toBeVisible();
  await expect(dialog.getByLabel('Siffra 1')).toHaveValue('');
  await typeCode(page, code);
  await expect(dialog.getByText('Skärmen är ansluten')).toBeVisible();
  await dialog.getByRole('button', { name: 'Stäng', exact: true }).click();

  await expect(screen.getByTestId('output').getByTestId('slide-text')).toHaveText('A ett', { timeout: 5_000 });
  const outputs = page.getByRole('list', { name: 'Utgångar' });
  await expect(outputs.getByText('Tillfällig utgång (1)')).toBeVisible();

  // ✕: the screen is let go and shows a new code.
  await outputs.getByRole('button', { name: 'Koppla bort tillfällig utgång (1)' }).click();
  await expect(pin).toHaveText(/^\d{6}$/, { timeout: 10_000 });
  await expect(outputs.getByText('Tillfällig utgång (1)')).toHaveCount(0);
});

test('a temporary screen opened with ?name= shows its name above the code (Display.razor)', async () => {
  host = await launch();
  await setUpHost(host);
  const origin = new URL(host.page.url()).origin;

  const screen = await tv(`${origin}/display?name=Foajé`);

  const pairing = screen.getByTestId('display-pairing');
  await expect(screen.getByTestId('display-pin')).toHaveText(/^\d{6}$/);
  await expect(pairing.getByText('Foajé')).toBeVisible();
  const nameBox = (await pairing.getByText('Foajé').boundingBox())!;
  const pinBox = (await screen.getByTestId('display-pin').boundingBox())!;
  expect(nameBox.y).toBeLessThan(pinBox.y);
});

test('a TV that opens the QR link pairs at once, and its address becomes /display (LIVE-A18)', async () => {
  const page = await presenting();
  await fromInfo(page, 'Anslut tillfällig utgång');
  const dialog = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' });
  const qr = dialog.getByRole('img', { name: 'QR-kod för att ansluta en skärm' });
  await expect(qr).toHaveAttribute('data-value', /\/display\?token=[A-Za-z0-9_-]{43}$/);
  const link = (await qr.getAttribute('data-value'))!;

  const screen = await tv(link);
  await expect(screen.getByTestId('output').getByTestId('slide-text')).toHaveText('A ett', { timeout: 10_000 });
  expect(new URL(screen.url()).pathname + new URL(screen.url()).search).toBe('/display');
  await expect(dialog.getByText('Skärmen är ansluten')).toBeVisible({ timeout: 5_000 });

  // The same link again pairs nothing: a second TV gets a code.
  const second = await tv(link);
  await expect(second.getByTestId('display-pin')).toHaveText(/^\d{6}$/, { timeout: 10_000 });
});

test("a paired screen draws the projector's canvas, as the output window: the 1920×1080 stage with the theme, and a picture item's picture (spec 04 §5)", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Bilder');
  await page.getByTestId('image-file').setInputFiles([{ name: 'Logotyp.png', mimeType: 'image/png', buffer: solidPng(2400, 1350, [200, 30, 30]) }]);
  await expect(page.locator('[data-library-item]')).toHaveCount(1);
  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await createPresentation(page, 'Söndag');
  await addSongs(page, ['Sång A']);
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bild', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByRole('button', { name: 'Logotyp.png', exact: true }).click();
  await picker.getByRole('button', { name: 'Lägg till Logotyp.png' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();
  await page.getByRole('button', { name: 'Starta presentation' }).click();
  await pickItem(page, 'Sång A');
  await page.getByRole('button', { name: 'Sång A 1' }).click();

  await fromInfo(page, 'Anslut tillfällig utgång');
  const qr = page.getByRole('dialog', { name: 'Anslut tillfällig utgång' }).getByRole('img', { name: 'QR-kod för att ansluta en skärm' });
  const screen = await tv((await qr.getAttribute('data-value'))!);
  await expect(page.getByText('Skärmen är ansluten')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('dialog', { name: 'Anslut tillfällig utgång' }).getByRole('button', { name: 'Stäng' }).click();

  // The song on the stage, with the presentation's theme; not the public output's reflowing view.
  const stage = screen.getByTestId('output').getByTestId('slide-stage');
  await expect(stage.getByTestId('slide-text')).toHaveText('A ett', { timeout: 10_000 });
  await expect(stage).toHaveAttribute('data-theme', 'classic');
  await expect(stage).toHaveAttribute('data-kind', 'song');
  await expect(stage).toHaveCSS('width', '1920px');
  await expect(screen.getByTestId('watch-text')).toHaveCount(0);

  // The picture item: its picture, fetched through the screen's own path, at 1920 px.
  await pickItem(page, 'Logotyp.png');
  await page.getByRole('button', { name: 'Logotyp.png 1' }).click();
  const shown = screen.getByTestId('slide-image');
  await expect(stage).toHaveAttribute('data-kind', 'media', { timeout: 5_000 });
  await expect(shown).toHaveAttribute('src', /^\/api\/screen\/[A-Za-z0-9_-]{43}\/image\/[0-9a-f]{64}$/);
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1920, 1080]);
});

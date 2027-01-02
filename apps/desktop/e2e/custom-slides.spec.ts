// Slideshows (Bildspel, docs/custom-slides.md): one made in Inställningar → Bildspel, a text and a shape put on it
// from +, undone and done again, and the slideshow added to a presentation from Lägg till's Bildspel, drawn there.
import { expect, test, type Page } from '@playwright/test';
import { LEGACY_ENTRIES, LEGACY_FORMAT, LEGACY_TABLES, makeZip, PROTOCOL_VERSION, SCHEMA_VERSION, utf8Encode, type CustomPage } from '@gp/core';
import { launch, type Desktop } from './apps.ts';
import { addToSlide, closeAdmin, createPresentation, nameNew, openAdmin, setUpHost } from './flows.ts';
import { solidPng } from './png.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

test('a custom slide is made with a text and a rectangle, undone and redone, and added to a presentation', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);

  await openAdmin(page, 'Bildspel');
  await page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(page, 'Kollekt');
  const canvas = page.getByTestId('slide-canvas');
  await expect(canvas).toBeVisible();

  await addToSlide(page, 'Text');
  await addToSlide(page, 'Rektangel');
  await expect(canvas.locator('[data-element]')).toHaveCount(2);
  await expect(canvas).toContainText('Text');

  await page.getByRole('button', { name: 'Ångra' }).click();
  await expect(canvas.locator('[data-element]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Gör om' }).click();
  await expect(canvas.locator('[data-element]')).toHaveCount(2);
  await expect(page.getByTestId('saved')).toBeVisible();

  // A picture from this device is the slideshow's own: drawn on the page, and not put in Bilder.
  await addToSlide(page, 'Bild');
  await page.getByRole('dialog', { name: 'Välj bild' }).getByTestId('picture-file').setInputFiles({ name: 'Swish.png', mimeType: 'image/png', buffer: solidPng(640, 360, [14, 165, 233]) });
  await expect(canvas.locator('img[data-element]')).toHaveCount(1);
  await expect(page.getByTestId('saved')).toBeVisible();

  // Its pixels not see-through in one colour (a black logo made white), and back to its own colours.
  if (!(await page.getByTestId('inspector').filter({ visible: true }).count())) await page.getByRole('button', { name: 'Format', exact: true }).click();
  await page.getByRole('tab', { name: 'Bild', exact: true }).filter({ visible: true }).click();
  const inspector = page.getByTestId('inspector').filter({ visible: true });
  await inspector.getByRole('button', { name: 'Färg: Bildens egna' }).click();
  await inspector.getByRole('radio', { name: '#ffffff' }).click();
  await expect.poll(() => canvas.locator('[data-element]').last().evaluate((el) => [el.tagName, getComputedStyle(el).backgroundColor, getComputedStyle(el).maskImage.startsWith('url(')])).toEqual(['DIV', 'rgb(255, 255, 255)', true]);
  await inspector.getByRole('button', { name: 'Färg: #ffffff' }).click();
  await inspector.getByRole('radio', { name: 'Bildens egna' }).click();
  await expect(canvas.locator('img[data-element]')).toHaveCount(1);
  // Kept: white again, and white when the slideshow is left and opened again.
  await inspector.getByRole('button', { name: 'Färg: Bildens egna' }).click();
  await inspector.getByRole('radio', { name: '#ffffff' }).click();
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  await page.getByRole('link', { name: 'Kollekt' }).first().click();
  await expect.poll(() => canvas.locator('[data-element]').last().evaluate((el) => [el.tagName, getComputedStyle(el).backgroundColor])).toEqual(['DIV', 'rgb(255, 255, 255)']);

  // In the library under Välj, the slide is drawn as wide as outside it (it was 0 wide once).
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  await page.getByRole('button', { name: 'Välj', exact: true }).click();
  await expect.poll(async () => (await page.getByRole('checkbox', { name: 'Kollekt' }).getByTestId('custom-page').boundingBox())?.width ?? 0).toBeGreaterThan(50);
  await page.getByRole('button', { name: 'Klar', exact: true }).click();
  await openAdmin(page, 'Bilder');
  await expect(page.getByText('Inga bilder')).toBeVisible();
  await closeAdmin(page);

  await createPresentation(page, 'Söndag');
  await page.getByRole('button', { name: 'Lägg till', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Bildspel', exact: true }).click(); // + is a menu (spec 03 2f)
  const picker = page.getByRole('dialog', { name: 'Lägg till' });
  await picker.getByRole('checkbox', { name: 'Kollekt' }).click();
  await picker.getByRole('button', { name: 'Lägg till Kollekt' }).click();
  await picker.getByRole('button', { name: 'Stäng' }).click();

  const order = page.getByRole('list', { name: 'Programpunkter' });
  await expect(order.getByRole('button', { name: 'Kollekt', exact: true })).toBeVisible();
  await expect(page.getByTestId('custom-page').first()).toContainText('Text');
});

test('an element covered by another is picked by a tap again or from Lager, and moved in the drawing order', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Bildspel');
  await page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(page, 'Lager');
  const canvas = page.getByTestId('slide-canvas');
  for (const kind of ['Text', 'Rektangel'] as const) {
    await addToSlide(page, kind);
  }
  const ids = () => canvas.locator('[data-element]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-element')));
  const [textId, rectId] = await ids();
  // Format is a column or a popover by the editor's width; the inspector is drawn in one of them.
  const shown = (name: string) => page.getByRole('tab', { name, exact: true }).filter({ visible: true });
  const openFormat = async () => {
    // The brush shows and hides it: pressed only when no inspector is in view.
    if (!(await page.getByTestId('inspector').filter({ visible: true }).count())) await page.getByRole('button', { name: 'Format', exact: true }).click();
  };

  // The middle of the page has the rectangle over the text: a tap picks the rectangle, a tap again the text.
  await canvas.click();
  await canvas.click();
  await openFormat();
  await expect(shown('Text')).toBeVisible();

  await shown('Ordna').click();
  const layers = page.getByTestId('layer-list').filter({ visible: true });
  await expect(layers.getByTestId('layer-name')).toHaveText(['Rektangel', 'Text']);
  await expect(layers.getByRole('img', { name: 'Dra för att flytta Rektangel' })).toBeVisible(); // the grip, named in the tree
  await layers.getByRole('button', { name: 'Rektangel', exact: true }).press('Alt+ArrowDown');
  await expect(layers.getByTestId('layer-name')).toHaveText(['Text', 'Rektangel']);
  await expect.poll(ids).toEqual([rectId, textId]);

  await layers.getByRole('button', { name: 'Rektangel' }).click();
  await expect(shown('Stil')).toBeVisible();
});

test('a triangle and an arrow are drawn on a slide, and the arrow is turned by its direction', async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  await openAdmin(page, 'Bildspel');
  await page.getByRole('button', { name: /^(Nytt bildspel|Gör ett bildspel)$/ }).click();
  await nameNew(page, 'Former');
  const canvas = page.getByTestId('slide-canvas');
  await addToSlide(page, 'Triangel');
  await addToSlide(page, 'Pil');
  await expect(canvas.locator('[data-element] polygon')).toHaveCount(2);

  // The arrow, picked as it was put on, points right; Upp in Stil turns it, its tip then at the middle of its top.
  if (!(await page.getByTestId('inspector').filter({ visible: true }).count())) await page.getByRole('button', { name: 'Format', exact: true }).click();
  const inspector = page.getByTestId('inspector').filter({ visible: true });
  await inspector.getByRole('radio', { name: 'Upp' }).click();
  const tip = () => canvas.locator('[data-element] polygon').last().evaluate((p) => p.getAttribute('points')!.split(' ')[3]);
  await expect.poll(tip).toBe('280,0');
});

/** An export of this app's with one slideshow, `pages` as they are kept, and its texts' translations. */
function slideshowZip(name: string, pages: unknown[], translations: unknown[] = []): Buffer {
  const rows: Record<string, unknown[]> = Object.fromEntries(LEGACY_TABLES.map((t) => [t, []]));
  rows.text_translations = translations;
  rows.custom_slides = [{ id: 'cs-1', name, pages: JSON.stringify(pages), created_at: 1, updated_at: 1, deleted_at: null, name_at: 1, pages_at: 1, page_seconds: null, page_seconds_at: null }];
  const manifest = { format: LEGACY_FORMAT, orgName: 'Kyrkan', exportedAt: 1, counts: { songs: 0, presentations: 0, users: 0, blobs: 0 } };
  const json = (v: unknown) => utf8Encode(JSON.stringify(v));
  return Buffer.from(
    makeZip([
      { name: LEGACY_ENTRIES.manifest, data: json(manifest) },
      { name: LEGACY_ENTRIES.users, data: json([]) },
      ...LEGACY_TABLES.map((t) => ({ name: LEGACY_ENTRIES.rows(t), data: json(rows[t]) })),
    ]),
  );
}

test("an element of a kind this app does not know is a box saying so in the editor, and kept when the slideshow is changed", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  // A newer app's star beside a text, as an import brings them.
  const star = { id: 'star', kind: 'star', x: 100, y: 100, w: 300, h: 300, points: 5 };
  const text = { id: 'text', kind: 'text', x: 600, y: 400, w: 800, h: 160, text: 'Kollekt', size: 96, bold: false, italic: false, align: 'center', color: null };
  await openAdmin(page, 'Organisationen');
  await page.getByTestId('legacy-zip').setInputFiles({ name: 'framtid.zip', mimeType: 'application/zip', buffer: slideshowZip('Framtid', [{ background: null, backgroundPicture: null, backgroundPage: null, elements: [star, text] }]) });
  await page.getByRole('button', { name: 'Importera', exact: true }).click();
  await expect(page.getByText(/Klart\./)).toBeVisible();

  await openAdmin(page, 'Bildspel');
  await page.getByRole('link', { name: 'Framtid' }).first().click();
  const canvas = page.getByTestId('slide-canvas');
  await expect(canvas).toContainText('Okänt element');

  // A change saves the page: the star is kept, with the text and the new rectangle.
  await addToSlide(page, 'Rektangel');
  await page.getByRole('link', { name: 'Tillbaka' }).click();
  await page.getByRole('link', { name: 'Framtid' }).first().click();
  await expect(canvas.locator('[data-element]')).toHaveCount(3);
  await expect(canvas).toContainText('Okänt element');
});

/** The organisation's rows as the host's server has them, read as a new device of the signed-in person would. */
async function serverRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
  const body = { protocol: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION, clientId: 'e2e-reader', cookie: null, lastMutationId: 0 };
  const { patch } = await page.evaluate(async (sent) => {
    const { token } = JSON.parse(localStorage.getItem('gp.session')!) as { token: string };
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
    return (await fetch('/api/sync/pull', { method: 'POST', headers, body: JSON.stringify(sent) })).json() as Promise<{ patch: { op: string; tbl: string; row: Record<string, unknown> }[] }>;
  }, body);
  return patch.filter((p) => p.op === 'put' && p.tbl === table).map((p) => p.row);
}

test("a text's translation goes with it when it is duplicated, cut and pasted, and when its page is duplicated", async () => {
  host = await launch();
  const page = host.page;
  await setUpHost(host);
  const text = { id: 'text', kind: 'text', x: 600, y: 400, w: 800, h: 160, text: 'Kollekt', size: 96, bold: false, italic: false, align: 'center', color: null };
  const translation = { id: 'cs-1:text:uk', owner_kind: 'slide', owner_id: 'cs-1', element_id: 'text', lang: 'uk', content: 'Збір', source_text: 'Kollekt' };
  await openAdmin(page, 'Organisationen');
  await page.getByTestId('legacy-zip').setInputFiles({ name: 'kollekt.zip', mimeType: 'application/zip', buffer: slideshowZip('Kollekt', [{ background: null, backgroundPicture: null, backgroundPage: null, elements: [text] }], [translation]) });
  await page.getByRole('button', { name: 'Importera', exact: true }).click();
  await expect(page.getByText(/Klart\./)).toBeVisible();
  await openAdmin(page, 'Bildspel');
  await page.getByRole('link', { name: 'Kollekt' }).first().click();
  const canvas = page.getByTestId('slide-canvas');
  const elements = canvas.locator('[data-element]');
  await expect(elements).toHaveCount(1);
  const savedTexts = async () => {
    const [slide] = await serverRows(page, 'custom_slides');
    return (JSON.parse(String(slide!.pages)) as CustomPage[]).map((p) => p.elements.map((e) => e.id));
  };

  await canvas.click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(elements).toHaveCount(2);
  // The copy is cut, and that is saved, before it is pasted: the text it is of is then on no page.
  await expect.poll(async () => (await savedTexts())[0]!.length).toBe(2);
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(async () => (await savedTexts())[0]!.length).toBe(1);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(elements).toHaveCount(2);
  await page.getByRole('option', { name: 'Sida 1', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicera sidan' }).click();

  await expect.poll(async () => (await savedTexts()).map((p) => p.length)).toEqual([2, 2]);
  const translated = new Map((await serverRows(page, 'text_translations')).map((t) => [t.element_id, t.content]));
  expect((await savedTexts()).flat().map((id) => translated.get(id))).toEqual(['Збір', 'Збір', 'Збір', 'Збір']);
});

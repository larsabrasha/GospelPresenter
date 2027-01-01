// Every page has its own title, "Sånger – Gospel Presenter" (issue 82, PLAT-R28; WCAG 2.4.2): what a screen reader says
// first, and what tells the browser's tabs and its history apart. The names are made up.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';
import { closeAdmin, createPresentation, createSong, newEventFrom, openAdmin, openPresentations, setUpHost, signOut, startPage } from './flows.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

async function ready(): Promise<Page> {
  host = await launch();
  await setUpHost(host);
  return host.page;
}

const titled = (page: Page, name: string) => expect(page).toHaveTitle(`${name} – Gospel Presenter`);

test('the start page has the church’s name in its title, and a page in Inställningar its own until it is closed', async () => {
  const page = await ready();
  await titled(page, 'Lilla Kyrkan');

  await openAdmin(page, 'Sånger');
  await titled(page, 'Sånger');
  await openAdmin(page, 'Utgångar');
  await titled(page, 'Utgångar');

  await closeAdmin(page);
  await titled(page, 'Lilla Kyrkan');
});

test('a song, a presentation and an event have their own names in the title', async () => {
  const page = await ready();

  await createSong(page, 'Sång A', [['Verse 1', 'A ett']]);
  await titled(page, 'Sång A');

  await createPresentation(page, 'Söndag');
  await titled(page, 'Söndag');
  // Inställningar over it has its own, and gives it back.
  await openAdmin(page, 'Bilder');
  await titled(page, 'Bilder');
  await closeAdmin(page);
  await titled(page, 'Söndag');

  await openPresentations(page);
  await startPage(page).click();
  await newEventFrom(page, /^Tom händelse/, 'Fika');
  await titled(page, 'Fika');
});

test('the sign-in page has a title of its own, not the last page’s', async () => {
  const page = await ready();
  await openAdmin(page, 'Sånger');
  await titled(page, 'Sånger');

  await signOut(page);

  await titled(page, 'Logga in');
});

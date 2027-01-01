// The sign-in page's blue lights (issue 82; WCAG 2.2.2): they drift to rest within five seconds, and stand still from the
// start for whoever asks their system for less motion.
import { expect, test, type Page } from '@playwright/test';
import { launch, type Desktop } from './apps.ts';

let host: Desktop | undefined;
test.afterEach(async () => {
  await host?.app.close();
  host = undefined;
});

/** When each light's movement ends, in ms from its start; none for one that stands still. */
const ends = (page: Page) =>
  page.locator('.animated-bg').evaluate((el) =>
    el
      .getAnimations({ subtree: true })
      .filter((a) => a instanceof CSSAnimation && a.animationName.startsWith('blob'))
      .map((a) => Number(a.effect!.getComputedTiming().endTime)),
  );

test('the sign-in page’s lights come to rest within five seconds', async () => {
  // Arrange
  host = await launch();

  // Act
  await host.page.emulateMedia({ reducedMotion: 'no-preference' });

  // Assert
  await expect.poll(async () => (await ends(host!.page)).length).toBe(3);
  for (const end of await ends(host.page)) expect(end).toBeLessThanOrEqual(5000);
});

test('the sign-in page’s lights stand still where less motion is asked for', async () => {
  // Arrange
  host = await launch();

  // Act
  await host.page.emulateMedia({ reducedMotion: 'reduce' });

  // Assert
  await expect(host.page.locator('.animated-bg')).toBeVisible();
  expect(await ends(host.page)).toEqual([]);
});

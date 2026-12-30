import type { Page } from '@playwright/test'
import { LEGAL_MAIN, expect, savedDeck, test } from './fixtures.ts'

/** The phone's Back button: closes the window on top, then goes back a screen, and never closes the app early. */
test.use({ startDecks: [savedDeck('d1', 'Purple Crew', LEGAL_MAIN)] })

const depth = (page: Page) => page.evaluate(() => (history.state as { depth?: number } | null)?.depth ?? 0)
const back = (page: Page) => page.evaluate(() => history.back())
const tab = (page: Page, name: RegExp) => page.locator('.mobile-tabbar').getByRole('button', { name })

test('Back closes windows and menus, then returns to the screen before', async ({ app, isMobile }) => {
  test.skip(!isMobile, 'Phones only.')
  await tab(app, /My Decks/).click()
  await expect.poll(() => depth(app)).toBe(1)
  await app.getByRole('button', { name: 'Purple Crew', exact: true }).click()
  await expect.poll(() => depth(app)).toBe(2)

  // A menu, then a window with another on top of the deck.
  await app.locator('.fv-actions .more-menu-btn').click()
  await expect.poll(() => depth(app)).toBe(3)
  await back(app)
  await expect(app.locator('.more-menu-list')).toBeHidden()
  await app.locator('.fv-actions').getByRole('button', { name: /Share/ }).click()
  await expect.poll(() => depth(app)).toBe(3)
  await back(app)
  await expect(app.locator('.modal-overlay')).toHaveCount(0)
  await expect(app.locator('.deck-view')).toBeVisible()

  // Closed on screen instead: its entry goes too, so the next Back isn't wasted.
  await app.locator('.fv-actions').getByRole('button', { name: /Share/ }).click()
  await expect.poll(() => depth(app)).toBe(3)
  await app.getByRole('dialog', { name: /Share/ }).getByRole('button', { name: 'Close' }).click()
  await expect.poll(() => depth(app)).toBe(2)

  // Edit, then Back to the view, My Decks and Cards.
  await app.getByRole('button', { name: /Edit deck/ }).click()
  await expect(app.locator('.deck-panel')).toBeVisible()
  await expect.poll(() => depth(app)).toBe(3)
  await back(app)
  await expect(app.locator('.deck-view')).toBeVisible()
  await expect.poll(() => depth(app)).toBe(2)
  await back(app)
  await expect(app.locator('.md-panel')).toBeVisible()
  await expect.poll(() => depth(app)).toBe(1)
  await back(app)
  await expect(app.locator('.card-browser')).toBeVisible()
  await expect(app.locator('.md-panel')).toHaveCount(0)
  // The first screen: nothing left of ours, so the next Back leaves the app.
  await expect.poll(() => depth(app)).toBe(0)
})

test('Back closes the More page, and going round the tabs does not pile up', async ({ app, isMobile }) => {
  test.skip(!isMobile, 'Phones only.')
  await tab(app, /More/).click()
  await expect.poll(() => depth(app)).toBe(1)
  await back(app)
  await expect(app.locator('.sidebar-wrap.mobile-open')).toHaveCount(0)
  await expect.poll(() => depth(app)).toBe(0)
  for (let i = 0; i < 3; i++) {
    await tab(app, /My Decks/).click()
    await expect.poll(() => depth(app)).toBe(1)
    await tab(app, /Wishlist/).click()
    await expect.poll(() => depth(app)).toBe(2)
    await tab(app, /Cards/).click()
    await expect.poll(() => depth(app)).toBe(0)
  }
})

import type { Page } from '@playwright/test'
import { CHARACTERS, expect, test } from './fixtures.ts'

/** Collection → Sets: what an expansion still needs, and its cards, at desktop and phone sizes. */
async function openCollection(app: Page) {
  const more = app.locator('.mobile-tabbar button[aria-expanded="false"]')
  if (await more.isVisible()) await more.click()
  await app.getByRole('button', { name: /Collection/ }).filter({ visible: true }).first().click()
}

const shot = async (app: Page, name: string) => {
  if (process.env.SHOTS) await app.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` })
}

test('a set shows what is collected and what its playsets need', async ({ app }) => {
  await openCollection(app)
  await app.getByRole('button', { name: 'Sets & expansions' }).click()

  // 14 cards: a Leader (one to a deck) and 13 Characters (four each).
  const panel = app.locator('.collection-panel')
  await expect(panel.getByText('Collected 0/14 (0%)')).toBeVisible()
  await expect(panel.getByText('53 copies to go')).toBeVisible()

  await panel.getByRole('button', { name: /Emperors in the New World/ }).click()
  const add = panel.getByRole('button', { name: `Add a copy of ${CHARACTERS[0].name}` })
  const row = panel.locator('.col-set-cards .col-row').filter({ hasText: CHARACTERS[0].name })
  await add.click()
  await expect(row.getByText('Playset 1/4 · need 3')).toBeVisible()
  await expect(panel.getByText('Collected 1/14 (7%)')).toBeVisible()
  for (let n = 2; n <= 4; n++) {
    await add.click()
    await expect(row.getByText(`Playset ${n}/4`)).toBeVisible()
  }
  await expect(panel.getByText('49 copies to go')).toBeVisible()
  // The tabs are above the list, not below it.
  const tabs = await panel.locator('.col-tabs').boundingBox()
  const list = await panel.locator('.col-list').first().boundingBox()
  expect(tabs!.y).toBeLessThan(list!.y)
  // Nothing sticks out sideways on a phone.
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)

  // A fifth copy is one too many: it's priced, and one tap puts it up for trade.
  await add.click()
  await expect(panel.getByText(/You have 1 extra copy of 1 card/)).toBeVisible()
  await expect(row.getByText('+1 extra')).toBeVisible()
  await expect(row.getByText('1× ≈ $0.50')).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await shot(app, 'sets')
  await row.getByRole('button', { name: 'Add to trades' }).click()
  await expect(row.getByRole('button', { name: '✓ For trade' })).toBeVisible()

  await panel.getByRole('button', { name: 'Missing (13)', exact: true }).click()
  await expect(row).toBeHidden()
})

test('a goal and an expansion are celebrated when they are reached, once', async ({ app }) => {
  await openCollection(app)
  const panel = app.locator('.collection-panel')
  await panel.getByRole('button', { name: /Goals/ }).click()
  await panel.getByRole('button', { name: '+ New goal' }).click()
  await panel.getByLabel('Name (optional)').fill('First two')
  await panel.getByLabel('How many').fill('2')
  await panel.getByRole('button', { name: 'Save goal' }).click()
  await expect(panel.getByText('0 / 2 (0%)')).toBeVisible()

  await panel.getByRole('button', { name: 'Sets & expansions' }).click()
  await panel.getByRole('button', { name: /Emperors in the New World/ }).click()
  for (const c of CHARACTERS.slice(0, 2)) await panel.getByRole('button', { name: `Add a copy of ${c.name}` }).click()
  const goal = app.getByRole('dialog', { name: 'Goal reached!' })
  await expect(goal).toContainText('First two')
  await goal.getByRole('button', { name: 'Woohoo!' }).click()

  app.on('dialog', (d) => void d.accept())
  await panel.getByRole('button', { name: 'Add missing (12)', exact: true }).click()
  const set = app.getByRole('dialog', { name: 'Expansion complete!' })
  await expect(set).toContainText('all 14 cards of Emperors in the New World')
  await shot(app, 'party')
  await set.getByRole('button', { name: 'Woohoo!' }).click()

  await panel.getByRole('button', { name: /Goals/ }).click()
  await expect(panel.getByText(/✓ Reached/)).toBeVisible()
  await panel.getByRole('button', { name: '+ New goal' }).click()
  await shot(app, 'goals')
  // Saved with the goal: starting the app again doesn't throw the party again.
  await app.reload()
  await openCollection(app)
  await panel.getByRole('button', { name: /Goals/ }).click()
  await expect(panel.getByText(/✓ Reached/)).toBeVisible()
  await expect(app.locator('.celebration-modal')).toHaveCount(0)
})

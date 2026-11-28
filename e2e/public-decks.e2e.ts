import { LEADER, LEGAL_MAIN, banListsFile, expect, savedDeck, test } from './fixtures.ts'

/**
 * 🌍 Public decks (PublicDecksModal): the page lists what the server sends, and opening a deck shows
 * it through its share link with its primer and likes. The server's answers are fixtures.
 */
const TOKEN = '0123456789abcdef'
const deck = { ...savedDeck('pub', 'Purple Crew', LEGAL_MAIN), primer: '## Game plan\nSwarm the board.\n\n## Mulligans\n- Keep two 2-drops' }

test.use({
  outside: {
    'banlists.json': banListsFile(),
    'rpc/deckbuilder_server_version': 4,
    'rpc/deckbuilder_public_decks': [
      { token: TOKEN, name: 'Purple Crew', format_id: 'standard', key_card_id: LEADER.id, cards: 51, has_primer: true, owner_name: 'Ana', likes: 2, liked: false, published_at: '2026-11-28T10:00:00Z', updated_at: '2026-11-28T10:00:00Z' },
    ],
    'rpc/deckbuilder_shared_deck': { game_id: 'onepiece', data: deck, updated_at: '2026-11-28T10:00:00Z', owner_name: 'Ana', public: true, likes: 2, liked: false },
  },
})

test('browses public decks and opens one with its primer and likes', async ({ app, isMobile }) => {
  if (isMobile) {
    const more = app.locator('.mobile-tabbar button[aria-expanded="false"]')
    if (await more.isVisible()) await more.click()
  }
  await app.getByRole('button', { name: /Public decks/ }).first().click()
  const dialog = app.getByRole('dialog', { name: /Public decks/ })
  const row = dialog.locator('.public-deck-row').filter({ hasText: 'Purple Crew' })
  await expect(row).toContainText(LEADER.name)
  await expect(row).toContainText('Shared by Ana')
  // Signed out: the count shows, but liking needs an account.
  await expect(row.getByRole('button', { name: /2 likes/ })).toBeDisabled()
  await row.locator('.public-deck-open').click()
  await expect(dialog).toBeHidden()
  await expect(app.getByText('Shared by Ana').first()).toBeVisible()
  await expect(app.getByRole('heading', { name: 'Game plan' })).toBeVisible()
  await expect(app.getByRole('navigation', { name: 'Contents' })).toBeVisible()
  await expect(app.getByRole('button', { name: /2 likes/ })).toBeVisible()
})

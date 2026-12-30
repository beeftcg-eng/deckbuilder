import { LEGAL_MAIN, expect, savedDeck, test } from './fixtures.ts'

/**
 * Sharing right after logging in: the deck hasn't reached the server yet (it's queued behind the rest of the
 * account), so the app sends that one deck itself, and the second call uses the same login.
 */
test.use({ startDecks: [savedDeck('d1', 'Purple Crew', LEGAL_MAIN)], openFirst: true })

test('a deck that is not uploaded yet gets its share link at once', async ({ app }) => {
  const calls: string[] = []
  let uploaded = false
  const token = `x.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64')}.x`
  await app.route(/supabase\.co/, async (route) => {
    const url = route.request().url()
    const call = url.split('/').pop()!
    // The background upload is stuck; only a share should get the deck there.
    if (call.startsWith('token')) return route.fulfill({ json: { access_token: token, refresh_token: 'r' } })
    calls.push(call)
    if (call === 'deckbuilder_share_deck') {
      return uploaded ? route.fulfill({ json: 'abc123' }) : route.fulfill({ status: 400, json: { message: 'deck not synced' } })
    }
    if (call.includes('save_deck')) uploaded = true
    return route.fulfill({ json: null })
  })
  const link = await app.evaluate(async () => {
    const { pawmodoro } = (window as unknown as { api: { pawmodoro: { connect: (...a: string[]) => Promise<unknown>; shareDeck: (id: string) => Promise<string> } } }).api
    await pawmodoro.connect('', '', 'a@example.com', 'pw')
    return pawmodoro.shareDeck('d1')
  })
  expect(link).toBe('abc123')
  expect(calls.filter((c) => c === 'deckbuilder_share_deck')).toHaveLength(2)
  expect(uploaded).toBe(true)
})

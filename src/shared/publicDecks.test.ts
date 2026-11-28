import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchPublicDecks, normalizePublicDecks } from './publicDecks'
import { normalizeSharedDeck } from './deckShare'

afterEach(() => vi.unstubAllGlobals())

const row = {
  token: '0123456789abcdef',
  name: 'Jinx Aggro',
  format_id: 'constructed',
  icon_card_id: null,
  key_card_id: 'riftbound:jinx',
  cards: 41,
  has_primer: true,
  owner_name: 'Ana',
  likes: 3,
  liked: true,
  published_at: '2026-11-28T10:00:00Z',
  updated_at: '2026-11-28T11:00:00Z',
}

describe('public decks', () => {
  it('reads the server rows and drops malformed ones', () => {
    const decks = normalizePublicDecks([row, { ...row, token: 'nope' }, null, 'x'])
    expect(decks).toEqual([
      {
        token: '0123456789abcdef',
        name: 'Jinx Aggro',
        formatId: 'constructed',
        iconCardId: null,
        keyCardId: 'riftbound:jinx',
        cards: 41,
        hasPrimer: true,
        ownerName: 'Ana',
        likes: 3,
        liked: true,
        publishedAt: '2026-11-28T10:00:00Z',
        updatedAt: '2026-11-28T11:00:00Z',
      },
    ])
    expect(normalizePublicDecks({ not: 'a list' })).toEqual([])
  })

  it('asks for one page, capped, with the signed-in token', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify([row]), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const decks = await fetchPublicDecks('https://db', 'anon', 'user-token', { gameId: 'riftbound', keyCardIds: [], search: '  jinx ', sort: 'liked', offset: 9999 })
    expect(decks).toHaveLength(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://db/rest/v1/rpc/deckbuilder_public_decks')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer user-token')
    expect(JSON.parse(init.body as string)).toEqual({ p_game_id: 'riftbound', p_keys: null, p_search: 'jinx', p_sort: 'liked', p_offset: 480 })
  })

  it('says the server needs its update when the function is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
    await expect(fetchPublicDecks('https://db', 'a', 'a', { gameId: 'mtg', keyCardIds: null, search: '', sort: 'new', offset: 0 })).rejects.toThrow('the server needs updating')
  })

  it('reads likes on a shared deck from an updated server, and nothing from an older one', () => {
    const base = { game_id: 'riftbound', data: { name: 'X', zones: {} }, updated_at: '2026-11-28T10:00:00Z', owner_name: null }
    expect(normalizeSharedDeck({ ...base, public: true, likes: 2, liked: false })).toMatchObject({ public: true, likes: 2, liked: false })
    expect(normalizeSharedDeck(base)!.public).toBeUndefined()
  })
})

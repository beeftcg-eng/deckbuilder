/**
 * Public decks: share links their owners chose to list (deckbuilder_set_deck_public), browsed a page
 * at a time by anyone (deckbuilder_public_decks) and liked by signed-in players (deckbuilder_like_deck).
 * All in scripts/pawmodoro-migration-2026-11-28-public-decks.sql (server update 4). A page is names
 * and counts only; a deck's cards load when it's opened, through its share link.
 */
import type { GameId } from './types'

export const PUBLIC_PAGE_SIZE = 24
/** The server stops at 20 pages (offset 480): the page shows the newest and most liked, not an archive. */
export const PUBLIC_MAX_OFFSET = 480

export type PublicSort = 'new' | 'liked'

export interface PublicDeckQuery {
  gameId: GameId
  /** Legend / Leader / Commander card ids to show (any printing of the picked one), or null for all. */
  keyCardIds: string[] | null
  search: string
  sort: PublicSort
  offset: number
}

export interface PublicDeckSummary {
  token: string
  name: string
  formatId: string | null
  iconCardId: string | null
  /** The deck's Legend, Leader or Commander, when it has one. */
  keyCardId: string | null
  cards: number
  hasPrimer: boolean
  ownerName: string | null
  likes: number
  liked: boolean
  publishedAt: string
  updatedAt: string
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : 0)

/** The server's rows, keeping only well-formed ones. */
export function normalizePublicDecks(raw: unknown): PublicDeckSummary[] {
  if (!Array.isArray(raw)) return []
  const out: PublicDeckSummary[] = []
  for (const r of raw) {
    if (r == null || typeof r !== 'object') continue
    const row = r as Record<string, unknown>
    const token = str(row.token)
    if (!token || !/^[a-f0-9]{16}$/.test(token)) continue
    const now = new Date().toISOString()
    out.push({
      token,
      name: (str(row.name) ?? '').slice(0, 200) || '—',
      formatId: str(row.format_id),
      iconCardId: str(row.icon_card_id),
      keyCardId: str(row.key_card_id),
      cards: num(row.cards),
      hasPrimer: row.has_primer === true,
      ownerName: str(row.owner_name)?.slice(0, 80) ?? null,
      likes: num(row.likes),
      liked: row.liked === true,
      publishedAt: str(row.published_at) ?? now,
      updatedAt: str(row.updated_at) ?? now,
    })
  }
  return out
}

/** One page of public decks. `bearer` is the signed-in player's access token (for "liked"), else the anon key. */
export async function fetchPublicDecks(url: string, anonKey: string, bearer: string, query: PublicDeckQuery): Promise<PublicDeckSummary[]> {
  const res = await fetch(`${url}/rest/v1/rpc/deckbuilder_public_decks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${bearer}` },
    body: JSON.stringify({
      p_game_id: query.gameId,
      p_keys: query.keyCardIds && query.keyCardIds.length ? query.keyCardIds.slice(0, 200) : null,
      p_search: query.search.trim().slice(0, 80) || null,
      p_sort: query.sort,
      p_offset: Math.max(0, Math.min(PUBLIC_MAX_OFFSET, Math.floor(query.offset))),
    }),
  })
  const raw = await res.text()
  if (!res.ok) throw new Error(res.status === 404 ? 'the server needs updating' : `${res.status}: ${raw}`)
  return normalizePublicDecks(raw ? JSON.parse(raw) : [])
}

/**
 * Card packages: a named group of cards (a removal suite, a staple core) saved once and added to any
 * deck of that game in one go. Kept in settings (settingsItems.ts) and synced one row per package
 * (sync/items.ts, kind 'card_package').
 */
import type { Deck, GameId } from './types'

export interface PackageCard {
  cardId: string
  zoneId: string
  quantity: number
}

export interface CardPackage {
  id: string
  gameId: GameId
  name: string
  cards: PackageCard[]
  createdAt: string
  updatedAt: string
}

const MAX_PACKAGES = 500
const MAX_CARDS = 200

const isObject = (v: unknown): v is Record<string, unknown> => v != null && typeof v === 'object' && !Array.isArray(v)

export function sanitizePackage(raw: unknown, gameIds: readonly string[]): CardPackage | null {
  if (!isObject(raw) || typeof raw.id !== 'string' || !raw.id || typeof raw.gameId !== 'string' || !gameIds.includes(raw.gameId)) return null
  const cards: PackageCard[] = []
  for (const c of Array.isArray(raw.cards) ? raw.cards.slice(0, MAX_CARDS) : []) {
    if (!isObject(c) || typeof c.cardId !== 'string' || typeof c.zoneId !== 'string') continue
    const quantity = typeof c.quantity === 'number' && Number.isFinite(c.quantity) ? Math.min(99, Math.max(1, Math.round(c.quantity))) : 1
    cards.push({ cardId: c.cardId, zoneId: c.zoneId, quantity })
  }
  if (cards.length === 0) return null
  const now = new Date().toISOString()
  return {
    id: raw.id,
    gameId: raw.gameId as GameId,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'Package',
    cards,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now,
  }
}

export function sanitizePackages(raw: unknown, gameIds: readonly string[]): CardPackage[] {
  if (!Array.isArray(raw)) return []
  return raw
    .slice(0, MAX_PACKAGES)
    .map((p) => sanitizePackage(p, gameIds))
    .filter((p): p is CardPackage => p != null)
}

/** A new package from some of a deck's cards (`picked`: "zoneId|cardId" keys), at the counts the deck has. */
export function packageFromDeck(deck: Deck, picked: ReadonlySet<string>, name: string, id: string): CardPackage {
  const now = new Date().toISOString()
  const cards: PackageCard[] = []
  for (const [zoneId, entries] of Object.entries(deck.zones)) {
    for (const e of entries) if (e.quantity > 0 && picked.has(`${zoneId}|${e.cardId}`)) cards.push({ cardId: e.cardId, zoneId, quantity: e.quantity })
  }
  return { id, gameId: deck.gameId, name: name.trim().slice(0, 80) || 'Package', cards, createdAt: now, updatedAt: now }
}

/**
 * The deck with a package added: each card brought up to the package's count in its zone (a card the
 * deck already has enough of is left alone, so adding twice changes nothing). Zones the deck's format
 * doesn't have fall back to the main deck. Legality is checked as usual afterwards.
 */
export function addPackageToDeck(deck: Deck, pkg: CardPackage, zoneIds: readonly string[]): Deck {
  const zones = Object.fromEntries(Object.entries(deck.zones).map(([z, entries]) => [z, entries.map((e) => ({ ...e }))]))
  for (const card of pkg.cards) {
    const zoneId = zoneIds.includes(card.zoneId) ? card.zoneId : 'main'
    const entries = (zones[zoneId] ??= [])
    const existing = entries.find((e) => e.cardId === card.cardId)
    if (existing) existing.quantity = Math.max(existing.quantity, card.quantity)
    else entries.push({ cardId: card.cardId, quantity: card.quantity })
  }
  return { ...deck, zones }
}

/** How many copies adding the package would put in (0: the deck already has all of it). */
export function copiesToAdd(deck: Deck, pkg: CardPackage, zoneIds: readonly string[]): number {
  let n = 0
  for (const card of pkg.cards) {
    const zoneId = zoneIds.includes(card.zoneId) ? card.zoneId : 'main'
    const have = (deck.zones[zoneId] ?? []).find((e) => e.cardId === card.cardId)?.quantity ?? 0
    n += Math.max(0, card.quantity - have)
  }
  return n
}

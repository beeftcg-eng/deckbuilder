import type { Card, Collection, DeckRules } from './types'
import { getAdapter } from './games/registry'
import { normalizeName, poolKey } from './collection'
import { copyBreakdown, copyPrice, type CollectionDetails, type CopyDetail } from './copyDetails'

/**
 * Spare copies: the ones you own beyond what a deck can hold, which are free to trade or sell. Every
 * printing of a card counts towards its limit together (Riftbound's alternate art and Overnumbered
 * printings are the same card as the regular one), as the deck's copy limit counts them.
 */

export interface SparePrinting {
  card: Card
  copies: number
  /** Finish and condition of the copies that aren't plain Near Mint. */
  details?: readonly CopyDetail[]
}

/** Spare copies of one printing, and what each should fetch: its market price, or null without one. */
export interface SpareLot {
  card: Card
  copies: number
  price: number | null
}

export interface SpareGroup {
  key: string
  /** The card's name without a printing's suffix ("Ahri, Alluring", not "... (Alternate Art)"). */
  name: string
  printings: SparePrinting[]
  owned: number
  /** Copies a deck can hold. */
  limit: number
  spare: number
  /** What the spare copies are worth, counting the cheapest ones as the spares (you keep the best). */
  spareValue: number
  /** Which copies those are, best first: the ones to put up for trade. */
  lots: SpareLot[]
}

/** How many copies of a card a deck can hold (a playset), or null when there's no limit: basic lands and Energy, runes, DON!!. */
export function playsetSize(card: Card): number | null {
  const limit = zoneLimit(card, getAdapter(card.gameId).deckRules)
  return limit == null || !Number.isFinite(limit) ? null : limit
}

// Where a card goes in a deck: the first zone that takes it, skipping ones only filled deliberately.
function zoneLimit(card: Card, rules: DeckRules): number | null {
  const zone = rules.zones.find((z) => !z.freeText && !z.manualOnly && z.match(card))
  if (!zone) return null // a rune, DON!!: no zone holds the card itself
  const adapter = getAdapter(card.gameId)
  return adapter.copyLimitFor?.(card) ?? zone.maxCopiesPerCard ?? rules.defaultMaxCopiesPerCard
}

// A card's printings under one name, as the deck's copy limit counts them (GameAdapter.copyName).
function copyName(card: Card): string {
  return getAdapter(card.gameId).copyName?.(card) ?? card.name
}

/** The same for every printing that counts towards one copy limit. */
export function sameCardKey(card: Card): string {
  return getAdapter(card.gameId).copyName ? `${card.gameId}:${normalizeName(copyName(card))}` : poolKey(card)
}

export function spareCopies(owned: readonly SparePrinting[]): SpareGroup[] {
  const groups = new Map<string, { printings: SparePrinting[]; limit: number }>()
  for (const entry of owned) {
    if (entry.copies <= 0) continue
    const limit = playsetSize(entry.card)
    if (limit == null) continue
    const key = sameCardKey(entry.card)
    const group = groups.get(key)
    if (group) {
      group.printings.push(entry)
      group.limit = Math.max(group.limit, limit)
    } else {
      groups.set(key, { printings: [entry], limit })
    }
  }

  const spares: SpareGroup[] = []
  for (const [key, { printings, limit }] of groups) {
    const ownedCopies = printings.reduce((n, p) => n + p.copies, 0)
    const spare = ownedCopies - limit
    if (spare <= 0) continue
    const priced = printings
      .flatMap((p) => copyBreakdown(p.copies, p.details).map((d) => ({ card: p.card, copies: d.quantity, price: copyPrice(p.card, d.finish) ?? null })))
      .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))
    const lots: SpareLot[] = []
    let left = spare
    for (const lot of priced) {
      if (left <= 0) break
      const copies = Math.min(left, lot.copies)
      const same = lots.find((l) => l.card.id === lot.card.id && l.price === lot.price)
      if (same) same.copies += copies
      else lots.push({ ...lot, copies })
      left -= copies
    }
    const first = printings[0].card
    spares.push({
      key,
      name: copyName(first),
      printings: [...printings].sort((a, b) => (b.card.price ?? 0) - (a.card.price ?? 0)),
      owned: ownedCopies,
      limit,
      spare,
      spareValue: lots.reduce((sum, l) => sum + (l.price ?? 0) * l.copies, 0),
      lots: lots.reverse(),
    })
  }
  return spares.sort((a, b) => b.spareValue - a.spareValue || b.spare - a.spare || a.name.localeCompare(b.name))
}

/** The spare copies of one card, every owned printing of it counted, or null when a deck still has room for them all. */
export function sparesOf(card: Card, collection: Collection, byId: ReadonlyMap<string, Card>, details?: CollectionDetails): SpareGroup | null {
  const key = sameCardKey(card)
  const printings: SparePrinting[] = []
  for (const [cardId, copies] of Object.entries(collection)) {
    const owned = byId.get(cardId)
    if (owned && sameCardKey(owned) === key) printings.push({ card: owned, copies, details: details?.[cardId] })
  }
  return spareCopies(printings)[0] ?? null
}

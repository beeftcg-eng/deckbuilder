import type { Card, Collection } from './types'
import { playsetSize, sameCardKey } from './spares'

/**
 * Playsets: owning as many copies of a card as a deck can hold. Every printing of a card counts together,
 * reprints in other sets included, the same way the deck's copy limit and the Spares list count them.
 */

export interface CardPlayset {
  /** Copies owned, over every printing. */
  owned: number
  /** Copies a deck can hold. */
  size: number
  /** Copies still needed. */
  needed: number
}

export interface SetPlaysets {
  /** Different cards in the set that have a playset (alternate arts of one card count once). */
  total: number
  complete: number
  /** Copies still needed to complete every one of them. */
  copiesNeeded: number
}

/** What playset counting needs from the card data alone, so a change to the collection doesn't redo it. */
export interface PlaysetIndex {
  keyOf: Map<string, string>
  sizes: Map<string, number>
  keysBySet: Map<string, Set<string>>
}

const indexes = new WeakMap<readonly Card[], PlaysetIndex>()

/** The index of a game's catalog, worked out once per catalog: Magic has a hundred thousand printings. */
export function playsetIndexOf(cards: readonly Card[]): PlaysetIndex {
  let index = indexes.get(cards)
  if (!index) indexes.set(cards, (index = buildPlaysetIndex(cards)))
  return index
}

export function buildPlaysetIndex(cards: readonly Card[]): PlaysetIndex {
  const index: PlaysetIndex = { keyOf: new Map(), sizes: new Map(), keysBySet: new Map() }
  for (const card of cards) {
    const size = playsetSize(card)
    if (size == null) continue
    const key = sameCardKey(card)
    index.keyOf.set(card.id, key)
    index.sizes.set(key, Math.max(index.sizes.get(key) ?? 0, size))
    const keys = index.keysBySet.get(card.setId)
    if (keys) keys.add(key)
    else index.keysBySet.set(card.setId, new Set([key]))
  }
  return index
}

/** Copies owned of each card (by its key in the index), every printing together. */
export function ownedByKey(index: PlaysetIndex, collection: Collection): Map<string, number> {
  const owned = new Map<string, number>()
  for (const [cardId, copies] of Object.entries(collection)) {
    const key = index.keyOf.get(cardId)
    if (key && copies > 0) owned.set(key, (owned.get(key) ?? 0) + copies)
  }
  return owned
}

/** A card's playset, or null when a deck can hold any number of it. */
export function cardPlayset(index: PlaysetIndex, owned: ReadonlyMap<string, number>, cardId: string): CardPlayset | null {
  const key = index.keyOf.get(cardId)
  if (!key) return null
  const size = index.sizes.get(key) ?? 0
  const copies = owned.get(key) ?? 0
  return { owned: copies, size, needed: Math.max(0, size - copies) }
}

export function setPlaysets(index: PlaysetIndex, owned: ReadonlyMap<string, number>, setId: string): SetPlaysets {
  const result: SetPlaysets = { total: 0, complete: 0, copiesNeeded: 0 }
  for (const key of index.keysBySet.get(setId) ?? []) {
    const needed = Math.max(0, (index.sizes.get(key) ?? 0) - (owned.get(key) ?? 0))
    result.total += 1
    if (needed === 0) result.complete += 1
    result.copiesNeeded += needed
  }
  return result
}

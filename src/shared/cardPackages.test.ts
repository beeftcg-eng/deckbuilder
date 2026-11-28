import { describe, expect, it } from 'vitest'
import { makeCard, makeDeck } from './testFixtures'
import { addPackageToDeck, copiesToAdd, packageFromDeck, sanitizePackages } from './cardPackages'
import { itemOps, settingsFromItems } from './sync/items'

const bolt = makeCard('mtg', { name: 'Lightning Bolt' })
const push = makeCard('mtg', { name: 'Fatal Push' })
const duress = makeCard('mtg', { name: 'Duress' })

describe('card packages', () => {
  it('saves the ticked cards at the counts the deck has', () => {
    const deck = makeDeck('mtg', { main: [[bolt, 4], [push, 3]], sideboard: [[duress, 2]] })
    const pkg = packageFromDeck(deck, new Set([`main|${bolt.id}`, `sideboard|${duress.id}`]), ' Removal ', 'p1')
    expect(pkg.name).toBe('Removal')
    expect(pkg.cards).toEqual([
      { cardId: bolt.id, zoneId: 'main', quantity: 4 },
      { cardId: duress.id, zoneId: 'sideboard', quantity: 2 },
    ])
  })

  it('tops cards up to the package count, never doubling what is there', () => {
    const pkg = packageFromDeck(makeDeck('mtg', { main: [[bolt, 4], [push, 2]] }), new Set([`main|${bolt.id}`, `main|${push.id}`]), 'R', 'p1')
    const deck = makeDeck('mtg', { main: [[bolt, 1]] })
    expect(copiesToAdd(deck, pkg, ['main', 'sideboard'])).toBe(5)
    const after = addPackageToDeck(deck, pkg, ['main', 'sideboard'])
    expect(after.zones.main).toEqual([
      { cardId: bolt.id, quantity: 4 },
      { cardId: push.id, quantity: 2 },
    ])
    expect(copiesToAdd(after, pkg, ['main', 'sideboard'])).toBe(0)
    expect(addPackageToDeck(after, pkg, ['main', 'sideboard']).zones.main).toEqual(after.zones.main)
    // The original deck isn't touched.
    expect(deck.zones.main).toEqual([{ cardId: bolt.id, quantity: 1 }])
  })

  it("puts cards for a zone this deck doesn't have into the main deck", () => {
    const pkg = packageFromDeck(makeDeck('mtg', { sideboard: [[duress, 2]] }), new Set([`sideboard|${duress.id}`]), 'S', 'p1')
    expect(addPackageToDeck(makeDeck('mtg', {}), pkg, ['main']).zones.main).toEqual([{ cardId: duress.id, quantity: 2 }])
  })

  it('drops broken packages and unknown games', () => {
    const ok = { id: 'a', gameId: 'mtg', name: 'A', cards: [{ cardId: 'x', zoneId: 'main', quantity: 2 }] }
    expect(sanitizePackages([ok, { id: 'b', gameId: 'chess', cards: ok.cards }, { id: 'c', gameId: 'mtg', cards: [] }, null], ['mtg'])).toHaveLength(1)
  })

  it('syncs one row per package, and keeps local ones until the server has any', () => {
    const pkg = sanitizePackages([{ id: 'a', gameId: 'mtg', name: 'A', cards: [{ cardId: 'x', zoneId: 'main', quantity: 2 }] }], ['mtg'])[0]
    expect(itemOps({}, { cardPackages: [pkg] })).toEqual([{ type: 'set_item', kind: 'card_package', key: 'a', data: pkg }])
    expect(itemOps({ cardPackages: [pkg] }, { cardPackages: [] })).toEqual([{ type: 'set_item', kind: 'card_package', key: 'a', data: null }])
    expect(settingsFromItems([], { cardPackages: [pkg] }).cardPackages).toEqual([pkg])
    expect(settingsFromItems([{ kind: 'card_package', key: 'a', data: pkg }]).cardPackages).toEqual([pkg])
  })
})

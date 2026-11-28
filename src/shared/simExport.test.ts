import { describe, expect, it } from 'vitest'
import { makeCard, makeDeck } from './testFixtures'
import { TTS_CARD_BACK_URL, opSimText, simFormatsFor, ttsDeckJson, ydkText } from './simExport'
import { parseDecklistText } from './importDeck'
import { getAdapter } from './games/registry'
import type { Card } from './types'

const byId = (cards: Card[]) => new Map(cards.map((c) => [c.id, c]))

describe('simulator exports', () => {
  it('writes a .ydk with one passcode per copy', () => {
    const ash = makeCard('yugioh', { name: 'Ash Blossom', sourceId: '14558127' })
    const link = makeCard('yugioh', { name: 'Accesscode Talker', sourceId: '86066372' })
    const nibiru = makeCard('yugioh', { name: 'Nibiru', sourceId: '27204311' })
    const deck = makeDeck('yugioh', { main: [[ash, 3]], extra: [[link, 1]], sideboard: [[nibiru, 2]] })
    expect(ydkText(deck, byId([ash, link, nibiru])).split('\n')).toEqual([
      "#created by Beef's Brewhouse",
      '#main',
      '14558127',
      '14558127',
      '14558127',
      '#extra',
      '86066372',
      '!side',
      '27204311',
      '27204311',
      '',
    ])
  })

  it('writes OPTCGSim lines, merging printings of one number and leaving DON!! out', () => {
    const leader = makeCard('onepiece', { name: 'Luffy', sourceId: 'OP01-001', category: 'Leader' })
    const zoro = makeCard('onepiece', { name: 'Zoro', sourceId: 'OP01-025', category: 'Character' })
    const zoroAlt = { ...makeCard('onepiece', { name: 'Zoro', sourceId: 'OP01-025', category: 'Character' }), id: 'onepiece:OP01-025_p1' }
    const don = makeCard('onepiece', { name: 'DON!!', sourceId: 'DON-1', category: 'DON!!' })
    const deck = makeDeck('onepiece', { leader: [[leader, 1]], main: [[zoro, 2], [zoroAlt, 2], [don, 10]] })
    const text = opSimText(deck, byId([leader, zoro, zoroAlt, don]))
    expect(text).toBe('1xOP01-001\n4xOP01-025\n')
  })

  it("reads back in through the app's own importer", () => {
    const leader = makeCard('onepiece', { name: 'Luffy', sourceId: 'OP01-001', category: 'Leader' })
    const zoro = makeCard('onepiece', { name: 'Zoro', sourceId: 'OP01-025', category: 'Character' })
    const cards = byId([leader, zoro])
    const parsed = parseDecklistText(opSimText(makeDeck('onepiece', { leader: [[leader, 1]], main: [[zoro, 4]] }), cards), getAdapter('onepiece'), cards)
    expect(parsed.unmatched).toEqual([])
    expect(parsed.matchedCopies).toBe(5)
    expect(parsed.zones.leader).toEqual([{ cardId: leader.id, quantity: 1 }])
  })

  it('makes a Tabletop Simulator object with a pile per zone', () => {
    const legend = makeCard('riftbound', { name: 'Jinx', category: 'Legend', imageUrl: 'https://img/jinx.png' })
    const unit = makeCard('riftbound', { name: 'Poro', category: 'Unit', imageUrl: 'https://img/poro.png' })
    const spell = makeCard('riftbound', { name: 'Gust', category: 'Spell', imageUrl: 'https://img/gust.png' })
    const rune = makeCard('riftbound', { name: 'Chaos Rune', category: 'Rune', imageUrl: 'https://img/chaos.png' })
    const deck = makeDeck('riftbound', { legend: [[legend, 1]], main: [[unit, 3], [spell, 2]] }, { runes: [{ label: 'Chaos', quantity: 6 }] })
    const saved = JSON.parse(ttsDeckJson(deck, byId([legend, unit, spell, rune])))
    const [legendPile, mainPile, runePile] = saved.ObjectStates
    // One card on its own is a card, not a deck.
    expect(legendPile.Name).toBe('Card')
    expect(mainPile.Name).toBe('DeckCustom')
    expect(mainPile.DeckIDs).toEqual([100, 100, 100, 200, 200])
    expect(mainPile.CustomDeck['2'].FaceURL).toBe('https://img/gust.png')
    expect(mainPile.CustomDeck['1'].BackURL).toBe(TTS_CARD_BACK_URL)
    expect(mainPile.ContainedObjects).toHaveLength(5)
    expect(runePile.DeckIDs).toHaveLength(6)
  })

  it("offers no TTS for Yu-Gi-Oh!, whose pictures mustn't be hotlinked", () => {
    expect(simFormatsFor('yugioh')).toEqual(['ydk'])
    expect(simFormatsFor('onepiece')).toContain('optcgsim')
    expect(simFormatsFor('mtg')).toEqual(['tts'])
  })
})

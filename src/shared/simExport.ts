/**
 * Deck files for the simulators people test on, next to the plain text export (export.ts):
 * - Yu-Gi-Oh! `.ydk` (EDOPro, YGO Omega, YGOPRODeck): one passcode per copy under #main / #extra / !side.
 * - One Piece `4xOP01-016` lines (OPTCGSim and the One Piece deck sites): Leader first, DON!! left out.
 * - Tabletop Simulator: a saved object (JSON) with one deck per zone, each card's picture from its URL.
 * The importer (importDeck.ts) already reads the first two back.
 */
import type { Card, Deck, GameId } from './types'
import { getAdapter } from './games/registry'
import { rulesForFormat } from './games/rules'
import { SHARE_BASE_URL } from './deckShare'

export type SimFormat = 'ydk' | 'optcgsim' | 'tts'

/** What each game can export to, besides plain text. Yu-Gi-Oh! has no TTS: YGOPRODeck's images mustn't be hotlinked. */
export function simFormatsFor(gameId: GameId): SimFormat[] {
  if (gameId === 'yugioh') return ['ydk']
  if (gameId === 'onepiece') return ['optcgsim', 'tts']
  return ['tts']
}

export const SIM_FILE_EXTENSION: Record<SimFormat, string> = { ydk: 'ydk', optcgsim: 'txt', tts: 'json' }

/** The card back Tabletop Simulator shows, published with the phone app (public/tts-card-back.jpg). */
export const TTS_CARD_BACK_URL = `${SHARE_BASE_URL}tts-card-back.jpg`

function copiesOf(deck: Deck, zoneId: string, cardsById: Map<string, Card>): { card: Card; quantity: number }[] {
  const out: { card: Card; quantity: number }[] = []
  for (const entry of deck.zones[zoneId] ?? []) {
    const card = cardsById.get(entry.cardId)
    if (card && entry.quantity > 0) out.push({ card, quantity: entry.quantity })
  }
  return out
}

export function ydkText(deck: Deck, cardsById: Map<string, Card>): string {
  const section = (zoneId: string) => copiesOf(deck, zoneId, cardsById).flatMap(({ card, quantity }) => Array<string>(quantity).fill(card.sourceId))
  return ['#created by Beef\'s Brewhouse', '#main', ...section('main'), '#extra', ...section('extra'), '!side', ...section('sideboard'), ''].join('\n')
}

/** `1xOP01-001` for the Leader, then the Main Deck. Printings of one card number (alt arts, reprints) merge. */
export function opSimText(deck: Deck, cardsById: Map<string, Card>): string {
  const lines: string[] = []
  for (const zoneId of ['leader', 'main']) {
    const counts = new Map<string, number>()
    for (const { card, quantity } of copiesOf(deck, zoneId, cardsById)) {
      if (card.category === 'DON!!') continue
      counts.set(card.sourceId, (counts.get(card.sourceId) ?? 0) + quantity)
    }
    for (const [number, quantity] of counts) lines.push(`${quantity}x${number}`)
  }
  return lines.join('\n') + '\n'
}

interface TtsTransform {
  posX: number
  posY: number
  posZ: number
  rotX: number
  rotY: number
  rotZ: number
  scaleX: number
  scaleY: number
  scaleZ: number
}

const transformAt = (x: number): TtsTransform => ({ posX: x, posY: 1, posZ: 0, rotX: 0, rotY: 180, rotZ: 180, scaleX: 1, scaleY: 1, scaleZ: 1 })

/** Riftbound's runes are counted by name ("6 Order"), not as card ids: find the rune card each stands for. */
function runeCopies(deck: Deck, cardsById: Map<string, Card>): { card: Card; quantity: number }[] {
  const entries = deck.freeTextZones.runes ?? []
  if (entries.length === 0) return []
  const byName = new Map<string, Card>()
  for (const card of cardsById.values()) if (card.gameId === deck.gameId && !byName.has(card.name)) byName.set(card.name, card)
  return entries.flatMap((e) => {
    const card = byName.get(`${e.label} Rune`)
    return card && e.quantity > 0 ? [{ card, quantity: e.quantity }] : []
  })
}

/**
 * A Tabletop Simulator saved object: one deck per zone, laid side by side. Each different card is its
 * own one-card "sheet" (CustomDeck), so any card picture URL works without stitching images together.
 * A zone of one card is a single card, since TTS decks hold two or more.
 */
export function ttsDeckJson(deck: Deck, cardsById: Map<string, Card>): string {
  const zones = rulesForFormat(getAdapter(deck.gameId), deck.formatId)
    .zones    .map((zone) => ({ label: zone.label, copies: zone.freeText ? (zone.id === 'runes' ? runeCopies(deck, cardsById) : []) : copiesOf(deck, zone.id, cardsById) }))
    .filter((z) => z.copies.some((c) => c.card.imageUrl))

  const objects = zones.map((zone, zoneIndex) => {
    const customDeck: Record<string, unknown> = {}
    const cards: { Name: 'Card'; Nickname: string; CardID: number; Transform: TtsTransform; CustomDeck: Record<string, unknown> }[] = []
    let sheet = 0
    for (const { card, quantity } of zone.copies) {
      if (!card.imageUrl) continue
      sheet++
      const face = { FaceURL: card.imageUrl, BackURL: TTS_CARD_BACK_URL, NumWidth: 1, NumHeight: 1, BackIsHidden: true, UniqueBack: false, Type: 0 }
      customDeck[String(sheet)] = face
      for (let i = 0; i < quantity; i++) {
        cards.push({ Name: 'Card', Nickname: card.name, CardID: sheet * 100, Transform: transformAt(zoneIndex * 3), CustomDeck: { [String(sheet)]: face } })
      }
    }
    if (cards.length === 1) return { ...cards[0], Nickname: `${zone.label}: ${cards[0].Nickname}` }
    return {
      Name: 'DeckCustom',
      Nickname: `${deck.name} — ${zone.label}`,
      Transform: transformAt(zoneIndex * 3),
      DeckIDs: cards.map((c) => c.CardID),
      CustomDeck: customDeck,
      // Each card keeps its own CustomDeck entry too, as TTS's own saves do, so it still has its picture once drawn.
      ContainedObjects: cards,
    }
  })

  return JSON.stringify({ SaveName: deck.name, ObjectStates: objects }, null, 2) + '\n'
}

export function buildSimExport(format: SimFormat, deck: Deck, cardsById: Map<string, Card>): string {
  if (format === 'ydk') return ydkText(deck, cardsById)
  if (format === 'optcgsim') return opSimText(deck, cardsById)
  return ttsDeckJson(deck, cardsById)
}

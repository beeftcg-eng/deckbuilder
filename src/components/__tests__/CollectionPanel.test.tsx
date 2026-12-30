// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { AppSettings, Collection } from '../../shared/types'
import { makeCard } from '../../shared/testFixtures'
import { t } from '../../shared/i18n'

/**
 * The collection flows where a slip loses data: marking foils, deleting cards in bulk, and undoing
 * that delete. window.api stands in for the desktop app's main process (or the phone app's storage).
 */
let collection: Collection = {}
let settings: AppSettings = {}
let forTrade: string[] = []
const api = {
  collection: {
    setForTrade: vi.fn(async (cardId: string, on: boolean) => {
      forTrade = on ? [...new Set([...forTrade, cardId])] : forTrade.filter((id) => id !== cardId)
      return forTrade
    }),
    add: vi.fn(async (items: { cardId: string; quantity: number }[]) => {
      const next = { ...collection }
      for (const { cardId, quantity } of items) {
        const n = (next[cardId] ?? 0) + quantity
        if (n > 0) next[cardId] = n
        else delete next[cardId]
      }
      collection = next
      return collection
    }),
  },
  settings: {
    set: vi.fn(async (patch: AppSettings) => {
      settings = { ...settings, ...patch }
      return settings
    }),
  },
}
;(window as unknown as { api: typeof api }).api = api

const { useAppStore } = await import('../../state/useAppStore')
const { CollectionPanel } = await import('../CollectionPanel')

const bolt = makeCard('mtg', { name: 'Lightning Bolt', price: 2, foilPrice: 10 })
const negate = makeCard('mtg', { name: 'Negate', price: 1 })

beforeEach(() => {
  collection = { [bolt.id]: 3, [negate.id]: 1 }
  settings = {}
  forTrade = []
  window.confirm = () => true
  useAppStore.setState({
    currentGameId: 'mtg',
    catalogs: { mtg: { cards: [bolt, negate], byId: new Map([bolt, negate].map((c) => [c.id, c])) } },
    collection,
    forTrade: new Set(),
    settings: {},
  })
})
afterEach(cleanup)

function row(name: string): HTMLElement {
  return screen.getByText(name).closest('.col-row') as HTMLElement
}

describe('Collection panel', () => {
  it('marks a copy as foil, and counts it at the foil price', async () => {
    render(<CollectionPanel />)
    fireEvent.click(within(row('Lightning Bolt')).getByText(t.copyDetails.button))
    // The dialog's code loads when it first opens.
    fireEvent.click(await screen.findByText(t.copyDetails.add))
    fireEvent.click(screen.getByText(t.copyDetails.save))

    expect(useAppStore.getState().settings.collectionDetails).toEqual({ [bolt.id]: [{ finish: 'foil', condition: 'NM', quantity: 1 }] })
    await waitFor(() => expect(settings.collectionDetails).toBeDefined())
    // Two plain copies at $2 and the foil at $10.
    expect(within(row('Lightning Bolt')).getByText(/14\.00/)).toBeTruthy()
    expect(within(row('Lightning Bolt')).getByText(`1 ${t.copyDetails.finishes.foil.toLowerCase()}`)).toBeTruthy()
  })

  it('deletes selected cards as one batch, and Undo brings them back with their copies', async () => {
    render(<CollectionPanel />)
    fireEvent.click(screen.getByText(t.collection.select))
    fireEvent.click(screen.getByText(t.collection.selectAll(2)))
    fireEvent.click(screen.getByText(t.collection.deleteSelected(2)))

    await waitFor(() => expect(useAppStore.getState().collection).toEqual({}))
    expect(api.collection.add).toHaveBeenLastCalledWith(expect.arrayContaining([{ cardId: bolt.id, quantity: -3 }, { cardId: negate.id, quantity: -1 }]))
    const [batch] = useAppStore.getState().settings.collectionBatches ?? []
    expect(batch.source).toBe('delete')

    fireEvent.click(await screen.findByText(t.collection.batches(1)))
    fireEvent.click(screen.getByText(t.collection.undo))
    await waitFor(() => expect(useAppStore.getState().collection).toEqual({ [bolt.id]: 3, [negate.id]: 1 }))
    expect(useAppStore.getState().settings.collectionBatches).toEqual([])
  })

  it('forgets finish details of cards that were deleted', async () => {
    useAppStore.getState().setCopyDetails(bolt.id, [{ finish: 'foil', condition: 'LP', quantity: 2 }])
    await useAppStore.getState().removeFromCollection('mtg', [bolt.id])
    expect(useAppStore.getState().settings.collectionDetails).toEqual({})
  })

  it('shows what a set still needs, card by card, and follows the stepper', async () => {
    const shock = makeCard('mtg', { name: 'Shock' })
    const cards = [bolt, negate, shock]
    useAppStore.setState({ catalogs: { mtg: { cards, byId: new Map(cards.map((c) => [c.id, c])) } } })
    render(<CollectionPanel />)
    fireEvent.click(screen.getByText(t.collection.sets))

    expect(screen.getByText(t.collection.collectedBar(2, 3, 66))).toBeTruthy()
    expect(screen.getByText(t.collection.copiesToGo(8))).toBeTruthy()
    fireEvent.click(screen.getByTitle(t.collection.showSetCards))
    expect(within(row('Lightning Bolt')).getByText(t.collection.cardPlayset(3, 4, 1))).toBeTruthy()

    fireEvent.click(screen.getByLabelText(t.collection.addCopy('Lightning Bolt')))
    expect(await within(row('Lightning Bolt')).findByText(t.collection.cardPlayset(4, 4, 0))).toBeTruthy()
    expect(screen.getByText(t.collection.copiesToGo(7))).toBeTruthy()

    fireEvent.click(screen.getByText(t.collection.showMissing(1)))
    expect(screen.getByText('Shock')).toBeTruthy()
    expect(screen.queryByText('Lightning Bolt')).toBeNull()
  })

  it('celebrates finishing an expansion once, and says when a copy is one too many', async () => {
    const shock = makeCard('mtg', { name: 'Shock' })
    const cards = [bolt, negate, shock]
    useAppStore.setState({ catalogs: { mtg: { cards, byId: new Map(cards.map((c) => [c.id, c])) } }, celebrations: [], notice: null })
    const { changeOwned } = useAppStore.getState()
    await changeOwned(shock.id, 1)
    expect(useAppStore.getState().celebrations).toMatchObject([{ kind: 'set', total: 3 }])
    await changeOwned(bolt.id, 1)
    expect(useAppStore.getState().notice).toBeNull()
    await changeOwned(bolt.id, 1)
    expect(useAppStore.getState().celebrations).toHaveLength(1)
    expect(useAppStore.getState().notice).toBe(t.collection.pastPlayset('Lightning Bolt', 4, 1, '$2.00'))
    useAppStore.setState({ notice: null })
    await changeOwned(bolt.id, 1) // already told
    expect(useAppStore.getState().notice).toBeNull()
  })

  it('suggests trading extra copies, offering only the ones going spare', async () => {
    collection = { [bolt.id]: 6, [negate.id]: 1 }
    useAppStore.setState({ collection })
    render(<CollectionPanel />)
    expect(screen.getByText(t.collection.extraHint(2, 1, '$4.00'))).toBeTruthy()
    fireEvent.click(screen.getByText(t.collection.extraAdd))
    await waitFor(() => expect(useAppStore.getState().forTrade).toEqual(new Set([bolt.id])))
    expect(screen.queryByText(t.collection.extraHint(2, 1, '$4.00'))).toBeNull()
  })

  it('lists copies beyond a playset as spares, and marks them for trade', async () => {
    const boltReprint = makeCard('mtg', { name: 'Lightning Bolt', price: 1 })
    useAppStore.setState({
      catalogs: { mtg: { cards: [bolt, boltReprint, negate], byId: new Map([bolt, boltReprint, negate].map((c) => [c.id, c])) } },
      collection: { [bolt.id]: 3, [boltReprint.id]: 3, [negate.id]: 1 },
    })
    render(<CollectionPanel />)
    fireEvent.click(screen.getByText(t.collection.spares))

    expect(screen.getByText(t.collection.spareLine(6, 4, 2))).toBeTruthy()
    expect(screen.queryByText('Negate')).toBeNull()
    fireEvent.click(screen.getByText(t.collection.markAllForTrade(1)))
    await waitFor(() => expect(useAppStore.getState().forTrade).toEqual(new Set([boltReprint.id])))
    expect(await screen.findByText(t.collection.markedForTrade)).toBeTruthy()
  })
})

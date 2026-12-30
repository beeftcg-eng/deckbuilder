import { changePull } from '../../shared/packOpenings'
import { cardIdsOfGame, newBatch, removalItems, undoItems, withBatch } from '../../shared/collectionBatches'
import { fitDetails, normalizeDetails, withDetail, type CollectionDetails } from '../../shared/copyDetails'
import { ownedIndexOf, wishlistIndexOf, type AppState } from '../storeUtils'
import type { StoreContext } from '../storeContext'
import { askToNotify, notify } from '../../lib/notify'
import { t } from '../../shared/i18n'
import { checkGoals, setsCompleted } from '../../shared/goals'
import { sparesOf } from '../../shared/spares'
import { gameIdOfCardId, missingForDeck } from '../../shared/collection'
import { formatMoney } from '../../shared/currency'
import type { Collection, GameId } from '../../shared/types'

/** The collection, wishlist and trade marks, with batches, copy details, pack openings, price alerts and the value graph. */
export function createCollectionSlice(ctx: StoreContext) {
  const { set, get, flags, persistSettings, recordValueOf, saveDetails, checkAlerts, currentCatalogById } = ctx

  /** A change you made to the collection (not one loaded or synced in): finishing an expansion with it is celebrated. */
  function applyCollection(collection: Collection) {
    const before = get().collection
    set({ collection })
    const games = new Set(Object.keys(collection).filter((id) => !((before[id] ?? 0) > 0)).map(gameIdOfCardId))
    for (const gameId of games) {
      const cards = gameId && get().catalogs[gameId]?.cards
      if (!cards) continue
      const done = setsCompleted(cards, before, collection)
      if (done.length) set((s) => ({ celebrations: [...s.celebrations, ...done.map((d) => ({ kind: 'set' as const, gameId, setName: d.setName, total: d.total }))] }))
    }
  }

  /** Says so when adding a copy takes you past what a deck can hold, once per card. Not over the Collection panel, which shows it itself. */
  function tellIfSpare(cardId: string, before: Collection) {
    const { collection, forTrade, settings, showCollection } = get()
    if (showCollection) return
    const byId = currentCatalogById(gameIdOfCardId(cardId) as GameId)
    const card = byId.get(cardId)
    if (!card || sparesOf(card, before, byId)) return
    const group = sparesOf(card, collection, byId, settings.collectionDetails)
    if (!group || group.lots.every((l) => forTrade.has(l.card.id))) return
    set({ notice: t.collection.pastPlayset(group.name, group.limit, group.spare, group.spareValue > 0 ? formatMoney(group.spareValue) : null) })
  }

  return {

    wishlist: [],
    collection: {},
    forTrade: new Set(),
    activeOpeningId: null,
    setActiveOpening: (id) => set({ activeOpeningId: id }),
    savePackOpening: (opening) => {
      const current = get().settings.packOpenings ?? []
      const packOpenings = current.some((o) => o.id === opening.id) ? current.map((o) => (o.id === opening.id ? opening : o)) : [opening, ...current]
      set((s) => ({ settings: { ...s.settings, packOpenings } }))
      persistSettings({ packOpenings })
    },
    celebrations: [],
    dismissCelebration: () => set((s) => ({ celebrations: s.celebrations.slice(1) })),
    saveGoal: (goal) => {
      const current = get().settings.collectionGoals ?? []
      const collectionGoals = current.some((g) => g.id === goal.id) ? current.map((g) => (g.id === goal.id ? goal : g)) : [goal, ...current]
      set((s) => ({ settings: { ...s.settings, collectionGoals } }))
      persistSettings({ collectionGoals })
    },
    deleteGoal: (id) => {
      const collectionGoals = (get().settings.collectionGoals ?? []).filter((g) => g.id !== id)
      set((s) => ({ settings: { ...s.settings, collectionGoals } }))
      persistSettings({ collectionGoals })
    },
    checkGoals: () => {
      // Before the collection is in, every goal would look lost.
      if (!flags.startupLoaded) return
      for (const gameId of new Set((get().settings.collectionGoals ?? []).map((g) => g.gameId))) {
        const cards = get().catalogs[gameId]?.cards
        if (!cards?.length) continue
        const { collection, settings } = get()
        const { reached, next } = checkGoals(settings.collectionGoals ?? [], gameId, cards, collection, settings.collectionDetails, new Date().toISOString())
        if (!next) continue
        set((s) => ({
          settings: { ...s.settings, collectionGoals: next },
          celebrations: [...s.celebrations, ...reached.map((goal) => ({ kind: 'goal' as const, goal }))],
        }))
        persistSettings({ collectionGoals: next })
      }
    },
    saveTierList: (list) => {
      const saved = { ...list, updatedAt: new Date().toISOString() }
      const current = get().settings.tierLists ?? []
      const tierLists = current.some((l) => l.id === saved.id) ? current.map((l) => (l.id === saved.id ? saved : l)) : [saved, ...current]
      set((s) => ({ settings: { ...s.settings, tierLists } }))
      persistSettings({ tierLists })
    },
    saveCardPackage: (pkg) => {
      const saved = { ...pkg, updatedAt: new Date().toISOString() }
      const current = get().settings.cardPackages ?? []
      const cardPackages = current.some((p) => p.id === saved.id) ? current.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...current]
      set((s) => ({ settings: { ...s.settings, cardPackages } }))
      persistSettings({ cardPackages })
    },
    deleteCardPackage: (id) => {
      const cardPackages = (get().settings.cardPackages ?? []).filter((p) => p.id !== id)
      set((s) => ({ settings: { ...s.settings, cardPackages } }))
      persistSettings({ cardPackages })
    },
    deleteTierList: (id) => {
      const tierLists = (get().settings.tierLists ?? []).filter((l) => l.id !== id)
      set((s) => ({ settings: { ...s.settings, tierLists } }))
      persistSettings({ tierLists })
    },
    deletePackOpening: (id) => {
      const packOpenings = (get().settings.packOpenings ?? []).filter((o) => o.id !== id)
      set((s) => ({ settings: { ...s.settings, packOpenings }, activeOpeningId: s.activeOpeningId === id ? null : s.activeOpeningId }))
      persistSettings({ packOpenings })
    },
    changePackPull: async (openingId, cardId, delta) => {
      const opening = (get().settings.packOpenings ?? []).find((o) => o.id === openingId)
      if (!opening) return
      const before = opening.pulls.find((p) => p.cardId === cardId)?.quantity ?? 0
      const next = changePull(opening, cardId, delta)
      const after = next.pulls.find((p) => p.cardId === cardId)?.quantity ?? 0
      if (after === before) return
      get().savePackOpening(next)
      if (opening.addToCollection) await get().changeOwned(cardId, after - before)
    },

    recordCollectionValue: (gameId) => recordValueOf(gameId),

    setPriceAlert: (cardId, targetUsd) => {
      const alerts = { ...get().settings.priceAlerts }
      if (targetUsd == null) delete alerts[cardId]
      else alerts[cardId] = { target: targetUsd }
      set((s) => ({ settings: { ...s.settings, priceAlerts: alerts } }))
      persistSettings({ priceAlerts: alerts })
      // Already at or below it: say so now rather than tomorrow.
      checkAlerts()
    },

    setListWatch: (listId, watch) => {
      const watches = { ...get().settings.listWatches }
      if (watch == null) delete watches[listId]
      else watches[listId] = { name: watch.name, deckCode: watch.deckCode, target: watch.target, ...(watch.gameId && watch.cards ? { gameId: watch.gameId, cards: watch.cards } : {}) }
      set((s) => ({ settings: { ...s.settings, listWatches: watches } }))
      persistSettings({ listWatches: watches })
      checkAlerts()
    },

    setLegendAlert: async (legendId, on) => {
      const [{ communityListsNow }, { COMMUNITY_GAME_IDS }] = await Promise.all([import('../communityLists'), import('../../shared/communityGames')])
      const current = get().settings.listAlerts ?? { legends: [], seenEvents: [] }
      const legends = on ? [...new Set([...current.legends, legendId])] : current.legends.filter((l) => l !== legendId)
      // Opting in hears about events from now on, not the ones already there (in any game's lists read so far).
      const events = COMMUNITY_GAME_IDS.flatMap((g) => communityListsNow(g) ?? []).map((l) => l.eventId).filter(Boolean)
      const listAlerts = { legends, seenEvents: [...new Set([...current.seenEvents, ...events])].slice(-500) }
      set((s) => ({ settings: { ...s.settings, listAlerts } }))
      persistSettings({ listAlerts })
      if (on) askToNotify()
    },

    checkListAlerts: async () => {
      if (!get().settings.listAlerts?.legends.length) return
      // Loaded only for someone who opted in.
      const [{ communityListsNow, refreshCommunityLists }, { newListsFor }, { COMMUNITY_GAME_IDS }] = await Promise.all([
        import('../communityLists'),
        import('../../shared/communityMeta'),
        import('../../shared/communityGames'),
      ])
      // Only the games you have decks in: an alert is set from a deck's or a Legend's page.
      const gameIds = COMMUNITY_GAME_IDS.filter((g) => g === 'riftbound' || get().decks.some((d) => d.gameId === g))
      await Promise.all(gameIds.map((g) => refreshCommunityLists(g)))
      // A game whose lists couldn't be read is left out: marking its events seen would skip them.
      const lists = gameIds.flatMap((g) => communityListsNow(g) ?? [])
      if (!lists.length) return
      const { found, next } = newListsFor(get().settings.listAlerts, lists)
      if (next) {
        set((s) => ({ settings: { ...s.settings, listAlerts: next } }))
        persistSettings({ listAlerts: next })
      }
      if (!found.length) return
      const text = found.map((f) => t.communityLists.newListsHit(f.count, f.legendName, f.eventNames.join(', '))).join(' · ')
      set({ notice: text })
      void notify(t.communityLists.newListsTitle, text)
    },

    loadWishlist: async () => {
      const wishlist = await window.api.wishlist.list()
      set({ wishlist })
    },

    addToWishlist: async (card, quantity = 1) => {
      const wishlist = await window.api.wishlist.add(card.gameId, card.id, quantity)
      set({ wishlist })
    },

    addDeckToWishlist: async (deck) => {
      // Only real cards (deck.zones) count — freeTextZones hold labels like
      // Riftbound rune requirements, not actual Card ids, so there's nothing
      // to look up or wishlist for those.
      const items = Object.values(deck.zones)
        .flat()
        .map((entry) => ({ gameId: deck.gameId, cardId: entry.cardId, quantity: entry.quantity }))
      if (items.length === 0) return 0
      const wishlist = await window.api.wishlist.addMany(items)
      set({ wishlist })
      return items.reduce((sum, item) => sum + item.quantity, 0)
    },

    wishlistMissing: async (deck) => {
      const { catalogs, collection, wishlist } = get()
      const missing = missingForDeck(deck, currentCatalogById(deck.gameId), ownedIndexOf(collection, catalogs), wishlistIndexOf(wishlist, catalogs))
      if (missing.length === 0) return 0
      const next = await window.api.wishlist.addMany(missing.map(({ card, quantity }) => ({ gameId: deck.gameId, cardId: card.id, quantity })))
      set({ wishlist: next })
      return missing.reduce((sum, m) => sum + m.quantity, 0)
    },

    setWishlistQuantity: async (entryId, quantity) => {
      const wishlist = await window.api.wishlist.setQuantity(entryId, quantity)
      set({ wishlist })
    },

    removeFromWishlist: async (entryId) => {
      const wishlist = await window.api.wishlist.remove(entryId)
      set({ wishlist })
    },

    loadCollection: async () => {
      const collection = await window.api.collection.get()
      set({ collection })
    },

    changeOwned: async (cardId, delta) => {
      const collection = await window.api.collection.add([{ cardId, quantity: delta }])
      const before = get().collection
      applyCollection(collection)
      if (delta > 0) tellIfSpare(cardId, before)
    },

    addToCollection: async (items) => {
      if (items.length === 0) return 0
      applyCollection(await window.api.collection.add(items))
      return items.reduce((sum, item) => sum + item.quantity, 0)
    },

    setCopyDetail: (cardId, kind, quantity) => {
      get().setCopyDetails(cardId, withDetail(get().settings.collectionDetails?.[cardId], kind, quantity))
    },

    setCopyDetails: (cardId, details) => {
      const fitted = fitDetails(get().collection[cardId] ?? 0, details)
      const current = get().settings.collectionDetails ?? {}
      if (JSON.stringify(current[cardId] ?? []) === JSON.stringify(fitted)) return
      const next: CollectionDetails = { ...current }
      if (fitted.length) next[cardId] = fitted
      else delete next[cardId]
      saveDetails(next)
    },

    addCopyDetails: (items) => {
      const current = get().settings.collectionDetails ?? {}
      const next: CollectionDetails = { ...current }
      let changed = false
      for (const { cardId, details } of items) {
        if (!details.length) continue
        const merged = fitDetails(get().collection[cardId] ?? 0, normalizeDetails([...(next[cardId] ?? []), ...details]))
        if (merged.length) next[cardId] = merged
        changed = true
      }
      if (changed) saveDetails(next)
    },

    recordCollectionBatch: (gameId, source, items) => {
      const batch = newBatch(gameId, source, items)
      if (!batch) return
      const collectionBatches = withBatch(get().settings.collectionBatches ?? [], batch)
      set((s) => ({ settings: { ...s.settings, collectionBatches } }))
      persistSettings({ collectionBatches })
    },

    undoCollectionBatch: async (batchId) => {
      const batch = (get().settings.collectionBatches ?? []).find((b) => b.id === batchId)
      if (!batch) return 0
      const items = undoItems(batch, get().collection)
      if (items.length > 0) set({ collection: await window.api.collection.add(items) })
      const collectionBatches = (get().settings.collectionBatches ?? []).filter((b) => b.id !== batchId)
      set((s) => ({ settings: { ...s.settings, collectionBatches } }))
      persistSettings({ collectionBatches })
      return items.reduce((sum, i) => sum + Math.abs(i.quantity), 0)
    },

    removeFromCollection: async (gameId, cardIds) => {
      const items = removalItems(get().collection, cardIds)
      if (items.length === 0) return 0
      set({ collection: await window.api.collection.add(items) })
      get().recordCollectionBatch(gameId, 'delete', items)
      return -items.reduce((sum, i) => sum + i.quantity, 0)
    },

    clearCollection: async (gameId) => {
      const items = removalItems(get().collection, cardIdsOfGame(get().collection, gameId))
      if (items.length === 0) return 0
      set({ collection: await window.api.collection.add(items) })
      get().recordCollectionBatch(gameId, 'clear', items)
      return -items.reduce((sum, i) => sum + i.quantity, 0)
    },

    wishlistCards: async (cards) => {
      if (cards.length === 0) return 0
      const wishlist = await window.api.wishlist.addMany(cards.map((card) => ({ gameId: card.gameId, cardId: card.id, quantity: 1 })))
      set({ wishlist })
      return cards.length
    },

    markDeckOwned: async (deck) => {
      const { catalogs, collection } = get()
      const missing = missingForDeck(deck, currentCatalogById(deck.gameId), ownedIndexOf(collection, catalogs))
      if (missing.length === 0) return 0
      const next = await window.api.collection.add(missing.map(({ card, quantity }) => ({ cardId: card.id, quantity })))
      applyCollection(next)
      return missing.reduce((sum, m) => sum + m.quantity, 0)
    },

    markGotIt: async (entryId) => {
      const entry = get().wishlist.find((e) => e.id === entryId)
      if (!entry) return
      // Owned first: if this fails the card is still on the wishlist, never in neither place.
      const collection = await window.api.collection.add([{ cardId: entry.cardId, quantity: entry.quantity }])
      applyCollection(collection)
      const wishlist = await window.api.wishlist.remove(entryId)
      set({ wishlist })
    },

    loadForTrade: async () => {
      const ids = await window.api.collection.getForTrade()
      set({ forTrade: new Set(ids) })
    },

    toggleForTrade: async (cardId) => {
      const isOn = get().forTrade.has(cardId)
      const ids = await window.api.collection.setForTrade(cardId, !isOn)
      set({ forTrade: new Set(ids) })
    },

    markForTrade: async (cardIds) => {
      for (const cardId of cardIds) {
        if (get().forTrade.has(cardId)) continue
        const ids = await window.api.collection.setForTrade(cardId, true)
        set({ forTrade: new Set(ids) })
      }
    },
  } satisfies Partial<AppState>
}

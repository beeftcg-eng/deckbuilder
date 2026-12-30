import { matchesPrintedCode } from '../shared/cardSearch'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import { getAdapter } from '../shared/games/registry'
import { formatPrice, gameIdOfCardId, totalPrice } from '../shared/collection'
import { summarizeSets, topUpItems, unownedUnwishlisted } from '../shared/setProgress'
import type { Card, GameId } from '../shared/types'
import { CardDetailModal } from './CardDetailModal'
import { getLanguage, t } from '../shared/i18n'
import { batchCopies, type CollectionBatch } from '../shared/collectionBatches'
import { Rich } from './Rich'
import { ValueChart } from './ValueChart'
import { collectionCsv } from '../shared/collectionImport'
import { PackOpeningsTab } from './PackOpeningsTab'
import { copyBreakdown, ownedValue, type CopyDetail } from '../shared/copyDetails'
import { lazyModal } from './lazyModal'
import { sameCardKey, spareCopies } from '../shared/spares'
import { percentOf } from '../shared/goals'
import { ProgressBar } from './ProgressBar'
import { SpareLots } from './SpareLots'
import { GoalsTab } from './GoalsTab'
import { ownedByKey, playsetIndexOf, setPlaysets } from '../shared/playsets'
import { SetCardList } from './SetCardList'

const CollectionImportModal = lazyModal(() => import('./CollectionImportModal'), 'CollectionImportModal')
const CopyDetailsModal = lazyModal(() => import('./CopyDetailsModal'), 'CopyDetailsModal')

type Tab = 'cards' | 'sets' | 'goals' | 'packs'
type Sort = 'name' | 'set' | 'copies' | 'value'

const PAGE_SIZE = 150
const COPY_CHOICES = [1, 2, 3, 4]

interface OwnedEntry {
  card: Card
  copies: number
  /** Copies that are foil or not Near Mint (copyDetails.ts). */
  details?: CopyDetail[]
  /** What the copies are worth, foils at the foil price. */
  worth: number
}

/** "2 foil · 1 LP": the copies that aren't plain Near Mint, for a collection row. */
function detailSummary(copies: number, details: CopyDetail[] | undefined): string {
  if (!details?.length) return ''
  const parts: string[] = []
  const byFinish = new Map<string, number>()
  const byCondition = new Map<string, number>()
  for (const d of copyBreakdown(copies, details)) {
    if (d.finish !== 'normal') byFinish.set(d.finish, (byFinish.get(d.finish) ?? 0) + d.quantity)
    if (d.condition !== 'NM') byCondition.set(d.condition, (byCondition.get(d.condition) ?? 0) + d.quantity)
  }
  for (const [finish, n] of byFinish) parts.push(`${n} ${t.copyDetails.finishes[finish as CopyDetail['finish']].toLowerCase()}`)
  for (const [condition, n] of byCondition) parts.push(`${n} ${condition}`)
  return parts.join(' · ')
}

/** Your collection for the game being browsed: the cards you own, and set-by-set progress with bulk add. */
export function CollectionPanel() {
  const currentGameId = useAppStore((s) => s.currentGameId)
  const catalog = useAppStore((s) => s.catalogs[currentGameId])
  const collection = useAppStore((s) => s.collection)
  const wishlist = useAppStore((s) => s.wishlist)
  const changeOwned = useAppStore((s) => s.changeOwned)
  const addToCollection = useAppStore((s) => s.addToCollection)
  const forTrade = useAppStore((s) => s.forTrade)
  const toggleForTrade = useAppStore((s) => s.toggleForTrade)
  const markForTrade = useAppStore((s) => s.markForTrade)
  const tradeProfile = useAppStore((s) => s.settings.tradeProfile)
  const wishlistCards = useAppStore((s) => s.wishlistCards)
  const valuePoints = useAppStore((s) => s.settings.valueHistory?.[s.currentGameId])
  const recordCollectionValue = useAppStore((s) => s.recordCollectionValue)
  const allBatches = useAppStore((s) => s.settings.collectionBatches)
  const allDetails = useAppStore((s) => s.settings.collectionDetails)
  const { recordCollectionBatch, undoCollectionBatch, removeFromCollection, clearCollection } = useAppStore.getState()
  const adapter = getAdapter(currentGameId)

  const [tab, setTab] = useState<Tab>('cards')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('name')
  const [copiesEach, setCopiesEach] = useState(1)
  const [limit, setLimit] = useState({ key: '', count: PAGE_SIZE })
  const [message, setMessage] = useState<string | null>(null)
  const [detail, setDetail] = useState<Card | null>(null)
  const [importing, setImporting] = useState(false)
  const [editingDetails, setEditingDetails] = useState<Card | null>(null)
  // My cards → Spares: only the cards you own more copies of than a deck can hold.
  const [showSpares, setShowSpares] = useState(false)
  // Sets: the expansion whose cards are listed under its row.
  const [openSet, setOpenSet] = useState<string | null>(null)
  // Select mode (My cards): the cards ticked for deleting together. Belongs to the game it was started in.
  const [selection, setSelection] = useState<{ gameId: GameId; ids: Set<string> } | null>(null)
  const selecting = selection?.gameId === currentGameId
  const selected = selecting ? selection.ids : null
  const messageTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const cards = useMemo(() => catalog?.cards ?? [], [catalog])

  const owned = useMemo(() => {
    const entries: OwnedEntry[] = []
    let unknown = 0
    for (const [cardId, copies] of Object.entries(collection)) {
      if (gameIdOfCardId(cardId) !== currentGameId) continue
      const card = catalog?.byId.get(cardId)
      const details = allDetails?.[cardId]
      if (card) entries.push({ card, copies, details, worth: ownedValue(card, copies, details) })
      else unknown += 1 // owned, but the card isn't in the loaded data (not synced, or dropped from the source)
    }
    return { entries, unknown }
  }, [collection, catalog, currentGameId, allDetails])

  const totalCopies = owned.entries.reduce((sum, e) => sum + e.copies, 0)
  const value = totalPrice(owned.entries.map((e) => ({ card: e.card, quantity: e.copies, details: e.details })))

  // Today's point on the value graph follows the cards you add and remove.
  useEffect(() => {
    if (catalog) recordCollectionValue(currentGameId)
  }, [catalog, currentGameId, value.total, recordCollectionValue])

  const needle = query.trim().toLowerCase()
  const visibleOwned = useMemo(() => {
    const matching = needle
      ? owned.entries.filter((e) => e.card.name.toLowerCase().includes(needle) || e.card.setName.toLowerCase().includes(needle) || e.card.setCode.toLowerCase() === needle || matchesPrintedCode(e.card, needle))
      : owned.entries
    const compare: Record<Sort, (a: OwnedEntry, b: OwnedEntry) => number> = {
      name: (a, b) => a.card.name.localeCompare(b.card.name),
      set: (a, b) => a.card.setName.localeCompare(b.card.setName) || a.card.number.localeCompare(b.card.number, undefined, { numeric: true }),
      copies: (a, b) => b.copies - a.copies || a.card.name.localeCompare(b.card.name),
      value: (a, b) => b.worth - a.worth || a.card.name.localeCompare(b.card.name),
    }
    return [...matching].sort(compare[sort])
  }, [owned, needle, sort])

  const spares = useMemo(() => spareCopies(owned.entries), [owned])
  const sparesByKey = useMemo(() => new Map(spares.map((g) => [g.key, g])), [spares])
  // Extra copies nobody has been offered yet: the suggestion above the list.
  const unoffered = spares.filter((g) => g.lots.some((l) => !forTrade.has(l.card.id)))
  const unofferedCopies = unoffered.reduce((n, g) => n + g.spare, 0)
  const unofferedWorth = unoffered.reduce((n, g) => n + g.spareValue, 0)
  const visibleSpares = needle ? spares.filter((g) => g.name.toLowerCase().includes(needle)) : spares
  const spareCount = visibleSpares.reduce((n, g) => n + g.spare, 0)
  const spareWorth = visibleSpares.reduce((n, g) => n + g.spareValue, 0)
  const unmarkedSpares = visibleSpares.flatMap((g) => g.lots.map((l) => l.card.id)).filter((id) => !forTrade.has(id))

  async function handleMarkAll(from = visibleSpares) {
    const groups = from.filter((g) => g.lots.some((l) => !forTrade.has(l.card.id))).length
    await markForTrade(from.flatMap((g) => g.lots.map((l) => l.card.id)))
    flash(t.collection.markedAll(groups))
  }

  const cardsBySet = useMemo(() => {
    const map = new Map<string, Card[]>()
    for (const card of cards) map.set(card.setId, [...(map.get(card.setId) ?? []), card])
    return map
  }, [cards])
  const sets = useMemo(() => summarizeSets(cards, collection), [cards, collection])
  // Only worked out on the Sets tab: Magic has a hundred thousand printings.
  const playsetIndex = useMemo(() => playsetIndexOf(tab === 'sets' ? cards : []), [tab, cards])
  const playsetOwned = useMemo(() => ownedByKey(playsetIndex, collection), [playsetIndex, collection])
  const wishlistedIds = useMemo(() => new Set(wishlist.map((e) => e.cardId)), [wishlist])
  const visibleSets = needle ? sets.filter((s) => s.setName.toLowerCase().includes(needle) || s.setCode.toLowerCase().includes(needle)) : sets

  const batches = useMemo(() => (allBatches ?? []).filter((b) => b.gameId === currentGameId), [allBatches, currentGameId])

  const filterKey = `${currentGameId}|${tab}|${needle}|${sort}|${showSpares}`
  const shown = limit.key === filterKey ? limit.count : PAGE_SIZE

  function flash(text: string) {
    setMessage(text)
    clearTimeout(messageTimer.current)
    messageTimer.current = setTimeout(() => setMessage(null), 4500)
  }

  async function handleAddSet(setId: string, setName: string) {
    const items = topUpItems(cardsBySet.get(setId) ?? [], collection, copiesEach)
    if (items.length === 0) return
    const copies = items.reduce((sum, i) => sum + i.quantity, 0)
    const ok = confirm(t.collection.addSetConfirm(copies, copiesEach, items.length, setName))
    if (!ok) return
    const added = await addToCollection(items)
    recordCollectionBatch(currentGameId, 'set', items)
    flash(t.collection.addedFromSet(added, setName))
  }

  function toggleSelected(cardId: string) {
    setSelection((prev) => {
      const ids = new Set(prev?.gameId === currentGameId ? prev.ids : [])
      if (ids.has(cardId)) ids.delete(cardId)
      else ids.add(cardId)
      return { gameId: currentGameId, ids }
    })
  }

  async function handleDeleteSelected() {
    if (!selected || selected.size === 0) return
    const copies = [...selected].reduce((n, id) => n + (collection[id] ?? 0), 0)
    if (!confirm(t.collection.deleteConfirm(selected.size, copies))) return
    const removed = await removeFromCollection(currentGameId, [...selected])
    setSelection(null)
    flash(t.collection.removed(removed))
  }

  async function handleClear() {
    const cardCount = owned.entries.length + owned.unknown
    const copies = Object.entries(collection).reduce((n, [id, c]) => n + (gameIdOfCardId(id) === currentGameId ? c : 0), 0)
    if (!confirm(t.collection.clearConfirm(adapter.shortName, cardCount, copies))) return
    const removed = await clearCollection(currentGameId)
    setSelection(null)
    flash(t.collection.removed(removed))
  }

  async function handleUndoBatch(batch: CollectionBatch) {
    const { added, removed } = batchCopies(batch)
    if (!confirm(added > 0 ? t.collection.undoAddConfirm(added) : t.collection.undoRemoveConfirm(removed))) return
    flash(t.collection.undone(await undoCollectionBatch(batch.id)))
  }

  async function handleExport() {
    const csv = collectionCsv(
      owned.entries.map((e) => ({ ...e, forTrade: forTrade.has(e.card.id) })),
      adapter.name,
    )
    if (await window.api.exportSaveFile(csv, t.collectionImport.exportFileName(adapter.shortName))) flash(t.collectionImport.exported(owned.entries.length))
  }

  async function handleWishlistSet(setId: string, setName: string) {
    const missing = unownedUnwishlisted(cardsBySet.get(setId) ?? [], collection, wishlistedIds)
    const count = await wishlistCards(missing)
    flash(count > 0 ? t.collection.wishlistedFromSet(count, setName) : t.collection.nothingToWishlist)
  }

  return (
    <div className="wishlist-panel collection-panel">
      <div className="wishlist-header">
        <h2>{t.collection.title(adapter.shortName)}</h2>
        {__SCANNER__ && (
          <button className="btn btn-primary" title={t.scanner.openTitle} onClick={() => useAppStore.getState().setShowScanner(true)}>
            {t.scanner.open}
          </button>
        )}
        <button className="btn" title={t.collectionImport.openTitle} onClick={() => setImporting(true)}>
          {t.collectionImport.open}
        </button>
        {owned.entries.length > 0 && (
          <button className="btn" title={t.collectionImport.exportTitle} onClick={() => void handleExport()}>
            {t.collectionImport.export}
          </button>
        )}
        {owned.entries.length + owned.unknown > 0 && (
          <button className="btn" title={t.collection.clearTitle} onClick={() => void handleClear()}>
            {t.collection.clear}
          </button>
        )}
        <span className="text-dim">
          {t.common.cards(owned.entries.length)} · {t.collection.copies(totalCopies)}
          {adapter.hasPrices && value.total > 0 ? ` · ≈ ${formatPrice(value.total)}` : ''}
        </span>
      </div>

      {adapter.hasPrices && valuePoints && <ValueChart points={valuePoints} />}

      <div className="fv-modes col-tabs" role="group">
        <button className={tab === 'cards' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>
          {t.collection.myCards}
        </button>
        <button className={tab === 'sets' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'sets'} onClick={() => setTab('sets')}>
          {t.collection.sets}
        </button>
        <button className={tab === 'goals' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'goals'} onClick={() => setTab('goals')}>
          {t.goals.tab}
        </button>
        {adapter.hasPrices && (
          <button className={tab === 'packs' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'packs'} onClick={() => setTab('packs')}>
            {t.packs.tab}
          </button>
        )}
      </div>

      {!catalog || cards.length === 0 ? (
        <div className="text-dim">{t.collection.noData(adapter.shortName)}</div>
      ) : tab === 'packs' ? (
        <PackOpeningsTab gameId={currentGameId} cards={cards} byId={catalog.byId} />
      ) : tab === 'goals' ? (
        <GoalsTab key={currentGameId} gameId={currentGameId} cards={cards} sets={sets} />
      ) : (
        <>
          <div className="col-controls">
            <input
              className="search-input"
              placeholder={tab === 'cards' ? t.collection.searchCards : t.collection.searchSets}
              aria-label={tab === 'cards' ? t.collection.searchCards : t.collection.searchSets}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {tab === 'cards' ? (
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} title={t.myDecks.sort} aria-label={t.myDecks.sort}>
                <option value="name">{t.collection.sortName}</option>
                <option value="set">{t.collection.sortSet}</option>
                <option value="copies">{t.collection.sortCopies}</option>
                {adapter.hasPrices && <option value="value">{t.collection.sortValue}</option>}
              </select>
            ) : (
              <label className="col-copies" title={t.collection.copiesTitle}>
                <span className="text-dim">{t.collection.ownAtLeast}</span>
                <select value={copiesEach} onChange={(e) => setCopiesEach(Number(e.target.value))}>
                  {COPY_CHOICES.map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
                <span className="text-dim">{t.collection.ofEach}</span>
              </label>
            )}
            {tab === 'cards' && owned.entries.length > 0 && (
              <button className={showSpares ? 'btn btn-primary' : 'btn'} aria-pressed={showSpares} title={t.collection.sparesTitle} onClick={() => { setShowSpares(!showSpares); setSelection(null) }}>
                {t.collection.spares}
              </button>
            )}
            {tab === 'cards' && owned.entries.length > 0 && !showSpares && (
              <button
                className={selecting ? 'btn btn-primary' : 'btn'}
                aria-pressed={selecting}
                title={t.collection.selectTitle}
                onClick={() => setSelection(selecting ? null : { gameId: currentGameId, ids: new Set() })}
              >
                {selecting ? t.collection.doneSelecting : t.collection.select}
              </button>
            )}
          </div>

          {message && <div className="text-dim">{message}</div>}

          {unoffered.length > 0 && !showSpares && !selecting && (
            <div className="col-extra-hint">
              <span>{t.collection.extraHint(unofferedCopies, unoffered.length, adapter.hasPrices && unofferedWorth > 0 ? formatPrice(unofferedWorth) : null)}</span>
              <button className="btn" onClick={() => { setTab('cards'); setQuery(''); setShowSpares(true) }}>
                {t.collection.extraSee}
              </button>
              <button className="btn btn-primary" title={tradeProfile?.public ? t.collection.forTradeTitle : t.collection.forTradeOffTitle} onClick={() => void handleMarkAll(unoffered)}>
                {t.collection.extraAdd}
              </button>
            </div>
          )}

          {tab === 'cards' && selected && (
            <div className="col-select-bar">
              <span className="text-dim">{t.collection.selected(selected.size)}</span>
              <button className="btn" onClick={() => setSelection({ gameId: currentGameId, ids: new Set(visibleOwned.map((e) => e.card.id)) })}>
                {t.collection.selectAll(visibleOwned.length)}
              </button>
              <button className="btn" disabled={selected.size === 0} onClick={() => setSelection({ gameId: currentGameId, ids: new Set() })}>
                {t.collection.selectNone}
              </button>
              <button className="btn btn-danger" disabled={selected.size === 0} onClick={() => void handleDeleteSelected()}>
                {t.collection.deleteSelected(selected.size)}
              </button>
            </div>
          )}

          {tab === 'cards' && batches.length > 0 && (
            <details className="col-batches">
              <summary>{t.collection.batches(batches.length)}</summary>
              <div className="text-dim">{t.collection.batchesIntro}</div>
              <div className="col-list">
                {batches.map((batch) => {
                  const { added, removed } = batchCopies(batch)
                  return (
                    <div key={batch.id} className="col-row">
                      <span className="col-batch-main">
                        <span className="col-name">{t.collection.batchSource[batch.source]}</span>
                        <span className="text-dim col-meta">
                          {new Date(batch.at).toLocaleString(getLanguage(), { dateStyle: 'medium', timeStyle: 'short' })} · {t.common.cards(batch.items.length)} ·{' '}
                          {added > 0 ? `+${added}` : `−${removed}`}
                        </span>
                      </span>
                      <button className="btn" onClick={() => void handleUndoBatch(batch)}>
                        {t.collection.undo}
                      </button>
                    </div>
                  )
                })}
              </div>
            </details>
          )}

          {tab === 'cards' && showSpares ? (
            <>
              <div className="text-dim col-note">{t.collection.sparesIntro}</div>
              {visibleSpares.length === 0 ? (
                <div className="text-dim">{t.collection.sparesNone}</div>
              ) : (
                <div className="col-select-bar">
                  <span className="text-dim">
                    {t.collection.spareTotal(spareCount, visibleSpares.length)}
                    {adapter.hasPrices && spareWorth > 0 ? ` · ≈ ${formatPrice(spareWorth)}` : ''}
                  </span>
                  <button className="btn" disabled={unmarkedSpares.length === 0} title={tradeProfile?.public ? t.collection.forTradeTitle : t.collection.forTradeOffTitle} onClick={() => void handleMarkAll()}>
                    {t.collection.markAllForTrade(visibleSpares.length)}
                  </button>
                </div>
              )}
              <div className="col-list">
                {visibleSpares.slice(0, shown).map((group) => {
                  const marked = group.lots.every((l) => forTrade.has(l.card.id))
                  const first = group.printings[0].card
                  return (
                    <div key={group.key} className="col-row">
                      <button className="col-card-link" onClick={() => setDetail(first)} title={t.collection.details}>
                        {first.imageUrlSmall ? <img className="deck-entry-thumb" src={first.imageUrlSmall} alt="" loading="lazy" /> : <span className="deck-entry-thumb" />}
                        <span className="col-name">{group.name}</span>
                      </button>
                      <span className="text-dim col-meta" title={group.printings.map((p) => `${p.copies}× ${p.card.setCode} ${p.card.number} ${p.card.name}`).join('\n')}>
                        {t.collection.spareLine(group.owned, group.limit, group.spare)}
                      </span>
                      {adapter.hasPrices && <SpareLots group={group} />}
                      <button className={marked ? 'btn btn-primary' : 'btn'} disabled={marked} onClick={() => void markForTrade(group.lots.map((l) => l.card.id))}>
                        {marked ? t.collection.markedForTrade : t.collection.markForTrade}
                      </button>
                    </div>
                  )
                })}
              </div>
              {shown < visibleSpares.length && (
                <button className="btn" onClick={() => setLimit({ key: filterKey, count: shown + PAGE_SIZE })}>
                  {t.browser.showMore(Math.min(PAGE_SIZE, visibleSpares.length - shown), shown, visibleSpares.length)}
                </button>
              )}
            </>
          ) : tab === 'cards' ? (
            <>
              {owned.entries.length === 0 && (
                <div className="text-dim">
                  <Rich text={t.collection.none(adapter.shortName)} />
                </div>
              )}
              {owned.unknown > 0 && (
                <div className="text-dim">{t.collection.unknown(owned.unknown)}</div>
              )}
              <div className="col-list">
                {visibleOwned.slice(0, shown).map(({ card, copies, details, worth }) => (
                  <div key={card.id} className="col-row">
                    {selected && (
                      <input type="checkbox" className="col-select" checked={selected.has(card.id)} onChange={() => toggleSelected(card.id)} aria-label={card.name} />
                    )}
                    <button className="col-card-link" onClick={() => setDetail(card)} title={t.collection.details}>
                      {card.imageUrlSmall ? <img className="deck-entry-thumb" src={card.imageUrlSmall} alt="" loading="lazy" /> : <span className="deck-entry-thumb" />}
                      <span className="col-name">{card.name}</span>
                    </button>
                    <span className="text-dim col-meta">
                      {card.setCode} · {card.number}
                      {card.rarity ? ` · ${card.rarity}` : ''}
                    </span>
                    <button className={details?.length ? 'link-btn col-finish col-finish-set' : 'link-btn col-finish'} title={t.copyDetails.buttonTitle} onClick={() => setEditingDetails(card)}>
                      {detailSummary(copies, details) || t.copyDetails.button}
                    </button>
                    {card.price != null && <span className="text-dim col-price">{formatPrice(worth)}</span>}
                    <label
                      className="col-for-trade"
                      title={tradeProfile?.public ? t.collection.forTradeTitle : t.collection.forTradeOffTitle}
                    >
                      <input type="checkbox" checked={forTrade.has(card.id)} onChange={() => toggleForTrade(card.id)} />
                      {t.collection.forTrade}
                    </label>
                    <div className="stepper">
                      <button className="btn stepper-btn" onClick={() => changeOwned(card.id, -1)}>
                        −
                      </button>
                      <span className="stepper-value">{copies}</span>
                      <button className="btn stepper-btn" onClick={() => changeOwned(card.id, 1)}>
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {shown < visibleOwned.length && (
                <button className="btn" onClick={() => setLimit({ key: filterKey, count: shown + PAGE_SIZE })}>
                  {t.browser.showMore(Math.min(PAGE_SIZE, visibleOwned.length - shown), shown, visibleOwned.length)}
                </button>
              )}
            </>
          ) : (
            <>
              {adapter.setNote && <div className="text-dim col-note">{t.collection.setNotes[adapter.id] ?? adapter.setNote}</div>}
              <div className="col-list">
                {visibleSets.slice(0, shown).map((set) => {
                  const inSet = cardsBySet.get(set.setId) ?? []
                  const toAdd = topUpItems(inSet, collection, copiesEach).length
                  const toWishlist = unownedUnwishlisted(inSet, collection, wishlistedIds).length
                  const playsets = setPlaysets(playsetIndex, playsetOwned, set.setId)
                  const setKey = `${currentGameId}|${set.setId}`
                  const open = openSet === setKey
                  return (
                    <div key={set.setId} className="col-row col-set-row">
                      <div className="col-set-info">
                        <button className="col-set-toggle col-name" aria-expanded={open} title={t.collection.showSetCards} onClick={() => setOpenSet(open ? null : setKey)}>
                          {open ? '▾' : '▸'} {set.setName} <span className="text-dim">({set.setCode})</span>
                        </button>
                        <ProgressBar
                          have={set.owned}
                          target={set.total}
                          label={t.collection.collectedBar(set.owned, set.total, percentOf(set.owned, set.total))}
                          left={set.owned < set.total ? t.collection.toGo(set.total - set.owned) : t.collection.complete}
                        />
                        {playsets.total > 0 && (
                          <ProgressBar
                            slim
                            have={playsets.complete}
                            target={playsets.total}
                            label={t.collection.playsetsBar(playsets.complete, playsets.total, percentOf(playsets.complete, playsets.total))}
                            left={playsets.copiesNeeded > 0 ? t.collection.copiesToGo(playsets.copiesNeeded) : t.collection.complete}
                          />
                        )}
                      </div>
                      <button
                        className="btn"
                        disabled={toAdd === 0}
                        onClick={() => handleAddSet(set.setId, set.setName)}
                        title={toAdd === 0 ? t.collection.ownAll(copiesEach) : t.collection.addMissingTitle(copiesEach)}
                      >
                        {toAdd === 0 ? t.collection.complete : t.collection.addMissing(toAdd)}
                      </button>
                      <button className="btn" disabled={toWishlist === 0} onClick={() => handleWishlistSet(set.setId, set.setName)} title={t.collection.wishlistSetTitle}>
                        {t.collection.wishlistSet(toWishlist)}
                      </button>
                      {open && <SetCardList cards={inSet} spareOf={(card) => sparesByKey.get(sameCardKey(card))} forTrade={forTrade} onTrade={(ids) => void markForTrade(ids)} collection={collection} index={playsetIndex} owned={playsetOwned} onChange={(id, delta) => void changeOwned(id, delta)} onOpen={setDetail} />}
                    </div>
                  )
                })}
              </div>
              {shown < visibleSets.length && (
                <button className="btn" onClick={() => setLimit({ key: filterKey, count: shown + PAGE_SIZE })}>
                  {t.collection.showMore(shown, visibleSets.length)}
                </button>
              )}
              {visibleSets.length === 0 && <div className="text-dim">{t.collection.noSets}</div>}
            </>
          )}
        </>
      )}

      {detail && <CardDetailModal card={detail} onClose={() => setDetail(null)} />}
      {editingDetails && <CopyDetailsModal card={editingDetails} onClose={() => setEditingDetails(null)} />}
      {importing && <CollectionImportModal gameId={currentGameId} onClose={() => setImporting(false)} onImported={(n) => flash(t.collectionImport.added(n))} />}
    </div>
  )
}

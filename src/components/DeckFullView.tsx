import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useCommand } from '../lib/commands'
import { usePhone } from '../lib/usePhone'
import { MoreMenu } from './MoreMenu'
import { useAppStore } from '../state/useAppStore'
import { getAdapter } from '../shared/games/registry'
import { rulesForFormat } from '../shared/games/rules'
import { checkDeckLegality } from '../shared/legality'
import { computeDeckStats } from '../shared/deckStats'
import { formatPrice } from '../shared/collection'
import { DECK_VIEW_MODES, buildDeckView, textBlocks, type DeckGroupBy, type DeckViewEntry } from '../shared/deckView'
import { tagsOf } from '../shared/deckTags'
import type { Card, Deck, Format } from '../shared/types'
import { CardDetailModal } from './CardDetailModal'
import { DeckLockButton } from './DeckLockButton'
import { DeckPrimer } from './DeckPrimer'
import { DeckExtras } from './DeckExtras'
import { LikeButton } from './LikeButton'
import { RotationBadge } from './RotationBadge'
import { FolderPicker } from './FolderPicker'
import { PairingsSyncReminder } from './PairingsSyncReminder'
import { t, zoneLabel } from '../shared/i18n'
import { formatLabel } from '../shared/formatText'
import { lazyModal } from './lazyModal'

const ExportModal = lazyModal(() => import('./ExportModal'), 'ExportModal')
const ShareDeckModal = lazyModal(() => import('./ShareDeckModal'), 'ShareDeckModal')
const CompareDecksModal = lazyModal(() => import('./CompareDecksModal'), 'CompareDecksModal')
// Riftbound's community-list code loads only for a Riftbound deck.
const DeckHistoryModal = lazyModal(() => import('./DeckHistoryModal'), 'DeckHistoryModal')
const ProxyPrintModal = lazyModal(() => import('./ProxyPrintModal'), 'ProxyPrintModal')
const BuyListModal = lazyModal(() => import('./BuyListModal'), 'BuyListModal')
const SampleHandModal = lazyModal(() => import('./SampleHandModal'), 'SampleHandModal')
const PairingsStatsModal = lazyModal(() => import('./PairingsStatsModal'), 'PairingsStatsModal')
const CardTagsModal = lazyModal(() => import('./CardTagsModal'), 'CardTagsModal')

interface Props {
  deck: Deck
  format: Format | undefined
  cardsById: Map<string, Card>
  /** Go to the deck editor. */
  onEdit?: () => void
  /**
   * Someone else's deck opened from a share link (SharedDeckView.tsx): read-only, so no steppers,
   * lock, edit, share or Pairings record - just looking, copying the list, exporting, and copying it
   * into your own decks.
   */
  shared?: { ownerName: string | null; example?: boolean; like?: { token: string; likes: number; liked: boolean }; onCopy: () => void; onClose: () => void }
}

/**
 * The finished deck, filling the deck area (the whole window while it's showing): card images (Grid), compact rows (List) or the
 * plain-text decklist (Text). A button hands the window over to the OS's real full screen too.
 */
export function DeckFullView({ deck, format, cardsById, onEdit, shared }: Props) {
  const adapter = getAdapter(deck.gameId)
  const mode = useAppStore((s) => s.settings.deckViewMode ?? 'grid')
  const setMode = useAppStore((s) => s.setDeckViewMode)
  const setCardQuantity = useAppStore((s) => s.setCardQuantity)
  const readOnly = shared != null
  const phone = usePhone()
  const locked = Boolean(deck.locked) || readOnly

  const [cardWidth, setCardWidth] = useState(200)
  const [detail, setDetail] = useState<Card | null>(null)
  const [osFullscreen, setOsFullscreen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [showStats, setShowStats] = useState(false)
  const [showShare, setShowShare] = useState(false)
  const [showCompare, setShowCompare] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [groupBy, setGroupBy] = useState<DeckGroupBy>('type')
  const [tagging, setTagging] = useState<Card | null>(null)
  const hasTags = Object.keys(deck.tags ?? {}).length > 0
  const [showPractice, setShowPractice] = useState(false)
  const [showProxies, setShowProxies] = useState(false)
  const [showBuyList, setShowBuyList] = useState(false)
  // The command palette (CommandPalette.tsx) opens these; a shared deck's view isn't yours to act on.
  useCommand('deck:export', () => setShowExport(true), !readOnly)
  useCommand('deck:practice', () => setShowPractice(true), !readOnly)
  useCommand('deck:compare', () => setShowCompare(true), !readOnly)
  useCommand('deck:history', () => setShowHistory(true), !readOnly)
  useCommand('deck:proxies', () => setShowProxies(true), !readOnly)
  useCommand('deck:buyList', () => setShowBuyList(true), !readOnly)
  useCommand('deck:share', () => setShowShare(true), !readOnly)
  useCommand('deck:stats', () => setShowStats(true), !readOnly)

  const zones = useMemo(() => rulesForFormat(adapter, deck.formatId), [adapter, deck.formatId])
  const sections = useMemo(() => buildDeckView(deck, zones, cardsById, hasTags ? groupBy : 'type'), [deck, zones, cardsById, groupBy, hasTags])
  const stats = useMemo(() => computeDeckStats(deck, cardsById), [deck, cardsById])
  const legality = useMemo(() => (format ? checkDeckLegality(deck, adapter, format, cardsById) : null), [deck, adapter, format, cardsById])
  const text = useMemo(() => adapter.formatDecklistText(deck, cardsById), [adapter, deck, cardsById])
  const blocks = useMemo(() => textBlocks(text), [text])

  // Esc closes the card in front. (In the OS's full screen, Esc leaves that first and never reaches us.)
  useEffect(() => {
    if (!detail) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !document.fullscreenElement) setDetail(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [detail])

  useEffect(() => {
    const onChange = () => setOsFullscreen(document.fullscreenElement != null)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  function toggleOsFullscreen() {
    try {
      const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
      void request.catch(() => undefined)
    } catch {
      // No Fullscreen API here; the full-window view still works.
    }
  }

  function handleCopy() {
    window.api.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const priced = stats.totalCards > stats.price.unpricedCopies

  function groupTitle(category: string): string {
    if (!hasTags || groupBy === 'type') return category
    return category ? `🏷 ${category}` : t.tags.untagged
  }

  /**
   * −/+ for one entry. + adds a copy of the printing shown; − takes one from the last printing merged into it, so
   * the picture only changes once that printing is gone. Hidden while the deck is locked.
   */
  function renderStepper(zoneId: string, { card, quantity, copies }: DeckViewEntry) {
    if (locked) return null
    const zone = zones.zones.find((z) => z.id === zoneId)
    const max = zone?.maxCopiesPerCard ?? adapter.copyLimitFor?.(card) ?? zones.defaultMaxCopiesPerCard
    const last = copies[copies.length - 1]
    return (
      <span className="fv-stepper" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <button className="btn stepper-btn" title={t.deckView.removeCopy} onClick={() => setCardQuantity(zoneId, last.card, last.quantity - 1)}>
          −
        </button>
        <button
          className="btn stepper-btn"
          title={quantity >= max ? t.deckView.maxCopies(max) : t.deckView.addCopy}
          disabled={quantity >= max}
          onClick={() => setCardQuantity(zoneId, card, copies[0].quantity + 1)}
        >
          +
        </button>
      </span>
    )
  }

  /** The card or row opens the card's details; it's a div (not a button) because it holds the −/+ buttons. */
  /** Clicking anywhere on a card or row opens its details; for the keyboard, its picture or name is the button. */
  function openProps(card: Card) {
    return { onClick: () => setDetail(card) }
  }

  const openButton = (card: Card) => ({
    type: 'button' as const,
    onClick: (e: { stopPropagation: () => void }) => {
      e.stopPropagation()
      setDetail(card)
    },
  })

  function renderCard(zoneId: string, entry: DeckViewEntry) {
    const { card, quantity, printings } = entry
    return (
      <div key={card.id} className="fv-card" {...openProps(card)} title={t.deckView.cardTitle(card.name, printings)}>
        <button className="fv-card-open" {...openButton(card)} aria-label={t.deckView.cardTitle(card.name, printings)}>
          {card.imageUrl ? (
            <img src={card.imageUrl} alt="" loading="lazy" style={{ aspectRatio: card.orientation === 'landscape' ? '7 / 5' : '5 / 7' }} />
          ) : (
            <div className="fv-card-placeholder" style={{ aspectRatio: card.orientation === 'landscape' ? '7 / 5' : '5 / 7' }}>
              {card.name}
            </div>
          )}
        </button>
        <span className="fv-qty">×{quantity}</span>
        {renderStepper(zoneId, entry)}
      </div>
    )
  }

  /** The card's tags, and (on your own decks) the button that edits them. */
  function renderTags(card: Card) {
    const tags = tagsOf(deck, card)
    if (readOnly && !tags.length) return null
    return (
      <span className="fv-row-tags" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        {tags.map((tag) => (
          <span key={tag} className="fv-tag">
            {tag}
          </span>
        ))}
        {!readOnly && (
          <button className="btn stepper-btn" title={t.tags.buttonTitle} aria-label={t.tags.buttonTitle} onClick={() => setTagging(card)}>
            {t.tags.button}
          </button>
        )}
      </span>
    )
  }

  function renderRow(zoneId: string, entry: DeckViewEntry) {
    const { card, quantity, printings } = entry
    return (
      <div key={card.id} className="fv-row" {...openProps(card)}>
        <span className="fv-row-qty">{quantity}×</span>
        {card.imageUrlSmall ? <img className="fv-row-thumb" src={card.imageUrlSmall} alt="" loading="lazy" /> : <span className="fv-row-thumb" />}
        <button className="fv-row-name fv-row-open" {...openButton(card)}>
          {card.name}
          {printings > 1 && <span className="text-dim">{t.deckView.printings(printings)}</span>}
        </button>
        <span className="fv-row-detail text-dim">{card.subtypes.join(' ')}</span>
        <span className="fv-row-cost text-dim">{card.cost ?? ''}</span>
        <span className="fv-row-price text-dim">{card.price != null ? formatPrice(card.price * quantity) : ''}</span>
        {renderTags(card)}
        {renderStepper(zoneId, entry)}
      </div>
    )
  }

  // The deck's main tools. On a phone they're the only buttons above the cards; the rest go in a menu.
  const practiceButton = (
    <button className="btn" onClick={() => setShowPractice(true)} title={t.sampleHand.buttonTitle}>
      {t.sampleHand.button}
    </button>
  )
  const shareButton = !readOnly && (
            <button className="btn" onClick={() => setShowShare(true)} title={t.share.buttonTitle}>
              {deck.shareToken ? t.share.buttonShared : t.share.button}
            </button>
          )
  const editButton = !readOnly && onEdit && (
            <button className="btn btn-primary" onClick={onEdit} title={deck.locked ? t.deckView.editLockedTitle : t.deckView.editTitle}>
              {t.deckView.edit}
            </button>
          )

  return (
    <div className="deck-view" role="dialog" aria-label={t.deckView.aria(deck.name)}>
      <div className="fv-header">
        <div className="fv-title">
          <strong>
            {deck.locked && !readOnly ? '🔒 ' : ''}
            {deck.name}
          </strong>
          <span className="text-dim">
            {adapter.shortName}
            {format ? ` · ${formatLabel(deck.gameId, format)}` : ''}
          </span>
          {shared && <span className="fv-shared-by">{shared.example ? t.examples.label : shared.ownerName ? t.share.sharedBy(shared.ownerName) : t.share.sharedDeck}</span>}
        </div>
        <div className="fv-summary">
          <span>{t.common.cards(stats.totalCards)}</span>
          {priced && <span className="text-dim">≈ {formatPrice(stats.price.total)}</span>}
          {legality && (
            <span
              className={legality.legal ? 'fv-legal' : 'fv-illegal'}
              title={legality.issues.map((i) => i.message).join('\n') || undefined}
            >
              {legality.legal ? t.deckView.legal : t.deckView.issues(legality.issues.length)}
            </span>
          )}
          {!readOnly && <RotationBadge deck={deck} format={format} cardsById={cardsById} />}
        </div>

        <div className="fv-modes" role="group" aria-label={t.deckView.view}>
          {DECK_VIEW_MODES.map((m) => (
            <button key={m} className={m === mode ? 'btn btn-primary' : 'btn'} aria-pressed={m === mode} onClick={() => setMode(m)}>
              {t.deckView.modes[m]}
            </button>
          ))}
        </div>

        {mode !== 'text' && hasTags && (
          <div className="fv-modes" role="group" aria-label={t.tags.groupBy}>
            {(['type', 'tag'] as const).map((g) => (
              <button key={g} className={g === groupBy ? 'btn btn-primary' : 'btn'} aria-pressed={g === groupBy} onClick={() => setGroupBy(g)}>
                {g === 'type' ? t.tags.byType : t.tags.byTag}
              </button>
            ))}
          </div>
        )}

        {mode === 'grid' && (
          <label className="fv-size" title={t.deckView.sizeTitle}>
            <span className="text-dim">{t.deckView.size}</span>
            <input type="range" min={120} max={380} step={10} value={cardWidth} onChange={(e) => setCardWidth(Number(e.target.value))} />
          </label>
        )}

        <div className="fv-actions" data-tour="deck-tools">
          {shared && (
            <>
              <button className="btn btn-primary" onClick={shared.onCopy}>
                {t.share.copyToMine}
              </button>
              {shared.like && <LikeButton {...shared.like} />}
              <button className="btn" onClick={shared.onClose}>
                {t.share.close}
              </button>
            </>
          )}
          {phone ? (
            <>
              {editButton}
              {shareButton}
              {practiceButton}
              <MoreMenu label={t.mobile.actions} title={t.mobile.options}>
                <button className="btn" onClick={handleCopy}>
                  {copied ? t.common.copied : t.deckView.copyList}
                </button>
                {format && (
                  <button className="btn" onClick={() => setShowExport(true)} title={t.deckView.exportTitle}>
                    {t.deckView.export}
                  </button>
                )}
                <button className="btn" onClick={() => setShowCompare(true)} title={t.compare.buttonTitle}>
                  {t.compare.button}
                </button>
                {!readOnly && (
                  <button className="btn" onClick={() => setShowHistory(true)} title={t.history.buttonTitle}>
                    {t.history.button}
                  </button>
                )}
                <button className="btn" onClick={() => setShowProxies(true)} title={t.proxies.buttonTitle}>
                  {t.proxies.button}
                </button>
                {adapter.hasPrices && (
                  <button className="btn" onClick={() => setShowBuyList(true)} title={t.buyList.buttonTitle}>
                    {t.buyList.button}
                  </button>
                )}
                {!readOnly && <FolderPicker deck={deck} />}
                {!readOnly && (
                  <button className="btn" onClick={() => setShowStats(true)} title={t.deckStatsModal.buttonTitle}>
                    {t.deckStatsModal.button}
                  </button>
                )}
                <button className="btn fv-fullscreen" onClick={toggleOsFullscreen} title={t.deckView.fullscreenTitle}>
                  {osFullscreen ? t.deckView.exitFullscreen : t.deckView.fullscreen}
                </button>
                {!readOnly && <DeckLockButton deck={deck} />}
              </MoreMenu>
            </>
          ) : (
            <>
              <button className="btn" onClick={handleCopy}>
                {copied ? t.common.copied : t.deckView.copyList}
              </button>
              {format && (
                <button className="btn" onClick={() => setShowExport(true)} title={t.deckView.exportTitle}>
                  {t.deckView.export}
                </button>
              )}
              {practiceButton}
              <button className="btn" onClick={() => setShowCompare(true)} title={t.compare.buttonTitle}>
                {t.compare.button}
              </button>
              {!readOnly && (
                <button className="btn" onClick={() => setShowHistory(true)} title={t.history.buttonTitle}>
                  {t.history.button}
                </button>
              )}
              <button className="btn" onClick={() => setShowProxies(true)} title={t.proxies.buttonTitle}>
                {t.proxies.button}
              </button>
              {adapter.hasPrices && (
                <button className="btn" onClick={() => setShowBuyList(true)} title={t.buyList.buttonTitle}>
                  {t.buyList.button}
                </button>
              )}
              {!readOnly && <FolderPicker deck={deck} />}
              {shareButton}
              {!readOnly && (
                <button className="btn" onClick={() => setShowStats(true)} title={t.deckStatsModal.buttonTitle}>
                  {t.deckStatsModal.button}
                </button>
              )}
              <button className="btn fv-fullscreen" onClick={toggleOsFullscreen} title={t.deckView.fullscreenTitle}>
                {osFullscreen ? t.deckView.exitFullscreen : t.deckView.fullscreen}
              </button>
              {!readOnly && <DeckLockButton deck={deck} />}
              {editButton}
            </>
          )}
        </div>
      </div>

      {!readOnly && <PairingsSyncReminder deck={deck} inset />}
      {readOnly ? <DeckPrimer deck={deck} readOnly /> : <DeckExtras deck={deck} cardsById={cardsById} />}

      <div className="fv-body">
        {sections.length === 0 ? (
          <div className="text-dim fv-empty">{t.deckView.empty}</div>
        ) : mode === 'text' ? (
          <div className="fv-text">
            {blocks.map((block, i) => (
              <pre key={i}>{block}</pre>
            ))}
          </div>
        ) : (
          sections.map((section) => (
            <section key={section.zoneId} className="fv-section">
              <h2 className="fv-section-title">
                {zoneLabel(section.label)} <span className="text-dim">({section.count})</span>
              </h2>
              {section.chips.length > 0 && (
                <div className="fv-chips">
                  {section.chips.map((chip) => (
                    <span key={chip.label} className="stat-chip">
                      {chip.label} <b>{chip.quantity}</b>
                    </span>
                  ))}
                </div>
              )}
              {mode === 'grid'
                ? section.groups.map((group) => (
                    <div key={group.category} className="fv-group">
                      {section.groups.length > 1 && (
                        <h3 className="fv-group-title">
                          {groupTitle(group.category)} <span className="text-dim">({group.count})</span>
                        </h3>
                      )}
                      <div className="fv-grid" style={{ '--fv-card-w': `${cardWidth}px` } as CSSProperties}>
                        {group.entries.map((entry) => renderCard(section.zoneId, entry))}
                      </div>
                    </div>
                  ))
                : (
                  <div className="fv-list">
                    {section.groups.map((group) => (
                      <div key={group.category} className="fv-group">
                        {section.groups.length > 1 && (
                          <h3 className="fv-group-title">
                            {groupTitle(group.category)} <span className="text-dim">({group.count})</span>
                          </h3>
                        )}
                        {group.entries.map((entry) => renderRow(section.zoneId, entry))}
                      </div>
                    ))}
                  </div>
                )}
            </section>
          ))
        )}
      </div>

      {detail && <CardDetailModal card={detail} onClose={() => setDetail(null)} />}
      {showStats && <PairingsStatsModal deck={deck} onClose={() => setShowStats(false)} />}
      {showShare && <ShareDeckModal deck={deck} onClose={() => setShowShare(false)} />}
      {showPractice && <SampleHandModal deck={deck} cardsById={cardsById} handSize={adapter.openingHandSize} onClose={() => setShowPractice(false)} />}
      {showBuyList && <BuyListModal deck={deck} cardsById={cardsById} editable={!readOnly && !deck.locked} onClose={() => setShowBuyList(false)} />}
      {showProxies && <ProxyPrintModal deck={deck} cardsById={cardsById} onClose={() => setShowProxies(false)} />}
      {showCompare && <CompareDecksModal deck={deck} cardsById={cardsById} onClose={() => setShowCompare(false)} />}
      {tagging && <CardTagsModal deck={deck} card={tagging} onClose={() => setTagging(null)} />}
      {showHistory && <DeckHistoryModal deck={deck} cardsById={cardsById} onClose={() => setShowHistory(false)} />}
      {showExport && format && <ExportModal deck={deck} format={format} cardsById={cardsById} onClose={() => setShowExport(false)} />}
    </div>
  )
}

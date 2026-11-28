import { useState, type ReactNode } from 'react'
import type { DeckStats } from '../shared/deckStats'
import type { LegalityResult } from '../shared/types'
import { formatPrice } from '../shared/collection'
import { t } from '../shared/i18n'

const OPEN_KEY = 'brewhouse.deckOverview.open'

function savedOpen(): boolean {
  try {
    return localStorage.getItem(OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function rememberOpen(open: boolean) {
  try {
    localStorage.setItem(OPEN_KEY, open ? '1' : '0')
  } catch {
    // not remembered, that's all
  }
}

interface Props {
  stats: DeckStats
  /** Null for games without a legality check. */
  legality: LegalityResult | null
  /** The full legality panel. Shown when open, and always when the deck has problems. */
  legalityPanel: ReactNode
  /** The full stats panel, shown only when open. */
  statsPanel: ReactNode
}

/**
 * A one-line summary of the deck (cards, average cost, legality, value) that opens into the
 * full stats and legality panels. Closed by default so the card list starts near the top;
 * the choice is remembered. Legality problems are never hidden.
 */
export function DeckOverview({ stats, legality, legalityPanel, statsPanel }: Props) {
  const [open, setOpen] = useState(savedOpen)
  const anyPriced = stats.totalCards > stats.price.unpricedCopies

  const toggle = () => {
    setOpen(!open)
    rememberOpen(!open)
  }

  return (
    <div className="deck-overview">
      <button className="deck-overview-bar" aria-expanded={open} title={t.deckStats.toggleTitle} onClick={toggle}>
        <span className="deck-overview-item">{t.common.cards(stats.totalCards)}</span>
        {stats.averageCost != null && <span className="deck-overview-item text-dim">{t.deckStats.avgCost(stats.averageCost.toFixed(1))}</span>}
        {legality && (
          <span className={`deck-overview-item ${legality.legal ? 'is-legal' : 'is-illegal'}`}>
            {legality.legal ? t.deckStats.legalShort : t.legality.issues(legality.issues.length)}
          </span>
        )}
        {anyPriced && <span className="deck-overview-item text-dim">≈ {formatPrice(stats.price.total)}</span>}
        <span className="deck-overview-toggle">
          📊 {t.deckStats.showStats} {open ? '▴' : '▾'}
        </span>
      </button>
      {(open || (legality && !legality.legal)) && legalityPanel}
      {open && statsPanel}
    </div>
  )
}

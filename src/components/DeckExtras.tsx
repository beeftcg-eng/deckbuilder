import { useMemo, useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import { communityGame, isCommunityGame } from '../shared/communityGames'
import { getAdapter } from '../shared/games/registry'
import { rulesForFormat } from '../shared/games/rules'
import { summarizeRecord } from '../shared/pairingsRecord'
import type { Card, Deck } from '../shared/types'
import { DeckNotes } from './DeckNotes'
import { DeckPrimer } from './DeckPrimer'
import { MatchupPlans } from './MatchupPlans'
import { PairingsRecordStrip } from './PairingsRecordStrip'
import { lazyModal } from './lazyModal'
import { t } from '../shared/i18n'

const DeckMetaCompare = lazyModal(() => import('./DeckMetaCompare'), 'DeckMetaCompare')

export type DeckExtraTab = 'results' | 'primer' | 'notes' | 'plans' | 'meta'

const STORAGE_KEY = 'brewhouse.deckExtras.tab'
const TABS: readonly DeckExtraTab[] = ['results', 'primer', 'notes', 'plans', 'meta']

function readTab(): DeckExtraTab | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return TABS.includes(v as DeckExtraTab) ? (v as DeckExtraTab) : null
  } catch {
    return null
  }
}

function writeTab(tab: DeckExtraTab | null) {
  try {
    if (tab) localStorage.setItem(STORAGE_KEY, tab)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Private window or blocked storage: it just won't be remembered.
  }
}

/**
 * The deck view's extras (Pairings results, primer, notes, sideboard plans, against the meta) as one
 * row of tabs under the header, instead of a stack of bars above the cards. One opens at a time,
 * clicking it again closes it, and the choice is remembered, so the cards start right under the
 * header for anyone who keeps them all closed. A dot or count on a tab says it has something in it.
 */
export function DeckExtras({ deck, cardsById }: { deck: Deck; cardsById: Map<string, Card> }) {
  const [active, setActive] = useState<DeckExtraTab | null>(readTab)
  const pairingsConnected = useAppStore((s) => s.pairingsConfig.connected)
  const results = useAppStore((s) => s.pairingsRecords?.[deck.id])
  const record = useMemo(() => (results?.length ? summarizeRecord(results) : null), [results])

  const hasSideboard = rulesForFormat(getAdapter(deck.gameId), deck.formatId).zones.some((z) => z.id === 'sideboard')
  const metaGame = isCommunityGame(deck.gameId) ? communityGame(deck.gameId) : null
  const hasMeta = Boolean(metaGame && (!metaGame.identityZone || deck.zones[metaGame.identityZone]?.[0]))
  const plans = deck.matchupPlans?.length ?? 0

  const tabs: { id: DeckExtraTab; label: string; badge?: string; title?: string }[] = [
    {
      id: 'results',
      label: t.deckExtras.results,
      badge: record ? `${record.wins}-${record.losses}${record.draws ? `-${record.draws}` : ''}` : undefined,
      title: pairingsConnected ? undefined : t.pairingsStrip.connectTitle,
    },
    { id: 'primer', label: t.primer.title, badge: deck.primer ? '•' : undefined },
    { id: 'notes', label: t.deckNotes.title, badge: deck.notes ? '•' : undefined },
    ...(hasSideboard ? [{ id: 'plans' as const, label: t.matchupPlans.title, badge: plans ? String(plans) : undefined }] : []),
    ...(hasMeta ? [{ id: 'meta' as const, label: t.communityLists.vsMetaHeading }] : []),
  ]
  const shown = tabs.some((tab) => tab.id === active) ? active : null

  function toggle(tab: DeckExtraTab) {
    const next = shown === tab ? null : tab
    setActive(next)
    writeTab(next)
  }

  return (
    <>
      <div className="deck-extras" role="group" aria-label={t.deckExtras.label}>
        {tabs.map((tab) => (
          <button key={tab.id} className="btn deck-extras-tab" aria-expanded={shown === tab.id} title={tab.title} onClick={() => toggle(tab.id)}>
            {tab.label}
            {tab.badge && <span className="deck-extras-badge">{tab.badge}</span>}
            <span className="text-dim deck-extras-caret" aria-hidden>
              {shown === tab.id ? '▾' : '▸'}
            </span>
          </button>
        ))}
      </div>
      {shown === 'results' && <PairingsRecordStrip deck={deck} />}
      {shown === 'primer' && <DeckPrimer deck={deck} inTab />}
      {shown === 'notes' && <DeckNotes deck={deck} inTab />}
      {shown === 'plans' && <MatchupPlans deck={deck} cardsById={cardsById} inTab />}
      {shown === 'meta' && <DeckMetaCompare deck={deck} inTab />}
    </>
  )
}

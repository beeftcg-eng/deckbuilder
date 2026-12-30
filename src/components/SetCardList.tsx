import { useMemo, useState } from 'react'
import type { Card, Collection } from '../shared/types'
import { cardPlayset, type PlaysetIndex } from '../shared/playsets'
import type { SpareGroup } from '../shared/spares'
import { t } from '../shared/i18n'
import { SpareLots } from './SpareLots'

type Show = 'all' | 'missing' | 'playset'

const PAGE_SIZE = 60

interface Props {
  cards: readonly Card[]
  collection: Collection
  index: PlaysetIndex
  owned: ReadonlyMap<string, number>
  onChange: (cardId: string, delta: number) => void
  onOpen: (card: Card) => void
  /** The card's extra copies beyond a playset, if any. */
  spareOf: (card: Card) => SpareGroup | undefined
  forTrade: ReadonlySet<string>
  onTrade: (cardIds: string[]) => void
}

/** The cards of one expansion (Collection → Sets), with the copies you own of each and what its playset still needs. */
export function SetCardList({ cards, collection, index, owned, onChange, onOpen, spareOf, forTrade, onTrade }: Props) {
  const [show, setShow] = useState<Show>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const sorted = useMemo(() => [...cards].sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }) || a.name.localeCompare(b.name)), [cards])
  const lists: Record<Show, Card[]> = {
    all: sorted,
    missing: sorted.filter((c) => !((collection[c.id] ?? 0) > 0)),
    playset: sorted.filter((c) => (cardPlayset(index, owned, c.id)?.needed ?? 0) > 0),
  }
  const visible = lists[show]
  const labels: Record<Show, string> = {
    all: t.collection.showAll(lists.all.length),
    missing: t.collection.showMissing(lists.missing.length),
    playset: t.collection.showPlayset(lists.playset.length),
  }

  return (
    <div className="col-set-cards">
      <div className="col-select-bar" role="group">
        {(['all', 'missing', 'playset'] as const).map((key) => (
          <button
            key={key}
            className={show === key ? 'btn btn-primary' : 'btn'}
            aria-pressed={show === key}
            onClick={() => {
              setShow(key)
              setLimit(PAGE_SIZE)
            }}
          >
            {labels[key]}
          </button>
        ))}
      </div>
      <div className="text-dim col-note">{t.collection.playsetNote}</div>
      {visible.length === 0 && <div className="text-dim">{t.collection.nothingMissing}</div>}
      <div className="col-list">
        {visible.slice(0, limit).map((card) => {
          const playset = cardPlayset(index, owned, card.id)
          const copies = collection[card.id] ?? 0
          const spare = copies > 0 ? spareOf(card) : undefined
          const offered = spare?.lots.every((l) => forTrade.has(l.card.id))
          return (
            <div key={card.id} className={copies > 0 ? 'col-row' : 'col-row col-row-missing'}>
              <button className="col-card-link" onClick={() => onOpen(card)} title={t.collection.details}>
                {card.imageUrlSmall ? <img className="deck-entry-thumb" src={card.imageUrlSmall} alt="" loading="lazy" /> : <span className="deck-entry-thumb" />}
                <span className="col-batch-main">
                  <span className="col-name">{card.name}</span>
                  <span className="text-dim col-meta">
                    {card.number}
                    {card.rarity ? ` · ${card.rarity}` : ''}
                  </span>
                  <span className={playset?.needed === 0 ? 'col-meta col-playset-done' : 'text-dim col-meta'}>
                    {playset ? t.collection.cardPlayset(playset.owned, playset.size, playset.needed) : t.collection.noPlayset}
                  </span>
                </span>
              </button>
              {spare && (
                <span className="col-extra">
                  <span className="col-extra-count">{t.collection.extraCopies(spare.spare)}</span>
                  <SpareLots group={spare} />
                  <button className={offered ? 'btn btn-primary' : 'btn'} disabled={offered} onClick={() => onTrade(spare.lots.map((l) => l.card.id))}>
                    {offered ? t.collection.markedForTrade : t.collection.extraAdd}
                  </button>
                </span>
              )}
              <div className="stepper">
                <button className="btn stepper-btn" disabled={copies === 0} aria-label={t.collection.removeCopy(card.name)} onClick={() => onChange(card.id, -1)}>
                  −
                </button>
                <span className="stepper-value">{copies}</span>
                <button className="btn stepper-btn" aria-label={t.collection.addCopy(card.name)} onClick={() => onChange(card.id, 1)}>
                  +
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {limit < visible.length && (
        <button className="btn" onClick={() => setLimit(limit + PAGE_SIZE)}>
          {t.browser.showMore(Math.min(PAGE_SIZE, visible.length - limit), limit, visible.length)}
        </button>
      )}
    </div>
  )
}

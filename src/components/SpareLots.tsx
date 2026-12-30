import { formatPrice } from '../shared/collection'
import type { SpareGroup } from '../shared/spares'
import { t } from '../shared/i18n'

/** What a card's extra copies should each fetch in a trade, one line per printing and price. */
export function SpareLots({ group }: { group: SpareGroup }) {
  return (
    <span className="text-dim col-lots" title={t.collection.expectedTitle}>
      {group.lots.map((lot) => (
        <span key={`${lot.card.id}|${lot.price}`}>
          {group.lots.length > 1 ? `${lot.card.setCode} ${lot.card.number} · ` : ''}
          {lot.price != null ? t.collection.lotPrice(lot.copies, formatPrice(lot.price)) : t.collection.lotNoPrice(lot.copies)}
        </span>
      ))}
    </span>
  )
}

import { useState } from 'react'
import { t } from '../shared/i18n'
import { firstSentence } from '../shared/formatText'

/**
 * A format's description under the deck name: just its first sentence, with "more" for the rest,
 * so long rotation notes don't push the card list down. Starts short for every deck.
 */
export function FormatNote({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false)
  const { lead, more } = firstSentence(text)

  return (
    <div className="format-description text-dim">
      {expanded || !more ? text : lead}
      {more && (
        <button className="format-description-toggle" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? t.deckEditor.formatLess : t.deckEditor.formatMore}
        </button>
      )}
    </div>
  )
}

import { useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import type { Deck } from '../shared/types'
import { PRIMER_MAX_LENGTH } from '../shared/markdown'
import { Markdown } from './Markdown'
import { t } from '../shared/i18n'

/**
 * A deck's primer: a guide for other players (how it plays, mulligans, matchups), written in simple
 * Markdown and shown on its share link and public page, unlike the private Notes. The owner writes it
 * with a preview; on someone else's deck it's only shown, and only when there is one.
 */
export function DeckPrimer({ deck, readOnly = false, inTab = false }: { deck: Deck; readOnly?: boolean; inTab?: boolean }) {
  const setDeckPrimer = useAppStore((s) => s.setDeckPrimer)
  const primer = deck.primer ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [openState, setOpen] = useState(readOnly && Boolean(primer))
  const open = inTab || openState

  if (readOnly && !primer) return null
  const editing = draft != null

  async function save() {
    if (draft == null) return
    await setDeckPrimer(deck.id, draft)
    setDraft(null)
    setPreview(false)
    setOpen(true)
  }

  return (
    <section className="deck-notes deck-primer">
      <div className="deck-notes-head">
        {inTab ? (
          <span />
        ) : (
          <button className="deck-notes-toggle" aria-expanded={open || editing} onClick={() => setOpen(!open)}>
            {t.primer.title} <span className="text-dim">{open || editing ? '▾' : '▸'}</span>
          </button>
        )}
        {!readOnly && !editing && (
          <button className="btn" onClick={() => setDraft(primer)}>
            {primer ? t.deckNotes.edit : t.primer.write}
          </button>
        )}
      </div>
      {editing ? (
        <>
          <div className="primer-tabs" role="group" aria-label={t.primer.title}>
            <button className="btn" aria-pressed={!preview} onClick={() => setPreview(false)}>
              {t.primer.writeTab}
            </button>
            <button className="btn" aria-pressed={preview} onClick={() => setPreview(true)}>
              {t.primer.previewTab}
            </button>
          </div>
          {preview ? (
            draft.trim() ? (
              <Markdown source={draft} idPrefix="primer-preview-" />
            ) : (
              <div className="text-dim">{t.primer.emptyPreview}</div>
            )
          ) : (
            <>
              <textarea
                className="deck-notes-text"
                autoFocus
                maxLength={PRIMER_MAX_LENGTH}
                rows={Math.min(18, Math.max(6, draft.split('\n').length + 1))}
                placeholder={t.primer.placeholder}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="text-dim primer-syntax">{t.primer.syntax}</div>
            </>
          )}
          <div className="deck-notes-actions">
            <span className="text-dim">{t.primer.public}</span>
            <button
              className="btn"
              onClick={() => {
                setDraft(null)
                setPreview(false)
              }}
            >
              {t.deckNotes.cancel}
            </button>
            <button className="btn btn-primary" onClick={() => void save()}>
              {t.deckNotes.save}
            </button>
          </div>
        </>
      ) : (
        open && (primer ? <Markdown source={primer} idPrefix={`primer-${deck.id}-`} /> : <div className="text-dim deck-notes-body">{t.primer.empty}</div>)
      )}
    </section>
  )
}

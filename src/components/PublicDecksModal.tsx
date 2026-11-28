import { Modal } from './Modal'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import { GAME_LIST, getAdapter } from '../shared/games/registry'
import { PUBLIC_MAX_OFFSET, PUBLIC_PAGE_SIZE, type PublicDeckSummary, type PublicSort } from '../shared/publicDecks'
import { formatLabel } from '../shared/formatText'
import { sendBugReport } from '../shared/bugReport'
import { DEFAULT_PAWMODORO_ANON_KEY, DEFAULT_PAWMODORO_URL } from '../shared/pawmodoroDefaults'
import type { GameId } from '../shared/types'
import { DeckIcon } from './DeckIcon'
import { LikeButton } from './LikeButton'
import { ServerUpdateNote } from './ServerUpdateNote'
import { t } from '../shared/i18n'

/** The card a deck is built around, per game: the filter offers these by name (any printing). */
const KEY_CATEGORY: Partial<Record<GameId, string>> = { riftbound: 'Legend', onepiece: 'Leader' }

/**
 * 🌍 Public decks: decks people listed from their Share window, for any game, newest or most liked,
 * searchable by name and (Riftbound, One Piece) filtered by Legend / Leader. Opening one shows it
 * through its share link, where it can be copied. Pages of 24, names and counts only.
 */
export function PublicDecksModal({ gameId: initialGame, onClose }: { gameId: GameId; onClose: () => void }) {
  const [gameId, setGameId] = useState<GameId>(initialGame)
  const catalog = useAppStore((s) => s.catalogs[gameId])
  const loadCatalog = useAppStore((s) => s.loadCatalog)
  const syncMeta = useAppStore((s) => s.syncMeta)
  const openSharedLink = useAppStore((s) => s.openSharedLink)
  const formats = useAppStore((s) => s.formats[gameId])

  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<PublicSort>('new')
  const [keyName, setKeyName] = useState('')
  const [decks, setDecks] = useState<PublicDeckSummary[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [reported, setReported] = useState<Set<string>>(new Set())
  const request = useRef(0)

  useEffect(() => {
    if (!catalog && (syncMeta[gameId]?.count ?? 0) > 0) void loadCatalog(gameId)
  }, [catalog, gameId, loadCatalog, syncMeta])

  // Typing waits a moment before asking, so each keystroke isn't a request.
  useEffect(() => {
    const id = setTimeout(() => setQuery(search), 400)
    return () => clearTimeout(id)
  }, [search])

  const keyCards = useMemo(() => {
    const category = KEY_CATEGORY[gameId]
    if (!category || !catalog) return new Map<string, string[]>()
    const byName = new Map<string, string[]>()
    for (const card of catalog.cards) if (card.category === category) byName.set(card.name, [...(byName.get(card.name) ?? []), card.id])
    return new Map([...byName].sort((a, b) => a[0].localeCompare(b[0])))
  }, [catalog, gameId])

  async function load(offset: number) {
    const ticket = ++request.current
    setLoading(true)
    setError(null)
    try {
      const page = await window.api.pawmodoro.publicDecks({ gameId, keyCardIds: keyName ? (keyCards.get(keyName) ?? []) : null, search: query, sort, offset })
      if (ticket !== request.current) return
      setDecks((prev) => (offset === 0 ? page : [...prev, ...page]))
      setMore(page.length === PUBLIC_PAGE_SIZE && offset + PUBLIC_PAGE_SIZE <= PUBLIC_MAX_OFFSET)
    } catch (err) {
      if (ticket === request.current) setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (ticket === request.current) setLoading(false)
    }
  }

  useEffect(() => {
    void load(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload when the filters change
  }, [gameId, query, sort, keyName])

  function open(deck: PublicDeckSummary) {
    onClose()
    void openSharedLink(deck.token)
  }

  async function report(deck: PublicDeckSummary) {
    if (!confirm(t.publicDecks.reportConfirm(deck.name))) return
    try {
      await sendBugReport(DEFAULT_PAWMODORO_URL, DEFAULT_PAWMODORO_ANON_KEY, {
        message: `Public deck reported: “${deck.name}” (${deck.token})`,
        contact: '',
        context: { kind: 'public_deck', token: deck.token, gameId },
      })
      setReported(new Set(reported).add(deck.token))
    } catch (err) {
      setError(t.publicDecks.reportFailed(err instanceof Error ? err.message : String(err)))
    }
  }

  const formatName = (formatId: string | null) => {
    const f = (formats ?? getAdapter(gameId).defaultFormats).find((x) => x.id === formatId)
    return f ? formatLabel(gameId, f) : null
  }

  return (
    <Modal label={t.publicDecks.title} className="public-decks-modal" onClose={onClose}>
      <div className="modal-header">
        <span>{t.publicDecks.title}</span>
        <button className="btn" onClick={onClose}>
          {t.common.close}
        </button>
      </div>
      <p className="text-dim public-decks-intro">{t.publicDecks.intro}</p>
      <ServerUpdateNote version={4} />

      <div className="public-decks-filters">
        <select value={gameId} aria-label={t.publicDecks.game} onChange={(e) => {
          setGameId(e.target.value as GameId)
          setKeyName('')
        }}>
          {GAME_LIST.map((g) => (
            <option key={g.id} value={g.id}>
              {g.shortName}
            </option>
          ))}
        </select>
        <input type="search" value={search} placeholder={t.publicDecks.search} aria-label={t.publicDecks.search} onChange={(e) => setSearch(e.target.value)} />
        {keyCards.size > 0 && (
          <select value={keyName} aria-label={t.publicDecks.keyFilter(gameId)} onChange={(e) => setKeyName(e.target.value)}>
            <option value="">{t.publicDecks.anyKey(gameId)}</option>
            {[...keyCards.keys()].map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
        <div className="public-decks-sort" role="group" aria-label={t.publicDecks.sortLabel}>
          <button className="btn" aria-pressed={sort === 'new'} onClick={() => setSort('new')}>
            {t.publicDecks.newest}
          </button>
          <button className="btn" aria-pressed={sort === 'liked'} onClick={() => setSort('liked')}>
            {t.publicDecks.mostLiked}
          </button>
        </div>
      </div>

      {error && <div className="sync-error">{t.publicDecks.failed(error)}</div>}

      <ul className="public-decks-list" aria-busy={loading}>
        {decks.map((deck) => {
          const keyCard = deck.keyCardId ? catalog?.byId.get(deck.keyCardId) : undefined
          const icon = (deck.iconCardId ? catalog?.byId.get(deck.iconCardId) : undefined) ?? keyCard ?? null
          const format = formatName(deck.formatId)
          return (
            <li key={deck.token} className="public-deck-row">
              <button className="public-deck-open" onClick={() => open(deck)} title={t.publicDecks.openTitle}>
                <DeckIcon card={icon} name={deck.name} size={40} />
                <span className="public-deck-info">
                  <span className="public-deck-name">
                    {deck.name}
                    {deck.hasPrimer && (
                      <span className="public-deck-primer" title={t.publicDecks.hasPrimer}>
                        {' '}📖
                      </span>
                    )}
                  </span>
                  <span className="text-dim public-deck-meta">
                    {[keyCard?.name, format, t.common.cards(deck.cards), deck.ownerName ? t.share.sharedBy(deck.ownerName) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              </button>
              <LikeButton
                token={deck.token}
                likes={deck.likes}
                liked={deck.liked}
                onChange={(likes, liked) => setDecks((all) => all.map((d) => (d.token === deck.token ? { ...d, likes, liked } : d)))}
              />
              <button className="btn public-deck-report" disabled={reported.has(deck.token)} title={t.publicDecks.reportTitle} aria-label={t.publicDecks.reportLabel(deck.name)} onClick={() => void report(deck)}>
                {reported.has(deck.token) ? '✓' : '⚑'}
              </button>
            </li>
          )
        })}
      </ul>

      {!loading && !error && decks.length === 0 && <div className="text-dim public-decks-empty">{query || keyName ? t.publicDecks.noMatches : t.publicDecks.none(getAdapter(gameId).shortName)}</div>}
      {loading && <div className="text-dim">{t.common.loading}</div>}
      {more && !loading && (
        <button className="btn public-decks-more" onClick={() => void load(decks.length)}>
          {t.publicDecks.more}
        </button>
      )}
    </Modal>
  )
}

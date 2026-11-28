import { Modal } from './Modal'
import { useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import { getAdapter } from '../shared/games/registry'
import { rulesForFormat } from '../shared/games/rules'
import { addPackageToDeck, copiesToAdd, packageFromDeck } from '../shared/cardPackages'
import type { Card, Deck } from '../shared/types'
import { t, zoneLabel } from '../shared/i18n'

interface Props {
  deck: Deck
  cardsById: Map<string, Card>
  onClose: () => void
}

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `pkg-${Date.now()}-${Math.random().toString(36).slice(2)}`)

/** Card packages (cardPackages.ts): add a saved group of cards to this deck, or save some of its cards as one. */
export function CardPackagesModal({ deck, cardsById, onClose }: Props) {
  const allPackages = useAppStore((s) => s.settings.cardPackages)
  const saveCardPackage = useAppStore((s) => s.saveCardPackage)
  const deleteCardPackage = useAppStore((s) => s.deleteCardPackage)
  const updateDeck = useAppStore((s) => s.updateDeck)
  const zones = rulesForFormat(getAdapter(deck.gameId), deck.formatId).zones.filter((z) => !z.freeText)
  const zoneIds = zones.map((z) => z.id)
  const packages = (allPackages ?? []).filter((p) => p.gameId === deck.gameId)

  const [name, setName] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState<string | null>(null)

  const rows = zones.flatMap((zone) =>
    (deck.zones[zone.id] ?? []).flatMap((e) => {
      const card = cardsById.get(e.cardId)
      return card && e.quantity > 0 ? [{ key: `${zone.id}|${e.cardId}`, card, quantity: e.quantity, zone: zoneLabel(zone.label) }] : []
    }),
  )

  function toggle(key: string) {
    const next = new Set(picked)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    setPicked(next)
  }

  function save() {
    const pkg = packageFromDeck(deck, picked, name || t.cardPackages.untitled, newId())
    saveCardPackage(pkg)
    setPicked(new Set())
    setName('')
    setMessage(t.cardPackages.saved(pkg.name))
  }

  function add(id: string) {
    const pkg = packages.find((p) => p.id === id)
    if (!pkg) return
    const n = copiesToAdd(deck, pkg, zoneIds)
    void updateDeck((d) => addPackageToDeck(d, pkg, zoneIds), t.cardPackages.undoAdd(pkg.name))
    setMessage(n > 0 ? t.cardPackages.added(n, pkg.name) : t.cardPackages.alreadyHas(pkg.name))
  }

  return (
    <Modal label={t.cardPackages.title} className="card-packages-modal" onClose={onClose}>
      <div className="modal-header">
        <span>{t.cardPackages.title}</span>
        <button className="btn" onClick={onClose}>
          {t.common.close}
        </button>
      </div>
      <p className="text-dim card-packages-intro">{t.cardPackages.intro}</p>
      {message && (
        <div className="card-packages-message" role="status">
          {message}
        </div>
      )}

      <h3 className="card-packages-heading">{t.cardPackages.yours(getAdapter(deck.gameId).shortName)}</h3>
      {packages.length === 0 ? (
        <div className="text-dim">{t.cardPackages.none}</div>
      ) : (
        <ul className="card-packages-list">
          {packages.map((pkg) => {
            const n = copiesToAdd(deck, pkg, zoneIds)
            const names = pkg.cards.map((c) => `${c.quantity} ${cardsById.get(c.cardId)?.name ?? '?'}`).join(', ')
            return (
              <li key={pkg.id} className="card-packages-row">
                <div className="card-packages-info">
                  <strong>{pkg.name}</strong>
                  <span className="text-dim card-packages-cards" title={names}>
                    {names}
                  </span>
                </div>
                <button className="btn btn-primary" disabled={deck.locked || n === 0} onClick={() => add(pkg.id)}>
                  {n === 0 ? t.cardPackages.inDeck : t.cardPackages.add(n)}
                </button>
                <button className="btn" aria-label={t.cardPackages.deleteLabel(pkg.name)} onClick={() => deleteCardPackage(pkg.id)}>
                  🗑
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <h3 className="card-packages-heading">{t.cardPackages.saveHeading}</h3>
      {rows.length === 0 ? (
        <div className="text-dim">{t.cardPackages.emptyDeck}</div>
      ) : (
        <>
          <div className="card-packages-pick">
            {rows.map((row) => (
              <label key={row.key} className="card-packages-pick-row">
                <input type="checkbox" checked={picked.has(row.key)} onChange={() => toggle(row.key)} />
                <span>
                  {row.quantity} {row.card.name}
                </span>
                <span className="text-dim">{row.zone}</span>
              </label>
            ))}
          </div>
          <div className="card-packages-save">
            <input value={name} maxLength={80} placeholder={t.cardPackages.namePlaceholder} aria-label={t.cardPackages.nameLabel} onChange={(e) => setName(e.target.value)} />
            <button className="btn btn-primary" disabled={picked.size === 0} onClick={save}>
              {t.cardPackages.save(picked.size)}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

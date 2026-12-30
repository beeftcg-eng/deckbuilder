import { useMemo, useState, type FormEvent } from 'react'
import { useAppStore } from '../state/useAppStore'
import type { Card, GameId } from '../shared/types'
import type { SetSummary } from '../shared/setProgress'
import { GOAL_METRICS, canTargetAll, goalCards, goalProgress, type CollectionGoal, type GoalMetric } from '../shared/goals'
import { formatPrice } from '../shared/collection'
import { displayCurrency, displayRate } from '../shared/currency'
import { targetToUsd } from '../shared/priceAlerts'
import { getAdapter } from '../shared/games/registry'
import { getLanguage, t } from '../shared/i18n'
import { ProgressBar } from './ProgressBar'
import { describeGoal } from './goalText'

interface Props {
  gameId: GameId
  cards: readonly Card[]
  sets: readonly SetSummary[]
}

/** Collection → Goals: your own goals for the game, each with its progress bar. */
export function GoalsTab({ gameId, cards, sets }: Props) {
  const allGoals = useAppStore((s) => s.settings.collectionGoals)
  const collection = useAppStore((s) => s.collection)
  const details = useAppStore((s) => s.settings.collectionDetails)
  const deleteGoal = useAppStore((s) => s.deleteGoal)
  const [editing, setEditing] = useState<string | null>(null)

  const goals = useMemo(
    () => (allGoals ?? []).filter((g) => g.gameId === gameId).map((goal) => ({ goal, progress: goalProgress(goal, cards, collection, details) })),
    [allGoals, gameId, cards, collection, details],
  )

  return (
    <div className="goal-list">
      <div className="text-dim col-note">{t.goals.intro}</div>
      {editing === 'new' ? (
        <GoalForm gameId={gameId} cards={cards} sets={sets} onDone={() => setEditing(null)} />
      ) : (
        <div>
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            {t.goals.add}
          </button>
        </div>
      )}
      {goals.length === 0 && editing !== 'new' && <div className="text-dim">{t.goals.none}</div>}
      {goals.map(({ goal, progress }) => {
        if (editing === goal.id) return <GoalForm key={goal.id} goal={goal} gameId={gameId} cards={cards} sets={sets} onDone={() => setEditing(null)} />
        const what = describeGoal(goal, progress?.total)
        const show = (n: number) => (goal.metric === 'value' ? formatPrice(n) : String(n))
        return (
          <div key={goal.id} className="goal-card">
            <div className="goal-head">
              <span className="goal-title">{goal.name || what}</span>
              <button className="btn" onClick={() => setEditing(goal.id)}>
                {t.goals.edit}
              </button>
              <button className="btn" onClick={() => confirm(t.goals.removeConfirm(goal.name || what)) && deleteGoal(goal.id)}>
                {t.goals.remove}
              </button>
            </div>
            {goal.name && <div className="text-dim col-note">{what}</div>}
            {progress ? (
              <ProgressBar have={progress.have} target={progress.target} label={`${show(progress.have)} / ${show(progress.target)} (${progress.percent}%)`} left={progress.done ? undefined : t.collection.toGo(show(progress.target - progress.have))} />
            ) : (
              <div className="text-dim">{t.goals.waiting}</div>
            )}
            {goal.completedAt && <div className="col-playset-done col-note">{t.goals.done(new Date(goal.completedAt).toLocaleDateString(getLanguage(), { dateStyle: 'medium' }))}</div>}
          </div>
        )
      })}
    </div>
  )
}

function GoalForm({ goal, gameId, cards, sets, onDone }: Props & { goal?: CollectionGoal; onDone: () => void }) {
  const collection = useAppStore((s) => s.collection)
  const details = useAppStore((s) => s.settings.collectionDetails)
  const saveGoal = useAppStore((s) => s.saveGoal)
  const rate = displayRate()
  const [name, setName] = useState(goal?.name ?? '')
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? 'cards')
  const [setId, setSetId] = useState(goal?.setId ?? '')
  const [rarity, setRarity] = useState(goal?.rarity ?? '')
  const [all, setAll] = useState(goal ? goal.target == null : false)
  const [startText] = useState(() => (goal?.target == null ? '' : goal.metric === 'value' ? (goal.target * rate).toFixed(displayCurrency() === 'JPY' ? 0 : 2) : String(goal.target)))
  const [text, setText] = useState(startText)
  const [tried, setTried] = useState(false)

  const metrics = GOAL_METRICS.filter((m) => m !== 'value' || getAdapter(gameId).hasPrices)
  const rarities = useMemo(() => [...new Set(goalCards({ setId: setId || undefined }, cards).flatMap((c) => c.rarity ?? []))].sort(), [cards, setId])
  const wantsAll = all && canTargetAll(metric)
  const typed = metric === 'value' ? targetToUsd(text, rate) : /^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null
  // Only renamed: it keeps its exact target (typed amounts are rounded) and, if it was reached, stays reached.
  const unchanged = goal != null && metric === goal.metric && setId === (goal.setId ?? '') && rarity === (goal.rarity ?? '') && wantsAll === (goal.target == null) && (wantsAll || text === startText)
  const target = unchanged ? goal.target : wantsAll ? null : typed

  const scope = { metric, setId: setId || undefined, rarity: rarity || undefined }
  const progress = useMemo(
    () => goalProgress({ metric, setId: setId || undefined, rarity: rarity || undefined, target }, cards, collection, details),
    [metric, setId, rarity, target, cards, collection, details],
  )
  const total = progress?.total ?? 0
  const problem = !progress || (canTargetAll(metric) && total === 0)
    ? t.goals.noCards
    : !wantsAll && typed == null
      ? t.goals.invalid
      : canTargetAll(metric) && typed != null && !wantsAll && typed > total
        ? t.goals.tooMany(total)
        : progress.done && !unchanged
          ? t.goals.already
          : null

  function save(e: FormEvent) {
    e.preventDefault()
    setTried(true)
    if (problem) return
    saveGoal({
      id: goal?.id ?? crypto.randomUUID(),
      gameId,
      name: name.trim().slice(0, 80),
      metric,
      target,
      createdAt: goal?.createdAt ?? new Date().toISOString(),
      ...(scope.setId ? { setId: scope.setId, setName: sets.find((s) => s.setId === scope.setId)?.setName } : {}),
      ...(scope.rarity ? { rarity: scope.rarity } : {}),
      ...(unchanged && goal.completedAt ? { completedAt: goal.completedAt } : {}),
    })
    onDone()
  }

  return (
    <form className="goal-form" onSubmit={save}>
      <label className="goal-wide">
        <span className="text-dim">{t.goals.name}</span>
        <input type="text" maxLength={80} placeholder={t.goals.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        <span className="text-dim">{t.goals.count}</span>
        <select value={metric} onChange={(e) => setMetric(e.target.value as GoalMetric)}>
          {metrics.map((m) => (
            <option key={m} value={m}>
              {t.goals.metrics[m]}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-dim">{t.goals.set}</span>
        <select
          value={setId}
          onChange={(e) => {
            setSetId(e.target.value)
            setRarity('')
          }}
        >
          <option value="">{t.goals.anySet}</option>
          {sets.map((s) => (
            <option key={s.setId} value={s.setId}>
              {s.setName}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="text-dim">{t.goals.rarity}</span>
        <select value={rarity} onChange={(e) => setRarity(e.target.value)}>
          <option value="">{t.goals.anyRarity}</option>
          {rarities.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </label>
      {!wantsAll && (
        <label>
          <span className="text-dim">{metric === 'value' ? t.goals.targetValue(displayCurrency()) : t.goals.target}</span>
          <input type="text" inputMode={metric === 'value' ? 'decimal' : 'numeric'} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      {canTargetAll(metric) && (
        <label className="goal-all">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          {t.goals.all(total)}
        </label>
      )}
      {problem && (tried || problem === t.goals.already) && <div className="sync-error goal-wide">{problem}</div>}
      <div className="goal-actions goal-wide">
        <button type="submit" className="btn btn-primary">
          {t.goals.save}
        </button>
        <button type="button" className="btn" onClick={onDone}>
          {t.common.cancel}
        </button>
      </div>
    </form>
  )
}

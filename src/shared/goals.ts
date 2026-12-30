import type { Card, Collection, GameId } from './types'
import { ownedValue, type CollectionDetails } from './copyDetails'
import { cardPlayset, ownedByKey, playsetIndexOf } from './playsets'

/**
 * Custom collection goals: "own 100 different cards", "every Epic in Radiance", "a playset of the whole
 * set", "a collection worth $500". Kept with the other records (settingsItems.ts), on each device.
 */

/** What a goal counts: different cards (each printing once), complete playsets, copies, or what they're worth (USD). */
export type GoalMetric = 'cards' | 'playsets' | 'copies' | 'value'
export const GOAL_METRICS: readonly GoalMetric[] = ['cards', 'playsets', 'copies', 'value']

export interface CollectionGoal {
  id: string
  gameId: GameId
  /** Your name for it; empty shows what it counts instead. */
  name: string
  metric: GoalMetric
  /** One expansion, or every one when missing. */
  setId?: string
  /** The expansion's name when the goal was saved, for when its cards aren't loaded. */
  setName?: string
  rarity?: string
  /** How many (US dollars for 'value'). null: all there are, new cards included ('cards' and 'playsets' only). */
  target: number | null
  createdAt: string
  /** When it was reached; it's celebrated once. */
  completedAt?: string
}

export interface GoalProgress {
  have: number
  target: number
  /** 0-100, and 100 only when it's done. */
  percent: number
  done: boolean
}

/** Whether "all of them" makes sense for a metric. */
export const canTargetAll = (metric: GoalMetric) => metric === 'cards' || metric === 'playsets'

/** A share as a whole percentage that only says 100 once it's all there. */
export function percentOf(have: number, target: number): number {
  if (target <= 0) return 0
  return have >= target ? 100 : Math.max(0, Math.floor((have / target) * 100))
}

/** The cards a goal is about. */
export function goalCards(goal: Pick<CollectionGoal, 'setId' | 'rarity'>, cards: readonly Card[]): readonly Card[] {
  if (!goal.setId && !goal.rarity) return cards
  return cards.filter((c) => (!goal.setId || c.setId === goal.setId) && (!goal.rarity || c.rarity === goal.rarity))
}

/** Where a goal stands, or null when none of its cards are in the loaded card data. `cards` is the game's whole catalog. */
export function goalProgress(
  goal: Pick<CollectionGoal, 'setId' | 'rarity' | 'metric' | 'target'>,
  cards: readonly Card[],
  collection: Collection,
  details?: CollectionDetails,
): (GoalProgress & { total: number }) | null {
  const scope = goalCards(goal, cards)
  if (scope.length === 0) return null
  let have = 0
  let total = scope.length
  if (goal.metric === 'playsets') {
    const index = playsetIndexOf(cards)
    const owned = ownedByKey(index, collection)
    const seen = new Set<string>()
    for (const card of scope) {
      const key = index.keyOf.get(card.id)
      if (!key || seen.has(key)) continue
      seen.add(key)
      if (cardPlayset(index, owned, card.id)?.needed === 0) have += 1
    }
    total = seen.size
  } else {
    for (const card of scope) {
      const copies = collection[card.id] ?? 0
      if (copies <= 0) continue
      have += goal.metric === 'cards' ? 1 : goal.metric === 'copies' ? copies : ownedValue(card, copies, details?.[card.id])
    }
  }
  const target = goal.target ?? total
  return { have, target, total, percent: percentOf(have, target), done: target > 0 && have >= target }
}

/**
 * Goals reached since the last look, and the goals to save (null when nothing changed). One that's no
 * longer met (copies removed, a set that grew) counts again, except a value goal: prices drift around
 * their target every day.
 */
export function checkGoals(
  goals: readonly CollectionGoal[],
  gameId: GameId,
  cards: readonly Card[],
  collection: Collection,
  details: CollectionDetails | undefined,
  now: string,
): { reached: CollectionGoal[]; next: CollectionGoal[] | null } {
  const reached: CollectionGoal[] = []
  let changed = false
  const next = goals.map((goal) => {
    if (goal.gameId !== gameId || (goal.completedAt && goal.metric === 'value')) return goal
    const progress = goalProgress(goal, cards, collection, details)
    if (!progress || progress.done === !!goal.completedAt) return goal
    changed = true
    if (!progress.done) {
      const { completedAt: _, ...open } = goal
      return open
    }
    const done = { ...goal, completedAt: now }
    reached.push(done)
    return done
  })
  return { reached, next: changed ? next : null }
}

export interface CompletedSet {
  setId: string
  setName: string
  total: number
}

/** Expansions that going from `before` to `after` finished: every card owned at least once, and not before. */
export function setsCompleted(cards: readonly Card[], before: Collection, after: Collection): CompletedSet[] {
  const isNew = (id: string) => (after[id] ?? 0) > 0 && !((before[id] ?? 0) > 0)
  const gained = new Set(Object.keys(after).filter(isNew))
  if (gained.size === 0) return []
  const touched = new Set<string>()
  for (const card of cards) if (gained.has(card.id)) touched.add(card.setId)
  const sets = new Map<string, CompletedSet>()
  const unfinished = new Set<string>()
  for (const card of cards) {
    if (!touched.has(card.setId)) continue
    if (!((after[card.id] ?? 0) > 0)) unfinished.add(card.setId)
    const set = sets.get(card.setId)
    if (set) set.total += 1
    else sets.set(card.setId, { setId: card.setId, setName: card.setName, total: 1 })
  }
  // A "set" of one card (many promos) is finished by owning it: nothing to celebrate.
  return [...sets.values()].filter((s) => !unfinished.has(s.setId) && s.total > 1)
}

/** Only well-formed goals. */
export function sanitizeGoals(raw: unknown, gameIds: readonly string[]): CollectionGoal[] {
  if (!Array.isArray(raw)) return []
  const goals: CollectionGoal[] = []
  for (const item of raw.slice(0, 200) as unknown[]) {
    if (item == null || typeof item !== 'object') continue
    const g = item as Record<string, unknown>
    if (typeof g.id !== 'string' || !g.id || typeof g.gameId !== 'string' || !gameIds.includes(g.gameId)) continue
    const metric = GOAL_METRICS.find((m) => m === g.metric)
    if (!metric) continue
    const target = typeof g.target === 'number' && Number.isFinite(g.target) && g.target > 0 ? g.target : null
    if (target == null && !canTargetAll(metric)) continue
    const text = (value: unknown) => (typeof value === 'string' && value ? value.slice(0, 200) : undefined)
    const setId = text(g.setId)
    const setName = text(g.setName)
    const rarity = text(g.rarity)
    const completedAt = text(g.completedAt)
    goals.push({
      id: g.id,
      gameId: g.gameId as GameId,
      name: text(g.name) ?? '',
      metric,
      target,
      createdAt: text(g.createdAt) ?? new Date().toISOString(),
      ...(setId ? { setId } : {}),
      ...(setName ? { setName } : {}),
      ...(rarity ? { rarity } : {}),
      ...(completedAt ? { completedAt } : {}),
    })
  }
  return goals
}

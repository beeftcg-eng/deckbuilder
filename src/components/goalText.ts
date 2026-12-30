import { formatPrice } from '../shared/collection'
import type { CollectionGoal } from '../shared/goals'
import { t } from '../shared/i18n'

/** What a goal asks for: "All 24 different cards · Radiance · Epic". `total` fills in an "all of them" goal. */
export function describeGoal(goal: CollectionGoal, total?: number): string {
  const amount = goal.metric === 'value' ? formatPrice(goal.target ?? 0) : String(goal.target ?? total ?? '')
  return [t.goals.describe(goal.metric, goal.target == null, amount).replace(/\s+/g, ' ').trim(), goal.setName, goal.rarity].filter(Boolean).join(' · ')
}

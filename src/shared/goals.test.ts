import { describe, expect, it } from 'vitest'
import { checkGoals, goalProgress, percentOf, sanitizeGoals, setsCompleted, type CollectionGoal } from './goals'
import { makeCard } from './testFixtures'

const a = makeCard('mtg', { name: 'A', setId: 's1', rarity: 'rare', price: 2, foilPrice: 10 })
const b = makeCard('mtg', { name: 'B', setId: 's1', rarity: 'common', price: 1 })
const c = makeCard('mtg', { name: 'C', setId: 's2', rarity: 'rare', price: 5 })
const promo = makeCard('mtg', { name: 'P', setId: 's3' })
const cards = [a, b, c, promo]
const goal = (patch: Partial<CollectionGoal>): CollectionGoal => ({ id: 'g', gameId: 'mtg', name: '', metric: 'cards', target: null, createdAt: '2026-12-30', ...patch })

describe('goalProgress', () => {
  it('counts different cards, playsets, copies and value within its set and rarity', () => {
    const owned = { [a.id]: 4, [b.id]: 1 }
    expect(goalProgress(goal({ setId: 's1' }), cards, owned)).toMatchObject({ have: 2, target: 2, percent: 100, done: true })
    expect(goalProgress(goal({ rarity: 'rare' }), cards, owned)).toMatchObject({ have: 1, target: 2, percent: 50, done: false })
    expect(goalProgress(goal({ setId: 's1', metric: 'playsets' }), cards, owned)).toMatchObject({ have: 1, target: 2 })
    expect(goalProgress(goal({ metric: 'copies', target: 10 }), cards, owned)).toMatchObject({ have: 5, percent: 50 })
    expect(goalProgress(goal({ metric: 'value', target: 20 }), cards, owned, { [a.id]: [{ finish: 'foil', condition: 'NM', quantity: 1 }] })).toMatchObject({ have: 17, done: false })
  })
  it('is null when none of its cards are loaded', () => {
    expect(goalProgress(goal({ setId: 'gone' }), cards, {})).toBeNull()
  })
  it('never rounds up to 100%', () => {
    expect(percentOf(299, 300)).toBe(99)
    expect(percentOf(300, 300)).toBe(100)
  })
})

describe('checkGoals', () => {
  const check = (goals: CollectionGoal[], collection: Record<string, number>) => checkGoals(goals, 'mtg', cards, collection, undefined, 'now')
  it('reports a goal once, and again only after it was lost', () => {
    const first = check([goal({ setId: 's1' })], { [a.id]: 1, [b.id]: 1 })
    expect(first.reached).toHaveLength(1)
    expect(first.next?.[0].completedAt).toBe('now')
    expect(check(first.next!, { [a.id]: 1, [b.id]: 1 })).toEqual({ reached: [], next: null })
    const lost = check(first.next!, { [a.id]: 1 })
    expect(lost.reached).toEqual([])
    expect(lost.next?.[0].completedAt).toBeUndefined()
  })
  it('keeps a value goal reached when prices dip, and leaves other games alone', () => {
    expect(check([goal({ metric: 'value', target: 100, completedAt: 'then' })], {}).next).toBeNull()
    expect(check([goal({ gameId: 'pokemon', target: 1 })], { [a.id]: 1 })).toEqual({ reached: [], next: null })
  })
})

describe('setsCompleted', () => {
  it('reports only the set this change finished', () => {
    expect(setsCompleted(cards, { [a.id]: 1 }, { [a.id]: 1, [b.id]: 1 })).toMatchObject([{ setId: 's1', total: 2 }])
    expect(setsCompleted(cards, { [a.id]: 1, [b.id]: 1 }, { [a.id]: 2, [b.id]: 1 })).toEqual([])
    expect(setsCompleted(cards, {}, { [a.id]: 1 })).toEqual([])
  })
  it('ignores one-card sets', () => {
    expect(setsCompleted(cards, {}, { [promo.id]: 1 })).toEqual([])
  })
})

describe('sanitizeGoals', () => {
  it('keeps good goals and drops the rest', () => {
    const good = goal({ setId: 's1', setName: 'One', target: 5, completedAt: 'x' })
    expect(sanitizeGoals([good, { ...good, metric: 'nope' }, { ...good, gameId: 'chess' }, { ...good, metric: 'value', target: null }, null], ['mtg'])).toEqual([good])
    expect(sanitizeGoals('x', ['mtg'])).toEqual([])
  })
})

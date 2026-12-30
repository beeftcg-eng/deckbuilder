import { describe, expect, it } from 'vitest'
import { buildPlaysetIndex, cardPlayset, ownedByKey, setPlaysets } from './playsets'
import { makeCard } from './testFixtures'

describe('playsets', () => {
  const ahri = makeCard('riftbound', { name: 'Ahri - Alluring', setId: 'ogn' })
  const ahriAlt = makeCard('riftbound', { name: 'Ahri - Alluring (Alternate Art)', setId: 'ogn' })
  const legend = makeCard('riftbound', { name: 'Jinx - Loose Cannon', category: 'Legend', setId: 'ogn' })
  const rune = makeCard('riftbound', { name: 'Fury Rune', category: 'Rune', setId: 'ogn' })
  const index = buildPlaysetIndex([ahri, ahriAlt, legend, rune])

  it('counts printings together, uses each card’s own limit, and leaves out cards without one', () => {
    const owned = ownedByKey(index, { [ahri.id]: 1, [ahriAlt.id]: 1, [legend.id]: 1, [rune.id]: 12 })
    expect(cardPlayset(index, owned, ahri.id)).toEqual({ owned: 2, size: 3, needed: 1 })
    expect(cardPlayset(index, owned, ahriAlt.id)).toEqual({ owned: 2, size: 3, needed: 1 })
    expect(cardPlayset(index, owned, legend.id)).toEqual({ owned: 1, size: 1, needed: 0 })
    expect(cardPlayset(index, owned, rune.id)).toBeNull()
    expect(setPlaysets(index, owned, 'ogn')).toEqual({ total: 2, complete: 1, copiesNeeded: 1 })
  })

  it('needs everything when nothing is owned, and never less than zero', () => {
    expect(setPlaysets(index, ownedByKey(index, {}), 'ogn')).toEqual({ total: 2, complete: 0, copiesNeeded: 4 })
    expect(setPlaysets(index, ownedByKey(index, { [ahri.id]: 9, [legend.id]: 2 }), 'ogn')).toEqual({ total: 2, complete: 2, copiesNeeded: 0 })
    expect(setPlaysets(index, new Map(), 'nope')).toEqual({ total: 0, complete: 0, copiesNeeded: 0 })
  })

  it('counts a reprint in another set towards both sets', () => {
    const a = makeCard('mtg', { name: 'Lightning Bolt', setId: 'm10' })
    const b = makeCard('mtg', { name: 'Lightning Bolt', setId: '2xm' })
    const mtg = buildPlaysetIndex([a, b])
    const owned = ownedByKey(mtg, { [a.id]: 3, [b.id]: 1 })
    expect(setPlaysets(mtg, owned, 'm10')).toEqual({ total: 1, complete: 1, copiesNeeded: 0 })
    expect(setPlaysets(mtg, owned, '2xm')).toEqual({ total: 1, complete: 1, copiesNeeded: 0 })
  })
})

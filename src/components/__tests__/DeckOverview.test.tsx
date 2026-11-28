// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DeckOverview } from '../DeckOverview'
import { FormatNote } from '../FormatNote'
import { firstSentence } from '../../shared/formatText'
import { MoreMenu } from '../MoreMenu'
import { computeDeckStats } from '../../shared/deckStats'
import { makeCard, makeDeck } from '../../shared/testFixtures'
import { t } from '../../shared/i18n'
import type { LegalityResult } from '../../shared/types'

const OPEN_KEY = 'brewhouse.deckOverview.open'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

function stats() {
  const card = makeCard('onepiece', { name: 'Crew', category: 'Character', cost: '2' })
  return computeDeckStats(makeDeck('onepiece', { main: [[card, 4]] }), new Map([[card.id, card]]))
}

const legal: LegalityResult = { legal: true, issues: [] }
const illegal: LegalityResult = { legal: false, issues: [{ severity: 'error', message: 'Too few cards' }] }

function renderOverview(legality: LegalityResult | null) {
  render(
    <DeckOverview
      stats={stats()}
      legality={legality}
      legalityPanel={<div>legality panel</div>}
      statsPanel={<div>stats panel</div>}
    />,
  )
}

describe('Deck overview bar', () => {
  it('starts closed, showing just the summary', () => {
    renderOverview(legal)
    expect(screen.getByText(t.common.cards(4))).toBeTruthy()
    expect(screen.getByText(t.deckStats.legalShort)).toBeTruthy()
    expect(screen.queryByText('stats panel')).toBeNull()
    expect(screen.queryByText('legality panel')).toBeNull()
  })

  it('opens into the full panels and remembers it', () => {
    renderOverview(legal)
    fireEvent.click(screen.getByRole('button', { expanded: false }))
    expect(screen.getByText('stats panel')).toBeTruthy()
    expect(screen.getByText('legality panel')).toBeTruthy()
    expect(localStorage.getItem(OPEN_KEY)).toBe('1')
    cleanup()
    renderOverview(legal)
    expect(screen.getByText('stats panel')).toBeTruthy()
  })

  it('never hides legality problems, even closed', () => {
    renderOverview(illegal)
    expect(screen.getByText(t.legality.issues(1))).toBeTruthy()
    expect(screen.getByText('legality panel')).toBeTruthy()
    expect(screen.queryByText('stats panel')).toBeNull()
  })

  it('leaves legality out for games without a check', () => {
    renderOverview(null)
    expect(screen.queryByText(t.deckStats.legalShort)).toBeNull()
  })
})

describe('Format note', () => {
  it('splits off the first sentence', () => {
    expect(firstSentence('Block 2 onward. New sets count.')).toEqual({ lead: 'Block 2 onward.', more: true })
    expect(firstSentence('Just one sentence.')).toEqual({ lead: 'Just one sentence.', more: false })
    expect(firstSentence('No full stop')).toEqual({ lead: 'No full stop', more: false })
  })

  it('shows the rest on "more"', () => {
    render(<FormatNote text="First part. Second part." />)
    expect(screen.queryByText(/Second part/)).toBeNull()
    fireEvent.click(screen.getByText(t.deckEditor.formatMore))
    expect(screen.getByText(/Second part/)).toBeTruthy()
  })
})

describe('More menu', () => {
  it('opens, closes after a choice, and closes on Escape', () => {
    let clicked = 0
    render(
      <MoreMenu label="More" badge={{ count: 3, label: ', 3 to wishlist' }}>
        <button onClick={() => clicked++}>Duplicate</button>
      </MoreMenu>,
    )
    const toggle = screen.getByRole('button', { name: /More/ })
    expect(toggle.textContent).toContain('3')
    fireEvent.click(toggle)
    fireEvent.click(screen.getByText('Duplicate'))
    expect(clicked).toBe(1)
    expect(screen.queryByText('Duplicate')).toBeNull()
    fireEvent.click(toggle)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Duplicate')).toBeNull()
  })

  it('has no badge when there is nothing to count', () => {
    render(
      <MoreMenu label="More" badge={{ count: 0, label: '' }}>
        <button>Duplicate</button>
      </MoreMenu>,
    )
    expect(screen.getByRole('button', { name: /More/ }).querySelector('.more-menu-badge')).toBeNull()
  })
})

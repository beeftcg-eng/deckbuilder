import { useEffect, useRef } from 'react'
import { useAppStore } from '../state/useAppStore'
import type { MobileView } from '../components/MobileNav'

/**
 * The phone's Back button (or swipe): closes the window on top, then the menu, then goes to the screen
 * before this one, and only leaves the app from the first screen. Without it, Back closed the app from
 * anywhere, since the app is one page.
 *
 * Every open window, and every screen left behind, has one browser history entry, so each Back uses up
 * one and closes one thing. When something is closed on screen instead, its entry is taken back out.
 * The entries hold nothing but their depth: what to go back to is kept here.
 */

type PanelName = 'myDecks' | 'collection' | 'wishlist' | 'trade' | 'binders' | null

interface Screen {
  panel: PanelName
  view: MobileView
  deckId: string | null
  viewing: boolean
}

const PHONE = '(max-width: 860px)'
/** Everything that covers the screen. Of the first three, the last one in the page is on top. */
const WINDOWS = '.modal-overlay, .image-viewer, .scanner-layer'
const LAYERS = `${WINDOWS}, .more-menu-list, .tour-layer, .shared-deck-layer, .sidebar-wrap.mobile-open`
const MAX_SCREENS = 20

const same = (a: Screen, b: Screen) => a.panel === b.panel && a.view === b.view && a.deckId === b.deckId && a.viewing === b.viewing
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))

/** Closes what's on top. False when nothing covers the screen. */
function closeTopLayer(closeMenu: () => void): boolean {
  const windows = document.querySelectorAll<HTMLElement>(WINDOWS)
  const top = windows[windows.length - 1]
  const store = useAppStore.getState()
  if (document.querySelector('.tour-layer')) store.setShowTour(false)
  else if (top?.classList.contains('scanner-layer')) store.setShowScanner(false)
  else if (top) top.click()
  else if (document.querySelector('.more-menu-list')) escape()
  else if (document.querySelector('.shared-deck-layer')) store.closeSharedDeck()
  else if (document.querySelector('.sidebar-wrap.mobile-open')) closeMenu()
  else return false
  return true
}

export function useBackButton(options: { view: MobileView; setView: (view: MobileView) => void; closeMenu: () => void }): void {
  const latest = useRef(options)
  const schedule = useRef(() => {})
  useEffect(() => {
    latest.current = options
    schedule.current()
  })

  useEffect(() => {
    if (!__WEB__ || typeof matchMedia !== 'function' || typeof MutationObserver !== 'function' || !matchMedia(PHONE).matches) return

    const depthNow = () => (history.state as { depth?: number } | null)?.depth ?? 0
    /** Screens to go back to, oldest first. */
    const trail: Screen[] = []
    let current: Screen | null = null
    /** Waiting for a history.go() of our own to land; its popstate isn't the Back button. */
    let trimming = false
    let restoring = false
    let touched = false
    let timer: ReturnType<typeof setTimeout> | undefined

    function screenNow(): Screen {
      const s = useAppStore.getState()
      const panel: PanelName = s.showMyDecks ? 'myDecks' : s.showCollection ? 'collection' : s.showWishlist ? 'wishlist' : s.showTrade ? 'trade' : s.showBinders ? 'binders' : null
      // A panel fills the screen: which deck is behind it makes no difference.
      if (panel) return { panel, view: 'cards', deckId: null, viewing: false }
      const viewing = s.deckViewing && s.currentDeckId != null
      return { panel, view: viewing ? 'deck' : latest.current.view, deckId: s.currentDeckId, viewing }
    }

    function follow() {
      const next = screenNow()
      // Until the first tap, a change is the app starting up (opening your last deck), not you moving around.
      if (touched && current && !same(current, next)) {
        // Back on a screen already visited: forget the loop, so Back never goes round in circles.
        const visited = trail.findIndex((s) => same(s, next))
        if (visited >= 0) trail.length = visited
        else if (!restoring) trail.push(current)
        if (trail.length > MAX_SCREENS) trail.shift()
      }
      current = next
      restoring = false
    }

    /** One history entry per layer and per screen behind this one. */
    function sync() {
      if (trimming) return
      follow()
      const wanted = trail.length + document.querySelectorAll(LAYERS).length
      const depth = depthNow()
      if (wanted < depth) {
        trimming = true
        history.go(wanted - depth)
      } else for (let d = depth + 1; d <= wanted; d++) history.pushState({ depth: d }, '')
    }

    // Opening something can take a few renders: wait for them, so it counts once.
    function later() {
      clearTimeout(timer)
      timer = setTimeout(sync, 60)
    }

    function restore(screen: Screen) {
      const s = useAppStore.getState()
      restoring = true
      const deck = screen.deckId ? s.decks.find((d) => d.id === screen.deckId) : undefined
      if (screen.panel === 'myDecks') s.setShowMyDecks(true)
      else if (screen.panel === 'collection') s.setShowCollection(true)
      else if (screen.panel === 'wishlist') s.setShowWishlist(true)
      else if (screen.panel === 'trade') s.setShowTrade(true)
      else if (screen.panel === 'binders') s.setShowBinders(true)
      else {
        s.setShowMyDecks(false)
        s.setShowCollection(false)
        s.setShowWishlist(false)
        s.setShowTrade(false)
        s.setShowBinders(false)
        if (deck && deck.id !== s.currentDeckId) s.openDeck(deck.id)
        s.setDeckViewing(screen.viewing && deck !== undefined)
        // After the effects that land an opened deck on the Deck tab.
        setTimeout(() => latest.current.setView(screen.view), 0)
      }
      later()
    }

    function onPopState() {
      if (trimming) {
        trimming = false
        later()
        return
      }
      if (!closeTopLayer(latest.current.closeMenu)) {
        const previous = trail.pop()
        if (previous) restore(previous)
      }
      later()
    }

    const observer = new MutationObserver(later)
    observer.observe(document.body, { childList: true })
    // Menus open inside the page rather than on top of it.
    const onClick = () => {
      if (!touched) {
        // Runs before the tap does anything: this is the screen it leaves.
        touched = true
        current = screenNow()
      }
      later()
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onPopState)
    const unsubscribe = useAppStore.subscribe(later)
    schedule.current = later
    later()
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      unsubscribe()
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', onPopState)
      schedule.current = () => {}
    }
  }, [])
}

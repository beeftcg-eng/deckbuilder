import { useSyncExternalStore } from 'react'

/** The phone layout's breakpoint, the same as src/styles/15-mobile.css. */
const QUERY = '(max-width: 860px)'

function subscribe(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {}
  const list = matchMedia(QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}

/** True on a phone-width screen, where a few screens put their less-used buttons in a menu. Never true in the desktop app. */
export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, () => typeof matchMedia === 'function' && matchMedia(QUERY).matches)
}

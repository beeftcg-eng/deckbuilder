import { useState } from 'react'
import { useAppStore } from '../state/useAppStore'
import { t } from '../shared/i18n'

/** ♥ on a public deck (publicDecks.ts): likes or un-likes it when signed in; just the count otherwise. */
export function LikeButton({ token, likes, liked, onChange }: { token: string; likes: number; liked: boolean; onChange?: (likes: number, liked: boolean) => void }) {
  const connected = useAppStore((s) => s.pawmodoroConfig.connected)
  const [state, setState] = useState({ likes, liked })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    const like = !state.liked
    setBusy(true)
    setError(null)
    // Show it at once; the server's count replaces the guess.
    setState({ likes: state.likes + (like ? 1 : -1), liked: like })
    try {
      const n = await window.api.pawmodoro.likeDeck(token, like)
      setState({ likes: n, liked: like })
      onChange?.(n, like)
    } catch (err) {
      setState(state)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      className={`btn like-btn${state.liked ? ' liked' : ''}`}
      aria-pressed={state.liked}
      disabled={!connected || busy}
      title={error ? t.publicDecks.likeFailed(error) : connected ? (state.liked ? t.publicDecks.unlike : t.publicDecks.like) : t.publicDecks.logInToLike}
      aria-label={t.publicDecks.likesLabel(state.likes, state.liked)}
      onClick={() => void toggle()}
    >
      {state.liked ? '♥' : '♡'} {state.likes}
    </button>
  )
}

import { useAppStore } from '../state/useAppStore'
import { t } from '../shared/i18n'
import { goalProgress } from '../shared/goals'
import { describeGoal } from './goalText'
import { Modal } from './Modal'

const COLORS = ['#ff5d73', '#ffc53d', '#3ddc97', '#4da3ff', '#b57bff']
const PIECES = Array.from({ length: 28 }, (_, i) => ({ left: `${(i * 37) % 100}%`, background: COLORS[i % COLORS.length], animationDelay: `-${((i * 53) % 260) / 100}s` }))

/** The party when you finish an expansion or reach a goal, wherever in the app the last card was added. One at a time. */
export function CelebrationModal() {
  const next = useAppStore((s) => s.celebrations[0])
  const dismiss = useAppStore((s) => s.dismissCelebration)
  if (!next) return null
  const title = next.kind === 'set' ? t.celebration.setTitle : t.celebration.goalTitle
  let text: string
  if (next.kind === 'set') text = t.celebration.setText(next.setName, next.total)
  else {
    const { catalogs, collection } = useAppStore.getState()
    const total = goalProgress(next.goal, catalogs[next.goal.gameId]?.cards ?? [], collection)?.total
    text = t.celebration.goalText(next.goal.name || describeGoal(next.goal, total))
  }
  return (
    <Modal label={title} className="celebration-modal" overlayClassName="celebration-overlay" onClose={dismiss}>
      <div className="confetti" aria-hidden="true">
        {PIECES.map((style, i) => (
          <span key={i} style={style} />
        ))}
      </div>
      <div className="celebration-trophy" aria-hidden="true">
        {next.kind === 'set' ? '🏆' : '🎯'}
      </div>
      <h2>{title}</h2>
      <p>{text}</p>
      <button className="btn btn-primary" onClick={dismiss}>
        {t.celebration.ok}
      </button>
    </Modal>
  )
}

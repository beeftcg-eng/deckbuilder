import { percentOf } from '../shared/goals'

interface Props {
  have: number
  target: number
  label: string
  /** What's left, on the right. */
  left?: string
  slim?: boolean
}

/** A labelled progress bar: an expansion's cards and playsets, or a goal. */
export function ProgressBar({ have, target, label, left, slim }: Props) {
  const percent = percentOf(have, target)
  return (
    <div className="progress-line">
      <div className="text-dim progress-text">
        <span>{label}</span>
        {left && <span>{left}</span>}
      </div>
      <div className={slim ? 'progress-bar slim' : 'progress-bar'} role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className={percent === 100 ? 'progress-fill done' : 'progress-fill'} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  label: string
  title?: string
  /** A count shown on the button while the menu is closed, e.g. cards still to wishlist. */
  badge?: { count: number; label: string }
  /** The menu's buttons. Clicking any of them closes the menu. */
  children: ReactNode
  /** Just ⋯ on the button; `label` names it for screen readers. */
  iconOnly?: boolean
}

/** A button that drops down a column of more buttons; closes on Escape or a click elsewhere. */
export function MoreMenu({ label, title, badge, children, iconOnly = false }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Opens towards whichever side has room: the button can sit at either end of a wrapped row.
  const [alignLeft, setAlignLeft] = useState(false)

  useLayoutEffect(() => {
    if (!open || !ref.current || !listRef.current) return
    const button = ref.current.getBoundingClientRect()
    const width = listRef.current.offsetWidth
    setAlignLeft(button.right - width < 0 && button.left + width <= document.documentElement.clientWidth)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        ref.current?.querySelector<HTMLButtonElement>('.more-menu-btn')?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="more-menu" ref={ref}>
      <button className="btn more-menu-btn" aria-expanded={open} aria-label={iconOnly ? label : undefined} title={title} onClick={() => setOpen(!open)}>
        {iconOnly ? '⋯' : label}
        {badge && badge.count > 0 && (
          <>
            <span className="more-menu-badge" aria-hidden="true">
              {badge.count}
            </span>
            <span className="sr-only">{badge.label}</span>
          </>
        )}
        {!iconOnly && ' ▾'}
      </button>
      {open && (
        <div ref={listRef} className={`more-menu-list${alignLeft ? ' align-left' : ''}`} onClick={(e) => (e.target as HTMLElement).closest('button') && setOpen(false)}>
          {children}
        </div>
      )}
    </div>
  )
}

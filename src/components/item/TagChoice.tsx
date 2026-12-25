import type { CSSProperties } from 'react'
import './TagChoice.css'

type Props = {
  name: string
  color?: string
  selected?: boolean
  more?: 'closed' | 'open'
  partial?: boolean
  onClick: () => void
}

export default function TagChoice({
  name,
  color = '#888888',
  selected = false,
  more,
  partial = false,
  onClick
}: Props) {
  return (
    <button
      type="button"
      className={`tag-choice ${selected ? 'selected' : ''} ${partial ? 'partial' : ''}`}
      style={{ '--choice-color': color } as CSSProperties}
      aria-pressed={more ? undefined : selected}
      aria-expanded={more ? more === 'open' : undefined}
      onClick={onClick}
    >
      <span className="tag-choice-name">{name}</span>
      {more && (
        <span className="tag-choice-more" aria-hidden="true">
          {more === 'open' ? '⌄' : '›'}
        </span>
      )}
    </button>
  )
}

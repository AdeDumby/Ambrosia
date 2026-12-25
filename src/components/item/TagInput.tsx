import { useState, type KeyboardEvent } from 'react'
import { matchPathOptions } from '../../lib/tagTree'
import { foldText } from '../../shared/tags'
import './TagInput.css'

export type TagOption = { id: number; name: string }

type Props = {
  getOptions: () => TagOption[]
  onAdd: (tagId: number) => void
  onCreate?: (name: string) => void
}

const MIN_CHARS = 2

export default function TagInput({ getOptions, onAdd, onCreate }: Props) {
  const [value, setValue] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [open, setOpen] = useState(false)

  const matches =
    open && value.trim().length >= MIN_CHARS ? matchPathOptions(getOptions(), value) : []
  const highlighted = matches.length > 0 ? Math.min(picked ?? 0, matches.length - 1) : -1

  function choose(option: TagOption) {
    onAdd(option.id)
    setValue('')
    setPicked(null)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && matches.length > 0) {
      event.preventDefault()
      setPicked(
        picked === null ? Math.min(1, matches.length - 1) : (highlighted + 1) % matches.length
      )
    } else if (event.key === 'ArrowUp' && matches.length > 0) {
      event.preventDefault()
      setPicked((highlighted - 1 + matches.length) % matches.length)
    } else if (event.key === 'Tab' && highlighted >= 0 && matches[highlighted].name !== value) {
      event.preventDefault()
      setValue(matches[highlighted].name)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const wanted = value.trim()
      if (wanted === '') return

      const normalized = foldText(wanted).replace(/\s*>\s*/g, ' > ')
      const exact = getOptions().find((option) => foldText(option.name) === normalized)
      if (exact) {
        choose(exact)
      } else if (highlighted >= 0 && picked !== null) {
        choose(matches[highlighted])
      } else if (onCreate) {
        onCreate(wanted)
        setValue('')
      }
    } else if (event.key === 'Escape') {
      setValue('')
      setOpen(false)
    }
  }

  return (
    <span className="tag-input">
      <input
        className="tag-input-field"
        type="text"
        size={Math.max(value.length, 5)}
        value={value}
        placeholder="+ tag"
        aria-label="Add a tag"
        aria-expanded={matches.length > 0}
        onChange={(event) => {
          setValue(event.target.value)
          setPicked(null)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {matches.length > 0 && (
        <ul className="tag-input-menu" role="listbox">
          {matches.map((option, index) => (
            <li
              key={option.id}
              role="option"
              aria-selected={index === highlighted}
              className={index === highlighted ? 'active' : ''}
              onMouseDown={(event) => {
                event.preventDefault()
                choose(option)
              }}
            >
              {option.name}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

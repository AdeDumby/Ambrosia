import { useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { TagTree, TreeTag } from '../../lib/tagTree'
import TagChoice from '../item/TagChoice'
import './TagColumn.css'

type ColumnTag = { id: number; name: string }

type Props = {
  name: string
  color: string
  tags: ColumnTag[]
  selectedIds: Set<number>
  onToggle: (tagId: number) => void
  onCreate?: (name: string) => void
  drill?: { tree: TagTree; categoryId: number | null }
}

export default function TagColumn({
  name,
  color,
  tags,
  selectedIds,
  onToggle,
  onCreate,
  drill
}: Props) {
  const [value, setValue] = useState('')
  const [opened, setOpened] = useState<number[]>([])

  function pick(tagId: number) {
    onToggle(tagId)
    setOpened([])
  }

  function renderDrill(tag: TreeTag, depth: number) {
    if (!drill) return null
    const { tree } = drill
    const children = tree.childrenOf(tag.id)
    const selectedBelow = [...tree.withDescendants(tag.id)].some((id) => selectedIds.has(id))

    if (children.length === 0) {
      return (
        <TagChoice
          key={tag.id}
          name={tag.name}
          color={color}
          selected={selectedIds.has(tag.id)}
          onClick={() => pick(tag.id)}
        />
      )
    }

    const isOpen = opened[depth] === tag.id
    const summary = [...tree.withDescendants(tag.id)].filter((id) => selectedIds.has(id))
    return (
      <div key={tag.id} className="tag-drill">
        <TagChoice
          name={tag.name}
          color={color}
          more={isOpen ? 'open' : 'closed'}
          partial={!isOpen && selectedBelow}
          onClick={() =>
            setOpened(isOpen ? opened.slice(0, depth) : [...opened.slice(0, depth), tag.id])
          }
        />
        {!isOpen &&
          summary.map((id) => (
            <TagChoice
              key={id}
              name={tree.pathText(id)}
              color={color}
              selected
              onClick={() => onToggle(id)}
            />
          ))}
        {isOpen && (
          <div className="tag-drill-children">
            <TagChoice
              name={`${tag.name} only`}
              color={color}
              selected={selectedIds.has(tag.id)}
              onClick={() => pick(tag.id)}
            />
            {children.map((child) => renderDrill(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  function submit() {
    const wanted = value.trim()
    if (wanted === '' || !onCreate) return
    onCreate(wanted)
    setValue('')
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault()
      submit()
    } else if (event.key === 'Escape') {
      setValue('')
    }
  }

  return (
    <section className="tag-column" style={{ '--column-color': color } as CSSProperties}>
      <h2 className="tag-column-title">{name}</h2>

      <div className="tag-column-list">
        {drill
          ? drill.tree.roots(drill.categoryId).map((tag) => renderDrill(tag, 0))
          : tags.map((tag) => (
              <TagChoice
                key={tag.id}
                name={tag.name}
                color={color}
                selected={selectedIds.has(tag.id)}
                onClick={() => onToggle(tag.id)}
              />
            ))}
      </div>

      {onCreate && (
        <div className="tag-column-new">
          <input
            type="text"
            value={value}
            placeholder={`+ new ${name} tag`}
            aria-label={`New ${name} tag`}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            type="button"
            aria-label={`Add new ${name} tag`}
            disabled={value.trim() === ''}
            onClick={submit}
          >
            +
          </button>
        </div>
      )}
    </section>
  )
}

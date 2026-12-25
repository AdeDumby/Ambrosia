import { useEffect, useMemo, useRef, useState } from 'react'
import { useTagTree } from '../../hooks/useTagTree'
import { errorMessage } from '../../lib/errors'
import type { Tag } from '../../shared/types'
import { useLibrary } from '../../store/LibraryContext'
import InlineError from '../item/InlineError'
import TagColumn from './TagColumn'
import './MergeTagDialog.css'

type Props = {
  tag: Tag
  onMove: (parentId: number) => Promise<void>
  onClose: () => void
}

const UNGROUPED_COLOR = '#888888'

export default function MoveIntoTagDialog({ tag, onMove, onClose }: Props) {
  const { categories } = useLibrary()
  const tree = useTagTree()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [parentId, setParentId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    dialogRef.current?.showModal()
  }, [])

  const columns = useMemo(() => {
    const blocked = tree.withDescendants(tag.id)
    const list = (categoryId: number | null) =>
      tree
        .inDisplayOrder(categoryId)
        .filter((candidate) => !blocked.has(candidate.id))
        .map((candidate) => ({ id: candidate.id, name: tree.pathText(candidate.id) }))
    const folders = categories.map((category) => ({
      id: category.id,
      name: category.name,
      color: category.color,
      tags: list(category.id)
    }))
    folders.push({ id: -1, name: 'Ungrouped', color: UNGROUPED_COLOR, tags: list(null) })
    return folders.filter((folder) => folder.tags.length > 0)
  }, [tree, categories, tag.id])

  const parent = parentId === null ? null : (tree.byId.get(parentId) ?? null)

  async function submit() {
    if (parentId === null || busy) return
    setBusy(true)
    setError(null)
    try {
      await onMove(parentId)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog merge-dialog"
      aria-labelledby="move-into-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <h2 id="move-into-dialog-title" className="confirm-dialog-title">
        {`Put "${tag.name}" inside another tag`}
      </h2>
      <p className="confirm-dialog-message merge-dialog-hint">
        {columns.length === 0
          ? 'There is no other tag to put it inside.'
          : 'Pick the tag that will contain it. Its own sub-tags come along, and it joins the folder of that tag.'}
      </p>

      {columns.length > 0 && (
        <div className="merge-dialog-columns">
          {columns.map((column) => (
            <TagColumn
              key={column.id}
              name={column.name}
              color={column.color}
              tags={column.tags}
              selectedIds={new Set(parentId === null ? [] : [parentId])}
              onToggle={(id) => {
                setError(null)
                setParentId((current) => (current === id ? null : id))
              }}
            />
          ))}
        </div>
      )}

      {parent && (
        <p className="confirm-dialog-message merge-dialog-summary">
          {`It will be shown as ${tree.pathText(parent.id)} > ${tag.name}.`}
        </p>
      )}

      {error && <InlineError message={error} onDismiss={() => setError(null)} />}

      <div className="confirm-dialog-buttons">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={parentId === null || busy}
          onClick={() => void submit()}
        >
          Put inside
        </button>
      </div>
    </dialog>
  )
}

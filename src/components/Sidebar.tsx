import { useMemo, useRef, useState, type DragEvent, type MouseEvent, type ReactNode } from 'react'
import { errorMessage } from '../lib/errors'
import { isProtectedFolder, MAX_FOLDER_NAME } from '../shared/folders'
import type { Tag, TagCategory } from '../shared/types'
import AddField from './item/AddField'
import ColorDialog from './item/ColorDialog'
import ConfirmDialog from './item/ConfirmDialog'
import ContextMenu, { type MenuItem } from './item/ContextMenu'
import MergeTagDialog from './feature/MergeTagDialog'
import MoveIntoTagDialog from './feature/MoveIntoTagDialog'
import FolderItem from './item/FolderItem'
import InlineError from './item/InlineError'
import SegmentedControl from './item/SegmentedControl'
import TagItem from './item/TagItem'
import { isFiltering, selectTags, shouldShowTag } from '../lib/filterTags'
import { useDragAutoScroll } from '../hooks/useDragAutoScroll'
import { useTagTree } from '../hooks/useTagTree'
import { withAncestors, type TreeTag } from '../lib/tagTree'
import { useVisibleMixtapes } from '../hooks/useVisibleMixtapes'
import { useVisibleTracks } from '../hooks/useVisibleTracks'
import { useFilters, type MatchMode, type TypeFilter } from '../store/FilterContext'
import { useLibrary } from '../store/LibraryContext'
import '../styles/Sidebar.css'

const matchOptions: { value: MatchMode; label: string }[] = [
  { value: 'any', label: 'Any' },
  { value: 'all', label: 'All' }
]

const typeOptions: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'music', label: 'Music' },
  { value: 'sfx', label: 'SFX' },
  { value: 'mixtape', label: 'Mixtapes' }
]

type Menu =
  | { kind: 'tag'; x: number; y: number; tag: Tag }
  | { kind: 'folder'; x: number; y: number; folder: TagCategory }

type Deleting = { folder: TagCategory; withTags: boolean }

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`
}

function deleteMessage(deleting: Deleting, summary: { tags: number; tracks: number }): string {
  const name = `"${deleting.folder.name}"`
  if (summary.tags === 0) return `Delete the empty folder ${name}?`

  if (deleting.withTags) {
    const effect =
      summary.tracks === 0
        ? 'No track uses them.'
        : `They will be removed from ${plural(summary.tracks, 'track')}.`
    return `Delete ${name} and its ${plural(summary.tags, 'tag')}? ${effect} This cannot be undone.`
  }
  return `Delete ${name}? Its ${plural(summary.tags, 'tag')} will move to Ungrouped, and any used by no track are removed.`
}

const FOLDED_KEY = 'ambrosia.foldedFolders'

function readFoldedFolders(): ReadonlySet<string> {
  try {
    const raw = window.localStorage.getItem(FOLDED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed.filter((key) => typeof key === 'string') : [])
  } catch {
    return new Set()
  }
}

function saveFoldedFolders(keys: ReadonlySet<string>): void {
  try {
    window.localStorage.setItem(FOLDED_KEY, JSON.stringify([...keys]))
  } catch {
    void 0
  }
}

export default function Sidebar() {
  const {
    categories,
    setCategories,
    tags,
    tracks,
    moveTag,
    createFolder,
    renameFolder,
    recolorFolder,
    deleteFolder,
    refreshTracks,
    renameTag,
    mergeTags,
    setTagParent,
    createSubTag
  } = useLibrary()
  const tree = useTagTree()
  const {
    matchMode,
    setMatchMode,
    hideUnmatched,
    setHideUnmatched,
    search,
    unreviewedOnly,
    setUnreviewedOnly,
    typeFilter,
    setTypeFilter,
    tagFilters,
    cycleTagFilter,
    clearTagFilter,
    clearFilters
  } = useFilters()
  const visibleTracks = useVisibleTracks()
  const visibleMixtapes = useVisibleMixtapes()

  const [menu, setMenu] = useState<Menu | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingTagId, setEditingTagId] = useState<number | null>(null)
  const [merging, setMerging] = useState<Tag | null>(null)
  const [movingInto, setMovingInto] = useState<Tag | null>(null)
  const [addingUnder, setAddingUnder] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const [foldedFolders, setFoldedFolders] = useState<ReadonlySet<string>>(readFoldedFolders)
  const asideRef = useRef<HTMLElement>(null)
  useDragAutoScroll(asideRef)
  const [recoloring, setRecoloring] = useState<TagCategory | null>(null)
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [draggedId, setDraggedId] = useState<number | null>(null)
  const [draggedTagId, setDraggedTagId] = useState<number | null>(null)
  const [tagDropId, setTagDropId] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<{
    id: number
    position: 'before' | 'after'
  } | null>(null)

  const counts = useMemo(() => {
    const result = new Map<number, number>()
    const shown = typeFilter === 'mixtape' ? visibleMixtapes : visibleTracks
    for (const item of shown) {
      for (const id of withAncestors(
        item.tags.map((tag) => tag.id),
        tree
      )) {
        result.set(id, (result.get(id) ?? 0) + 1)
      }
    }
    return result
  }, [visibleTracks, visibleMixtapes, typeFilter, tree])

  const hiding =
    hideUnmatched &&
    isFiltering({
      typeFilter,
      unreviewedOnly,
      search,
      selection: selectTags(tagFilters, new Set(tags.map((tag) => tag.id)))
    })
  const showTag = (tag: { id: number }) => {
    for (const id of tree.withDescendants(tag.id)) {
      if (shouldShowTag(id, counts, tagFilters, hiding)) return true
    }
    return false
  }

  const deleteSummary = useMemo(() => {
    if (!deleting) return null
    const folderTagIds = new Set(
      tags.filter((tag) => tag.categoryId === deleting.folder.id).map((tag) => tag.id)
    )
    const affected = tracks.filter((track) =>
      track.tags.some((tag) => folderTagIds.has(tag.id))
    ).length
    return { tags: folderTagIds.size, tracks: affected }
  }, [deleting, tags, tracks])

  function openTagMenu(event: MouseEvent<HTMLButtonElement>, tag: Tag) {
    event.preventDefault()
    setMenu({ kind: 'tag', x: event.clientX, y: event.clientY, tag })
  }

  function openFolderMenu(event: MouseEvent<HTMLDivElement>, folder: TagCategory) {
    event.preventDefault()
    setMenu({ kind: 'folder', x: event.clientX, y: event.clientY, folder })
  }

  async function moveTagTo(tagId: number, categoryId: number | null) {
    setMenu(null)
    await moveTag(tagId, categoryId)
  }

  async function mergeInto(keep: Tag, otherId: number, name: string) {
    await mergeTags(keep.id, otherId, name)
    clearTagFilter(otherId)
  }

  async function applyColor(color: string) {
    const folder = recoloring
    setRecoloring(null)
    if (!folder) return
    try {
      await recolorFolder(folder.id, color)
    } catch {
      setCategories(await window.api.listCategories())
    }
  }

  async function confirmDelete() {
    const target = deleting
    setDeleting(null)
    if (!target) return
    setFolderError(null)
    try {
      await deleteFolder(target.folder.id, target.withTags)
    } catch {
      setFolderError('Could not delete the folder.')
      setCategories(await window.api.listCategories())
    }
  }

  function folderMenuItems(folder: TagCategory): MenuItem[] {
    if (isProtectedFolder(folder.name)) {
      return [
        { label: 'The Franchise folder cannot be changed', disabled: true, onSelect: () => {} }
      ]
    }
    return [
      {
        label: 'Recolor',
        color: folder.color,
        onSelect: () => {
          setMenu(null)
          setRecoloring(folder)
        }
      },
      {
        label: 'Rename',
        onSelect: () => {
          setMenu(null)
          setEditingId(folder.id)
        }
      },
      {
        label: 'Delete folder and its tags',
        onSelect: () => {
          setMenu(null)
          setDeleting({ folder, withTags: true })
        }
      },
      {
        label: 'Delete folder, keep tags ungrouped',
        onSelect: () => {
          setMenu(null)
          setDeleting({ folder, withTags: false })
        }
      }
    ]
  }

  function tagMenuItems(tag: Tag): MenuItem[] {
    return [
      {
        label: 'Add a sub-tag',
        onSelect: () => {
          setMenu(null)
          setCollapsed((previous) => {
            const next = new Set(previous)
            next.delete(tag.id)
            return next
          })
          setAddingUnder(tag.id)
        }
      },
      {
        label: 'Put inside another tag',
        disabled: tags.length < 2,
        onSelect: () => {
          setMenu(null)
          setMovingInto(tag)
        }
      },
      {
        label:
          tag.parentId === null ? 'Already at the top of its folder' : 'Take out of its parent tag',
        disabled: tag.parentId === null,
        onSelect: () => {
          setMenu(null)
          void setTagParent(tag.id, null)
        }
      },
      {
        label: 'Rename',
        onSelect: () => {
          setMenu(null)
          setEditingTagId(tag.id)
        }
      },
      {
        label: 'Merge with another tag',
        disabled: tags.length < 2,
        onSelect: () => {
          setMenu(null)
          setMerging(tag)
        }
      },
      ...categories.map((category) => ({
        label: category.name,
        color: category.color,
        checked: category.id === tag.categoryId,
        disabled: category.id === tag.categoryId,
        onSelect: () => moveTagTo(tag.id, category.id)
      })),
      {
        label: 'Ungrouped',
        color: '#888888',
        checked: tag.categoryId === null,
        disabled: tag.categoryId === null,
        onSelect: () => moveTagTo(tag.id, null)
      }
    ]
  }

  function canDropTag(targetId: number): boolean {
    if (draggedTagId === null || targetId === draggedTagId) return false
    const dragged = tree.byId.get(draggedTagId)
    if (!dragged || dragged.parentId === targetId) return false
    if (tree.childrenOf(targetId).length === 0) return false
    return !tree.withDescendants(draggedTagId).has(targetId)
  }

  function resetTagDrag() {
    setDraggedTagId(null)
    setTagDropId(null)
  }

  async function dropTag(event: DragEvent<HTMLDivElement>, targetId: number) {
    event.preventDefault()
    event.stopPropagation()
    const moved = draggedTagId
    const allowed = canDropTag(targetId)
    resetTagDrag()
    if (moved === null || !allowed) return
    setFolderError(null)
    try {
      await setTagParent(moved, targetId)
      setCollapsed((previous) => {
        const next = new Set(previous)
        next.delete(targetId)
        return next
      })
    } catch (failure) {
      setFolderError(errorMessage(failure))
    }
  }

  function toggleFolder(key: string) {
    setFoldedFolders((previous) => {
      const next = new Set(previous)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      saveFoldedFolders(next)
      return next
    })
  }

  const hasChosenTag = (roots: readonly TreeTag[]) =>
    roots.some((root) =>
      [...tree.withDescendants(root.id)].some((id) => tagFilters[id] !== undefined)
    )

  function toggleBranch(id: number) {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function renderBranch(tag: TreeTag, depth: number): ReactNode {
    const shownChildren = tree.childrenOf(tag.id).filter(showTag)
    const open = !collapsed.has(tag.id)
    const adding = addingUnder === tag.id
    return (
      <div key={tag.id} className="tag-branch">
        <div
          className={`tag-row ${tagDropId === tag.id ? 'drop-target' : ''} ${
            draggedTagId === tag.id ? 'dragging' : ''
          }`}
          style={{ paddingLeft: depth * 14 }}
          draggable={editingTagId !== tag.id}
          onDragStart={(event) => {
            event.stopPropagation()
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', `tag:${tag.id}`)
            setDraggedTagId(tag.id)
          }}
          onDragOver={(event) => {
            if (!canDropTag(tag.id)) return
            event.preventDefault()
            event.stopPropagation()
            event.dataTransfer.dropEffect = 'move'
            setTagDropId(tag.id)
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setTagDropId((current) => (current === tag.id ? null : current))
            }
          }}
          onDrop={(event) => void dropTag(event, tag.id)}
          onDragEnd={resetTagDrag}
        >
          {shownChildren.length > 0 || adding ? (
            <button
              type="button"
              className="tag-toggle"
              aria-expanded={open}
              aria-label={`${open ? 'Collapse' : 'Expand'} ${tag.name}`}
              onClick={() => toggleBranch(tag.id)}
            >
              {open ? '▾' : '▸'}
            </button>
          ) : (
            <span className="tag-toggle-space" aria-hidden="true" />
          )}
          <TagItem
            name={tag.name}
            count={counts.get(tag.id) ?? 0}
            state={tagFilters[tag.id]}
            editing={editingTagId === tag.id}
            onClick={() => cycleTagFilter(tag.id)}
            onDoubleClick={() => setEditingTagId(tag.id)}
            onContextMenu={(event) => openTagMenu(event, tag as Tag)}
            onSubmitName={async (next) => {
              await renameTag(tag.id, next)
              setEditingTagId(null)
            }}
            onCancelEdit={() => setEditingTagId(null)}
          />
        </div>
        {adding && open && (
          <div className="tag-add-sub" style={{ paddingLeft: (depth + 1) * 14 + 16 }}>
            <AddField
              label={`New sub-tag of ${tag.name}`}
              placeholder={`+ inside ${tag.name}`}
              onSubmit={async (name) => {
                await createSubTag(name, tag.id)
                setAddingUnder(null)
              }}
            />
          </div>
        )}
        {open && shownChildren.map((child) => renderBranch(child, depth + 1))}
      </div>
    )
  }

  function resetDrag() {
    setDraggedId(null)
    setDropTarget(null)
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, id: number) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(id))
    setDraggedId(id)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, id: number) {
    if (draggedId === null) return
    event.preventDefault()
    if (draggedId === id) {
      setDropTarget(null)
      return
    }
    const rect = event.currentTarget.getBoundingClientRect()
    const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
    setDropTarget((previous) =>
      previous && previous.id === id && previous.position === position ? previous : { id, position }
    )
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (draggedId === null || dropTarget === null) {
      resetDrag()
      return
    }

    const ids = categories.map((category) => category.id).filter((id) => id !== draggedId)
    const targetIndex = ids.indexOf(dropTarget.id)
    ids.splice(dropTarget.position === 'before' ? targetIndex : targetIndex + 1, 0, draggedId)

    setCategories(ids.flatMap((id) => categories.find((category) => category.id === id) ?? []))
    resetDrag()

    try {
      await window.api.reorderCategories(ids)
      await refreshTracks()
    } catch {
      setCategories(await window.api.listCategories())
    }
  }

  const ungroupedTags = tree.roots(null).filter(showTag)

  return (
    <aside className="sidebar" ref={asideRef}>
      <AddField label="Create folder" placeholder="+ Create folder" onSubmit={createFolder} />

      {folderError && <InlineError message={folderError} onDismiss={() => setFolderError(null)} />}

      <div className="sidebar-header">
        <button type="button" className="btn sidebar-clear" onClick={clearFilters}>
          Clear filters
        </button>
        <SegmentedControl<MatchMode>
          label="Folder match mode"
          value={matchMode}
          onChange={setMatchMode}
          options={matchOptions}
        />
      </div>

      <label className="sidebar-checkbox">
        <input
          type="checkbox"
          checked={unreviewedOnly}
          disabled={typeFilter === 'mixtape'}
          onChange={(event) => setUnreviewedOnly(event.target.checked)}
        />
        Unreviewed only
      </label>

      <label className="sidebar-checkbox">
        <input
          type="checkbox"
          checked={hideUnmatched}
          onChange={(event) => setHideUnmatched(event.target.checked)}
        />
        Hide tags not in the results
      </label>

      <SegmentedControl<TypeFilter>
        label="Track type"
        fullWidth
        value={typeFilter}
        onChange={setTypeFilter}
        options={typeOptions}
      />

      <div
        className="sidebar-folders"
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDropTarget(null)
          }
        }}
      >
        {categories.map((category) => {
          const protectedFolder = isProtectedFolder(category.name)
          const folderTags = tree.roots(category.id).filter(showTag)
          if (hiding && folderTags.length === 0) return null
          return (
            <FolderItem
              key={category.id}
              name={category.name}
              color={category.color}
              collapsed={foldedFolders.has(String(category.id))}
              marked={hasChosenTag(folderTags)}
              onToggle={() => toggleFolder(String(category.id))}
              draggable
              isDragging={draggedId === category.id}
              dropIndicator={
                dropTarget && dropTarget.id === category.id ? dropTarget.position : null
              }
              editing={editingId === category.id}
              maxNameLength={MAX_FOLDER_NAME}
              onStartEdit={protectedFolder ? undefined : () => setEditingId(category.id)}
              onSubmitName={async (name) => {
                await renameFolder(category.id, name)
                setEditingId(null)
              }}
              onCancelEdit={() => setEditingId(null)}
              onContextMenu={(event) => openFolderMenu(event, category)}
              onDragStart={(event) => handleDragStart(event, category.id)}
              onDragOver={(event) => handleDragOver(event, category.id)}
              onDrop={handleDrop}
              onDragEnd={resetDrag}
            >
              {folderTags.map((tag) => renderBranch(tag, 0))}
            </FolderItem>
          )
        })}

        {ungroupedTags.length > 0 && (
          <FolderItem
            name="Ungrouped"
            color="#888888"
            collapsed={foldedFolders.has('ungrouped')}
            marked={hasChosenTag(ungroupedTags)}
            onToggle={() => toggleFolder('ungrouped')}
          >
            {ungroupedTags.map((tag) => renderBranch(tag, 0))}
          </FolderItem>
        )}
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={menu.kind === 'tag' ? `Move "${menu.tag.name}" to` : menu.folder.name}
          items={menu.kind === 'tag' ? tagMenuItems(menu.tag) : folderMenuItems(menu.folder)}
          onClose={() => setMenu(null)}
        />
      )}

      {movingInto && (
        <MoveIntoTagDialog
          key={movingInto.id}
          tag={movingInto}
          onMove={(parentId) => setTagParent(movingInto.id, parentId)}
          onClose={() => setMovingInto(null)}
        />
      )}

      {merging && (
        <MergeTagDialog
          key={merging.id}
          tag={merging}
          onMerge={(otherId, name) => mergeInto(merging, otherId, name)}
          onClose={() => setMerging(null)}
        />
      )}

      <ColorDialog
        open={recoloring !== null}
        title={recoloring ? `Color of ${recoloring.name}` : ''}
        initial={recoloring?.color ?? '#888888'}
        onApply={applyColor}
        onCancel={() => setRecoloring(null)}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={deleting?.withTags ? 'Delete this folder and its tags?' : 'Delete this folder?'}
        message={deleting && deleteSummary ? deleteMessage(deleting, deleteSummary) : ''}
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </aside>
  )
}

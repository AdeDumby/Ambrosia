import type { DatabaseSync } from 'node:sqlite'
import {
  MAX_TAG_NAME,
  PATH_SEPARATOR,
  foldText,
  formatTagName,
  joinTagPath,
  splitTagPath
} from '../../src/shared/tags.ts'

export type Tag = {
  id: number
  name: string
  categoryId: number | null
  parentId: number | null
}

const TAG_COLUMNS = 'id, name, category_id AS categoryId, parent_id AS parentId'

function cleanTagName(raw: string, ignoreId?: number): string {
  ignoreId
  const name = formatTagName(raw)
  if (name === '') throw new Error('Give the tag a name.')
  if (name.includes(PATH_SEPARATOR)) {
    throw new Error(`A tag name can not contain "${PATH_SEPARATOR}": it separates the levels.`)
  }
  if (name.length > MAX_TAG_NAME) throw new Error(`Use at most ${MAX_TAG_NAME} characters.`)
  return name
}

function findTagId(db: DatabaseSync, name: string): number | undefined {
  const key = foldText(name)
  const rows = db.prepare('SELECT id, name FROM tag').all() as unknown as {
    id: number
    name: string
  }[]
  return rows.find((row) => foldText(row.name) === key)?.id
}

function getTagRow(db: DatabaseSync, id: number): Tag {
  const row = db.prepare(`SELECT ${TAG_COLUMNS} FROM tag WHERE id = ?`).get(id) as unknown as
    Tag | undefined
  if (!row) throw new Error('That tag does not exist.')
  return row
}

export function descendantIds(db: DatabaseSync, id: number): number[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM tag WHERE parent_id = ?
         UNION
         SELECT tag.id FROM tag JOIN sub ON tag.parent_id = sub.id
       ) SELECT id FROM sub`
    )
    .all(id) as unknown as { id: number }[]
  return rows.map((row) => row.id)
}

function putSubtreeInFolder(db: DatabaseSync, id: number, categoryId: number | null): void {
  const update = db.prepare('UPDATE tag SET category_id = ? WHERE id = ?')
  for (const child of descendantIds(db, id)) update.run(categoryId, child)
}

export function tagPath(db: DatabaseSync, id: number): string {
  const names: string[] = []
  const seen = new Set<number>()
  let current: Tag | null = getTagRow(db, id)
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    names.unshift(current.name)
    current = current.parentId === null ? null : getTagRow(db, current.parentId)
  }
  return joinTagPath(names)
}

export function createTag(
  db: DatabaseSync,
  name: string,
  categoryId: number | null,
  parentId: number | null = null
): Tag {
  const cleaned = cleanTagName(name)
  if (findTagId(db, cleaned) !== undefined) throw new Error('A tag with that name already exists.')
  const folder = parentId === null ? categoryId : getTagRow(db, parentId).categoryId
  return db
    .prepare(
      `INSERT INTO tag (name, category_id, parent_id) VALUES (?, ?, ?)
       RETURNING ${TAG_COLUMNS}`
    )
    .get(cleaned, folder, parentId) as unknown as Tag
}

export function setTagParent(db: DatabaseSync, tagId: number, parentId: number | null): void {
  const tag = getTagRow(db, tagId)
  db.exec('BEGIN')
  try {
    if (parentId === null) {
      db.prepare('UPDATE tag SET parent_id = NULL WHERE id = ?').run(tagId)
    } else {
      if (parentId === tagId || descendantIds(db, tagId).includes(parentId)) {
        throw new Error('A tag can not be put inside itself or inside one of its own sub-tags.')
      }
      const parent = getTagRow(db, parentId)
      db.prepare('UPDATE tag SET parent_id = ?, category_id = ? WHERE id = ?').run(
        parentId,
        parent.categoryId,
        tagId
      )
      putSubtreeInFolder(db, tagId, parent.categoryId)
      if (tag.categoryId !== null && parent.categoryId === null) removeEmptyLooseTags(db)
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function renameTag(db: DatabaseSync, id: number, name: string): string {
  const cleaned = cleanTagName(name)
  const existing = findTagId(db, cleaned)
  if (existing !== undefined && existing !== id) {
    throw new Error('A tag with that name already exists.')
  }
  const result = db.prepare('UPDATE tag SET name = ? WHERE id = ?').run(cleaned, id)
  if (Number(result.changes) === 0) throw new Error('That tag does not exist.')
  return cleaned
}

export function mergeTags(
  db: DatabaseSync,
  keepId: number,
  removeId: number,
  name: string,
  beforeChange?: () => void
): string {
  if (keepId === removeId) throw new Error('Choose two different tags.')
  const cleaned = cleanTagName(name)

  const found = db.prepare('SELECT id FROM tag WHERE id IN (?, ?)').all(keepId, removeId)
  if (found.length !== 2) throw new Error('That tag does not exist.')

  const taken = findTagId(db, cleaned)
  if (taken !== undefined && taken !== keepId && taken !== removeId) {
    throw new Error('A tag with that name already exists.')
  }

  if (descendantIds(db, removeId).includes(keepId)) {
    throw new Error('Move the tag out of the one you are removing first, then merge.')
  }

  beforeChange?.()

  db.exec('BEGIN')
  try {
    const keepFolder = getTagRow(db, keepId).categoryId
    db.prepare('UPDATE tag SET parent_id = ? WHERE parent_id = ?').run(keepId, removeId)
    putSubtreeInFolder(db, keepId, keepFolder)
    db.prepare(
      `INSERT OR IGNORE INTO track_tag (track_id, tag_id)
       SELECT track_id, ? FROM track_tag WHERE tag_id = ?`
    ).run(keepId, removeId)
    db.prepare('DELETE FROM track_tag WHERE tag_id = ?').run(removeId)
    db.prepare(
      `INSERT OR IGNORE INTO mixtape_tag (mixtape_id, tag_id)
       SELECT mixtape_id, ? FROM mixtape_tag WHERE tag_id = ?`
    ).run(keepId, removeId)
    db.prepare('DELETE FROM mixtape_tag WHERE tag_id = ?').run(removeId)
    db.prepare('DELETE FROM tag WHERE id = ?').run(removeId)
    db.prepare('UPDATE tag SET name = ? WHERE id = ?').run(cleaned, keepId)
    db.exec('COMMIT')
    return cleaned
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function listTags(db: DatabaseSync): Tag[] {
  const rows = db.prepare(`SELECT ${TAG_COLUMNS} FROM tag ORDER BY name`).all()
  return rows as unknown as Tag[]
}

export function tagTrack(db: DatabaseSync, trackId: number, tagId: number): void {
  db.prepare(`INSERT OR IGNORE INTO track_tag (track_id, tag_id) VALUES (?, ?)`).run(trackId, tagId)
}

export function untagTrack(db: DatabaseSync, trackId: number, tagId: number): boolean {
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM track_tag WHERE track_id = ? AND tag_id = ?').run(trackId, tagId)
    const removed = removeUnusedLooseTags(db, [tagId]) > 0
    db.exec('COMMIT')
    return removed
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function resolveTagPath(
  db: DatabaseSync,
  raw: string,
  categoryId: number | null
): { tagId: number; created: boolean } {
  const names = splitTagPath(raw)
  if (names.length === 0) throw new Error('Give the tag a name.')

  let parent: Tag | null = null
  let created = false
  for (const piece of names) {
    const name = cleanTagName(piece)
    const existingId = findTagId(db, name)
    if (existingId !== undefined) {
      const existing = getTagRow(db, existingId)
      if (parent !== null && existing.parentId !== parent.id) {
        throw new Error(
          `"${existing.name}" already exists in another place: ${tagPath(db, existing.id)}.`
        )
      }
      parent = existing
    } else {
      parent = createTag(
        db,
        name,
        parent === null ? categoryId : parent.categoryId,
        parent?.id ?? null
      )
      created = true
    }
  }
  return { tagId: (parent as Tag).id, created }
}

export function addTagToTrackByName(
  db: DatabaseSync,
  trackId: number,
  name: string,
  categoryId: number | null = null
): boolean {
  db.exec('BEGIN')
  try {
    const { tagId, created } = resolveTagPath(db, name, categoryId)
    db.prepare('INSERT OR IGNORE INTO track_tag (track_id, tag_id) VALUES (?, ?)').run(
      trackId,
      tagId
    )
    db.exec('COMMIT')
    return created
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function tagMixtape(db: DatabaseSync, mixtapeId: number, tagId: number): void {
  db.prepare('INSERT OR IGNORE INTO mixtape_tag (mixtape_id, tag_id) VALUES (?, ?)').run(
    mixtapeId,
    tagId
  )
}

export function untagMixtape(db: DatabaseSync, mixtapeId: number, tagId: number): boolean {
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM mixtape_tag WHERE mixtape_id = ? AND tag_id = ?').run(mixtapeId, tagId)
    const removed = removeUnusedLooseTags(db, [tagId]) > 0
    db.exec('COMMIT')
    return removed
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function addTagToMixtapeByName(
  db: DatabaseSync,
  mixtapeId: number,
  name: string,
  categoryId: number | null = null
): boolean {
  db.exec('BEGIN')
  try {
    const { tagId, created } = resolveTagPath(db, name, categoryId)
    db.prepare('INSERT OR IGNORE INTO mixtape_tag (mixtape_id, tag_id) VALUES (?, ?)').run(
      mixtapeId,
      tagId
    )
    db.exec('COMMIT')
    return created
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

const REMOVABLE = `category_id IS NULL
  AND NOT EXISTS (SELECT 1 FROM track_tag WHERE tag_id = tag.id)
  AND NOT EXISTS (SELECT 1 FROM mixtape_tag WHERE tag_id = tag.id)
  AND NOT EXISTS (SELECT 1 FROM tag AS child WHERE child.parent_id = tag.id)`

export function removeEmptyLooseTags(db: DatabaseSync): number {
  let total = 0
  for (;;) {
    const removed = Number(db.prepare(`DELETE FROM tag WHERE ${REMOVABLE}`).run().changes)
    if (removed === 0) return total
    total += removed
  }
}

export function setTagCategory(db: DatabaseSync, tagId: number, categoryId: number | null): void {
  db.prepare('UPDATE tag SET category_id = ?, parent_id = NULL WHERE id = ?').run(categoryId, tagId)
  putSubtreeInFolder(db, tagId, categoryId)
  if (categoryId === null) removeEmptyLooseTags(db)
}

export function removeUnusedLooseTags(db: DatabaseSync, tagIds: Iterable<number>): number {
  const find = db.prepare('SELECT parent_id AS parentId FROM tag WHERE id = ?')
  const remove = db.prepare(
    `DELETE FROM tag WHERE id = ? AND ${REMOVABLE.replace(/tag\.id/g, '?')}`
  )
  let removed = 0
  for (const start of tagIds) {
    let id: number | null = start
    while (id !== null) {
      const row = find.get(id) as unknown as { parentId: number | null } | undefined
      if (!row) break
      const changes = Number(remove.run(id, id, id, id).changes)
      if (changes === 0) break
      removed += changes
      id = row.parentId
    }
  }
  return removed
}

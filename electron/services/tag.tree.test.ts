import { DatabaseSync } from 'node:sqlite'
import { beforeEach, describe, expect, it } from 'vitest'
import { SCHEMA } from '../db/schema.ts'
import { deleteCategory } from './category.services.ts'
import {
  addTagToTrackByName,
  createTag,
  listTags,
  mergeTags,
  removeEmptyLooseTags,
  renameTag,
  setTagCategory,
  setTagParent,
  tagPath,
  untagTrack
} from './tag.services.ts'

let db: DatabaseSync
let track: number

const idOf = (name: string): number =>
  (db.prepare('SELECT id FROM tag WHERE name = ?').get(name) as unknown as { id: number }).id
const row = (name: string) =>
  db
    .prepare(
      'SELECT name, category_id AS categoryId, parent_id AS parentId FROM tag WHERE name = ?'
    )
    .get(name) as unknown as { name: string; categoryId: number | null; parentId: number | null }

beforeEach(() => {
  db = new DatabaseSync(':memory:')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(SCHEMA)
  db.exec(`INSERT INTO source_folder (id, path) VALUES (1, '/music')`)
  db.exec(`INSERT INTO tag_category (id, name) VALUES (1, 'Region'), (2, 'Mood')`)
  track = Number(
    db
      .prepare(
        `INSERT INTO track (path, filename, kind, source_folder_id) VALUES ('/a', 'a.mp3', 'music', 1)`
      )
      .run().lastInsertRowid
  )
})

describe('sub-tags', () => {
  it('puts a new sub-tag in the folder of its parent', () => {
    const europe = createTag(db, 'Europe', 1)
    const france = createTag(db, 'France', 2, europe.id)
    expect(france.parentId).toBe(europe.id)
    expect(france.categoryId).toBe(1)
    expect(tagPath(db, france.id)).toBe('Europe > France')
  })

  it('moves a tag and everything under it into another tag', () => {
    const europe = createTag(db, 'Europe', 1)
    const asia = createTag(db, 'Asia', 2)
    const france = createTag(db, 'France', 1, europe.id)
    createTag(db, 'Lyon', 1, france.id)
    setTagParent(db, france.id, asia.id)
    expect(row('France')).toMatchObject({ parentId: asia.id, categoryId: 2 })
    expect(row('Lyon')).toMatchObject({ parentId: france.id, categoryId: 2 })
    setTagParent(db, france.id, null)
    expect(row('France').parentId).toBeNull()
    expect(row('France').categoryId).toBe(2)
  })

  it('refuses to put a tag inside itself or inside its own sub-tag', () => {
    const europe = createTag(db, 'Europe', 1)
    const france = createTag(db, 'France', 1, europe.id)
    expect(() => setTagParent(db, europe.id, europe.id)).toThrow()
    expect(() => setTagParent(db, europe.id, france.id)).toThrow()
    expect(row('Europe').parentId).toBeNull()
  })

  it('takes a tag out of its parent when it moves to another folder, with its sub-tags', () => {
    const europe = createTag(db, 'Europe', 1)
    const france = createTag(db, 'France', 1, europe.id)
    createTag(db, 'Lyon', 1, france.id)
    setTagCategory(db, france.id, 2)
    expect(row('France')).toMatchObject({ parentId: null, categoryId: 2 })
    expect(row('Lyon')).toMatchObject({ parentId: france.id, categoryId: 2 })
  })

  it('does not allow ">" inside a name', () => {
    const europe = createTag(db, 'Europe', 1)
    expect(() => createTag(db, 'A > B', 1)).toThrow()
    expect(() => renameTag(db, europe.id, 'Eu>rope')).toThrow()
  })
})

describe('typing a path', () => {
  it('creates the missing levels under the right parents', () => {
    expect(addTagToTrackByName(db, track, 'region > france > lyon', 1)).toBe(true)
    expect(row('Region')).toMatchObject({ parentId: null, categoryId: 1 })
    expect(row('France').parentId).toBe(idOf('Region'))
    expect(row('Lyon').parentId).toBe(idOf('France'))
    expect(tagPath(db, idOf('Lyon'))).toBe('Region > France > Lyon')
    const tagged = db.prepare('SELECT tag_id FROM track_tag WHERE track_id = ?').all(track)
    expect(tagged).toEqual([{ tag_id: idOf('Lyon') }])
  })

  it('reuses the levels that exist, and says so when nothing is new', () => {
    addTagToTrackByName(db, track, 'Region > France', 1)
    expect(addTagToTrackByName(db, track, 'Region > France', 1)).toBe(false)
    expect(addTagToTrackByName(db, track, 'Region > France > Nice', 1)).toBe(true)
    expect(listTags(db)).toHaveLength(3)
  })

  it('refuses a name that already lives somewhere else', () => {
    addTagToTrackByName(db, track, 'Region > France', 1)
    addTagToTrackByName(db, track, 'Mood', 2)
    expect(() => addTagToTrackByName(db, track, 'Mood > France', 2)).toThrow(/already exists/)
  })
})

describe('cleaning up', () => {
  it('keeps an unused loose tag while it still has sub-tags, and removes the chain afterwards', () => {
    addTagToTrackByName(db, track, 'Loose > Deeper', null)
    expect(removeEmptyLooseTags(db)).toBe(0)
    expect(untagTrack(db, track, idOf('Deeper'))).toBe(true)
    expect(listTags(db)).toEqual([])
  })

  it('keeps the hierarchy when a folder is deleted but its tags are kept', () => {
    const europe = createTag(db, 'Europe', 1)
    const france = createTag(db, 'France', 1, europe.id)
    db.prepare('INSERT INTO track_tag (track_id, tag_id) VALUES (?, ?)').run(track, france.id)
    deleteCategory(db, 1, false)
    expect(row('France')).toMatchObject({ parentId: europe.id, categoryId: null })
    expect(row('Europe').categoryId).toBeNull()
  })
})

describe('merging', () => {
  it('moves the sub-tags of the removed tag under the kept one', () => {
    const woods = createTag(db, 'Woods', 1)
    const forest = createTag(db, 'Forest', 1)
    createTag(db, 'Pine', 1, woods.id)
    mergeTags(db, forest.id, woods.id, 'Forest')
    expect(row('Pine').parentId).toBe(forest.id)
  })

  it('refuses to merge a tag into one of its own sub-tags', () => {
    const europe = createTag(db, 'Europe', 1)
    const france = createTag(db, 'France', 1, europe.id)
    expect(() => mergeTags(db, france.id, europe.id, 'France')).toThrow()
    expect(row('Europe')).toBeDefined()
  })
})

describe('opening an older database', () => {
  it('adds the parent column and keeps the existing tags', async () => {
    const { mkdtempSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const path = await import('node:path')
    const { openDatabase } = await import('../db/database.ts')
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'ambrosia-old-')), 'old.db')
    const old = new DatabaseSync(file)
    old.exec(
      `CREATE TABLE tag_category (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, color TEXT NOT NULL DEFAULT '#888888', sort_order INTEGER NOT NULL DEFAULT 0);
       CREATE TABLE tag (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, category_id INTEGER REFERENCES tag_category(id) ON DELETE SET NULL);
       INSERT INTO tag (name) VALUES ('Old tag');`
    )
    old.close()
    const upgraded = openDatabase(file)
    expect(listTags(upgraded)).toEqual([
      { id: 1, name: 'Old tag', categoryId: null, parentId: null }
    ])
    upgraded.close()
  })
})

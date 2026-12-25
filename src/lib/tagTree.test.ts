import { describe, expect, it } from 'vitest'
import { matchesTags } from './filterTags'
import { buildTagTree, matchPathOptions, withAncestors, type TreeTag } from './tagTree'

const tag = (id: number, name: string, parentId: number | null, categoryId: number | null = 1) =>
  ({ id, name, parentId, categoryId }) satisfies TreeTag

const tags = [
  tag(1, 'Europe', null),
  tag(2, 'France', 1),
  tag(3, 'Lyon', 2),
  tag(4, 'Nice', 2),
  tag(5, 'Spain', 1),
  tag(6, 'Calm', null, 2)
]
const tree = buildTagTree(tags)

describe('tag tree', () => {
  it('gives the path of a tag with > between the levels', () => {
    expect(tree.pathText(3)).toBe('Europe > France > Lyon')
    expect(tree.pathText(6)).toBe('Calm')
    expect(tree.pathText(99, 'fallback')).toBe('fallback')
  })

  it('lists roots and children by name, and the whole tree in display order', () => {
    expect(tree.roots(1).map((t) => t.name)).toEqual(['Europe'])
    expect(tree.childrenOf(2).map((t) => t.name)).toEqual(['Lyon', 'Nice'])
    expect(tree.inDisplayOrder(1).map((t) => t.name)).toEqual([
      'Europe',
      'France',
      'Lyon',
      'Nice',
      'Spain'
    ])
  })

  it('finds a tag with everything under it, and the ancestors of a tag', () => {
    expect([...tree.withDescendants(1)].sort()).toEqual([1, 2, 3, 4, 5])
    expect([...tree.withDescendants(3)]).toEqual([3])
    expect(tree.ancestors(3)).toEqual([2, 1])
    expect([...withAncestors([3, 6], tree)].sort()).toEqual([1, 2, 3, 6])
  })

  it('does not loop on a broken parent chain', () => {
    const broken = buildTagTree([tag(1, 'A', 2), tag(2, 'B', 1)])
    expect(broken.ancestors(1).length).toBeLessThan(3)
    expect(broken.withDescendants(1).size).toBeLessThanOrEqual(2)
  })
})

describe('filtering by a parent tag', () => {
  const lyonTrack = new Set([3])
  const spainTrack = new Set([5, 6])
  const plain = new Set([6])
  const include = (ids: number[]) => ({
    included: ids,
    excluded: [] as number[]
  })
  const test = (
    item: Set<number>,
    selection: { included: number[]; excluded: number[] },
    mode: 'any' | 'all'
  ) => matchesTags(item, selection, mode, tree.withDescendants)

  it('includes the tracks of every sub-tag', () => {
    expect(test(lyonTrack, include([1]), 'any')).toBe(true)
    expect(test(lyonTrack, include([2]), 'any')).toBe(true)
    expect(test(plain, include([1]), 'any')).toBe(false)
  })

  it('needs each chosen tag, or something under it, in All mode', () => {
    expect(test(spainTrack, include([1, 6]), 'all')).toBe(true)
    expect(test(lyonTrack, include([1, 6]), 'all')).toBe(false)
    expect(test(lyonTrack, include([2, 3]), 'all')).toBe(true)
  })

  it('excludes a parent together with its sub-tags', () => {
    expect(test(lyonTrack, { included: [], excluded: [1] }, 'any')).toBe(false)
    expect(test(plain, { included: [], excluded: [1] }, 'any')).toBe(true)
  })

  it('keeps the old behaviour without the tree', () => {
    expect(matchesTags(lyonTrack, { included: [1], excluded: [] }, 'any')).toBe(false)
  })
})

describe('matchPathOptions', () => {
  const options = tags.map((t) => ({ id: t.id, name: tree.pathText(t.id) }))

  it('finds a tag by any level of its path', () => {
    expect(matchPathOptions(options, 'fra').map((o) => o.id)).toEqual([2, 3, 4])
    expect(matchPathOptions(options, 'lyon').map((o) => o.id)).toEqual([3])
    expect(matchPathOptions(options, 'europe > f').map((o) => o.id)).toEqual([2, 3, 4])
  })

  it('puts a path that starts with the text first, ignoring accents and case', () => {
    expect(matchPathOptions(options, 'EUR').map((o) => o.id)[0]).toBe(1)
    expect(matchPathOptions(options, 'zzz')).toEqual([])
    expect(matchPathOptions(options, '  ')).toEqual([])
  })
})

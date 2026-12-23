import { describe, expect, it } from 'vitest'
import { isFiltering, matchesSearch, matchesTags, selectTags, shouldShowTag } from './filterTags'

const ids = (...values: number[]) => new Set(values)

describe('selectTags', () => {
  it('separates included and excluded tags and drops unknown ones', () => {
    const result = selectTags(
      { 1: 'include', 2: 'exclude', 3: 'include', 9: 'include' },
      ids(1, 2, 3)
    )
    expect(result).toEqual({ included: [1, 3], excluded: [2] })
  })
})

describe('matchesTags', () => {
  const selection = { included: [1, 2], excluded: [9] }

  it('needs one included tag in "any" mode', () => {
    expect(matchesTags(ids(2, 5), selection, 'any')).toBe(true)
    expect(matchesTags(ids(5), selection, 'any')).toBe(false)
  })

  it('needs every included tag in "all" mode', () => {
    expect(matchesTags(ids(1, 2), selection, 'all')).toBe(true)
    expect(matchesTags(ids(1), selection, 'all')).toBe(false)
  })

  it('always rejects an excluded tag', () => {
    expect(matchesTags(ids(1, 2, 9), selection, 'any')).toBe(false)
  })

  it('lets everything through without included tags', () => {
    expect(matchesTags(ids(), { included: [], excluded: [] }, 'all')).toBe(true)
    expect(matchesTags(ids(9), { included: [], excluded: [9] }, 'any')).toBe(false)
  })
})

describe('matchesSearch', () => {
  it('needs every word, in any order', () => {
    expect(matchesSearch('rainy forest night', ['forest', 'rainy'])).toBe(true)
    expect(matchesSearch('rainy forest night', ['forest', 'cave'])).toBe(false)
    expect(matchesSearch('anything', [])).toBe(true)
  })
})

describe('hiding tags that are not in the results', () => {
  const none = { included: [], excluded: [] }
  const base = { typeFilter: 'all', unreviewedOnly: false, search: '', selection: none }
  const counts = new Map([
    [1, 3],
    [2, 1]
  ])

  it('is not filtering without a type, search, unreviewed or tag choice', () => {
    expect(isFiltering(base)).toBe(false)
    expect(isFiltering({ ...base, typeFilter: 'sfx' })).toBe(true)
    expect(isFiltering({ ...base, unreviewedOnly: true })).toBe(true)
    expect(isFiltering({ ...base, search: '  ' })).toBe(false)
    expect(isFiltering({ ...base, search: 'rain' })).toBe(true)
    expect(isFiltering({ ...base, selection: { included: [], excluded: [4] } })).toBe(true)
  })

  it('keeps every tag when not hiding', () => {
    expect(shouldShowTag(9, counts, {}, false)).toBe(true)
  })

  it('hides a tag with no result, but keeps tags with results and chosen tags', () => {
    expect(shouldShowTag(1, counts, {}, true)).toBe(true)
    expect(shouldShowTag(9, counts, {}, true)).toBe(false)
    expect(shouldShowTag(9, counts, { 9: 'include' }, true)).toBe(true)
    expect(shouldShowTag(8, counts, { 8: 'exclude' }, true)).toBe(true)
  })

  it('follows the match mode through the results it is given', () => {
    const tracks = [new Set([1, 2]), new Set([1, 3]), new Set([4])]
    const selection = { included: [1, 2], excluded: [] }
    const remaining = (mode: 'any' | 'all') => {
      const found = new Set<number>()
      for (const ids of tracks)
        if (matchesTags(ids, selection, mode)) ids.forEach((id) => found.add(id))
      return found
    }
    expect([...remaining('all')].sort()).toEqual([1, 2])
    expect([...remaining('any')].sort()).toEqual([1, 2, 3])
  })
})

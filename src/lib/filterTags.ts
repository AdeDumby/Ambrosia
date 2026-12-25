import type { MatchMode, TagFilterState } from '../store/FilterContext'

export type TagSelection = { included: number[]; excluded: number[] }

export function selectTags(
  tagFilters: Record<number, TagFilterState>,
  knownTagIds: ReadonlySet<number>
): TagSelection {
  const included: number[] = []
  const excluded: number[] = []
  for (const [id, state] of Object.entries(tagFilters)) {
    const tagId = Number(id)
    if (!knownTagIds.has(tagId)) continue
    if (state === 'include') included.push(tagId)
    else excluded.push(tagId)
  }
  return { included, excluded }
}

export function matchesTags(
  itemTagIds: ReadonlySet<number>,
  selection: TagSelection,
  mode: MatchMode,
  withDescendants?: (id: number) => ReadonlySet<number>
): boolean {
  const has = (id: number): boolean => {
    if (!withDescendants) return itemTagIds.has(id)
    for (const candidate of withDescendants(id)) if (itemTagIds.has(candidate)) return true
    return false
  }
  if (selection.excluded.some(has)) return false
  if (selection.included.length === 0) return true
  return mode === 'all' ? selection.included.every(has) : selection.included.some(has)
}

export function matchesSearch(normalizedName: string, terms: readonly string[]): boolean {
  return terms.every((term) => normalizedName.includes(term))
}

export type TagHiding = {
  hideUnmatched: boolean
  typeFilter: string
  unreviewedOnly: boolean
  search: string
  selection: TagSelection
}

export function isFiltering({
  typeFilter,
  unreviewedOnly,
  search,
  selection
}: Omit<TagHiding, 'hideUnmatched'>): boolean {
  return (
    typeFilter !== 'all' ||
    unreviewedOnly ||
    search.trim() !== '' ||
    selection.included.length > 0 ||
    selection.excluded.length > 0
  )
}

export function shouldShowTag(
  tagId: number,
  counts: ReadonlyMap<number, number>,
  tagFilters: Record<number, TagFilterState>,
  hiding: boolean
): boolean {
  if (!hiding) return true
  if (tagFilters[tagId] !== undefined) return true
  return (counts.get(tagId) ?? 0) > 0
}

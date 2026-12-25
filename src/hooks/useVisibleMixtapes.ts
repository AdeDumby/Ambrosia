import { useMemo } from 'react'
import { matchesSearch, matchesTags, selectTags } from '../lib/filterTags'
import { normalizeForSearch } from '../lib/search'
import type { Mixtape } from '../shared/mixtape'
import { useFilters } from '../store/FilterContext'
import { useLibrary } from '../store/LibraryContext'
import { useTagTree } from './useTagTree'

export function useVisibleMixtapes(): Mixtape[] {
  const { mixtapes, tags } = useLibrary()
  const tree = useTagTree()
  const { typeFilter, matchMode, tagFilters, search } = useFilters()

  return useMemo(() => {
    if (typeFilter !== 'mixtape') return []
    const selection = selectTags(tagFilters, new Set(tags.map((tag) => tag.id)))
    const terms = normalizeForSearch(search).split(/\s+/).filter(Boolean)

    return mixtapes.filter(
      (mixtape) =>
        matchesSearch(normalizeForSearch(mixtape.name), terms) &&
        matchesTags(
          new Set(mixtape.tags.map((tag) => tag.id)),
          selection,
          matchMode,
          tree.withDescendants
        )
    )
  }, [mixtapes, tags, tree, typeFilter, matchMode, tagFilters, search])
}

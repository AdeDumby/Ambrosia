import { useMemo } from 'react'
import { matchesSearch, matchesTags, selectTags } from '../lib/filterTags'
import { normalizeForSearch } from '../lib/search'
import type { Track } from '../shared/types'
import { useFilters } from '../store/FilterContext'
import { useTagTree } from './useTagTree'
import { useLibrary } from '../store/LibraryContext'

export function useVisibleTracks(): Track[] {
  const { tracks, tags } = useLibrary()
  const { typeFilter, unreviewedOnly, matchMode, tagFilters, search } = useFilters()
  const tree = useTagTree()

  return useMemo(() => {
    if (typeFilter === 'mixtape') return []

    const selection = selectTags(tagFilters, new Set(tags.map((tag) => tag.id)))
    const terms = normalizeForSearch(search).split(/\s+/).filter(Boolean)

    return tracks.filter((track) => {
      if (typeFilter !== 'all' && track.kind !== typeFilter) return false
      if (unreviewedOnly && track.reviewed) return false
      if (!matchesSearch(normalizeForSearch(track.filename), terms)) return false
      return matchesTags(
        new Set(track.tags.map((tag) => tag.id)),
        selection,
        matchMode,
        tree.withDescendants
      )
    })
  }, [tracks, tags, tree, typeFilter, unreviewedOnly, matchMode, tagFilters, search])
}

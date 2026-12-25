import { useMemo } from 'react'
import { buildTagTree, type TagTree } from '../lib/tagTree'
import { useLibrary } from '../store/LibraryContext'

export function useTagTree(): TagTree {
  const { tags } = useLibrary()
  return useMemo(() => buildTagTree(tags), [tags])
}

import { compareNames, foldText, joinTagPath } from '../shared/tags'

export type TreeTag = {
  id: number
  name: string
  categoryId: number | null
  parentId: number | null
}

export type TagTree = {
  byId: ReadonlyMap<number, TreeTag>
  childrenOf: (parentId: number | null, categoryId?: number | null) => TreeTag[]
  roots: (categoryId: number | null) => TreeTag[]
  withDescendants: (id: number) => ReadonlySet<number>
  ancestors: (id: number) => number[]
  pathNames: (id: number) => string[]
  pathText: (id: number, fallback?: string) => string
  inDisplayOrder: (categoryId: number | null) => TreeTag[]
}

export function buildTagTree(tags: readonly TreeTag[]): TagTree {
  const byId = new Map(tags.map((tag) => [tag.id, tag]))
  const children = new Map<number, TreeTag[]>()
  const rootsOf = new Map<number | null, TreeTag[]>()

  for (const tag of tags) {
    const parent = tag.parentId !== null && byId.has(tag.parentId) ? tag.parentId : null
    if (parent === null) {
      rootsOf.set(tag.categoryId, [...(rootsOf.get(tag.categoryId) ?? []), tag])
    } else {
      children.set(parent, [...(children.get(parent) ?? []), tag])
    }
  }
  const byName = (a: TreeTag, b: TreeTag) => compareNames(a.name, b.name)
  for (const list of children.values()) list.sort(byName)
  for (const list of rootsOf.values()) list.sort(byName)

  const descendantCache = new Map<number, ReadonlySet<number>>()
  function withDescendants(id: number): ReadonlySet<number> {
    const cached = descendantCache.get(id)
    if (cached) return cached
    const found = new Set<number>([id])
    const stack = [id]
    while (stack.length > 0) {
      for (const child of children.get(stack.pop() as number) ?? []) {
        if (!found.has(child.id)) {
          found.add(child.id)
          stack.push(child.id)
        }
      }
    }
    descendantCache.set(id, found)
    return found
  }

  function ancestors(id: number): number[] {
    const result: number[] = []
    const seen = new Set<number>([id])
    let current = byId.get(id)
    while (current && current.parentId !== null && byId.has(current.parentId)) {
      if (seen.has(current.parentId)) break
      seen.add(current.parentId)
      result.push(current.parentId)
      current = byId.get(current.parentId)
    }
    return result
  }

  function pathNames(id: number): string[] {
    const tag = byId.get(id)
    if (!tag) return []
    return [...ancestors(id)]
      .reverse()
      .map((ancestor) => (byId.get(ancestor) as TreeTag).name)
      .concat(tag.name)
  }

  function inDisplayOrder(categoryId: number | null): TreeTag[] {
    const result: TreeTag[] = []
    const visit = (tag: TreeTag) => {
      result.push(tag)
      for (const child of children.get(tag.id) ?? []) visit(child)
    }
    for (const root of rootsOf.get(categoryId) ?? []) visit(root)
    return result
  }

  return {
    byId,
    childrenOf: (parentId, categoryId = null) =>
      parentId === null ? (rootsOf.get(categoryId) ?? []) : (children.get(parentId) ?? []),
    roots: (categoryId) => rootsOf.get(categoryId) ?? [],
    withDescendants,
    ancestors,
    pathNames,
    pathText: (id, fallback = '') => {
      const names = pathNames(id)
      return names.length > 0 ? joinTagPath(names) : fallback
    },
    inDisplayOrder
  }
}

export function withAncestors(ids: Iterable<number>, tree: TagTree): Set<number> {
  const result = new Set<number>()
  for (const id of ids) {
    result.add(id)
    for (const ancestor of tree.ancestors(id)) result.add(ancestor)
  }
  return result
}

export type PathOption = { id: number; name: string }

export function matchPathOptions(
  options: readonly PathOption[],
  typed: string,
  limit = 8
): PathOption[] {
  const wanted = foldText(typed)
    .replace(/\s*>\s*/g, ' > ')
    .trim()
  if (wanted === '') return []
  const rank = (text: string): number => {
    const path = foldText(text)
    if (path.startsWith(wanted)) return 0
    const parts = path.split(' > ')
    if (parts.some((part) => part.startsWith(wanted))) return 1
    if (path.includes(wanted)) return 2
    return 3
  }
  return options
    .map((option) => ({ option, score: rank(option.name) }))
    .filter((entry) => entry.score < 3)
    .sort((a, b) => a.score - b.score || compareNames(a.option.name, b.option.name))
    .slice(0, limit)
    .map((entry) => entry.option)
}

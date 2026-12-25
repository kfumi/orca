import { useCallback, useState } from 'react'
import { useAppStoreEntry } from '@/store/use-app-store-keys'

export function useFileExplorerSearchOpenState(searchStateKey: string | null) {
  const entry = useAppStoreEntry('fileSearchStateByWorktree', searchStateKey)
  const searchActive = entry?.active === true
  const hasPendingSearchTrigger =
    entry?.seedRequestId !== undefined || entry?.focusRequestId !== undefined
  const hasActiveSearchFilters = Boolean(
    entry?.includePattern.trim() || entry?.excludePattern.trim()
  )
  const [searchOpenState, setSearchOpenState] = useState<{
    key: string | null
    open: boolean
  }>(() => ({ key: searchStateKey, open: searchActive || hasPendingSearchTrigger }))
  if (searchOpenState.key !== searchStateKey) {
    setSearchOpenState({
      key: searchStateKey,
      open: searchActive || hasPendingSearchTrigger
    })
  } else if (hasPendingSearchTrigger && !searchOpenState.open) {
    setSearchOpenState({ key: searchStateKey, open: true })
  }
  const searchOpen =
    searchOpenState.key === searchStateKey
      ? searchOpenState.open || hasPendingSearchTrigger
      : searchActive || hasPendingSearchTrigger
  const setSearchOpen = useCallback(
    (open: boolean) => setSearchOpenState({ key: searchStateKey, open }),
    [searchStateKey]
  )
  return { searchActive, hasActiveSearchFilters, searchOpen, setSearchOpen }
}

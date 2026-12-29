import { workspaceFileRoot } from '@/lib/files/search/workspace-file-root'
import React, { useCallback, useId, useMemo, useRef } from 'react'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useShallow } from '@/store/shallow'
import { useAppStoreEntry, useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { getWorkspaceFileRevealOwner } from '@/lib/files/os-open/reveal-in-file-manager'
import { getRouteForLocalPathOpenOwner } from '@/lib/files/os-open/local-path-open-guard'
import {
  getExplorerDisplayRootOptions,
  resolveExplorerDisplayRootChoice,
  getExplorerDisplayRootPath,
  getExplorerDisplayDepth
} from '../navigation/file-explorer-display-root'
import { useExpandedDirectories } from '../navigation/use-expanded-directories'
import { FileExplorerScopeNotice } from './FileExplorerScopeNotice'
import { useFileExplorerRootNavigation } from '../navigation/use-file-explorer-root-navigation'
import { useFileExplorerScopeTransition } from '../navigation/use-file-explorer-scope-transition'
import { basename } from '@/lib/path'
import { isGitRepoKind } from '../../../../../../shared/repository/repo-kind'
import type { DefaultWorkspaceProjectMember } from '../../project-members/default-workspace-project-members'
import { FileExplorerProjectMemberPicker } from '../navigation/FileExplorerProjectMemberPicker'
import {
  useFileExplorerEffectiveTarget,
  useFileExplorerProjectMemberSelection
} from '../navigation/use-file-explorer-project-member'
import { useFileExplorerSearchOpenState } from './use-file-explorer-search-open'
import {
  getListeningFileExplorerWorktreePath,
  getVisibleFileExplorerWorktreePath
} from '../navigation/file-explorer-reset'
import { FileExplorerBackgroundMenu } from './FileExplorerBackgroundMenu'
import { FileExplorerFilesTreePane } from '../tree/FileExplorerFilesTreePane'
import { FileExplorerToolbar } from './FileExplorerToolbar'
import { folderRelativePathToIncludeGlob } from '../content-search/file-search-include-pattern'
import {
  FileExplorerSearchPane,
  type FileExplorerSearchControl
} from '../combined-search/FileExplorerSearchPane'
import { useNameMatchRowActions } from '../combined-search/use-name-match-row-actions'
import { useCompactFolders } from '../tree/use-compact-folders'
import { useFileExplorerManualRefresh } from './useFileExplorerManualRefresh'
import { useFileExplorerInlineInput } from '../mutations/useFileExplorerInlineInput'
import { useFileExplorerTree } from '../tree/useFileExplorerTree'
import { getFileExplorerOperationOwnerFromState } from '@/lib/files/explorer/file-explorer-operation-owner'
import {
  fileExplorerOwnerReadOnly,
  type FileExplorerOperationOwner
} from '@/lib/files/explorer/file-explorer-types'
import { useFileExplorerSelection } from '../selection/useFileExplorerSelection'
import type { OpenExplorerSearchOptions } from '../selection/file-explorer-search-shortcut'
import { useFileExplorerVisibleRowProjection } from '../tree/useFileExplorerVisibleRowProjection'
import { useFileExplorerBackgroundMenu } from './use-file-explorer-background-menu'
import { useFileExplorerTreePaneState } from '../tree/use-file-explorer-tree-pane-state'
import { useWslHostUnavailableReason } from '../../../../runtime/hosts/wsl/wsl-host-availability'
import { useWslHostReadOutage } from '../../../wsl-host-stopped/use-stopped-wsl-host'
import { EmptyFileExplorer } from './EmptyFileExplorer'
import { useUiLanguageRevision } from '@/i18n/use-ui-language-revision'
import { appStoreActions } from '@/store/actions'
import { useWorkspaceMemberReason } from '@/lib/bots/use-bot-member-limit'

/** Coordinates scoped navigation while retaining the actual worktree root for file operations and runtime routing. */
function FileExplorerFiles({
  owner,
  selectedMember
}: {
  owner: FileExplorerOperationOwner
  selectedMember?: DefaultWorkspaceProjectMember | null
}): React.JSX.Element {
  useUiLanguageRevision()
  const { activeWorktreeId, explorerStateKey, isSyntheticMemberRoot, activeWorktree, activeRepo } =
    useFileExplorerEffectiveTarget(selectedMember)
  // An agent's folder shared with this account: browsed and opened here, never changed.
  const readOnly = fileExplorerOwnerReadOnly(owner)
  const runtimeEnvironmentId = useAppStoreFields(workspaceOwnerKeys, (s) =>
    runtimeEnvironmentIdOrLocalUnlessTwin(s, activeWorktreeId)
  )
  const wslHostUnavailable = useWslHostUnavailableReason(activeWorktreeId)
  const stoppedWslHost = useWslHostReadOutage(activeWorktreeId)
  // Why: a folder workspace has no repo row, so only the catalog owner names its SSH host.
  const openInOwner = useAppStoreFields(workspaceOwnerKeys, (s) =>
    getWorkspaceFileRevealOwner(s, activeWorktreeId, {
      connectionId: activeRepo?.connectionId,
      runtimeEnvironmentId
    })
  )
  const activeExpandedDirs = useAppStoreEntry('expandedDirs', explorerStateKey)
  const collapseAllDirs = appStoreActions.collapseAllDirs
  const activeFileId = useAppStoreKey('activeFileId')
  const rightSidebarOpen = useAppStoreKey('rightSidebarOpen')
  const showDotfiles = useAppStoreEntry('showDotfilesByWorktree', explorerStateKey) ?? true
  const toggleShowDotfilesForWorktree = appStoreActions.toggleShowDotfilesForWorktree
  const savedRoot = useAppStoreEntry('explorerDisplayRootByWorktree', explorerStateKey)
  const rootOptions = useMemo(
    () => (selectedMember ? null : getExplorerDisplayRootOptions(activeWorktree)),
    [activeWorktree, selectedMember]
  )
  const rootChoice = resolveExplorerDisplayRootChoice(rootOptions, savedRoot)
  const rootNavigation = useFileExplorerRootNavigation(explorerStateKey, rootChoice, rootOptions)
  const worktreePath = selectedMember ? selectedMember.path : workspaceFileRoot(activeWorktree)
  const displayRootPath = getExplorerDisplayRootPath(worktreePath, rootChoice)
  const displayDepth = getExplorerDisplayDepth(worktreePath, displayRootPath)
  // Search results cover the tree; treat that like the old search view so hidden tree work pauses.
  const { searchActive, hasActiveSearchFilters, searchOpen, setSearchOpen } =
    useFileExplorerSearchOpenState(activeWorktreeId)
  const searchRegionId = useId()
  const searchToggleRef = useRef<HTMLButtonElement>(null)
  const treeView = searchActive ? 'search' : 'files'
  const visibleFilesWorktreePath = getVisibleFileExplorerWorktreePath({
    explorerView: treeView,
    rightSidebarOpen,
    worktreePath
  })
  const listeningFilesWorktreePath = getListeningFileExplorerWorktreePath({
    rightSidebarOpen,
    worktreePath,
    searchActive,
    isLocalHost: owner.kind === 'local'
  })
  const repoName =
    selectedMember?.displayName ??
    activeRepo?.displayName ??
    (worktreePath ? basename(worktreePath) : '')
  const activeRepoSupportsGit = selectedMember
    ? selectedMember.kind === 'git'
    : activeRepo
      ? isGitRepoKind(activeRepo)
      : false

  const expanded = useMemo(() => activeExpandedDirs ?? new Set<string>(), [activeExpandedDirs])

  const expandedRoot =
    visibleFilesWorktreePath && displayRootPath !== worktreePath ? displayRootPath : null
  const effectiveExpanded = useExpandedDirectories(expanded, expandedRoot, worktreePath)
  const tree = useFileExplorerTree(worktreePath, effectiveExpanded, activeWorktreeId)
  const searchControlRef = useRef<FileExplorerSearchControl>(null)
  const clearSearch = useCallback(() => searchControlRef.current?.clear(), [])
  const refreshSearch = useCallback(() => searchControlRef.current?.refresh(), [])
  const openSearch = useCallback(
    (options?: OpenExplorerSearchOptions) => {
      setSearchOpen(true)
      searchControlRef.current?.open(options)
    },
    [setSearchOpen]
  )
  const closeSearch = useCallback(
    (restoreFocus = true) => {
      setSearchOpen(false)
      if (restoreFocus) {
        searchToggleRef.current?.focus({ preventScroll: true })
      }
    },
    [setSearchOpen]
  )
  const toggleSearch = useCallback(() => {
    if (searchOpen) {
      searchControlRef.current?.clear()
      setSearchOpen(false)
    } else {
      openSearch()
    }
  }, [openSearch, searchOpen, setSearchOpen])

  const [compactFolders, handleCompactFoldersChange] = useCompactFolders()
  const scrollRef = useRef<HTMLDivElement>(null)
  const inlineInputState = useFileExplorerInlineInput({
    activeWorktreeId,
    displayRootPath,
    worktreePath: visibleFilesWorktreePath,
    expanded,
    scrollRef,
    refreshDir: tree.refreshDir
  })
  const { rowProjection, ignoredByRelativePath, showGitIgnoredFiles, toggleGitIgnoredFiles } =
    useFileExplorerVisibleRowProjection(
      activeWorktreeId,
      visibleFilesWorktreePath,
      tree.shownDirCache,
      expanded,
      activeRepoSupportsGit,
      showDotfiles,
      visibleFilesWorktreePath ? displayRootPath : null,
      compactFolders,
      inlineInputState.inlineInput?.existingPath ?? inlineInputState.inlineInput?.parentPath
    )
  const visibleRowCount = rowProjection.getVisibleCount()
  const manualRefresh = useFileExplorerManualRefresh(tree.refreshTree, refreshSearch)
  const canCollapseAll = !searchActive && expanded.size > 0
  const handleCollapseAll = useCallback(() => {
    if (!explorerStateKey || searchActive) {
      return
    }
    collapseAllDirs(explorerStateKey)
  }, [explorerStateKey, collapseAllDirs, searchActive])
  const handleToggleDotfiles = useCallback(() => {
    if (explorerStateKey) {
      toggleShowDotfilesForWorktree(explorerStateKey)
    }
  }, [explorerStateKey, toggleShowDotfilesForWorktree])
  const isMac = useMemo(() => navigator.userAgent.includes('Mac'), [])
  const selection = useFileExplorerSelection(
    rowProjection,
    isMac,
    openInOwner,
    activeWorktreeId,
    displayRootPath
  )
  const selectedNode = selection.selectedPath
    ? rowProjection.getRowByPath(selection.selectedPath)
    : null
  // Keep effects above the null-path return so transient missing ownership cannot reset cache guards or SSH generations.
  const paneState = useFileExplorerTreePaneState({
    scrollRef,
    inlineInputState,
    onRevealOutsideRoot: rootNavigation.revealOutsideRoot,
    activeWorktreeId,
    activeRepo,
    worktreePath,
    visibleFilesWorktreePath,
    listeningFilesWorktreePath,
    displayRootPath,
    effectiveExpanded,
    expanded,
    activeFileId,
    hasNameFilterQuery: searchActive,
    clearNameFilter: clearSearch,
    onOpenSearch: openSearch,
    tree,
    selection,
    selectedNode,
    rowProjection,
    rowExpandedPaths: expanded,
    visibleRowCount,
    pathOwner: openInOwner,
    explorerStateKey,
    disableGitDecorations: isSyntheticMemberRoot
  })
  const { setExplorerShellRef } = paneState.rowScrolling
  const {
    bgMenuOpen,
    setBgMenuOpen,
    bgMenuPoint,
    handleExplorerBackgroundContextMenuCapture,
    handleExplorerBackgroundDoubleClick
  } = useFileExplorerBackgroundMenu({
    worktreePath: readOnly ? null : displayRootPath,
    displayDepth,
    inlineInput: inlineInputState.inlineInput,
    startNew: inlineInputState.startNew
  })

  useFileExplorerScopeTransition({
    displayRootPath,
    activeWorktreeId,
    paneState,
    selection,
    setBgMenuOpen
  })

  const nameRowActions = useNameMatchRowActions({
    activeWorktreeId,
    searchActive,
    clearSearch,
    pathOwner: openInOwner,
    displayRootPath,
    connectionId: activeRepo?.connectionId ?? null,
    runtimeDownloadContext: paneState.runtimeDownloadContext,
    deleteShortcutLabel: paneState.deletion.deleteShortcutLabel,
    openNode: paneState.handlers.handleClick,
    pinNode: paneState.handlers.handleDoubleClick,
    startNewInTree: inlineInputState.startNew,
    startRenameInTree: inlineInputState.startRename,
    duplicate: paneState.nodeCommands.handleDuplicate,
    requestDelete: paneState.deletion.requestDelete
  })

  if (!worktreePath) {
    return <EmptyFileExplorer />
  }

  return (
    <>
      <div
        ref={setExplorerShellRef}
        tabIndex={-1}
        data-orca-explorer-shell
        data-selected-folder-include-glob={
          selectedNode?.isDirectory
            ? folderRelativePathToIncludeGlob(selectedNode.relativePath, worktreePath)
            : undefined
        }
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        <FileExplorerToolbar
          repoName={repoName}
          worktreePath={worktreePath}
          {...getRouteForLocalPathOpenOwner(openInOwner)}
          workspaceId={activeWorktreeId}
          hostOnly={readOnly}
          refresh={manualRefresh}
          canCollapseAll={canCollapseAll}
          onCollapseAll={handleCollapseAll}
          showGitIgnoredFilesToggle={activeRepoSupportsGit}
          showGitIgnoredFiles={showGitIgnoredFiles}
          onToggleGitIgnoredFiles={toggleGitIgnoredFiles}
          compactFolders={compactFolders}
          onCompactFoldersChange={handleCompactFoldersChange}
          showDotfiles={showDotfiles}
          onToggleDotfiles={handleToggleDotfiles}
          searchOpen={searchOpen}
          hasActiveSearchFilters={hasActiveSearchFilters}
          searchRegionId={searchRegionId}
          searchToggleRef={searchToggleRef}
          onToggleSearch={toggleSearch}
        />
        {activeWorktree?.isSparse && (
          <FileExplorerScopeNotice
            rootSelect={
              rootOptions
                ? {
                    options: rootOptions,
                    value: rootChoice,
                    onValueChange: rootNavigation.selectRoot,
                    disabled:
                      Boolean(paneState.dragDrop.dragSourcePath) ||
                      paneState.dragDrop.isNativeDragOver
                  }
                : null
            }
            returnRoot={rootNavigation.returnRoot}
            onSelectRoot={rootNavigation.selectRoot}
            disabled={
              Boolean(paneState.dragDrop.dragSourcePath) || paneState.dragDrop.isNativeDragOver
            }
            sparse={!!activeWorktree?.isSparse}
          />
        )}
        <FileExplorerSearchPane
          // Local worktrees share one owner key, so the draft is owned per worktree here.
          key={explorerStateKey ?? ''}
          controlRef={searchControlRef}
          activeWorktreeId={activeWorktreeId}
          worktreePath={worktreePath}
          worktreePathOverride={isSyntheticMemberRoot ? worktreePath : null}
          displayRootPath={displayRootPath}
          showDotfiles={showDotfiles}
          showGitIgnoredFiles={showGitIgnoredFiles}
          activeRepoSupportsGit={activeRepoSupportsGit}
          scopeLabel={rootOptions?.find((option) => option.value === rootChoice)?.label}
          searchOpen={searchOpen}
          searchRegionId={searchRegionId}
          onCloseSearch={closeSearch}
          rowActions={nameRowActions}
          tree={
            // Kept mounted under results so clearing the query restores its scroll and caches.
            <FileExplorerFilesTreePane
              displayRootPath={displayRootPath}
              activeRepo={activeRepo}
              worktreePath={worktreePath}
              explorerView={treeView}
              activeFileId={activeFileId}
              tree={tree}
              selection={selection}
              paneState={paneState}
              rowProjection={rowProjection}
              ignoredByRelativePath={ignoredByRelativePath}
              rowExpandedPaths={expanded}
              visibleRowCount={visibleRowCount}
              handleExplorerBackgroundContextMenuCapture={
                handleExplorerBackgroundContextMenuCapture
              }
              handleExplorerBackgroundDoubleClick={handleExplorerBackgroundDoubleClick}
              wslHostUnavailable={wslHostUnavailable}
              stoppedWslHost={stoppedWslHost}
            />
          }
        />
      </div>

      {readOnly ? null : (
        <FileExplorerBackgroundMenu
          open={bgMenuOpen}
          onOpenChange={setBgMenuOpen}
          point={bgMenuPoint}
          worktreePath={displayRootPath ?? worktreePath}
          displayDepth={displayDepth}
          onStartNew={inlineInputState.startNew}
        />
      )}
    </>
  )
}

const FileExplorerFilesMemo = React.memo(FileExplorerFiles)

function FileExplorer({ onMount }: { onMount?: () => void }): React.JSX.Element {
  React.useLayoutEffect(() => onMount?.(), [onMount])
  // A changed role changes the owner below.
  useWorkspaceMemberReason(useAppStoreKey('activeWorktreeId'))
  const { projectMembers, selectedMember, nonAnchorMember, handleSelectMember } =
    useFileExplorerProjectMemberSelection()
  const owner = useAppStoreFields(
    workspaceOwnerKeys,
    useShallow((state) => getFileExplorerOperationOwnerFromState(state, state.activeWorktreeId))
  )
  // Different hosts can expose the same path; their explorer caches must have separate lifetimes.
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {projectMembers && selectedMember ? (
        <FileExplorerProjectMemberPicker
          members={projectMembers}
          selected={selectedMember}
          onSelect={handleSelectMember}
        />
      ) : null}
      <FileExplorerFilesMemo
        key={`${JSON.stringify(owner)}:${nonAnchorMember?.path ?? ''}`}
        owner={owner}
        selectedMember={nonAnchorMember}
      />
    </div>
  )
}

export default React.memo(FileExplorer)

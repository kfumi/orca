import { createListenerSet } from '../../../../../shared/collections/listener-set'
import type { ProjectMemberCheckoutMode } from '../../../../../shared/project/project-config-types'

type MemberDraft = {
  memberBaseBranches?: Record<string, string>
  memberCheckoutModes?: Record<string, ProjectMemberCheckoutMode>
  selectedGitMemberIds?: string[]
}

const drafts = new Map<string, MemberDraft>()
const listeners = createListenerSet()
const EMPTY_DRAFT: MemberDraft = Object.freeze({})

export const subscribeComposerMemberBaseBranches = listeners.subscribe

export function getComposerMemberDraft(projectId: string | null | undefined): MemberDraft {
  return (projectId && drafts.get(projectId)) || EMPTY_DRAFT
}

export function setComposerMemberBaseBranch(
  projectId: string,
  memberId: string,
  value: string
): void {
  const current = getComposerMemberDraft(projectId)
  const next = { ...current.memberBaseBranches }
  if (value.trim()) {
    next[memberId] = value.trim()
  } else {
    delete next[memberId]
  }
  drafts.set(projectId, { ...current, memberBaseBranches: next })
  listeners.notify()
}

export function setComposerMemberCheckoutMode(
  projectId: string,
  memberId: string,
  mode: ProjectMemberCheckoutMode,
  memberDefaultMode?: ProjectMemberCheckoutMode
): void {
  const current = getComposerMemberDraft(projectId)
  const next = { ...current.memberCheckoutModes }
  const normalizedDefault: ProjectMemberCheckoutMode = memberDefaultMode ?? 'worktree'
  if (mode === normalizedDefault) {
    delete next[memberId]
  } else {
    next[memberId] = mode
  }
  drafts.set(projectId, { ...current, memberCheckoutModes: next })
  listeners.notify()
}

export function setComposerGitMembers(projectId: string, selectedGitMemberIds: string[]): void {
  const current = getComposerMemberDraft(projectId)
  drafts.set(projectId, { ...current, selectedGitMemberIds })
  listeners.notify()
}

export function clearComposerMemberBaseBranches(projectId: string | null | undefined): void {
  if (projectId && drafts.delete(projectId)) {
    listeners.notify()
  }
}

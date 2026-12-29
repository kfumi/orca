import { createListenerSet } from '../../../../../shared/collections/listener-set'
import type { ProjectMemberCheckoutMode } from '../../../../../shared/project/project-config-types'

export type MemberDraft = {
  memberBaseBranches?: Record<string, string>
  memberCheckoutModes?: Record<string, ProjectMemberCheckoutMode>
  selectedGitMemberIds?: string[]
}

export type SavedMemberBranches = { projectId: string; draft: MemberDraft }

/** Whose picks they are: a start page's, by its draft scope, or null for the dialog's. */
type MemberForm = string | null

const drafts = new Map<MemberForm, Map<string, MemberDraft>>()
const listeners = createListenerSet()
const EMPTY_DRAFT: MemberDraft = Object.freeze({})

export const subscribeComposerMemberBaseBranches = listeners.subscribe

export function getComposerMemberDraft(
  form: MemberForm,
  projectId: string | null | undefined
): MemberDraft {
  return (projectId && drafts.get(form)?.get(projectId)) || EMPTY_DRAFT
}

function keepDraft(form: MemberForm, projectId: string, draft: MemberDraft): void {
  drafts.set(form, (drafts.get(form) ?? new Map<string, MemberDraft>()).set(projectId, draft))
  listeners.notify()
}

/** Puts a saved draft's picks back, unless the user picked here already. */
export function restoreComposerMemberDraft(
  form: MemberForm,
  projectId: string,
  draft: MemberDraft
): void {
  if (!drafts.get(form)?.has(projectId)) {
    keepDraft(form, projectId, draft)
  }
}

export function setComposerMemberBaseBranch(
  form: MemberForm,
  projectId: string,
  memberId: string,
  value: string
): void {
  const current = getComposerMemberDraft(form, projectId)
  const next = { ...current.memberBaseBranches }
  if (value.trim()) {
    next[memberId] = value.trim()
  } else {
    delete next[memberId]
  }
  keepDraft(form, projectId, { ...current, memberBaseBranches: next })
}

export function setComposerMemberCheckoutMode(
  form: MemberForm,
  projectId: string,
  memberId: string,
  mode: ProjectMemberCheckoutMode,
  memberDefaultMode?: ProjectMemberCheckoutMode
): void {
  const current = getComposerMemberDraft(form, projectId)
  const next = { ...current.memberCheckoutModes }
  const normalizedDefault: ProjectMemberCheckoutMode = memberDefaultMode ?? 'worktree'
  if (mode === normalizedDefault) {
    delete next[memberId]
  } else {
    next[memberId] = mode
  }
  keepDraft(form, projectId, { ...current, memberCheckoutModes: next })
}

export function setComposerGitMembers(
  form: MemberForm,
  projectId: string,
  selectedGitMemberIds: string[]
): void {
  keepDraft(form, projectId, { ...getComposerMemberDraft(form, projectId), selectedGitMemberIds })
}

export function clearComposerMemberBaseBranches(
  form: MemberForm,
  projectId: string | null | undefined
): void {
  if (projectId && drafts.get(form)?.delete(projectId)) {
    listeners.notify()
  }
}

/** Drops a form's picks for every project. */
export function clearComposerFormMemberDrafts(form: MemberForm): void {
  if (drafts.delete(form)) {
    listeners.notify()
  }
}

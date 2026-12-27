import { useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { selectWorktreeAgentActivitySummary } from '@/store/slices/agent-status/projection/worktree-agent-activity-summary'

export type TodoWorkspaceAgentState = 'waiting' | 'working' | 'failed' | 'done' | null

export function useTodoWorkspaceAgentState(workspaceId: string | null): TodoWorkspaceAgentState {
  return useAppStoreKeyWhen(
    Boolean(workspaceId),
    'agentStatusByPaneKey',
    (agentStatusByPaneKey) => {
      if (!workspaceId) {
        return null
      }
      const summary = selectWorktreeAgentActivitySummary({ agentStatusByPaneKey }, workspaceId)
      if (summary.hasPermission) {
        return 'waiting'
      }
      if (summary.hasLiveWorking || summary.hasLiveMonitoring) {
        return 'working'
      }
      if (summary.hasFailed || summary.hasInterrupted) {
        return 'failed'
      }
      if (summary.hasLiveDone) {
        return 'done'
      }
      return null
    },
    null
  )
}

import { useEffect, useMemo } from 'react'
import type { TaskPageGroups } from './task-page-groups'
import { TaskPageListChrome } from './ListChrome'
import { TaskPageContent } from './Content'
import { TaskPageSourceBar } from './SourceBar'
import { RailPage, RailPageBody } from '@/components/rail-page/RailPage'
import { setTodoTabActive, TodoTaskView, useTodoTabActive } from '@/extensions/todos'

export function TaskPageFrame({ groups }: { groups: TaskPageGroups }): React.JSX.Element | null {
  const todoTabActive = useTodoTabActive()
  const explicitTaskSource = groups.taskPage.pageData.taskSource

  useEffect(() => {
    if (explicitTaskSource) {
      setTodoTabActive(false)
    }
  }, [explicitTaskSource, groups.taskPage.pageData])

  const todoProjects = useMemo(
    () =>
      groups.repoCatalog.repos.map((repo) => ({
        id: repo.id,
        name: repo.displayName
      })),
    [groups.repoCatalog.repos]
  )

  if (todoTabActive) {
    return (
      <RailPage>
        <TodoTaskView sourceBar={<TaskPageSourceBar groups={groups} />} projects={todoProjects} />
      </RailPage>
    )
  }

  return (
    <RailPage>
      <TaskPageListChrome groups={groups} />
      <RailPageBody>
        <TaskPageContent groups={groups} />
      </RailPageBody>
    </RailPage>
  )
}

import { ListTodo } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/class-names'
import { setTodoTabActive, useTodoTabActive } from '../bridge/todo-tab-state'

export function TodoSourceBarButton(): React.JSX.Element {
  const active = useTodoTabActive()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => setTodoTabActive(true)}
          data-task-source="local-todos"
          aria-label="待办任务"
          aria-pressed={active}
          className={cn(
            'flex size-6 items-center justify-center rounded-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            active
              ? 'bg-muted text-foreground'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          )}
        >
          <ListTodo className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        待办任务
      </TooltipContent>
    </Tooltip>
  )
}

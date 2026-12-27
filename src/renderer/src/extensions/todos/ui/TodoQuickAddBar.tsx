import React from 'react'
import { Plus } from 'lucide-react'
import { RAIL_PAGE_GUTTER_X } from '@/components/rail-page/RailPage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { cn } from '@/lib/class-names'

type TodoQuickAddBarProps = {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
}

export function TodoQuickAddBar({
  value,
  onChange,
  onSubmit
}: TodoQuickAddBarProps): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-2 border-b border-border/60 bg-muted/20 py-2',
        RAIL_PAGE_GUTTER_X
      )}
    >
      <div className="relative flex flex-1 items-center">
        <Plus className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
        <Input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              onSubmit()
            }
          }}
          placeholder="快速添加待办，按 Enter 创建…"
          className="h-8 flex-1 bg-background pl-8 pr-16 text-[13px]"
        />
        {value.trim() ? (
          <Button
            type="button"
            size="xs"
            variant="secondary"
            onClick={onSubmit}
            className="absolute right-1 h-6 px-2 text-xs"
          >
            添加
          </Button>
        ) : (
          <span className="pointer-events-none absolute right-2">
            <ShortcutKeyCombo keys={['Enter']} size="compact" />
          </span>
        )}
      </div>
    </div>
  )
}

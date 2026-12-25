import { useMemo } from 'react'
import { Check, ChevronDown, Folder, GitBranch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { DefaultWorkspaceProjectMember } from '../../project-members/default-workspace-project-members'

export function FileExplorerProjectMemberPicker({
  members,
  selected,
  onSelect
}: {
  members: readonly DefaultWorkspaceProjectMember[]
  selected: DefaultWorkspaceProjectMember
  onSelect: (memberPath: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const duplicateNames = useMemo(() => {
    const counts = new Map<string, number>()
    for (const member of members) {
      counts.set(member.displayName, (counts.get(member.displayName) ?? 0) + 1)
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([name]) => name))
  }, [members])
  const selectedLabel = duplicateNames.has(selected.displayName)
    ? `${selected.displayName} · ${selected.path}`
    : selected.displayName

  return (
    <div className="flex min-w-0 items-center gap-1 border-b border-border/60 px-3 py-1.5">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="xs"
            className="min-w-0 max-w-full shrink"
            aria-label={`${t('fileExplorer.projectMember.select', 'Select project directory')}, ${selectedLabel}`}
          >
            {selected.kind === 'folder' ? (
              <Folder className="size-3 shrink-0 opacity-75" />
            ) : (
              <GitBranch className="size-3 shrink-0 opacity-75" />
            )}
            <span className="min-w-0 truncate">{selectedLabel}</span>
            <ChevronDown className="size-3 shrink-0 opacity-70" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60 max-w-[calc(100vw-1rem)]">
          {members.map((member) => (
            <DropdownMenuItem
              key={`${member.memberId}::${member.path}`}
              onSelect={() => onSelect(member.path)}
            >
              <Check
                className={cn(
                  'size-3.5 shrink-0',
                  member.path === selected.path ? 'opacity-100' : 'opacity-0'
                )}
              />
              {member.kind === 'folder' ? (
                <Folder className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="min-w-0 flex-1 truncate">{member.displayName}</span>
              {duplicateNames.has(member.displayName) ? (
                <span className="max-w-24 shrink-0 truncate font-mono text-2xs text-muted-foreground">
                  {member.path}
                </span>
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

'use client'

import { useState } from 'react'
import { FolderKanban, Loader2, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { ProjectCard } from '@/components/project-card'
import type { RealtimeProject } from '@/lib/realtime-analytics'

interface ProjectListProps {
  projects: RealtimeProject[]
  loading: boolean
  contextLabel: string
  onProjectHover?: (projectId: string | null) => void
  hoveredProjectId?: string | null
}

const ITEMS_PER_PAGE = 8

export function ProjectList({
  projects,
  loading,
  contextLabel,
  onProjectHover,
  hoveredProjectId,
}: ProjectListProps) {
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE)

  const visibleProjects = projects.slice(0, visibleCount)
  const hasMore = visibleCount < projects.length
  const remainingCount = projects.length - visibleCount

  const handleLoadMore = () => {
    setVisibleCount((prev) => prev + ITEMS_PER_PAGE)
  }

  // Reset visible count when projects change
  if (projects.length > 0 && visibleCount > projects.length + ITEMS_PER_PAGE) {
    setVisibleCount(ITEMS_PER_PAGE)
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 pb-4 border-b border-border/30">
        <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
          <FolderKanban className="w-5 h-5 text-amber-400" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">
            Projetos em {contextLabel}
          </h3>
          <p className="text-sm text-muted-foreground">
            {loading ? 'Carregando...' : `${projects.length} projeto${projects.length !== 1 ? 's' : ''} encontrado${projects.length !== 1 ? 's' : ''}`}
          </p>
        </div>
      </div>

      {/* List */}
      <ScrollArea className="flex-1 mt-4 -mr-4 pr-4">
        {loading ? (
          <div className="space-y-3">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-muted/30 rounded-lg p-4 border border-border/30">
                <Skeleton className="h-5 w-3/4 mb-2" />
                <Skeleton className="h-4 w-1/2 mb-3" />
                <div className="flex gap-2">
                  {[...Array(3)].map((_, j) => (
                    <Skeleton key={j} className="w-10 h-10 rounded-lg" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
              <FolderKanban className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-muted-foreground">
              Nenhum projeto encontrado no período selecionado
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleProjects.map((project) => (
              <div
                key={project.sketchupId}
                onMouseEnter={() => onProjectHover?.(project.sketchupId)}
                onMouseLeave={() => onProjectHover?.(null)}
              >
                <ProjectCard
                  project={project}
                  isHovered={hoveredProjectId === project.sketchupId}
                />
              </div>
            ))}

            {/* Load More Button */}
            {hasMore && (
              <div className="pt-2 pb-4">
                <Button
                  variant="outline"
                  onClick={handleLoadMore}
                  className="w-full border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                >
                  <ChevronDown className="w-4 h-4 mr-2" />
                  Carregar mais ({remainingCount} restante{remainingCount !== 1 ? 's' : ''})
                </Button>
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </div>
  )
}


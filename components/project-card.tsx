'use client'

import { MapPin, Clock, User } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { RealtimeProject } from '@/lib/realtime-analytics'

interface ProjectCardProps {
  project: RealtimeProject
  isHovered?: boolean
  onClick?: () => void
}

export function ProjectCard({ project, isHovered, onClick }: ProjectCardProps) {
  const formatDate = (dateStr: string) => {
    // Força interpretação como UTC antes de converter para São Paulo
    const utcDateStr = dateStr.includes('Z') || dateStr.includes('+') ? dateStr : dateStr.replace(' ', 'T') + 'Z'
    const date = new Date(utcDateStr)
    return date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    })
  }

  return (
    <div
      onClick={onClick}
      className={cn(
        'bg-muted/30 rounded-lg p-4 border border-border/30 transition-all duration-200',
        isHovered && 'bg-amber-500/10 border-amber-500/40 shadow-lg shadow-amber-500/5',
        onClick && 'cursor-pointer hover:bg-muted/50 hover:border-border/50'
      )}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-foreground truncate">
            {project.sketchupFileName}
          </h4>
          <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1 flex-wrap">
            {/* Nome do usuário */}
            {(project.userName || project.userEmail) && (
              <span className="flex items-center gap-1">
                <User className="w-3 h-3 flex-shrink-0" />
                <span className="truncate" title={project.userEmail}>
                  {project.userName || project.userEmail}
                </span>
              </span>
            )}
            {project.city && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3 flex-shrink-0" />
                <span className="truncate">{project.city}{project.state && `, ${project.state}`}</span>
              </span>
            )}
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 flex-shrink-0" />
              {formatDate(project.createdAt)}
            </span>
          </div>
        </div>
      </div>

      {/* Thumbnails dos produtos */}
      {project.products.length > 0 && (
        <div className="flex items-center gap-2 mt-3">
          <span className="text-xs text-muted-foreground mr-2">
            Produtos:
          </span>
          <TooltipProvider>
            <div className="flex -space-x-2">
              {project.products.slice(0, 5).map((product, idx) => (
                <Tooltip key={idx}>
                  <TooltipTrigger asChild>
                    <div className="w-10 h-10 rounded-lg border-2 border-background overflow-hidden bg-muted cursor-pointer hover:z-10 hover:scale-110 transition-transform">
                      {product.thumb ? (
                        <img
                          src={product.thumb}
                          alt={product.productTitle}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">
                          ?
                        </div>
                      )}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="font-medium">{product.productTitle}</p>
                    <p className="text-xs text-muted-foreground">
                      Qty: {product.qty}
                    </p>
                  </TooltipContent>
                </Tooltip>
              ))}
              {project.products.length > 5 && (
                <div className="w-10 h-10 rounded-lg border-2 border-background bg-muted flex items-center justify-center text-xs text-muted-foreground">
                  +{project.products.length - 5}
                </div>
              )}
            </div>
          </TooltipProvider>
        </div>
      )}
    </div>
  )
}


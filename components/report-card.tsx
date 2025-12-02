'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BarChart3, Clock, MoreHorizontal, ArrowRight, Copy, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { duplicateReport, deleteReport } from '@/lib/data'

interface Report {
  id: string
  name: string
  updatedAt: string
}

interface ReportCardProps {
  report: Report
  brandSlug: string
  index: number
}

export function ReportCard({ report, brandSlug, index }: ReportCardProps) {
  const router = useRouter()
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDuplicating, setIsDuplicating] = useState(false)

  const handleDuplicate = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    if (isDuplicating) return
    setIsDuplicating(true)
    
    try {
      const newReport = await duplicateReport(report.id)
      if (newReport) {
        router.refresh()
      }
    } catch (error) {
      console.error('Error duplicating report:', error)
    } finally {
      setIsDuplicating(false)
    }
  }

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    if (isDeleting) return
    
    const confirmed = window.confirm(`Tem certeza que deseja excluir "${report.name}"?`)
    if (!confirmed) return
    
    setIsDeleting(true)
    
    try {
      const success = await deleteReport(report.id)
      if (success) {
        router.refresh()
      }
    } catch (error) {
      console.error('Error deleting report:', error)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <Link 
      href={`/brand/${brandSlug}/analytics/${report.id}`}
      className="group card-hover"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      <div className="relative overflow-hidden rounded-xl bg-card border border-border/50 p-5 h-full">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-amber-500 to-orange-500 opacity-0 group-hover:opacity-100 transition-opacity" />
        
        <div className="flex items-start justify-between mb-4">
          <div className="w-10 h-10 rounded-lg bg-muted/50 flex items-center justify-center">
            <BarChart3 className="w-5 h-5 text-muted-foreground" />
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button 
                className="p-1.5 rounded-lg hover:bg-muted/50 opacity-0 group-hover:opacity-100 transition-opacity focus:opacity-100"
                onClick={(e) => e.preventDefault()}
              >
                <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem 
                onClick={handleDuplicate}
                disabled={isDuplicating}
                className="cursor-pointer"
              >
                <Copy className="w-4 h-4 mr-2" />
                {isDuplicating ? 'Duplicando...' : 'Duplicar'}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem 
                onClick={handleDelete}
                disabled={isDeleting}
                className="cursor-pointer text-destructive focus:text-destructive"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                {isDeleting ? 'Excluindo...' : 'Excluir'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <h4 className="font-semibold text-foreground mb-3 group-hover:text-white transition-colors">
          {report.name}
        </h4>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Clock className="w-3.5 h-3.5" />
          <span>
            Atualizado {new Date(report.updatedAt).toLocaleDateString('pt-BR', {
              day: '2-digit',
              month: 'short',
              year: 'numeric'
            })}
          </span>
        </div>

        <div className="absolute bottom-5 right-5 opacity-0 group-hover:opacity-100 transition-opacity">
          <ArrowRight className="w-5 h-5 text-amber-400" />
        </div>
      </div>
    </Link>
  )
}







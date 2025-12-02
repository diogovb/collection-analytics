'use client'

import Link from 'next/link'
import { Report } from '@/types'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { 
  BarChart3, 
  Calendar, 
  MoreVertical, 
  Trash, 
  Copy,
  ExternalLink,
  FileText
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { deleteReport, duplicateReport } from '@/lib/data'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

interface ReportsListProps {
  reports: (Report & { widgets?: { type: string; title: string }[] })[]
  brandSlug: string
}

export function ReportsList({ reports, brandSlug }: ReportsListProps) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)

  const handleDelete = async (reportId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    if (!confirm('Tem certeza que deseja excluir este relatório?')) return
    
    setDeletingId(reportId)
    try {
      await deleteReport(reportId)
      router.refresh()
    } catch (error) {
      console.error('Error deleting report:', error)
    } finally {
      setDeletingId(null)
    }
  }

  const handleDuplicate = async (reportId: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    
    setDuplicatingId(reportId)
    try {
      const newReport = await duplicateReport(reportId)
      if (newReport) {
        router.refresh()
      }
    } catch (error) {
      console.error('Error duplicating report:', error)
    } finally {
      setDuplicatingId(null)
    }
  }

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    } catch {
      return dateStr
    }
  }

  if (reports.length === 0) {
    return (
      <div className="text-center py-12 rounded-xl border border-dashed border-border/50 bg-muted/10">
        <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-muted/30 flex items-center justify-center">
          <FileText className="w-6 h-6 text-muted-foreground" />
        </div>
        <h4 className="text-sm font-medium text-foreground mb-1">Nenhum relatório ainda</h4>
        <p className="text-sm text-muted-foreground">
          Crie seu primeiro relatório para começar a analisar seus dados
        </p>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {reports.map((report) => (
        <Link
          key={report.id}
          href={`/brand/${brandSlug}/analytics/${report.id}`}
          className="group"
        >
          <Card className="h-full transition-all duration-200 hover:border-amber-500/30 hover:shadow-lg hover:shadow-amber-500/5 bg-card/50 backdrop-blur-sm">
            <CardContent className="p-4">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-amber-500/20 to-orange-500/20 flex items-center justify-center group-hover:from-amber-500/30 group-hover:to-orange-500/30 transition-colors">
                    <BarChart3 className="w-5 h-5 text-amber-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="font-medium text-foreground truncate group-hover:text-amber-400 transition-colors">
                      {report.name}
                    </h4>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="w-3 h-3" />
                      <span>{formatDate(report.updatedAt)}</span>
                    </div>
                  </div>
                </div>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild onClick={(e) => e.preventDefault()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={(e) => handleDuplicate(report.id, e as any)}>
                      <Copy className="w-4 h-4 mr-2" />
                      {duplicatingId === report.id ? 'Duplicando...' : 'Duplicar'}
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href={`/brand/${brandSlug}/analytics/${report.id}`} target="_blank">
                        <ExternalLink className="w-4 h-4 mr-2" />
                        Abrir em nova aba
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => handleDelete(report.id, e as any)}
                      className="text-destructive focus:text-destructive"
                    >
                      <Trash className="w-4 h-4 mr-2" />
                      {deletingId === report.id ? 'Excluindo...' : 'Excluir'}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              {/* Widgets preview */}
              {report.widgets && report.widgets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {report.widgets.slice(0, 4).map((widget, i) => (
                    <span
                      key={i}
                      className="text-xs px-2 py-0.5 rounded-md bg-muted/50 text-muted-foreground"
                    >
                      {widget.title || widget.type}
                    </span>
                  ))}
                  {report.widgets.length > 4 && (
                    <span className="text-xs px-2 py-0.5 rounded-md bg-muted/50 text-muted-foreground">
                      +{report.widgets.length - 4}
                    </span>
                  )}
                </div>
              )}

              {(!report.widgets || report.widgets.length === 0) && (
                <p className="text-xs text-muted-foreground">
                  Nenhum widget ainda
                </p>
              )}
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  )
}

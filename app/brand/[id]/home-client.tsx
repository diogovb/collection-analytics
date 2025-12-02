'use client'

import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { createReport, upsertWidget, updateReport } from '@/lib/data'
import { Template } from '@/lib/templates'
import { NewReportModal } from '@/components/new-report-modal'
import { useState } from 'react'

interface HomeClientProps {
  brandId: string
  brandSlug: string
  showCreateButton?: boolean
  variant?: 'default' | 'secondary'
}

export function HomeClient({ 
  brandId, 
  brandSlug, 
  showCreateButton, 
  variant = 'default',
}: HomeClientProps) {
  const router = useRouter()
  const [isCreating, setIsCreating] = useState(false)
  const [isModalOpen, setIsModalOpen] = useState(false)

  const handleCreateReport = async () => {
    setIsCreating(true)
    try {
      const report = await createReport(brandId, 'Novo Relatório')
      if (report) {
        router.push(`/brand/${brandSlug}/analytics/${report.id}`)
      }
    } catch (error) {
      console.error('Error creating report:', error)
    } finally {
      setIsCreating(false)
      setIsModalOpen(false)
    }
  }

  const handleTemplateSelect = async (selectedTemplate: Template) => {
    setIsCreating(true)
    try {
      // Create report with template name
      const report = await createReport(brandId, selectedTemplate.name)
      if (!report) {
        throw new Error('Failed to create report')
      }

      // First, create all widgets and collect their real UUIDs
      const savedWidgets = []
      for (const templateWidget of selectedTemplate.widgets) {
        const savedWidget = await upsertWidget({
          id: `widget-temp-${Date.now()}-${Math.random()}`, // Temp ID, will be replaced by DB UUID
          reportId: report.id,
          title: templateWidget.title,
          type: templateWidget.visualization,
          config: {
            title: templateWidget.title,
            metric: templateWidget.metric,
            dimension: templateWidget.dimension,
            visualization: templateWidget.visualization,
            dateRange: templateWidget.dateRange,
            filters: templateWidget.filters || [],
          }
        })
        
        if (savedWidget) {
          savedWidgets.push({
            widget: savedWidget,
            position: templateWidget.position
          })
        }
      }

      // Build layout using the real UUIDs from saved widgets
      const layout = savedWidgets.map(({ widget, position }) => ({
        i: widget.id,
        x: position.x,
        y: position.y,
        w: position.w,
        h: position.h,
      }))

      // Update report with the correct layout
      await updateReport(report.id, { layout })

      router.push(`/brand/${brandSlug}/analytics/${report.id}`)
    } catch (error) {
      console.error('Error creating report from template:', error)
    } finally {
      setIsCreating(false)
      setIsModalOpen(false)
    }
  }

  const openModal = () => setIsModalOpen(true)

  // Render create button
  if (showCreateButton) {
    if (variant === 'secondary') {
      return (
        <>
          <Button 
            onClick={openModal}
            disabled={isCreating}
            variant="outline"
            className="border-amber-500/30 text-amber-400 hover:bg-amber-500/10"
          >
            <Plus className="w-4 h-4 mr-2" />
            Criar Relatório
          </Button>
          <NewReportModal
            open={isModalOpen}
            onOpenChange={setIsModalOpen}
            onCreateBlank={handleCreateReport}
            onSelectTemplate={handleTemplateSelect}
            isCreating={isCreating}
          />
        </>
      )
    }

    return (
      <>
        <Button 
          onClick={openModal}
          disabled={isCreating}
          className="bg-primary hover:bg-primary/90 text-primary-foreground border-0"
        >
          <Plus className="w-4 h-4 mr-2" />
          Criar Relatório
        </Button>
        <NewReportModal
          open={isModalOpen}
          onOpenChange={setIsModalOpen}
          onCreateBlank={handleCreateReport}
          onSelectTemplate={handleTemplateSelect}
          isCreating={isCreating}
        />
      </>
    )
  }

  // Default: header button
  return (
    <>
      <Button 
        onClick={openModal}
        disabled={isCreating}
        size="sm"
        className="bg-primary hover:bg-primary/90 text-primary-foreground border-0"
      >
        <Plus className="w-4 h-4 mr-2" />
        Novo Relatório
      </Button>
      <NewReportModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        onCreateBlank={handleCreateReport}
        onSelectTemplate={handleTemplateSelect}
        isCreating={isCreating}
      />
    </>
  )
}

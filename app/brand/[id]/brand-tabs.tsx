'use client'

import { useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BarChart3, Radio, Plus } from 'lucide-react'
import { RealtimeView } from './realtime'
import { Report } from '@/types'
import { ReportsList } from '@/components/reports-list'
import { Template } from '@/lib/templates'
import { Button } from '@/components/ui/button'
import { NewReportModal } from '@/components/new-report-modal'
import { useRouter } from 'next/navigation'
import { createReport, upsertWidget, updateReport } from '@/lib/data'

interface BrandTabsProps {
  brandId: string
  brandSlug: string
  brandName: string
  reports: (Report & { widgets?: { type: string; title: string }[] })[]
}

export function BrandTabs({ brandId, brandSlug, brandName, reports }: BrandTabsProps) {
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
      const report = await createReport(brandId, selectedTemplate.name)
      if (!report) {
        throw new Error('Failed to create report')
      }

      const savedWidgets = []
      for (const templateWidget of selectedTemplate.widgets) {
        const savedWidget = await upsertWidget({
          id: `widget-temp-${Date.now()}-${Math.random()}`,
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

      const layout = savedWidgets.map(({ widget, position }) => ({
        i: widget.id,
        x: position.x,
        y: position.y,
        w: position.w,
        h: position.h,
      }))

      await updateReport(report.id, { layout })
      router.push(`/brand/${brandSlug}/analytics/${report.id}`)
    } catch (error) {
      console.error('Error creating report from template:', error)
    } finally {
      setIsCreating(false)
      setIsModalOpen(false)
    }
  }

  return (
    <>
      <Tabs defaultValue="realtime" className="w-full">
        <TabsList className="bg-muted/30 border border-border/50 p-1">
          <TabsTrigger 
            value="realtime"
            className="data-[state=active]:bg-background data-[state=active]:text-foreground flex items-center gap-2"
          >
            <Radio className="w-4 h-4" />
            Tempo Real
          </TabsTrigger>
          <TabsTrigger 
            value="reports" 
            className="data-[state=active]:bg-background data-[state=active]:text-foreground flex items-center gap-2"
          >
            <BarChart3 className="w-4 h-4" />
            Relatórios
          </TabsTrigger>
        </TabsList>

        <TabsContent value="reports" className="mt-6">
          {/* Header with create button */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-semibold text-foreground">Seus Relatórios</h3>
              <p className="text-sm text-muted-foreground">
                {reports.length === 0 
                  ? 'Você ainda não tem relatórios' 
                  : `${reports.length} relatório${reports.length > 1 ? 's' : ''} criado${reports.length > 1 ? 's' : ''}`
                }
              </p>
            </div>
            <Button 
              onClick={() => setIsModalOpen(true)}
              disabled={isCreating}
              className="bg-primary hover:bg-primary/90 text-primary-foreground border-0"
            >
              <Plus className="w-4 h-4 mr-2" />
              Criar Relatório
            </Button>
          </div>

          <ReportsList reports={reports} brandSlug={brandSlug} />
        </TabsContent>

        <TabsContent value="realtime" className="mt-6">
          <RealtimeView brandId={brandId} brandName={brandName} />
        </TabsContent>
      </Tabs>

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

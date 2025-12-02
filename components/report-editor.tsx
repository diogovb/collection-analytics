'use client'

import React, { useState, useEffect, useRef } from 'react'
import { Responsive, WidthProvider } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import { Report, Widget } from '@/types'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Plus, Settings, Trash, ArrowLeft, Sparkles as SparklesIcon, LayoutGrid, Pencil, BarChart3, PieChart, TrendingUp, Table2, Users, DollarSign, Package, MapPin, Check, X, GripVertical } from 'lucide-react'
import { ConfigPanel } from './config-panel'
import { WidgetRenderer, DrilldownContext } from './widget-renderer'
import { DrilldownModal } from './drilldown-modal'
import { generateSmartAnalysis, AIAdvancedConfig } from '@/lib/ai'
import { Input } from '@/components/ui/input'
import { Loader2, Sparkles } from 'lucide-react'
import { updateReport, getWidgets, upsertWidget, deleteWidget } from '@/lib/data'
import { AIAssistant } from './ai-assistant'
import Link from 'next/link'
import { QUICK_ANALYSES, QuickAnalysis } from '@/lib/templates'

const ResponsiveGridLayout = WidthProvider(Responsive)

interface ReportEditorProps {
    report: Report
    brandSlug?: string
    brandName: string
}

export function ReportEditor({ report, brandSlug, brandName }: ReportEditorProps) {
    const [layout, setLayout] = useState(report.layout || [])
    const [widgets, setWidgets] = useState<Widget[]>([])

    const [isConfigOpen, setIsConfigOpen] = useState(false)
    const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
    const [loadingSlotId, setLoadingSlotId] = useState<string | null>(null)
    const [aiPrompts, setAiPrompts] = useState<Record<string, string>>({})
    const [isAIAssistantOpen, setIsAIAssistantOpen] = useState(false)
    
    // Drilldown state
    const [drilldownOpen, setDrilldownOpen] = useState(false)
    const [drilldownContext, setDrilldownContext] = useState<DrilldownContext | null>(null)
    
    // Editable title state
    const [isEditingTitle, setIsEditingTitle] = useState(false)
    const [editedTitle, setEditedTitle] = useState(report.name)
    const titleInputRef = useRef<HTMLInputElement>(null)

    // Load widgets on mount
    useEffect(() => {
        const loadWidgets = async () => {
            console.log('[ReportEditor] Loading widgets for report:', report.id)
            const loadedWidgets = await getWidgets(report.id)
            console.log('[ReportEditor] Loaded widgets:', loadedWidgets.length, loadedWidgets.map(w => ({ id: w.id, title: w.title })))
            setWidgets(loadedWidgets)
        }
        loadWidgets()
    }, [report.id])

    // Debug: Log current state
    useEffect(() => {
        console.log('[ReportEditor] State updated - widgets:', widgets.length, 'layout:', layout.length)
        if (layout.length > 0 && widgets.length > 0) {
            console.log('[ReportEditor] Layout IDs:', layout.map((l: any) => l.i))
            console.log('[ReportEditor] Widget IDs:', widgets.map(w => w.id))
        }
    }, [widgets, layout])

    // Focus input when editing title
    useEffect(() => {
        if (isEditingTitle && titleInputRef.current) {
            titleInputRef.current.focus()
            titleInputRef.current.select()
        }
    }, [isEditingTitle])

    const handleTitleDoubleClick = () => {
        setIsEditingTitle(true)
        setEditedTitle(report.name)
    }

    const handleTitleSave = async () => {
        if (editedTitle.trim() && editedTitle !== report.name) {
            await updateReport(report.id, { name: editedTitle.trim() })
            report.name = editedTitle.trim()
        }
        setIsEditingTitle(false)
    }

    const handleTitleCancel = () => {
        setEditedTitle(report.name)
        setIsEditingTitle(false)
    }

    const handleTitleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            handleTitleSave()
        } else if (e.key === 'Escape') {
            handleTitleCancel()
        }
    }

    const onLayoutChange = async (newLayout: any) => {
        setLayout(newLayout)
        await updateReport(report.id, { layout: newLayout })
    }

    const handleAddSlot = () => {
        const newId = `widget-${Date.now()}`
        const newItem = { i: newId, x: 0, y: Infinity, w: 4, h: 4 }
        setLayout([...layout, newItem])
    }

    const handleConfigure = (id: string) => {
        setSelectedSlotId(id)
        setIsConfigOpen(true)
    }

    const handleSaveConfig = async (config: any) => {
        if (selectedSlotId) {
            // Optimistic update
            let newWidgets = [...widgets]
            const existingIndex = newWidgets.findIndex((w) => w.id === selectedSlotId)

            const widgetData: Widget = {
                id: selectedSlotId,
                reportId: report.id,
                title: config.title,
                type: config.visualization as Widget['type'],
                config
            }

            if (existingIndex >= 0) {
                newWidgets[existingIndex] = widgetData
            } else {
                newWidgets.push(widgetData)
            }
            setWidgets(newWidgets)

            // Persist to DB
            const savedWidget = await upsertWidget(widgetData)

            // Update local ID if it was a temp ID and we got a real UUID back
            if (savedWidget && savedWidget.id !== selectedSlotId) {
                // Update layout item i as well
                const newLayout = layout.map((l: any) => l.i === selectedSlotId ? { ...l, i: savedWidget.id } : l)
                setLayout(newLayout)
                await updateReport(report.id, { layout: newLayout })

                // Update widgets list with real ID
                setWidgets(prev => prev.map(w => w.id === selectedSlotId ? savedWidget : w))
            }
        }
    }

    const handleAiGenerate = async (id: string) => {
        const prompt = aiPrompts[id]
        if (!prompt) return

        setLoadingSlotId(id)
        try {
            // Usar generateSmartAnalysis para suportar análises complexas com SQL
            const config = await generateSmartAnalysis(prompt, brandName)

            // Determinar o tipo de visualização correto
            let widgetType: Widget['type'] = config.visualization as Widget['type']
            
            // Se for análise SQL livre, usar dynamic_table
            if (config.analysisType === 'sql_free' && config.sqlAnalysis) {
                widgetType = config.sqlAnalysis.visualization === 'dynamic_table' 
                    ? 'dynamic_table' 
                    : config.sqlAnalysis.visualization as Widget['type']
            }

            const widgetData: Widget = {
                id,
                reportId: report.id,
                title: config.title,
                type: widgetType,
                config: {
                    ...config,
                    // Garantir que sqlAnalysis seja incluído para SQL livre
                    sqlAnalysis: config.sqlAnalysis,
                    visualization: widgetType,
                }
            }

            // Optimistic
            setWidgets(prev => [...prev.filter(w => w.id !== id), widgetData])

            // Persist
            const savedWidget = await upsertWidget(widgetData)
            if (savedWidget && savedWidget.id !== id) {
                const newLayout = layout.map((l: any) => l.i === id ? { ...l, i: savedWidget.id } : l)
                setLayout(newLayout)
                await updateReport(report.id, { layout: newLayout })
                setWidgets(prev => prev.map(w => w.id === id ? savedWidget : w))
            }

        } catch (error) {
            console.error('AI generation failed', error)
        } finally {
            setLoadingSlotId(null)
        }
    }

    const handleDeleteWidget = async (id: string) => {
        // Optimistic update
        const newLayout = layout.filter((l: any) => l.i !== id)
        const newWidgets = widgets.filter((w) => w.id !== id)

        setLayout(newLayout)
        setWidgets(newWidgets)

        // Persist
        try {
            await updateReport(report.id, { layout: newLayout })

            // Only delete from DB if it's a real UUID (not a temp ID)
            if (!id.startsWith('widget-')) {
                await deleteWidget(id)
            }
        } catch (error) {
            console.error('Error deleting widget:', error)
            // Revert optimistic update if needed? 
            // For now, we'll just log it as the UI is already updated
        }
    }

    const getWidget = (id: string) => {
        const found = widgets.find((w) => w.id === id)
        if (!found && widgets.length > 0) {
            console.warn('[getWidget] Widget not found:', id, 'Available:', widgets.map(w => w.id))
        }
        return found
    }

    // Função para aplicar configuração do AI Assistant
    const handleAIApply = async (config: AIAdvancedConfig) => {
        const newId = `widget-${Date.now()}`
        const newItem = { i: newId, x: 0, y: Infinity, w: 6, h: 4 }
        setLayout([...layout, newItem])

        // Determinar o tipo de visualização
        let widgetType: Widget['type'] = config.visualization as Widget['type']
        if (config.analysisType === 'sql_free' && config.sqlAnalysis) {
            widgetType = config.sqlAnalysis.visualization === 'dynamic_table' 
                ? 'dynamic_table' 
                : config.sqlAnalysis.visualization as Widget['type']
        }

        const widgetData: Widget = {
            id: newId,
            reportId: report.id,
            title: config.title,
            type: widgetType,
            config: {
                ...config,
                sqlAnalysis: config.sqlAnalysis,
                visualization: widgetType,
            }
        }

        setWidgets(prev => [...prev, widgetData])

        // Persist
        const savedWidget = await upsertWidget(widgetData)
        if (savedWidget && savedWidget.id !== newId) {
            const newLayout = layout.map((l: any) => l.i === newId ? { ...l, i: savedWidget.id } : l)
            setLayout([...newLayout, { ...newItem, i: savedWidget.id }])
            await updateReport(report.id, { layout: [...newLayout, { ...newItem, i: savedWidget.id }] })
            setWidgets(prev => prev.map(w => w.id === newId ? savedWidget : w))
        }
    }

    // Função para editar configuração do AI Assistant (abre o config panel)
    const handleAIEdit = (config: AIAdvancedConfig) => {
        const newId = `widget-${Date.now()}`
        const newItem = { i: newId, x: 0, y: Infinity, w: 6, h: 4 }
        setLayout([...layout, newItem])
        setSelectedSlotId(newId)
        setIsConfigOpen(true)
    }

    // Handler para drill-down - abre o modal com o contexto do widget clicado
    const handleDrilldown = (context: DrilldownContext) => {
        setDrilldownContext(context)
        setDrilldownOpen(true)
    }

    // Função para criar widget a partir de uma Quick Analysis
    const handleQuickAnalysis = async (analysis: QuickAnalysis) => {
        const newId = `widget-${Date.now()}`
        
        // Determinar tamanho baseado no tipo de visualização
        const sizeMap: Record<string, { w: number; h: number }> = {
            kpi: { w: 3, h: 2 },
            bar: { w: 6, h: 4 },
            line: { w: 8, h: 4 },
            pie: { w: 4, h: 4 },
            table: { w: 6, h: 4 },
            custom_table: { w: 8, h: 4 }
        }
        const size = sizeMap[analysis.config.visualization] || { w: 4, h: 4 }
        
        const newItem = { i: newId, x: 0, y: Infinity, w: size.w, h: size.h }
        setLayout([...layout, newItem])

        const widgetData: Widget = {
            id: newId,
            reportId: report.id,
            title: analysis.config.title,
            type: analysis.config.visualization as Widget['type'],
            config: {
                title: analysis.config.title,
                metric: analysis.config.metric,
                dimension: analysis.config.dimension,
                visualization: analysis.config.visualization,
                dateRange: analysis.config.dateRange,
                filters: [],
            }
        }

        // Optimistic update
        setWidgets(prev => [...prev, widgetData])

        // Persist to DB
        const savedWidget = await upsertWidget(widgetData)
        if (savedWidget && savedWidget.id !== newId) {
            const newLayout = layout.map((l: any) => l.i === newId ? { ...l, i: savedWidget.id } : l)
            setLayout([...newLayout, { ...newItem, i: savedWidget.id }])
            await updateReport(report.id, { layout: [...newLayout, { ...newItem, i: savedWidget.id }] })
            setWidgets(prev => prev.map(w => w.id === newId ? savedWidget : w))
        }
    }

    return (
        <div className="h-full flex flex-col">
            {/* Header com navegação e ações */}
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-border/50">
                <div className="flex items-center gap-4">
                    <Link href={brandSlug ? `/brand/${brandSlug}` : '/'}>
                        <Button variant="ghost" size="icon" className="h-9 w-9">
                            <ArrowLeft className="h-5 w-5" />
                        </Button>
                    </Link>
                    <div>
                        {isEditingTitle ? (
                            <div className="flex items-center gap-2">
                                <Input
                                    ref={titleInputRef}
                                    value={editedTitle}
                                    onChange={(e) => setEditedTitle(e.target.value)}
                                    onKeyDown={handleTitleKeyDown}
                                    onBlur={handleTitleSave}
                                    className="text-xl font-semibold h-8 w-64"
                                />
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleTitleSave}>
                                    <Check className="h-4 w-4 text-green-500" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleTitleCancel}>
                                    <X className="h-4 w-4 text-red-500" />
                                </Button>
                            </div>
                        ) : (
                            <h1 
                                className="text-xl font-semibold text-foreground cursor-pointer hover:text-amber-400 transition-colors group flex items-center gap-2"
                                onDoubleClick={handleTitleDoubleClick}
                                title="Clique duas vezes para editar"
                            >
                                {report.name}
                                <Pencil className="h-3.5 w-3.5 opacity-0 group-hover:opacity-50 transition-opacity" />
                            </h1>
                        )}
                        <p className="text-sm text-muted-foreground">{brandName}</p>
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <Button 
                        variant="ghost"
                        onClick={() => setIsAIAssistantOpen(true)}
                        className="text-muted-foreground hover:!text-primary hover:!bg-primary/10"
                    >
                        <SparklesIcon className="mr-2 h-4 w-4" />
                        Criar com IA
                    </Button>
                    <Button onClick={handleAddSlot}>
                        <Plus className="mr-2 h-4 w-4" />
                        Adicionar Widget
                    </Button>
                </div>
            </div>

            <ResponsiveGridLayout
                className="layout"
                layouts={{ lg: layout }}
                breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
                cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
                rowHeight={100}
                onLayoutChange={onLayoutChange}
                isDraggable
                isResizable
                draggableHandle=".drag-handle"
            >
                {layout.map((item: any) => {
                    const widget = getWidget(item.i)
                    return (
                        <div key={item.i} className="bg-card border border-border/50 rounded-xl shadow-sm relative group overflow-hidden">
                            <Card className="h-full border-0 bg-transparent">
                                {/* Header com drag handle e ações */}
                                <CardHeader className="px-3 py-2 flex flex-row items-center gap-2 space-y-0 h-[44px] border-b border-border/30">
                                    <div className="drag-handle cursor-grab active:cursor-grabbing p-1 -ml-1 rounded hover:bg-muted/50 transition-colors">
                                        <GripVertical className="h-4 w-4 text-muted-foreground/50" />
                                    </div>
                                    <CardTitle className="text-sm font-medium truncate select-none flex-1">
                                        {widget ? widget.title : 'Novo Widget'}
                                    </CardTitle>
                                    <div className="opacity-0 group-hover:opacity-100 transition-opacity flex gap-0.5" onMouseDown={(e) => e.stopPropagation()}>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-muted/50" onClick={() => handleConfigure(item.i)}>
                                            <Settings className="h-3.5 w-3.5 text-muted-foreground" />
                                        </Button>
                                        <Button variant="ghost" size="icon" className="h-7 w-7 hover:bg-destructive/10" onClick={() => handleDeleteWidget(item.i)}>
                                            <Trash className="h-3.5 w-3.5 text-destructive/70" />
                                        </Button>
                                    </div>
                                </CardHeader>
                                <CardContent className="p-4 h-[calc(100%-44px)]">
                                    {widget ? (
                                        <WidgetRenderer
                                            type={widget.type}
                                            config={widget.config}
                                            brandId={report.brandId}
                                            onDrilldown={handleDrilldown}
                                        />
                                    ) : (
                                        <div className="h-full flex flex-col items-center justify-center gap-3">
                                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500/10 to-orange-500/10 flex items-center justify-center border border-amber-500/20">
                                                <SparklesIcon className="w-6 h-6 text-amber-400/70" />
                                            </div>
                                            <div className="text-center">
                                                <p className="text-sm font-medium text-foreground mb-1">O que você quer visualizar?</p>
                                                <p className="text-xs text-muted-foreground">Use IA para criar ou configure manualmente</p>
                                            </div>
                                            <div className="w-full max-w-xs space-y-3">
                                                <div className="relative">
                                                    <Input
                                                        placeholder="Ex: Mostrar top 10 produtos..."
                                                        value={aiPrompts[item.i] || ''}
                                                        onChange={(e) => setAiPrompts(prev => ({ ...prev, [item.i]: e.target.value }))}
                                                        onKeyDown={(e) => e.key === 'Enter' && handleAiGenerate(item.i)}
                                                        disabled={loadingSlotId === item.i}
                                                        className="pr-10 text-sm bg-muted/30 border-border/50"
                                                    />
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="absolute right-0 top-0 h-full w-10 text-muted-foreground hover:text-amber-400"
                                                        onClick={() => handleAiGenerate(item.i)}
                                                        disabled={loadingSlotId === item.i}
                                                    >
                                                        {loadingSlotId === item.i ? (
                                                            <Loader2 className="h-4 w-4 animate-spin" />
                                                        ) : (
                                                            <Sparkles className="h-4 w-4" />
                                                        )}
                                                    </Button>
                                                </div>
                                                <button 
                                                    className="w-full text-xs text-center text-muted-foreground hover:text-amber-400 transition-colors py-1"
                                                    onClick={() => handleConfigure(item.i)}
                                                >
                                                    ou configurar manualmente →
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </CardContent>
                            </Card>
                        </div>
                    )
                })}
            </ResponsiveGridLayout>

            {layout.length === 0 && (
                <div className="flex h-full items-center justify-center py-12">
                    <div className="max-w-3xl w-full">
                        <div className="text-center mb-8">
                            <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 flex items-center justify-center">
                                <LayoutGrid className="w-7 h-7 text-amber-400" />
                            </div>
                            <h3 className="text-xl font-semibold text-foreground mb-2">O que você quer descobrir?</h3>
                            <p className="text-muted-foreground">Escolha uma análise rápida ou crie sua própria visualização</p>
                        </div>
                        
                        {/* Quick analyses based on real data */}
                        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
                            {QUICK_ANALYSES.map((analysis) => {
                                const iconMap = {
                                    BarChart3,
                                    Users,
                                    DollarSign,
                                    Package,
                                    TrendingUp,
                                    MapPin
                                }
                                const colorMap = {
                                    cyan: { bg: 'bg-amber-500/10', hover: 'hover:border-amber-500/40', text: 'text-amber-400', hoverBg: 'group-hover:bg-amber-500/20' },
                                    emerald: { bg: 'bg-green-500/10', hover: 'hover:border-green-500/40', text: 'text-green-400', hoverBg: 'group-hover:bg-green-500/20' },
                                    purple: { bg: 'bg-purple-500/10', hover: 'hover:border-purple-500/40', text: 'text-purple-400', hoverBg: 'group-hover:bg-purple-500/20' },
                                    amber: { bg: 'bg-orange-500/10', hover: 'hover:border-orange-500/40', text: 'text-orange-400', hoverBg: 'group-hover:bg-orange-500/20' }
                                }
                                const Icon = iconMap[analysis.iconName]
                                const colors = colorMap[analysis.color]
                                
                                return (
                                    <button
                                        key={analysis.id}
                                        onClick={() => handleQuickAnalysis(analysis)}
                                        className={`p-4 rounded-xl border border-border/50 bg-card/50 hover:bg-card ${colors.hover} transition-all group text-left`}
                                    >
                                        <div className={`w-10 h-10 rounded-lg ${colors.bg} ${colors.hoverBg} flex items-center justify-center mb-3 transition-colors`}>
                                            <Icon className={`w-5 h-5 ${colors.text}`} />
                                        </div>
                                        <span className="text-sm font-medium text-foreground block mb-1">{analysis.question}</span>
                                        <p className="text-xs text-muted-foreground">{analysis.description}</p>
                                    </button>
                                )
                            })}
                        </div>
                        
                        {/* Secondary actions */}
                        <div className="flex items-center justify-center gap-3 pt-4 border-t border-border/30">
                            <Button 
                                variant="ghost"
                                onClick={() => setIsAIAssistantOpen(true)} 
                                className="text-muted-foreground hover:!text-primary hover:!bg-primary/10"
                            >
                                <SparklesIcon className="mr-2 h-4 w-4" />
                                Perguntar para IA
                            </Button>
                            <Button onClick={handleAddSlot} variant="outline">
                                <Plus className="mr-2 h-4 w-4" />
                                Widget em Branco
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <ConfigPanel
                isOpen={isConfigOpen}
                onClose={() => setIsConfigOpen(false)}
                onSave={handleSaveConfig}
                initialConfig={selectedSlotId ? getWidget(selectedSlotId)?.config : undefined}
                brandId={report.brandId}
            />

            <AIAssistant
                isOpen={isAIAssistantOpen}
                onClose={() => setIsAIAssistantOpen(false)}
                onApply={handleAIApply}
                onEdit={handleAIEdit}
                brandName={brandName}
                brandId={report.brandId}
            />

            <DrilldownModal
                isOpen={drilldownOpen}
                onClose={() => {
                    setDrilldownOpen(false)
                    setDrilldownContext(null)
                }}
                brandId={report.brandId}
                context={drilldownContext}
            />
        </div>
    )
}

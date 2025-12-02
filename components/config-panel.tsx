'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { useState, useEffect } from 'react'
import { 
  Plus, 
  X, 
  Loader2, 
  BarChart3, 
  LineChart, 
  PieChart, 
  Table2, 
  Hash,
  Users,
  Package,
  DollarSign,
  MapPin,
  Calendar,
  Filter,
  Eye,
  Check,
  ChevronRight,
  Sparkles
} from 'lucide-react'
import { getFilterValues, fetchAnalyticsData, checkBrandHasPriceData } from '@/lib/analytics'
import { cn } from '@/lib/utils'

interface ConfigPanelProps {
  isOpen: boolean
  onClose: () => void
  onSave: (config: any) => void
  initialConfig?: any
  brandId: string
}

interface FilterItem {
  id: string
  field: string
  value: string[]
  mode: 'include' | 'exclude'  // 'include' = contém, 'exclude' = não contém
}

// Métricas em linguagem de negócio
// NOTA: Removidas métricas que usam campos inexistentes no ClickHouse:
// - sum_projection (totalProjectionPrice não existe)
// - avg_category_price (avgCategoryPrice não existe)
const METRICS = [
  { 
    id: 'count_projects', 
    label: 'Total de Projetos', 
    description: 'Quantidade de projetos criados',
    icon: BarChart3,
    color: 'gold'
  },
  { 
    id: 'count_users', 
    label: 'Usuários Únicos', 
    description: 'Arquitetos e designers ativos',
    icon: Users,
    color: 'green'
  },
  { 
    id: 'product_count', 
    label: 'Volume de Produtos', 
    description: 'Quantidade total de itens',
    icon: Package,
    color: 'gold'
  },
  { 
    id: 'unique_products', 
    label: 'Produtos Únicos', 
    description: 'SKUs diferentes utilizados',
    icon: Package,
    color: 'green'
  },
  { 
    id: 'count_distinct_states', 
    label: 'Estados Ativos', 
    description: 'Número de estados com atividade',
    icon: MapPin,
    color: 'purple'
  },
  { 
    id: 'count_distinct_cities', 
    label: 'Cidades Ativas', 
    description: 'Número de cidades com atividade',
    icon: MapPin,
    color: 'purple'
  },
  { 
    id: 'sum_total', 
    label: 'Receita Real', 
    description: 'Soma de vendas (marcas com preço)',
    icon: DollarSign,
    color: 'purple',
    requiresPrice: true
  },
  { 
    id: 'avg_price', 
    label: 'Preço Médio', 
    description: 'Ticket médio (marcas com preço)',
    icon: DollarSign,
    color: 'amber',
    requiresPrice: true
  },
]

// Dimensões em linguagem de negócio
// NOTA: 'name' trocado por 'email' porque o campo 'name' não existe na tabela ClickHouse
const DIMENSIONS = [
  { id: 'none', label: 'Nenhuma (apenas número)', description: 'Mostra um KPI único', icon: Hash },
  { id: 'createdAt', label: 'Tempo (Mês)', description: 'Evolução ao longo do tempo', icon: Calendar },
  { id: 'state', label: 'Estado', description: 'Distribuição por UF', icon: MapPin },
  { id: 'city', label: 'Cidade', description: 'Distribuição por cidade', icon: MapPin },
  { id: 'productTitle', label: 'Produto', description: 'Por nome do produto', icon: Package },
  { id: 'categoryName', label: 'Categoria', description: 'Por categoria de produto', icon: Package },
  { id: 'email', label: 'Arquiteto', description: 'Por email do usuário', icon: Users },
  { id: 'assetType', label: 'Tipo de Asset', description: 'Modelo, material, etc.', icon: Package },
]

// Visualizações
const VISUALIZATIONS = [
  { id: 'kpi', label: 'Número', description: 'KPI grande', icon: Hash },
  { id: 'bar', label: 'Barras', description: 'Gráfico de barras', icon: BarChart3 },
  { id: 'line', label: 'Linha', description: 'Gráfico de linha', icon: LineChart },
  { id: 'pie', label: 'Pizza', description: 'Gráfico de pizza', icon: PieChart },
  { id: 'table', label: 'Tabela', description: 'Lista detalhada', icon: Table2 },
  { id: 'custom_table', label: 'Tabela Customizada', description: 'Múltiplas colunas', icon: Table2 },
]

// Colunas disponíveis para tabela customizada
const CUSTOM_TABLE_COLUMNS = [
  { id: 'userName', label: 'Nome', description: 'Nome do arquiteto', icon: Users },
  { id: 'email', label: 'Email', description: 'Email do usuário', icon: Users },
  { id: 'productTitle', label: 'Produto', description: 'Nome do produto (com imagem)', icon: Package },
  { id: 'categoryName', label: 'Categoria', description: 'Categoria do produto', icon: Package },
  { id: 'city', label: 'Cidade', description: 'Cidade do usuário', icon: MapPin },
  { id: 'state', label: 'Estado', description: 'Estado (UF)', icon: MapPin },
  { id: 'qty', label: 'Quantidade', description: 'Quantidade do produto', icon: Hash },
  { id: 'createdAt', label: 'Data', description: 'Data do registro', icon: Calendar },
]

// Períodos
const DATE_RANGES = [
  { id: 'today', label: 'Hoje' },
  { id: 'yesterday', label: 'Ontem' },
  { id: 'last_7_days', label: 'Últimos 7 dias' },
  { id: 'last_30_days', label: 'Últimos 30 dias' },
  { id: 'last_90_days', label: 'Últimos 90 dias' },
  { id: 'this_month', label: 'Este mês' },
  { id: 'all_time', label: 'Todo o período' },
]

// Campos para filtros
// NOTA: userName disponível via JOIN com product_download, email é fallback
const FILTER_FIELDS = [
  { label: 'Cidade', value: 'city' },
  { label: 'Estado', value: 'state' },
  { label: 'Arquiteto', value: 'email' },
  { label: 'Produto', value: 'productTitle' },
  { label: 'Categoria', value: 'categoryName' },
  { label: 'Tipo de Asset', value: 'assetType' },
]

const colorClasses: Record<string, string> = {
  gold: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  green: 'bg-green-500/20 text-green-400 border-green-500/30',
  purple: 'bg-purple-500/20 text-purple-400 border-purple-500/30',
  amber: 'bg-orange-500/20 text-orange-400 border-orange-500/30',
}

export function ConfigPanel({ isOpen, onClose, onSave, initialConfig, brandId }: ConfigPanelProps) {
  const [title, setTitle] = useState(initialConfig?.title || '')
  const [metric, setMetric] = useState(initialConfig?.metric || '')
  const [dimension, setDimension] = useState(initialConfig?.dimension || 'none')
  const [visualization, setVisualization] = useState(initialConfig?.visualization || 'kpi')
  const [dateRange, setDateRange] = useState(initialConfig?.dateRange || 'last_30_days')
  const [filters, setFilters] = useState<FilterItem[]>(initialConfig?.filters || [])
  
  // Colunas para tabela customizada
  const [selectedColumns, setSelectedColumns] = useState<string[]>(
    initialConfig?.columns || ['email', 'productTitle', 'createdAt']
  )
  
  // Filter UI state
  const [isAddingFilter, setIsAddingFilter] = useState(false)
  const [newFilterField, setNewFilterField] = useState('')
  const [filterOptions, setFilterOptions] = useState<string[]>([])
  const [loadingOptions, setLoadingOptions] = useState(false)
  const [selectedOptions, setSelectedOptions] = useState<string[]>([])
  const [optionSearch, setOptionSearch] = useState('')
  
  // Preview state
  const [previewData, setPreviewData] = useState<any[]>([])
  const [loadingPreview, setLoadingPreview] = useState(false)
  
  // Validação de métricas por marca
  const [hasPriceData, setHasPriceData] = useState(true)
  const [checkingPrice, setCheckingPrice] = useState(false)
  
  // Estado para geração de título via IA
  const [generatingTitle, setGeneratingTitle] = useState(false)

  // Reset state when panel opens
  useEffect(() => {
    if (isOpen) {
      setTitle(initialConfig?.title || '')
      setMetric(initialConfig?.metric || '')
      setDimension(initialConfig?.dimension || 'none')
      setVisualization(initialConfig?.visualization || 'kpi')
      setDateRange(initialConfig?.dateRange || 'last_30_days')
      setFilters(initialConfig?.filters || [])
      setSelectedColumns(initialConfig?.columns || ['email', 'productTitle', 'createdAt'])
    }
  }, [isOpen, initialConfig])
  
  // Verificar se a marca tem dados de preço
  useEffect(() => {
    if (isOpen && brandId) {
      const checkPrice = async () => {
        setCheckingPrice(true)
        try {
          const hasPrice = await checkBrandHasPriceData(brandId)
          setHasPriceData(hasPrice)
        } catch (error) {
          console.error('Error checking price data:', error)
          setHasPriceData(false)
        } finally {
          setCheckingPrice(false)
        }
      }
      checkPrice()
    }
  }, [isOpen, brandId])

  // Auto-suggest visualization based on metric and dimension
  useEffect(() => {
    if (dimension === 'none') {
      setVisualization('kpi')
    } else if (dimension === 'createdAt') {
      setVisualization('line')
    } else if (!visualization || visualization === 'kpi') {
      setVisualization('bar')
    }
  }, [dimension])

  // Load preview when config changes
  useEffect(() => {
    if (!metric || !brandId) return
    
    const loadPreview = async () => {
      setLoadingPreview(true)
      try {
        const data = await fetchAnalyticsData(brandId, {
          metric,
          dimension,
          visualization,
          dateRange,
          filters
        })
        setPreviewData(data)
      } catch (error) {
        console.error('Preview error:', error)
      } finally {
        setLoadingPreview(false)
      }
    }
    
    const debounce = setTimeout(loadPreview, 500)
    return () => clearTimeout(debounce)
  }, [metric, dimension, visualization, dateRange, filters, brandId])

  // Load filter options
  useEffect(() => {
    if (newFilterField && brandId) {
      const loadOptions = async () => {
        setLoadingOptions(true)
        try {
          const values = await getFilterValues(brandId, newFilterField, optionSearch)
          setFilterOptions(values)
        } catch (error) {
          console.error('Failed to load filter options', error)
        } finally {
          setLoadingOptions(false)
        }
      }
      const debounce = setTimeout(loadOptions, 300)
      return () => clearTimeout(debounce)
    }
  }, [newFilterField, brandId, optionSearch])

  const handleSave = () => {
    const selectedMetric = METRICS.find(m => m.id === metric)
    const finalTitle = title || selectedMetric?.label || 'Análise'
    
    const configData: any = {
      title: finalTitle,
      metric,
      dimension,
      visualization,
      dateRange,
      filters,
    }
    
    // Incluir colunas para tabela customizada
    if (visualization === 'custom_table') {
      configData.columns = selectedColumns
    }
    
    onSave(configData)
    onClose()
  }
  
  // Toggle coluna para tabela customizada
  const toggleColumn = (columnId: string) => {
    if (selectedColumns.includes(columnId)) {
      // Manter pelo menos uma coluna selecionada
      if (selectedColumns.length > 1) {
        setSelectedColumns(selectedColumns.filter(c => c !== columnId))
      }
    } else {
      setSelectedColumns([...selectedColumns, columnId])
    }
  }

  // Estado para modo do filtro (include/exclude)
  const [filterMode, setFilterMode] = useState<'include' | 'exclude'>('include')

  const addFilter = () => {
    if (newFilterField && selectedOptions.length > 0) {
      setFilters([...filters, { 
        id: Date.now().toString(), 
        field: newFilterField, 
        value: selectedOptions,
        mode: filterMode
      }])
      setNewFilterField('')
      setSelectedOptions([])
      setIsAddingFilter(false)
      setOptionSearch('')
      setFilterMode('include') // Reset para include
    }
  }

  const removeFilter = (id: string) => {
    setFilters(filters.filter(f => f.id !== id))
  }

  const toggleOption = (option: string) => {
    if (selectedOptions.includes(option)) {
      setSelectedOptions(selectedOptions.filter(o => o !== option))
    } else {
      setSelectedOptions([...selectedOptions, option])
    }
  }

  const formatPreviewValue = (value: number) => {
    if (metric.includes('total') || metric.includes('price') || metric.includes('projection')) {
      return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)
    }
    return new Intl.NumberFormat('pt-BR').format(value)
  }

  // Função para gerar título via IA baseado nas seleções
  const generateTitleWithAI = async () => {
    const selectedMetric = METRICS.find(m => m.id === metric)
    const selectedDimension = DIMENSIONS.find(d => d.id === dimension)
    const selectedDateRange = DATE_RANGES.find(r => r.id === dateRange)
    
    if (!selectedMetric) {
      setTitle('Nova Análise')
      return
    }
    
    setGeneratingTitle(true)
    
    try {
      const config = {
        metric: metric,
        metricLabel: selectedMetric.label,
        dimension: dimension,
        dimensionLabel: selectedDimension?.label || 'Nenhuma',
        dateRange: dateRange,
        dateRangeLabel: selectedDateRange?.label || 'Últimos 30 dias',
        filters: filters.map(f => ({
          field: f.field,
          fieldLabel: FILTER_FIELDS.find(ff => ff.value === f.field)?.label || f.field,
          values: f.value,
          mode: f.mode
        })),
        visualization: visualization
      }
      
      const response = await fetch('/api/generate-title', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      })
      
      const data = await response.json()
      setTitle(data.title || selectedMetric.label)
    } catch (error) {
      console.error('Error generating title:', error)
      // Fallback simples
      setTitle(selectedMetric.label)
    } finally {
      setGeneratingTitle(false)
    }
  }

  return (
    <Sheet open={isOpen} onOpenChange={onClose}>
      <SheetContent className="w-[500px] sm:w-[600px] p-0 bg-card border-l border-border/50">
        <div className="flex flex-col h-full">
          {/* Header */}
          <SheetHeader className="px-6 py-4 border-b border-border/50">
            <SheetTitle className="text-lg font-semibold">Configurar Análise</SheetTitle>
          </SheetHeader>

          {/* Content */}
          <ScrollArea className="flex-1">
            <div className="p-6 space-y-6">
              {/* Title */}
              <div className="space-y-2">
                <Label className="text-sm font-medium">Título (opcional)</Label>
                <div className="relative flex items-center">
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Total de Vendas Mensal"
                    className="bg-background/50 pr-[75px]"
                  />
                  <button
                    type="button"
                    onClick={generateTitleWithAI}
                    disabled={generatingTitle || !metric}
                    className="absolute right-1.5 flex items-center gap-1 px-2 py-1 rounded-md bg-gradient-to-r from-violet-500/20 to-fuchsia-500/20 hover:from-violet-500/30 hover:to-fuchsia-500/30 border border-violet-500/30 text-violet-400 hover:text-violet-300 transition-all text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    title="Gerar título com IA"
                  >
                    {generatingTitle ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>Gerar</span>
                  </button>
                </div>
              </div>

              {/* Metric Selection */}
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-amber-500/20 flex items-center justify-center text-amber-400 text-xs font-bold">1</span>
                  O que você quer medir?
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {METRICS.map((m) => {
                    const Icon = m.icon
                    const isSelected = metric === m.id
                    const requiresPrice = (m as any).requiresPrice
                    const isUnavailable = requiresPrice && !hasPriceData
                    
                    return (
                      <button
                        key={m.id}
                        onClick={() => !isUnavailable && setMetric(m.id)}
                        disabled={isUnavailable}
                        className={cn(
                          "metric-option text-left",
                          isSelected && "selected",
                          isUnavailable && "opacity-50 cursor-not-allowed"
                        )}
                      >
                        <div className={cn("metric-option-icon", colorClasses[m.color])}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-foreground flex items-center gap-1">
                            {m.label}
                            {isUnavailable && (
                              <span className="text-[10px] text-amber-400 bg-amber-500/20 px-1 rounded">
                                Sem dados
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground truncate">{m.description}</div>
                        </div>
                        {isSelected && !isUnavailable && <Check className="w-4 h-4 text-amber-400 flex-shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Dimension Selection */}
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-green-500/20 flex items-center justify-center text-green-400 text-xs font-bold">2</span>
                  Como agrupar os dados?
                </Label>
                <div className="grid grid-cols-2 gap-2">
                  {DIMENSIONS.map((d) => {
                    const Icon = d.icon
                    const isSelected = dimension === d.id
                    return (
                      <button
                        key={d.id}
                        onClick={() => setDimension(d.id)}
                        className={cn(
                          "metric-option text-left",
                          isSelected && "selected"
                        )}
                      >
                        <div className="metric-option-icon bg-muted/50">
                          <Icon className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-foreground">{d.label}</div>
                          <div className="text-xs text-muted-foreground truncate">{d.description}</div>
                        </div>
                        {isSelected && <Check className="w-4 h-4 text-amber-400 flex-shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Date Range */}
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-purple-500/20 flex items-center justify-center text-purple-400 text-xs font-bold">3</span>
                  Período de análise
                </Label>
                <div className="flex flex-wrap gap-2">
                  {DATE_RANGES.map((range) => (
                    <button
                      key={range.id}
                      onClick={() => setDateRange(range.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                        dateRange === range.id
                          ? "bg-purple-500/20 text-purple-400 border border-purple-500/30"
                          : "bg-muted/30 text-muted-foreground hover:bg-muted/50"
                      )}
                    >
                      {range.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Visualization */}
              <div className="space-y-3">
                <Label className="text-sm font-medium flex items-center gap-2">
                  <span className="w-5 h-5 rounded bg-amber-500/20 flex items-center justify-center text-amber-400 text-xs font-bold">4</span>
                  Tipo de visualização
                </Label>
                <div className="flex flex-wrap gap-2">
                  {VISUALIZATIONS.map((v) => {
                    const Icon = v.icon
                    const isSelected = visualization === v.id
                    const isDisabled = dimension === 'none' && v.id !== 'kpi' && v.id !== 'custom_table'
                    return (
                      <button
                        key={v.id}
                        onClick={() => !isDisabled && setVisualization(v.id)}
                        disabled={isDisabled}
                        className={cn(
                          "flex flex-col items-center gap-1.5 p-3 rounded-lg transition-colors min-w-[70px]",
                          isSelected
                            ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                            : "bg-muted/30 text-muted-foreground hover:bg-muted/50",
                          isDisabled && "opacity-30 cursor-not-allowed"
                        )}
                      >
                        <Icon className="w-5 h-5" />
                        <span className="text-xs font-medium">{v.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Seleção de Colunas para Tabela Customizada */}
              {visualization === 'custom_table' && (
                <div className="space-y-3">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <span className="w-5 h-5 rounded bg-amber-500/20 flex items-center justify-center text-amber-400 text-xs font-bold">5</span>
                    Colunas da Tabela
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    {CUSTOM_TABLE_COLUMNS.map((col) => {
                      const Icon = col.icon
                      const isSelected = selectedColumns.includes(col.id)
                      return (
                        <button
                          key={col.id}
                          onClick={() => toggleColumn(col.id)}
                          className={cn(
                            "flex items-center gap-2 p-2 rounded-lg transition-colors text-left",
                            isSelected
                              ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                              : "bg-muted/30 text-muted-foreground hover:bg-muted/50"
                          )}
                        >
                          <div className={cn(
                            "w-5 h-5 rounded flex items-center justify-center",
                            isSelected ? "bg-amber-500" : "bg-muted"
                          )}>
                            {isSelected && <Check className="w-3 h-3 text-white" />}
                          </div>
                          <Icon className="w-4 h-4" />
                          <span className="text-sm font-medium">{col.label}</span>
                        </button>
                      )
                    })}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Selecione as colunas que deseja exibir na tabela. Produtos mostrarão a imagem automaticamente.
                  </p>
                </div>
              )}

              {/* Filters */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Filter className="w-4 h-4 text-muted-foreground" />
                    Filtros (opcional)
                  </Label>
                  {!isAddingFilter && (
                    <Button variant="ghost" size="sm" onClick={() => setIsAddingFilter(true)} className="text-amber-400 hover:text-amber-300">
                      <Plus className="h-4 w-4 mr-1" />
                      Adicionar
                    </Button>
                  )}
                </div>

                {/* Active Filters */}
                {filters.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {filters.map((filter) => {
                      const isExclude = filter.mode === 'exclude'
                      return (
                        <Badge 
                          key={filter.id} 
                          variant="secondary" 
                          className={cn(
                            "flex items-center gap-1.5 py-1 px-2",
                            isExclude ? "bg-red-500/20 text-red-400 border border-red-500/30" : "bg-green-500/20 text-green-400 border border-green-500/30"
                          )}
                        >
                          <span className="font-medium">
                            {FILTER_FIELDS.find(f => f.value === filter.field)?.label}
                            {isExclude ? ' ≠' : ' ='}
                          </span>
                          <span className={isExclude ? "text-red-300" : "text-green-300"}>
                            {filter.value.length > 1 ? `${filter.value.length} selecionados` : filter.value[0]}
                          </span>
                          <X className="h-3 w-3 cursor-pointer hover:text-white ml-1" onClick={() => removeFilter(filter.id)} />
                        </Badge>
                      )
                    })}
                  </div>
                )}

                {/* Add Filter UI */}
                {isAddingFilter && (
                  <div className="border border-border/50 rounded-lg p-4 space-y-4 bg-background/30">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium">Novo Filtro</span>
                      <Button variant="ghost" size="sm" onClick={() => { setIsAddingFilter(false); setNewFilterField(''); setSelectedOptions([]) }}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>

                    {!newFilterField ? (
                      <div className="grid grid-cols-3 gap-2">
                        {FILTER_FIELDS.map((field) => (
                          <Button 
                            key={field.value} 
                            variant="outline" 
                            size="sm"
                            className="justify-start"
                            onClick={() => setNewFilterField(field.value)}
                          >
                            {field.label}
                            <ChevronRight className="w-4 h-4 ml-auto" />
                          </Button>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2">
                          <Button variant="ghost" size="sm" onClick={() => setNewFilterField('')}>← Voltar</Button>
                          <span className="text-sm font-medium text-amber-400">{FILTER_FIELDS.find(f => f.value === newFilterField)?.label}</span>
                        </div>

                        <Input
                          placeholder="Buscar valores..."
                          value={optionSearch}
                          onChange={(e) => setOptionSearch(e.target.value)}
                          className="bg-background/50"
                        />

                        <ScrollArea className="h-[160px] border border-border/50 rounded-lg p-2 bg-background/30">
                          {loadingOptions ? (
                            <div className="flex justify-center p-4"><Loader2 className="animate-spin text-muted-foreground" /></div>
                          ) : (
                            <div className="space-y-1">
                              {filterOptions.map((option) => (
                                <div key={option} className="flex items-center space-x-2 px-2 py-1.5 rounded hover:bg-muted/30">
                                  <Checkbox
                                    id={option}
                                    checked={selectedOptions.includes(option)}
                                    onCheckedChange={() => toggleOption(option)}
                                  />
                                  <Label htmlFor={option} className="cursor-pointer flex-1 text-sm">{option}</Label>
                                </div>
                              ))}
                              {filterOptions.length === 0 && <div className="text-sm text-muted-foreground p-2 text-center">Nenhum valor encontrado</div>}
                            </div>
                          )}
                        </ScrollArea>

                        {/* Switcher Include/Exclude */}
                        <div className="flex items-center justify-center gap-2 py-2">
                          <button
                            onClick={() => setFilterMode('include')}
                            className={cn(
                              "px-3 py-1.5 rounded-l-lg text-sm font-medium transition-colors",
                              filterMode === 'include'
                                ? "bg-green-500/20 text-green-400 border border-green-500/30"
                                : "bg-muted/30 text-muted-foreground hover:bg-muted/50"
                            )}
                          >
                            Que contenham
                          </button>
                          <button
                            onClick={() => setFilterMode('exclude')}
                            className={cn(
                              "px-3 py-1.5 rounded-r-lg text-sm font-medium transition-colors",
                              filterMode === 'exclude'
                                ? "bg-red-500/20 text-red-400 border border-red-500/30"
                                : "bg-muted/30 text-muted-foreground hover:bg-muted/50"
                            )}
                          >
                            Que não contenham
                          </button>
                        </div>

                        <Button onClick={addFilter} disabled={selectedOptions.length === 0} className={cn(
                          "w-full text-white",
                          filterMode === 'include' 
                            ? "bg-green-500 hover:bg-green-600" 
                            : "bg-red-500 hover:bg-red-600"
                        )}>
                          {filterMode === 'include' ? 'Incluir' : 'Excluir'} ({selectedOptions.length})
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Preview */}
              {metric && (
                <div className="space-y-3 border-t border-border/50 pt-6">
                  <Label className="text-sm font-medium flex items-center gap-2">
                    <Eye className="w-4 h-4 text-muted-foreground" />
                    Preview
                  </Label>
                  <div className="rounded-lg border border-border/50 bg-background/30 p-4 min-h-[100px] flex items-center justify-center">
                    {loadingPreview ? (
                      <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                    ) : previewData.length === 0 ? (
                      <span className="text-sm text-muted-foreground">Sem dados para o período selecionado</span>
                    ) : visualization === 'kpi' ? (
                      <div className="text-center">
                        <div className="text-4xl font-bold text-foreground number-display">
                          {formatPreviewValue(previewData[0]?.value || 0)}
                        </div>
                        <div className="text-sm text-muted-foreground mt-1">
                          {METRICS.find(m => m.id === metric)?.label}
                        </div>
                      </div>
                    ) : (
                      <div className="w-full space-y-2">
                        {previewData.slice(0, 5).map((item, i) => (
                          <div key={i} className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground truncate flex-1">{item.name}</span>
                            <span className="font-medium text-foreground ml-4">{formatPreviewValue(item.value)}</span>
                          </div>
                        ))}
                        {previewData.length > 5 && (
                          <div className="text-xs text-muted-foreground text-center pt-2">
                            +{previewData.length - 5} mais...
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Footer */}
          <div className="p-4 border-t border-border/50 flex gap-3">
            <Button variant="outline" onClick={onClose} className="flex-1">
              Cancelar
            </Button>
            <Button 
              onClick={handleSave} 
              disabled={!metric}
              className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground border-0"
            >
              Aplicar
            </Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

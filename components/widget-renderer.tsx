'use client'

import React, { useEffect, useState, useRef } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Area,
  AreaChart,
} from 'recharts'
import { fetchAnalyticsData, fetchCustomTable, fetchRelationalAnalysis, executeFreeformSQL, type CustomTableConfig, type DrilldownContext, type FreeformSQLConfig } from '@/lib/analytics'
import { Loader2, TrendingUp, TrendingDown, Minus, BarChart3, Users, DollarSign, Package, MapPin, Table2, Trophy, Sparkles, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RelationalAnalysisResult, RelationalAnalysisConfig, DynamicColumnDef, SQLExecutionResult } from '@/types'
import { generateCacheKey } from '@/lib/use-cached-fetch'

// Cache em memória para dados de widgets
const widgetCache = new Map<string, { data: any[]; timestamp: number }>()
const CACHE_TTL = 5 * 60 * 1000 // 5 minutos

// Contexto de drill-down para exportar
export type { DrilldownContext }

interface WidgetRendererProps {
  type: 'kpi' | 'bar' | 'line' | 'table' | 'pie' | 'custom_table' | 'relational_table' | 'dynamic_table'
  config: any
  data?: any[]
  brandId: string
  onDrilldown?: (context: DrilldownContext) => void
}

// Paleta de cores moderna
const CHART_COLORS = [
  '#FFC400', // gold (primary)
  '#22C55E', // green
  '#A855F7', // purple
  '#F97316', // orange
  '#EC4899', // pink
  '#3b82f6', // blue
  '#ef4444', // red
  '#84cc16', // lime
]

// Gradientes para gráficos
const GRADIENTS = {
  gold: { start: '#FFC400', end: '#F59E0B' },
  green: { start: '#22C55E', end: '#16A34A' },
  purple: { start: '#A855F7', end: '#9333EA' },
}

// Ícones por tipo de métrica (apenas métricas válidas)
const METRIC_ICONS: Record<string, any> = {
  count_projects: BarChart3,
  count_users: Users,
  sum_total: DollarSign,
  product_count: Package,
  unique_products: Package,
  avg_price: DollarSign,
  count_distinct_states: MapPin,
  count_distinct_cities: MapPin,
}

// Cores por tipo de métrica
const METRIC_COLORS: Record<string, string> = {
  count_projects: 'gold',
  count_users: 'green',
  sum_total: 'purple',
  product_count: 'gold',
  unique_products: 'green',
  avg_price: 'orange',
  count_distinct_states: 'purple',
  count_distinct_cities: 'purple',
}

// Labels para colunas da tabela customizada
const COLUMN_LABELS: Record<string, string> = {
  email: 'Email',
  userName: 'Arquiteto',
  productTitle: 'Produto',
  categoryName: 'Categoria',
  city: 'Cidade',
  state: 'Estado',
  assetType: 'Tipo',
  qty: 'Qtd',
  createdAt: 'Data',
  sketchupFileName: 'Projeto',
}

// Formatação de valores
function formatValue(value: number, metric?: string): string {
  if (metric?.includes('total') || metric?.includes('price')) {
    return new Intl.NumberFormat('pt-BR', { 
      style: 'currency', 
      currency: 'BRL',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value)
  }
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value)
}

// Formatação compacta para valores grandes
function formatCompactValue(value: number, metric?: string): string {
  const isCurrency = metric?.includes('total') || metric?.includes('price')
  
  if (value >= 1000000) {
    const formatted = (value / 1000000).toFixed(1).replace('.', ',')
    return isCurrency ? `R$ ${formatted}M` : `${formatted}M`
  }
  if (value >= 1000) {
    const formatted = (value / 1000).toFixed(1).replace('.', ',')
    return isCurrency ? `R$ ${formatted}K` : `${formatted}K`
  }
  return formatValue(value, metric)
}

// Formatação de data
function formatDate(dateStr: string): string {
  try {
    const date = new Date(dateStr)
    return date.toLocaleDateString('pt-BR', { 
      day: '2-digit', 
      month: '2-digit', 
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })
  } catch {
    return dateStr
  }
}

// Custom Tooltip - com suporte a thumbnail para produtos
const CustomTooltip = ({ active, payload, label, metric, showThumbnail }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload
    const thumb = data?.thumb
    
    return (
      <div className="tooltip-content">
        {showThumbnail && thumb && (
          <img 
            src={thumb} 
            alt="" 
            className="w-16 h-16 rounded object-cover mb-2 mx-auto"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        )}
        <p className="font-medium text-foreground mb-1">{label}</p>
        <p className="text-amber-400">{formatValue(payload[0].value, metric)}</p>
      </div>
    )
  }
  return null
}

export function WidgetRenderer({ type, config, data, brandId, onDrilldown }: WidgetRendererProps) {
  const [chartData, setChartData] = useState<any[]>(data || [])
  const [loading, setLoading] = useState(!data)
  const [error, setError] = useState<string | null>(null)
  
  // Refs para controle de requisições
  const isMountedRef = useRef(true)
  const requestIdRef = useRef(0)

  // Cleanup no unmount
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Handler para drill-down genérico (widget inteiro)
  const handleWidgetClick = () => {
    if (onDrilldown) {
      onDrilldown({ config })
    }
  }

  // Handler para drill-down em item específico
  const handleItemClick = (name: string, value: number) => {
    if (onDrilldown) {
      onDrilldown({ config, clickedItem: { name, value } })
    }
  }

  useEffect(() => {
    if (data) return

    const loadData = async () => {
      // Gerar chave de cache
      const cacheKey = generateCacheKey('widget', { brandId, type, config })
      
      // Verificar cache primeiro
      const cached = widgetCache.get(cacheKey)
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        setChartData(cached.data)
        return
      }
      
      // Incrementar ID da requisição para evitar race conditions
      const requestId = ++requestIdRef.current
      
      setLoading(true)
      setError(null)  // Limpar erro anterior
      try {
        let result: any[]
        
        // PRIORIDADE: Se tem sqlAnalysis, é SQL livre (independente do tipo de visualização)
        if (config.sqlAnalysis) {
          const sqlConfig: FreeformSQLConfig = {
            sql: config.sqlAnalysis.sql,
            columns: config.sqlAnalysis.columns,
            dateRange: config.dateRange,
            maxLimit: 100
          }
          const sqlResult = await executeFreeformSQL(brandId, sqlConfig)
          result = sqlResult.data
          
          // Para visualizações de gráfico, formatar dados corretamente
          if (type === 'bar' || type === 'line' || type === 'pie') {
            // Se os dados têm mais de 2 colunas, usar primeira como 'name' e última como 'value'
            if (sqlResult.columns.length >= 2 && result.length > 0) {
              const nameCol = sqlResult.columns[0].key
              const valueCol = sqlResult.columns[sqlResult.columns.length - 1].key
              result = result.map((row: any) => ({
                ...row,
                name: row[nameCol],
                value: Number(row[valueCol]) || 0
              }))
            }
          } else if (type === 'kpi') {
            // Para KPI, pegar o primeiro valor numérico
            if (result.length > 0) {
              const numericCol = sqlResult.columns.find(c => c.type === 'number')
              if (numericCol) {
                result = [{ value: Number(result[0][numericCol.key]) || 0 }]
              }
            }
          }
        }
        // Se for relational_table, usar função específica
        else if (type === 'relational_table' && config.primaryDimension) {
          const relationalConfig: RelationalAnalysisConfig = {
            primaryDimension: config.primaryDimension,
            secondaryDimension: config.secondaryDimension,
            metric: config.metric || 'product_count',
            primaryLimit: config.primaryLimit || 3,
            filters: config.filters?.map((f: any) => ({
              field: f.field,
              value: f.value,
              mode: f.mode || 'include'
            })),
            dateRange: config.dateRange
          }
          result = await fetchRelationalAnalysis(brandId, relationalConfig)
        }
        // Se for custom_table, usar função específica
        else if (type === 'custom_table' && config.columns) {
          const tableConfig: CustomTableConfig = {
            columns: config.columns,
            filters: config.filters,
            dateRange: config.dateRange,
            orderBy: 'createdAt',
            orderDir: 'DESC',
            limit: 50
          }
          result = await fetchCustomTable(brandId, tableConfig)
        }
        // Fallback para análise padrão
        else {
          result = await fetchAnalyticsData(brandId, config)
        }
        
        // Verificar se ainda é a requisição atual e se está montado
        if (!isMountedRef.current || requestId !== requestIdRef.current) {
          return
        }
        
        // Salvar no cache
        widgetCache.set(cacheKey, { data: result, timestamp: Date.now() })
        setChartData(result)
      } catch (err: any) {
        // Verificar se ainda está montado antes de salvar erro
        if (isMountedRef.current && requestId === requestIdRef.current) {
          console.error('Failed to load widget data', err)
          // Extrair mensagem de erro amigável
          let errorMessage = 'Erro ao carregar dados'
          if (err.message) {
            if (err.message.includes('timeout')) {
              errorMessage = 'A consulta demorou muito. Tente simplificar a análise.'
            } else if (err.message.includes('SQL')) {
              errorMessage = 'Erro na consulta gerada. Tente reformular sua pergunta.'
            } else {
              errorMessage = err.message
            }
          }
          setError(errorMessage)
        }
      } finally {
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setLoading(false)
        }
      }
    }

    loadData()
  }, [config, data, brandId, type])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
          <span className="text-sm text-muted-foreground">Carregando dados...</span>
        </div>
      </div>
    )
  }

  if (error) {
    // Categorizar o tipo de erro
    const isTimeout = error.toLowerCase().includes('timeout') || error.toLowerCase().includes('demorou')
    const isConnection = error.toLowerCase().includes('network') || error.toLowerCase().includes('conexão')
    const errorIcon = isTimeout ? (
      <Loader2 className="w-6 h-6 text-amber-400" />
    ) : isConnection ? (
      <AlertCircle className="w-6 h-6 text-orange-400" />
    ) : (
      <AlertCircle className="w-6 h-6 text-red-400" />
    )
    const errorColor = isTimeout ? 'amber' : isConnection ? 'orange' : 'red'
    const errorTitle = isTimeout ? 'Consulta demorou' : isConnection ? 'Erro de conexão' : 'Erro na análise'
    
    const handleRetry = () => {
      setError(null)
      setLoading(true)
      // Clear cache to force refetch
      const cacheKey = generateCacheKey('analytics', config)
      widgetCache.delete(cacheKey)
    }
    
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-[280px]">
          <div className={cn(
            "w-12 h-12 mx-auto mb-3 rounded-full flex items-center justify-center",
            `bg-${errorColor}-500/10`
          )}>
            {errorIcon}
          </div>
          <p className={cn("text-sm font-medium mb-1", `text-${errorColor}-400`)}>{errorTitle}</p>
          <p className="text-xs text-muted-foreground mb-3">
            {error}
          </p>
          <button
            onClick={handleRetry}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-colors"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    )
  }

  if (!chartData || chartData.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center max-w-[200px]">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-500/10 flex items-center justify-center">
            <BarChart3 className="w-6 h-6 text-amber-400" />
          </div>
          <p className="text-sm text-muted-foreground mb-1">Sem dados disponíveis</p>
          <p className="text-xs text-muted-foreground/70">
            Verifique os filtros aplicados ou tente um período maior
          </p>
        </div>
      </div>
    )
  }

  // Relational Table - análise multi-dimensão (ex: Top arquitetos e seus produtos)
  if (type === 'relational_table') {
    const results = chartData as RelationalAnalysisResult[]
    const primaryLabel = config.primaryDimension === 'email' ? 'Arquiteto' : 
                         config.primaryDimension === 'city' ? 'Cidade' :
                         config.primaryDimension === 'state' ? 'Estado' : 'Item'
    const secondaryLabel = config.secondaryDimension === 'productTitle' ? 'Produto Mais Usado' :
                          config.secondaryDimension === 'categoryName' ? 'Categoria Mais Usada' : 'Relacionado'
    
    return (
      <div className="h-full w-full overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border/50">
              <th className="text-center py-2 px-3 font-medium text-muted-foreground w-10">#</th>
              <th className="text-left py-2 px-3 font-medium text-muted-foreground">{primaryLabel}</th>
              <th className="text-right py-2 px-3 font-medium text-muted-foreground">Total</th>
              <th className="text-left py-2 px-3 font-medium text-muted-foreground">{secondaryLabel}</th>
              <th className="text-right py-2 px-3 font-medium text-muted-foreground">Qtd</th>
            </tr>
          </thead>
          <tbody>
            {results.map((row, i) => (
              <tr 
                key={i} 
                className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors"
              >
                {/* Posição com medalha */}
                <td className="py-3 px-3 text-center">
                  {i < 3 ? (
                    <div className={cn(
                      "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mx-auto",
                      i === 0 && "bg-yellow-500/20 text-yellow-400",
                      i === 1 && "bg-gray-400/20 text-gray-300",
                      i === 2 && "bg-orange-500/20 text-orange-400"
                    )}>
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">{i + 1}</span>
                  )}
                </td>
                {/* Dimensão Primária (ex: nome/email do arquiteto) */}
                <td className="py-3 px-3">
                  <div className="flex flex-col">
                    <span className="font-medium text-foreground">
                      {row.userName || row.primaryValue}
                    </span>
                    {row.userName && (
                      <span className="text-xs text-muted-foreground">
                        {row.primaryValue}
                      </span>
                    )}
                  </div>
                </td>
                {/* Métrica Primária (ex: total de produtos) */}
                <td className="py-3 px-3 text-right">
                  <span className="text-amber-400 font-medium">
                    {formatValue(row.primaryMetricValue)}
                  </span>
                </td>
                {/* Dimensão Secundária com thumb (ex: produto mais usado) */}
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2">
                    {row.thumb && (
                      <img 
                        src={row.thumb} 
                        alt="" 
                        className="w-10 h-10 rounded object-cover flex-shrink-0 bg-muted"
                        onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    )}
                    <span className="text-foreground truncate">{row.secondaryValue || '-'}</span>
                  </div>
                </td>
                {/* Métrica Secundária (ex: quantidade do produto) */}
                <td className="py-3 px-3 text-right">
                  <span className="text-green-400 font-medium">
                    {formatValue(row.secondaryMetricValue)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  // Custom Table - múltiplas colunas
  if (type === 'custom_table') {
    const columns = config.columns || ['email', 'productTitle', 'createdAt']
    
    // Renderiza célula com suporte a thumbnail para productTitle e nome de usuário
    const renderCell = (col: string, row: any) => {
      if (col === 'productTitle') {
        return (
          <div className="flex items-center gap-2">
            {row.thumb && (
              <img 
                src={row.thumb} 
                alt="" 
                className="w-8 h-8 rounded object-cover flex-shrink-0 bg-muted"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
              />
            )}
            <span className="truncate">{row[col] || '-'}</span>
          </div>
        )
      }
      // Renderização especial para userName - mostra nome com email secundário
      if (col === 'userName' || col === 'email') {
        const userName = row.userName
        const email = row.email
        // Se é coluna userName, mostrar nome com email abaixo
        if (col === 'userName') {
          return (
            <div className="flex flex-col">
              <span className="font-medium">{userName || email || '-'}</span>
              {userName && email && (
                <span className="text-xs text-muted-foreground">{email}</span>
              )}
            </div>
          )
        }
        // Se é coluna email mas tem userName, não mostrar (já mostrado em userName)
        if (col === 'email' && userName) {
          return null
        }
        return email || '-'
      }
      if (col === 'createdAt') {
        return formatDate(row[col])
      }
      if (col === 'qty') {
        return formatValue(row[col])
      }
      return row[col] || '-'
    }
    
    return (
      <div className="h-full w-full overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border/50">
              {columns.map((col: string) => (
                <th key={col} className="text-left py-2 px-3 font-medium text-muted-foreground whitespace-nowrap">
                  {COLUMN_LABELS[col] || col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {chartData.map((row: any, i: number) => (
              <tr 
                key={i} 
                className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors"
              >
                {columns.map((col: string) => (
                  <td key={col} className="py-2.5 px-3 text-foreground">
                    {renderCell(col, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {chartData.length >= 50 && (
          <div className="text-center py-2 text-xs text-muted-foreground">
            Mostrando até 50 registros mais recentes
          </div>
        )}
      </div>
    )
  }

  // Dynamic Table - SQL livre com colunas definidas pela IA
  if (type === 'dynamic_table') {
    const columns: DynamicColumnDef[] = config.sqlAnalysis?.columns || []
    
    // Renderiza célula baseado no tipo definido pela IA
    const renderDynamicCell = (col: DynamicColumnDef, row: any) => {
      const value = row[col.key]
      
      if (col.type === 'image') {
        if (!value) return '-'
        return (
          <img 
            src={value} 
            alt="" 
            className="w-10 h-10 rounded object-cover bg-muted"
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
          />
        )
      }
      
      if (col.type === 'number') {
        const numValue = Number(value) || 0
        // Detectar se é monetário pelo label
        const isCurrency = col.label.toLowerCase().includes('receita') || 
                          col.label.toLowerCase().includes('valor') ||
                          col.label.toLowerCase().includes('preço')
        return (
          <span className="font-medium text-amber-400">
            {isCurrency 
              ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(numValue)
              : new Intl.NumberFormat('pt-BR').format(numValue)
            }
          </span>
        )
      }
      
      if (col.type === 'date') {
        return formatDate(value)
      }
      
      // text
      return <span className="truncate">{value || '-'}</span>
    }

    // Detectar se há agrupamento visual (ex: por cidade)
    const hasGrouping = columns.length > 0 && chartData.length > 0
    const groupKey = columns[0]?.key // Primeira coluna geralmente é o agrupador
    
    // Agrupar dados se houver padrão de agrupamento
    let groupedData: Map<string, any[]> | null = null
    if (hasGrouping && chartData.length > 3) {
      groupedData = new Map()
      for (const row of chartData) {
        const key = row[groupKey] || 'Outros'
        if (!groupedData.has(key)) {
          groupedData.set(key, [])
        }
        groupedData.get(key)!.push(row)
      }
    }
    
    return (
      <div className="h-full w-full overflow-auto">
        {/* Badge de SQL Livre */}
        <div className="sticky top-0 bg-card/95 backdrop-blur-sm z-10 px-3 py-2 border-b border-border/50 flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-purple-400">
            <Sparkles className="w-3 h-3" />
            <span>Análise Inteligente</span>
          </div>
          {config.sqlAnalysis?.reasoning && (
            <span className="text-xs text-muted-foreground truncate flex-1">
              {config.sqlAnalysis.reasoning.substring(0, 100)}...
            </span>
          )}
        </div>
        
        <table className="w-full text-sm">
          <thead className="sticky top-10 bg-card">
            <tr className="border-b border-border/50">
              {columns.map((col) => (
                <th 
                  key={col.key} 
                  className={cn(
                    "py-2 px-3 font-medium text-muted-foreground whitespace-nowrap",
                    col.type === 'number' ? 'text-right' : 'text-left',
                    col.type === 'image' && 'w-12'
                  )}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupedData ? (
              // Renderização agrupada
              Array.from(groupedData.entries()).map(([group, rows], groupIndex) => (
                <React.Fragment key={group}>
                  {/* Cabeçalho do grupo */}
                  <tr className="bg-muted/30">
                    <td 
                      colSpan={columns.length} 
                      className="py-2 px-3 font-semibold text-foreground border-t border-border/30"
                    >
                      <div className="flex items-center gap-2">
                        {groupIndex < 3 && (
                          <span className="text-base">
                            {groupIndex === 0 ? '🥇' : groupIndex === 1 ? '🥈' : '🥉'}
                          </span>
                        )}
                        {group}
                        <span className="text-xs text-muted-foreground">
                          ({rows.length} {rows.length === 1 ? 'item' : 'itens'})
                        </span>
                      </div>
                    </td>
                  </tr>
                  {/* Linhas do grupo */}
                  {rows.map((row, rowIndex) => (
                    <tr 
                      key={`${group}-${rowIndex}`}
                      className="border-b border-border/20 hover:bg-muted/10 transition-colors"
                    >
                      {columns.map((col) => (
                        <td 
                          key={col.key} 
                          className={cn(
                            "py-2 px-3",
                            col.type === 'number' && 'text-right',
                            col.key === groupKey && 'text-muted-foreground'
                          )}
                        >
                          {col.key === groupKey ? '' : renderDynamicCell(col, row)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </React.Fragment>
              ))
            ) : (
              // Renderização simples
              chartData.map((row: any, i: number) => (
                <tr 
                  key={i} 
                  className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors"
                >
                  {columns.map((col) => (
                    <td 
                      key={col.key} 
                      className={cn(
                        "py-2.5 px-3",
                        col.type === 'number' && 'text-right'
                      )}
                    >
                      {renderDynamicCell(col, row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
        
        {chartData.length >= 100 && (
          <div className="text-center py-2 text-xs text-muted-foreground">
            Mostrando até 100 registros
          </div>
        )}
      </div>
    )
  }

  // KPI Card
  if (type === 'kpi') {
    const value = chartData[0]?.value || 0
    const metricColor = METRIC_COLORS[config.metric] || 'gold'
    const Icon = METRIC_ICONS[config.metric] || BarChart3
    
    const iconColors: Record<string, { bg: string; text: string }> = {
      gold: { bg: 'rgba(255, 196, 0, 0.15)', text: 'text-amber-400' },
      green: { bg: 'rgba(34, 197, 94, 0.15)', text: 'text-green-400' },
      purple: { bg: 'rgba(168, 85, 247, 0.15)', text: 'text-purple-400' },
      orange: { bg: 'rgba(249, 115, 22, 0.15)', text: 'text-orange-400' },
    }

    const colors = iconColors[metricColor] || iconColors.gold
    const isClickable = !!onDrilldown

    return (
      <div 
        className={cn(
          "h-full w-full flex items-center justify-center group",
          isClickable && "cursor-pointer"
        )}
        onClick={isClickable ? handleWidgetClick : undefined}
      >
        <div className="text-center relative">
          <div 
            className={cn(
              "w-12 h-12 mx-auto mb-3 rounded-xl flex items-center justify-center transition-transform",
              isClickable && "group-hover:scale-110"
            )}
            style={{ background: colors.bg }}
          >
            <Icon className={cn("w-6 h-6", colors.text)} />
          </div>
          
          <div className={cn(
            "kpi-value text-foreground transition-colors",
            isClickable && "group-hover:text-amber-400"
          )}>
            {formatCompactValue(value, config.metric)}
          </div>
          
          <div className="text-sm text-muted-foreground mt-1">
            {config.title || 'Valor'}
          </div>
        </div>
      </div>
    )
  }

  // For charts that require a dimension, check if we have one
  const hasDimension = chartData.length > 0 && 'name' in chartData[0]

  if (!hasDimension && (type === 'bar' || type === 'line' || type === 'pie')) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-4">
        <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-amber-500/10 flex items-center justify-center">
          <BarChart3 className="w-6 h-6 text-amber-400" />
        </div>
        <p className="text-sm text-muted-foreground mb-1">Dimensão não selecionada</p>
        <p className="text-xs text-muted-foreground">Edite o widget e selecione um agrupamento</p>
      </div>
    )
  }

  // Bar Chart
  if (type === 'bar') {
    const showProductThumbnail = config.dimension === 'productTitle'
    const isClickable = !!onDrilldown
    
    return (
      <div className={cn("h-full w-full chart-container", isClickable && "cursor-pointer")}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="barGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFC400" stopOpacity={1} />
                <stop offset="100%" stopColor="#FFC400" stopOpacity={0.6} />
              </linearGradient>
              <linearGradient id="barGradientHover" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFD54F" stopOpacity={1} />
                <stop offset="100%" stopColor="#FFC400" stopOpacity={0.8} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis 
              dataKey="name" 
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
              tickLine={false}
              interval={0}
              angle={-45}
              textAnchor="end"
              height={60}
            />
            <YAxis 
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value) => formatCompactValue(value, config.metric)}
            />
            <Tooltip 
              content={<CustomTooltip metric={config.metric} showThumbnail={showProductThumbnail} />} 
              cursor={{ fill: 'rgba(255, 196, 0, 0.1)' }} 
            />
            <Bar 
              dataKey="value" 
              fill="url(#barGradient)"
              radius={[4, 4, 0, 0]}
              maxBarSize={50}
              onClick={isClickable ? (data: any) => handleItemClick(data.name, data.value) : undefined}
              className={isClickable ? "cursor-pointer" : ""}
            >
              {chartData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`}
                  className={isClickable ? "hover:opacity-80 transition-opacity" : ""}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    )
  }

  // Line Chart (Area)
  if (type === 'line') {
    const isClickable = !!onDrilldown

    return (
      <div className={cn("h-full w-full chart-container", isClickable && "cursor-pointer")}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart 
            data={chartData} 
            margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            onClick={isClickable ? handleWidgetClick : undefined}
          >
            <defs>
              <linearGradient id="lineGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#FFC400" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#FFC400" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis 
              dataKey="name"
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={{ stroke: 'rgba(255,255,255,0.1)' }}
              tickLine={false}
            />
            <YAxis 
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value) => formatCompactValue(value, config.metric)}
            />
            <Tooltip content={<CustomTooltip metric={config.metric} />} />
            <Area
              type="monotone"
              dataKey="value"
              stroke="#FFC400"
              strokeWidth={2}
              fill="url(#lineGradient)"
              dot={{ fill: '#FFC400', strokeWidth: 0, r: 3 }}
              activeDot={{ 
                fill: '#FFC400', 
                strokeWidth: 2, 
                stroke: '#fff', 
                r: 6,
                className: isClickable ? "cursor-pointer" : "",
                onClick: isClickable ? (e: any, data: any) => {
                  if (data?.payload) {
                    handleItemClick(data.payload.name, data.payload.value)
                  }
                } : undefined
              }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    )
  }

  // Pie Chart
  if (type === 'pie') {
    const total = chartData.reduce((sum, item) => sum + item.value, 0)
    const isClickable = !!onDrilldown
    
    return (
      <div className={cn("h-full w-full chart-container flex items-center", isClickable && "cursor-pointer")}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <defs>
              {CHART_COLORS.map((color, index) => (
                <linearGradient key={index} id={`pieGradient${index}`} x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={1} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.7} />
                </linearGradient>
              ))}
            </defs>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius="40%"
              outerRadius="70%"
              paddingAngle={2}
              dataKey="value"
              label={({ name, percent }) => `${name} (${((percent ?? 0) * 100).toFixed(0)}%)`}
              labelLine={{ stroke: 'rgba(255,255,255,0.3)', strokeWidth: 1 }}
              onClick={isClickable ? (data: any) => handleItemClick(data.name, data.value) : undefined}
            >
              {chartData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={`url(#pieGradient${index % CHART_COLORS.length})`}
                  stroke="rgba(0,0,0,0.2)"
                  strokeWidth={1}
                  className={isClickable ? "cursor-pointer hover:opacity-80 transition-opacity" : ""}
                />
              ))}
            </Pie>
            <Tooltip 
              content={({ active, payload }) => {
                if (active && payload && payload.length) {
                  const item = payload[0].payload
                  const percent = ((item.value / total) * 100).toFixed(1)
                  return (
                    <div className="tooltip-content">
                      <p className="font-medium text-foreground mb-1">{item.name}</p>
                      <p className="text-amber-400">{formatValue(item.value, config.metric)}</p>
                      <p className="text-muted-foreground text-xs">{percent}% do total</p>
                      {isClickable && (
                        <p className="text-amber-400/70 text-xs mt-1">Clique para ver detalhes</p>
                      )}
                    </div>
                  )
                }
                return null
              }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
    )
  }

  // Table
  if (type === 'table') {
    const showThumbnail = config.dimension === 'productTitle'
    
    return (
      <div className="h-full w-full overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-card">
            <tr className="border-b border-border/50">
              <th className="text-left py-2 px-3 font-medium text-muted-foreground">
                {config.dimension === 'none' ? 'Métrica' : 
                  config.dimension === 'createdAt' ? 'Período' :
                  config.dimension === 'state' ? 'Estado' :
                  config.dimension === 'city' ? 'Cidade' :
                  config.dimension === 'productTitle' ? 'Produto' :
                  config.dimension === 'categoryName' ? 'Categoria' :
                  config.dimension === 'email' ? 'Arquiteto' :
                  config.dimension
                }
              </th>
              <th className="text-right py-2 px-3 font-medium text-muted-foreground">Valor</th>
              <th className="text-right py-2 px-3 font-medium text-muted-foreground w-24">%</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              const total = chartData.reduce((sum, item) => sum + item.value, 0)
              const maxValue = Math.max(...chartData.map(item => item.value))
              
              return chartData.map((row, i) => {
                const percent = total > 0 ? (row.value / total) * 100 : 0
                const barWidth = maxValue > 0 ? (row.value / maxValue) * 100 : 0
                
                return (
                  <tr 
                    key={i} 
                    className="border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        {showThumbnail && row.thumb && (
                          <img 
                            src={row.thumb} 
                            alt="" 
                            className="w-8 h-8 rounded object-cover flex-shrink-0 bg-muted"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                          />
                        )}
                        {!showThumbnail && (
                          <div 
                            className="w-2 h-2 rounded-full flex-shrink-0"
                            style={{ background: CHART_COLORS[i % CHART_COLORS.length] }}
                          />
                        )}
                        <span className="font-medium text-foreground truncate">{row.name || config.metric}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-medium text-foreground">
                      {formatValue(row.value, config.metric)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 justify-end">
                        <div className="w-16 h-1.5 rounded-full bg-muted/50 overflow-hidden">
                          <div 
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-500"
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground w-10 text-right">
                          {percent.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                )
              })
            })()}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="flex items-center justify-center h-full">
      <p className="text-sm text-muted-foreground">Tipo de visualização desconhecido: {type}</p>
    </div>
  )
}

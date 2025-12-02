'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Loader2, ArrowLeft, ChevronRight, Users, Package, MapPin, Calendar, Hash, FolderOpen, ExternalLink } from 'lucide-react'
import { fetchDrilldownData, type DrilldownContext, type DrilldownResult } from '@/lib/analytics'
import { generateCacheKey, usePrefetchDrilldown } from '@/lib/use-cached-fetch'
import { cn } from '@/lib/utils'
import { DrilldownDetailSheet, type DetailSheetContext } from './drilldown-detail-sheet'

// Cache em memória para resultados de drilldown
const drilldownCache = new Map<string, { data: DrilldownResult; timestamp: number }>()
const CACHE_TTL = 5 * 60 * 1000 // 5 minutos

// ============================================================================
// CONSTANTES
// ============================================================================

// Limite máximo de níveis de drill-down para evitar crescimento infinito
const MAX_DRILL_LEVELS = 5

// Debounce delay em ms para evitar cliques rápidos
const DEBOUNCE_DELAY = 300

// Timeout para mostrar mensagem de "demorando mais que o esperado"
const SLOW_LOADING_THRESHOLD = 5000 // 5 segundos

// Timeout máximo antes de mostrar erro
const MAX_LOADING_TIMEOUT = 30000 // 30 segundos

// ============================================================================
// TYPES
// ============================================================================

interface DrilldownModalProps {
  isOpen: boolean
  onClose: () => void
  brandId: string
  context: DrilldownContext | null
}

interface HistoryEntry {
  context: DrilldownContext
  result: DrilldownResult
}

// Ícones por tipo de dimensão
const DIMENSION_ICONS: Record<string, any> = {
  email: Users,
  state: MapPin,
  city: MapPin,
  productTitle: Package,
  categoryName: Package,
  createdAt: Calendar,
}

// ============================================================================
// HOOKS CUSTOMIZADOS
// ============================================================================

/**
 * Hook para debounce de função
 */
function useDebounce<T extends (...args: any[]) => any>(
  callback: T,
  delay: number
): T {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null)
  const callbackRef = useRef(callback)
  
  // Atualizar ref quando callback muda
  useEffect(() => {
    callbackRef.current = callback
  }, [callback])
  
  const debouncedCallback = useCallback((...args: Parameters<T>) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }
    
    timeoutRef.current = setTimeout(() => {
      callbackRef.current(...args)
    }, delay)
  }, [delay]) as T
  
  // Cleanup no unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])
  
  return debouncedCallback
}

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

export function DrilldownModal({ isOpen, onClose, brandId, context }: DrilldownModalProps) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<DrilldownResult | null>(null)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [currentContext, setCurrentContext] = useState<DrilldownContext | null>(null)
  const [isSlowLoading, setIsSlowLoading] = useState(false)
  const [loadingError, setLoadingError] = useState<string | null>(null)
  
  // Estado para o sheet de detalhes
  const [detailSheetOpen, setDetailSheetOpen] = useState(false)
  const [detailSheetContext, setDetailSheetContext] = useState<DetailSheetContext | null>(null)
  
  // Ref para AbortController - permite cancelar requisições em andamento
  const abortControllerRef = useRef<AbortController | null>(null)
  
  // Ref para controlar se o componente está montado
  const isMountedRef = useRef(true)
  
  // Ref para rastrear o contexto atual e evitar race conditions
  const currentRequestIdRef = useRef(0)
  
  // Refs para timers de loading
  const slowLoadingTimerRef = useRef<NodeJS.Timeout | null>(null)
  const timeoutTimerRef = useRef<NodeJS.Timeout | null>(null)
  
  // Hook de prefetch para melhorar UX
  const prefetch = usePrefetchDrilldown()
  
  // Limpar timers
  const clearLoadingTimers = useCallback(() => {
    if (slowLoadingTimerRef.current) {
      clearTimeout(slowLoadingTimerRef.current)
      slowLoadingTimerRef.current = null
    }
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current)
      timeoutTimerRef.current = null
    }
    setIsSlowLoading(false)
    setLoadingError(null)
  }, [])

  // Cleanup no unmount
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      // Cancelar qualquer requisição pendente
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
    }
  }, [])

  // Carregar dados quando contexto muda
  useEffect(() => {
    if (!isOpen || !context) {
      // Cancelar requisições pendentes ao fechar
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
      setResult(null)
      setHistory([])
      setCurrentContext(null)
      return
    }

    setCurrentContext(context)
    loadDrilldown(context)
  }, [isOpen, context]) // Removido brandId da dependência pois não muda durante a sessão

  /**
   * Carrega dados de drill-down com suporte a cancelamento, cache e feedback visual
   */
  const loadDrilldown = async (ctx: DrilldownContext) => {
    // Cancelar requisição anterior se existir
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    
    // Limpar timers anteriores
    clearLoadingTimers()
    
    // Criar novo AbortController para esta requisição
    abortControllerRef.current = new AbortController()
    
    // Incrementar ID da requisição para detectar race conditions
    const requestId = ++currentRequestIdRef.current
    
    // Gerar chave de cache
    const cacheKey = generateCacheKey('drilldown', { brandId, ctx })
    
    // Verificar cache primeiro
    const cached = drilldownCache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      // Cache hit - usar dados em cache
      setResult(cached.data)
      setCurrentContext(ctx)
      return
    }
    
    setLoading(true)
    setLoadingError(null)
    
    // Timer para mostrar mensagem de loading lento
    slowLoadingTimerRef.current = setTimeout(() => {
      if (isMountedRef.current && requestId === currentRequestIdRef.current) {
        setIsSlowLoading(true)
      }
    }, SLOW_LOADING_THRESHOLD)
    
    // Timer para timeout
    timeoutTimerRef.current = setTimeout(() => {
      if (isMountedRef.current && requestId === currentRequestIdRef.current) {
        abortControllerRef.current?.abort()
        setLoadingError('A consulta demorou muito. Tente novamente ou refine os filtros.')
        setLoading(false)
      }
    }, MAX_LOADING_TIMEOUT)
    
    try {
      const data = await fetchDrilldownData(brandId, ctx)
      
      // Limpar timers ao receber resposta
      clearLoadingTimers()
      
      // Verificar se o componente ainda está montado e se esta é a requisição mais recente
      if (!isMountedRef.current || requestId !== currentRequestIdRef.current) {
        return
      }
      
      // Salvar no cache
      drilldownCache.set(cacheKey, { data, timestamp: Date.now() })
      
      setResult(data)
      setCurrentContext(ctx)
    } catch (error) {
      // Limpar timers
      clearLoadingTimers()
      
      // Ignorar erros de abort (são esperados)
      if (error instanceof Error && error.name === 'AbortError') {
        // Se foi abortado por timeout, não fazer nada (já setamos o erro)
        if (loadingError) return
        return
      }
      
      // Verificar se ainda está montado antes de atualizar estado
      if (!isMountedRef.current || requestId !== currentRequestIdRef.current) {
        return
      }
      
      console.error('Drilldown error:', error)
      
      // Mensagem de erro mais amigável baseada no tipo de erro
      const errorMessage = error instanceof Error 
        ? error.message.includes('timeout') 
          ? 'A consulta demorou muito. Tente novamente.'
          : 'Erro ao carregar dados. Tente novamente.'
        : 'Erro desconhecido'
      
      setLoadingError(errorMessage)
      setResult({ data: [], title: 'Erro', columns: [], totalCount: 0 })
    } finally {
      // Só atualizar loading se for a requisição atual
      if (isMountedRef.current && requestId === currentRequestIdRef.current) {
        setLoading(false)
        clearLoadingTimers()
      }
    }
  }

  /**
   * Handler para clique em linha com debounce
   */
  const handleRowClickInternal = (row: any) => {
    if (!currentContext || !result) return
    
    // Verificar limite de níveis
    if (history.length >= MAX_DRILL_LEVELS - 1) {
      console.warn(`Limite de ${MAX_DRILL_LEVELS} níveis de drill-down atingido`)
      return
    }

    // Encontrar o campo de nome (primeiro campo de texto)
    const nameField = result.columns.find(c => c.type === 'text')?.key || 'name'
    const valueField = result.columns.find(c => c.type === 'number')?.key || 'value'

    const clickedName = row[nameField] || row.name
    const clickedValue = Number(row[valueField] || row.value) || 0

    if (!clickedName) return

    // Salvar estado atual no histórico (limitado)
    const newHistory = [...history, { context: currentContext, result }]
    
    // Garantir que o histórico não exceda o limite
    if (newHistory.length > MAX_DRILL_LEVELS) {
      newHistory.shift() // Remove o mais antigo
    }
    
    setHistory(newHistory)

    const newContext: DrilldownContext = {
      config: currentContext.config,
      clickedItem: {
        name: clickedName,
        value: clickedValue
      }
    }

    loadDrilldown(newContext)
  }
  
  // Versão com debounce para evitar cliques rápidos
  const handleRowClick = useDebounce(handleRowClickInternal, DEBOUNCE_DELAY)
  
  /**
   * Pré-carrega dados quando usuário passa o mouse sobre uma linha
   */
  const handleRowHover = useCallback((row: any) => {
    // Verificar se pode fazer drill-down
    if (!currentContext || !result || history.length >= MAX_DRILL_LEVELS - 1) return
    
    const nameField = result.columns.find(c => c.type === 'text')?.key || 'name'
    const valueField = result.columns.find(c => c.type === 'number')?.key || 'value'
    
    const clickedName = row[nameField] || row.name
    const clickedValue = Number(row[valueField] || row.value) || 0
    
    if (!clickedName) return
    
    const nextContext: DrilldownContext = {
      config: currentContext.config,
      clickedItem: {
        name: clickedName,
        value: clickedValue
      }
    }
    
    // Pré-carregar dados do próximo nível
    prefetch(brandId, nextContext)
  }, [currentContext, result, history.length, prefetch, brandId])

  // Voltar nível
  const handleBack = () => {
    if (history.length === 0) return
    
    // Cancelar requisição em andamento
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    
    const prevState = history[history.length - 1]
    setHistory(history.slice(0, -1))
    setResult(prevState.result)
    setCurrentContext(prevState.context)
    setLoading(false) // Garantir que loading é false ao voltar
  }

  // Fechar e limpar
  const handleClose = () => {
    // Cancelar requisições pendentes
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    
    setResult(null)
    setHistory([])
    setCurrentContext(null)
    setLoading(false)
    setDetailSheetOpen(false)
    setDetailSheetContext(null)
    onClose()
  }

  // Abrir sheet de detalhes para uma célula específica
  const handleCellClick = (row: any, columnKey: string, e: React.MouseEvent) => {
    e.stopPropagation() // Evitar que o clique na linha seja acionado
    
    // Usar userId como identificador principal, email como fallback
    const userId = row.userId
    const userName = row.userName || row.name
    const email = row.email || row.name
    
    // Precisa de pelo menos um identificador
    if (!userId && !email) return

    const dateRange = currentContext?.config?.dateRange

    if (columnKey === 'projects' || columnKey === 'value') {
      // value é usado para contagem de projetos na lista de arquitetos
      setDetailSheetContext({
        type: 'projects',
        userId,
        userName,
        email,
        dateRange,
      })
      setDetailSheetOpen(true)
    } else if (columnKey === 'products' || columnKey === 'topProducts') {
      // topProducts abre a lista completa de produtos do arquiteto
      setDetailSheetContext({
        type: 'products',
        userId,
        userName,
        email,
        dateRange,
      })
      setDetailSheetOpen(true)
    } else if (columnKey === 'topProduct' || columnKey === 'topProductThumb') {
      // Para "Mais Usado", abrimos a lista de produtos do arquiteto
      setDetailSheetContext({
        type: 'products',
        userId,
        userName,
        email,
        dateRange,
      })
      setDetailSheetOpen(true)
    }
  }

  // Verificar se uma coluna é clicável
  const isClickableColumn = (columnKey: string): boolean => {
    return ['projects', 'products', 'topProduct', 'topProductThumb', 'value', 'topProducts'].includes(columnKey)
  }

  // Formatar valor de célula (com suporte a células clicáveis)
  const formatCell = (value: any, type: string, columnKey: string, row?: any) => {
    if (value === null || value === undefined || value === '') return '-'
    
    const clickable = isClickableColumn(columnKey)
    
    switch (type) {
      case 'number':
        const formattedNumber = new Intl.NumberFormat('pt-BR').format(Number(value))
        if (clickable) {
          return (
            <span className="inline-flex items-center gap-1 group/cell cursor-pointer hover:text-amber-400 transition-colors">
              <span className="underline decoration-dotted underline-offset-2 decoration-amber-400/50">
                {formattedNumber}
              </span>
              <ExternalLink className="w-3 h-3 opacity-0 group-hover/cell:opacity-100 transition-opacity" />
            </span>
          )
        }
        return formattedNumber
      case 'date':
        try {
          const date = new Date(value)
          return date.toLocaleDateString('pt-BR', {
            day: '2-digit', 
            month: '2-digit', 
            year: '2-digit',
            hour: '2-digit', 
            minute: '2-digit'
          })
        } catch { 
          return String(value) 
        }
      case 'image':
        // Imagem com indicador de clicável
        if (clickable && value) {
          return (
            <div className="relative group/img cursor-pointer">
              <img 
                src={value} 
                alt="" 
                className="w-10 h-10 rounded object-cover bg-muted flex-shrink-0 ring-2 ring-transparent group-hover/img:ring-amber-400/50 transition-all" 
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} 
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover/img:opacity-100 transition-opacity rounded">
                <ExternalLink className="w-4 h-4 text-white" />
              </div>
            </div>
          )
        }
        return value ? (
          <img 
            src={value} 
            alt="" 
            className="w-10 h-10 rounded object-cover bg-muted flex-shrink-0" 
            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }} 
          />
        ) : <div className="w-10 h-10 rounded bg-muted/50" />
      case 'product_thumbs':
        // Renderizar array de thumbnails de produtos (top 5)
        const products = Array.isArray(value) ? value : []
        if (products.length === 0) return <span className="text-muted-foreground">-</span>
        
        return (
          <div className="flex items-center gap-1">
            {products.slice(0, 5).map((prod: { thumb: string; productTitle: string; qty: number }, idx: number) => (
              <div 
                key={idx} 
                className="relative group/thumb"
                title={`${prod.productTitle} (${prod.qty})`}
              >
                {prod.thumb ? (
                  <img 
                    src={prod.thumb} 
                    alt={prod.productTitle}
                    className="w-8 h-8 rounded object-cover bg-muted flex-shrink-0 ring-1 ring-border/50 group-hover/thumb:ring-amber-400/50 transition-all"
                    onError={(e) => { 
                      const target = e.target as HTMLImageElement
                      target.style.display = 'none'
                      target.nextElementSibling?.classList.remove('hidden')
                    }}
                  />
                ) : null}
                <div className={cn(
                  "w-8 h-8 rounded bg-muted/50 flex items-center justify-center flex-shrink-0",
                  prod.thumb && "hidden"
                )}>
                  <Package className="w-4 h-4 text-muted-foreground/50" />
                </div>
              </div>
            ))}
          </div>
        )
      default:
        // Texto com indicador de clicável (para topProduct)
        if (clickable && columnKey === 'topProduct') {
          return (
            <span className="inline-flex items-center gap-1 group/cell cursor-pointer hover:text-amber-400 transition-colors">
              <span className="underline decoration-dotted underline-offset-2 decoration-amber-400/50 truncate max-w-[200px]">
                {String(value)}
              </span>
              <ExternalLink className="w-3 h-3 opacity-0 group-hover/cell:opacity-100 transition-opacity flex-shrink-0" />
            </span>
          )
        }
        return String(value)
    }
  }

  // Determinar ícone baseado no título
  const getTitleIcon = () => {
    const title = result?.title?.toLowerCase() || ''
    if (title.includes('arquiteto') || title.includes('email')) return Users
    if (title.includes('produto')) return Package
    if (title.includes('estado') || title.includes('cidade')) return MapPin
    if (title.includes('período') || title.includes('data')) return Calendar
    return Hash
  }

  const TitleIcon = getTitleIcon()
  const canDrillDeeper = history.length < MAX_DRILL_LEVELS - 1

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 gap-0 overflow-hidden">
        {/* Header */}
        <DialogHeader className="flex-shrink-0 p-4 border-b border-border/50 bg-gradient-to-r from-amber-500/5 to-orange-500/5">
          <div className="flex items-center gap-3">
            {history.length > 0 && (
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={handleBack} 
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                disabled={loading}
              >
                <ArrowLeft className="w-4 h-4" />
              </Button>
            )}
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
              <TitleIcon className="w-5 h-5 text-amber-400" />
            </div>
            <div className="flex-1">
              <DialogTitle className="text-lg font-semibold">
                {loading ? 'Carregando...' : result?.title || 'Detalhes'}
              </DialogTitle>
              {history.length > 0 && (
                <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                  <span>Nível {history.length + 1} de {MAX_DRILL_LEVELS}</span>
                  <span>•</span>
                  <span>{currentContext?.clickedItem?.name}</span>
                </div>
              )}
            </div>
          </div>
        </DialogHeader>

        {/* Content */}
        <div className="flex-1 overflow-auto min-h-0">
          {loadingError ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3">
              <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center">
                <span className="text-2xl">⚠️</span>
              </div>
              <span className="text-sm text-red-400 text-center max-w-sm">{loadingError}</span>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => currentContext && loadDrilldown(currentContext)}
                className="mt-2"
              >
                Tentar novamente
              </Button>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
              <span className="text-sm text-muted-foreground">
                {isSlowLoading ? 'Processando consulta complexa...' : 'Carregando dados...'}
              </span>
              {isSlowLoading && (
                <span className="text-xs text-muted-foreground/60">
                  Isso pode levar alguns segundos
                </span>
              )}
            </div>
          ) : result?.data.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 gap-3 text-muted-foreground">
              <div className="w-16 h-16 rounded-full bg-muted/30 flex items-center justify-center">
                <Package className="w-8 h-8 text-muted-foreground/50" />
              </div>
              <span>Nenhum dado encontrado</span>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card z-10">
                <tr className="border-b border-border/50">
                  {result?.columns
                    .filter(col => col.key !== 'userId' && col.key !== 'email') // Esconder userId e email (email fica dentro de userName)
                    .map(col => (
                    <th 
                      key={col.key} 
                      className={cn(
                        "py-3 px-4 font-medium text-muted-foreground text-left",
                        col.type === 'number' && "text-right",
                        col.type === 'image' && "w-14"
                      )}
                    >
                      {col.label}
                    </th>
                  ))}
                  {canDrillDeeper && result && result.data.length > 0 && (
                    <th className="w-10 py-3 px-2"></th>
                  )}
                </tr>
              </thead>
              <tbody>
                {result?.data.map((row, i) => (
                  <tr 
                    key={i}
                    onClick={() => canDrillDeeper && !loading && handleRowClick(row)}
                    onMouseEnter={() => handleRowHover(row)}
                    className={cn(
                      "border-b border-border/30 last:border-0 transition-colors group",
                      canDrillDeeper && !loading && "cursor-pointer hover:bg-amber-500/5"
                    )}
                  >
                    {result.columns
                      .filter(col => col.key !== 'userId' && col.key !== 'email') // Esconder userId e email
                      .map(col => {
                      const clickable = isClickableColumn(col.key)
                      
                      // Renderização especial para userName - mostrar nome com email secundário
                      if (col.key === 'userName') {
                        const userName = row.userName
                        const email = row.email
                        return (
                          <td 
                            key={col.key}
                            onClick={clickable ? (e) => handleCellClick(row, col.key, e) : undefined}
                            className="py-3 px-4 font-medium text-foreground"
                          >
                            <div className="flex flex-col">
                              <span>{userName || email || '-'}</span>
                              {userName && email && (
                                <span className="text-xs text-muted-foreground">{email}</span>
                              )}
                            </div>
                          </td>
                        )
                      }
                      
                      // Renderização especial para value (projetos) - clicável
                      if (col.key === 'value' && col.label === 'Projetos') {
                        return (
                          <td 
                            key={col.key} 
                            onClick={(e) => handleCellClick(row, col.key, e)}
                            className="py-3 px-4 text-right"
                          >
                            <span className="inline-flex items-center gap-1 group/cell cursor-pointer hover:text-amber-400 transition-colors font-medium tabular-nums">
                              <span className="underline decoration-dotted underline-offset-2 decoration-amber-400/50">
                                {new Intl.NumberFormat('pt-BR').format(Number(row[col.key]) || 0)}
                              </span>
                              <FolderOpen className="w-3 h-3 opacity-0 group-hover/cell:opacity-100 transition-opacity" />
                            </span>
                          </td>
                        )
                      }
                      
                      // Renderização especial para topProducts - thumbnails + ver todos
                      if (col.key === 'topProducts') {
                        const products = Array.isArray(row.topProducts) ? row.topProducts : []
                        return (
                          <td 
                            key={col.key} 
                            className="py-3 px-4"
                          >
                            <div className="flex items-center gap-2">
                              {/* Thumbnails dos produtos */}
                              <div className="flex items-center -space-x-1">
                                {products.slice(0, 5).map((prod: { thumb: string; productTitle: string; qty: number }, idx: number) => (
                                  <div 
                                    key={idx} 
                                    className="relative group/thumb"
                                    title={`${prod.productTitle} (${prod.qty})`}
                                  >
                                    {prod.thumb ? (
                                      <img 
                                        src={prod.thumb} 
                                        alt={prod.productTitle}
                                        className="w-7 h-7 rounded object-cover bg-muted flex-shrink-0 ring-2 ring-card group-hover/thumb:ring-amber-400/50 transition-all"
                                        onError={(e) => { 
                                          (e.target as HTMLImageElement).style.display = 'none'
                                        }}
                                      />
                                    ) : (
                                      <div className="w-7 h-7 rounded bg-muted/50 flex items-center justify-center flex-shrink-0 ring-2 ring-card">
                                        <Package className="w-3 h-3 text-muted-foreground/50" />
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                              {/* Botão Ver todos */}
                              <button 
                                onClick={(e) => handleCellClick(row, col.key, e)}
                                className="text-xs text-amber-400/70 hover:text-amber-400 transition-colors whitespace-nowrap"
                              >
                                Ver todos
                              </button>
                            </div>
                          </td>
                        )
                      }
                      
                      // Renderização especial para products (quantidade) - clicável
                      if (col.key === 'products') {
                        return (
                          <td 
                            key={col.key} 
                            onClick={(e) => handleCellClick(row, col.key, e)}
                            className="py-3 px-4 text-right"
                          >
                            <span className="inline-flex items-center gap-1 group/cell cursor-pointer hover:text-amber-400 transition-colors font-medium tabular-nums">
                              <span className="underline decoration-dotted underline-offset-2 decoration-amber-400/50">
                                {new Intl.NumberFormat('pt-BR').format(Number(row[col.key]) || 0)}
                              </span>
                              <ExternalLink className="w-3 h-3 opacity-0 group-hover/cell:opacity-100 transition-opacity" />
                            </span>
                          </td>
                        )
                      }
                      
                      return (
                        <td 
                          key={col.key} 
                          onClick={clickable ? (e) => handleCellClick(row, col.key, e) : undefined}
                          className={cn(
                            "py-3 px-4",
                            col.type === 'number' && "text-right font-medium tabular-nums",
                            col.type === 'text' && "font-medium text-foreground",
                            clickable && "relative"
                          )}
                        >
                          {formatCell(row[col.key], col.type, col.key, row)}
                        </td>
                      )
                    })}
                    {canDrillDeeper && (
                      <td className="py-3 px-2">
                        <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-amber-400" />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        {result && result.totalCount > 0 && (
          <div className="flex-shrink-0 px-4 py-3 border-t border-border/50 bg-muted/20 flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              Mostrando {result.data.length} {result.data.length === 1 ? 'resultado' : 'resultados'}
              {result.totalCount > result.data.length && ` de ${result.totalCount}`}
            </span>
            <div className="flex items-center gap-3">
              {/* Legenda para células clicáveis */}
              <span className="text-xs text-muted-foreground/60 flex items-center gap-1">
                <ExternalLink className="w-3 h-3" />
                <span>Clique nas células para detalhes</span>
              </span>
              {canDrillDeeper && result.data.length > 0 && (
                <span className="text-xs text-amber-400/70">
                  ou na linha para drill-down
                </span>
              )}
            </div>
          </div>
        )}
      </DialogContent>

      {/* Sheet de Detalhes */}
      <DrilldownDetailSheet
        isOpen={detailSheetOpen}
        onClose={() => {
          setDetailSheetOpen(false)
          setDetailSheetContext(null)
        }}
        brandId={brandId}
        context={detailSheetContext}
      />
    </Dialog>
  )
}


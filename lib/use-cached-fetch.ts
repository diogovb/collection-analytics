'use client'

import { useState, useEffect, useRef, useCallback } from 'react'

// ============================================================================
// TIPOS
// ============================================================================

interface CacheEntry<T> {
  data: T
  timestamp: number
}

interface UseCachedFetchOptions<T> {
  /** Tempo de vida do cache em ms (padrão: 5 minutos) */
  ttl?: number
  /** Se deve buscar automaticamente (padrão: true) */
  enabled?: boolean
  /** Callback executado em caso de erro */
  onError?: (error: Error) => void
  /** Callback executado quando dados são carregados */
  onSuccess?: (data: T) => void
  /** Dados iniciais */
  initialData?: T
}

interface UseCachedFetchReturn<T> {
  data: T | null
  error: Error | null
  isLoading: boolean
  isValidating: boolean
  mutate: (newData?: T) => void
  refresh: () => Promise<void>
}

// ============================================================================
// CACHE GLOBAL
// ============================================================================

// Cache global para compartilhar entre instâncias
const globalCache = new Map<string, CacheEntry<any>>()

// TTL padrão: 5 minutos
const DEFAULT_TTL = 5 * 60 * 1000

/**
 * Gera uma chave de cache baseada nos parâmetros
 */
export function generateCacheKey(prefix: string, params: any): string {
  return `${prefix}:${JSON.stringify(params)}`
}

/**
 * Limpa todo o cache
 */
export function clearCache(): void {
  globalCache.clear()
}

/**
 * Limpa cache por prefixo
 */
export function clearCacheByPrefix(prefix: string): void {
  for (const key of globalCache.keys()) {
    if (key.startsWith(prefix)) {
      globalCache.delete(key)
    }
  }
}

/**
 * Invalida uma entrada específica do cache
 */
export function invalidateCache(key: string): void {
  globalCache.delete(key)
}

// ============================================================================
// HOOK PRINCIPAL
// ============================================================================

/**
 * Hook para fetch com cache em memória
 * Útil para evitar requisições repetidas em Server Actions
 */
export function useCachedFetch<T>(
  cacheKey: string | null,
  fetcher: () => Promise<T>,
  options: UseCachedFetchOptions<T> = {}
): UseCachedFetchReturn<T> {
  const {
    ttl = DEFAULT_TTL,
    enabled = true,
    onError,
    onSuccess,
    initialData,
  } = options

  const [data, setData] = useState<T | null>(initialData ?? null)
  const [error, setError] = useState<Error | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isValidating, setIsValidating] = useState(false)

  // Refs para controle de requisições
  const abortControllerRef = useRef<AbortController | null>(null)
  const isMountedRef = useRef(true)
  const fetcherRef = useRef(fetcher)

  // Atualizar ref do fetcher
  useEffect(() => {
    fetcherRef.current = fetcher
  }, [fetcher])

  // Cleanup no unmount
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (abortControllerRef.current) {
        abortControllerRef.current.abort()
      }
    }
  }, [])

  /**
   * Busca dados (com ou sem cache)
   */
  const fetchData = useCallback(async (ignoreCache = false) => {
    if (!cacheKey || !enabled) return

    // Verificar cache se não estiver ignorando
    if (!ignoreCache) {
      const cached = globalCache.get(cacheKey)
      if (cached && Date.now() - cached.timestamp < ttl) {
        setData(cached.data)
        setError(null)
        return
      }
    }

    // Cancelar requisição anterior
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
    }
    abortControllerRef.current = new AbortController()

    // Definir estado de loading
    if (data === null) {
      setIsLoading(true)
    } else {
      setIsValidating(true)
    }

    try {
      const result = await fetcherRef.current()

      if (!isMountedRef.current) return

      // Atualizar cache
      globalCache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      })

      setData(result)
      setError(null)
      onSuccess?.(result)
    } catch (err) {
      if (!isMountedRef.current) return
      
      // Ignorar erros de abort
      if (err instanceof Error && err.name === 'AbortError') return

      const error = err instanceof Error ? err : new Error(String(err))
      setError(error)
      onError?.(error)
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false)
        setIsValidating(false)
      }
    }
  }, [cacheKey, enabled, ttl, data, onError, onSuccess])

  // Buscar dados quando key ou enabled mudar
  useEffect(() => {
    fetchData()
  }, [fetchData])

  /**
   * Atualizar dados manualmente (otimistic update)
   */
  const mutate = useCallback((newData?: T) => {
    if (newData !== undefined) {
      setData(newData)
      if (cacheKey) {
        globalCache.set(cacheKey, {
          data: newData,
          timestamp: Date.now(),
        })
      }
    } else {
      // Revalidar
      fetchData(true)
    }
  }, [cacheKey, fetchData])

  /**
   * Forçar refresh (ignorar cache)
   */
  const refresh = useCallback(async () => {
    await fetchData(true)
  }, [fetchData])

  return {
    data,
    error,
    isLoading,
    isValidating,
    mutate,
    refresh,
  }
}

// ============================================================================
// HOOKS ESPECIALIZADOS
// ============================================================================

import type { DrilldownContext, DrilldownResult } from './analytics'

/**
 * Hook específico para dados de drilldown com cache
 */
export function useDrilldownData(
  brandId: string,
  context: DrilldownContext | null,
  options: Omit<UseCachedFetchOptions<DrilldownResult>, 'initialData'> = {}
) {
  // Importar dinamicamente para evitar problemas de SSR
  const [fetchFn, setFetchFn] = useState<typeof import('./analytics').fetchDrilldownData | null>(null)

  useEffect(() => {
    import('./analytics').then(mod => {
      setFetchFn(() => mod.fetchDrilldownData)
    })
  }, [])

  const cacheKey = context && fetchFn
    ? generateCacheKey('drilldown', { brandId, context })
    : null

  const fetcher = useCallback(async () => {
    if (!context || !fetchFn) {
      return { data: [], title: '', columns: [], totalCount: 0 }
    }
    return fetchFn(brandId, context)
  }, [brandId, context, fetchFn])

  const result = useCachedFetch<DrilldownResult>(
    cacheKey,
    fetcher,
    {
      ...options,
      enabled: !!context && !!fetchFn,
    }
  )

  return result
}

/**
 * Hook para pré-carregar dados de drilldown
 * Útil para pré-carregar o próximo nível enquanto o usuário visualiza o atual
 */
export function usePrefetchDrilldown() {
  const prefetch = useCallback(async (
    brandId: string,
    context: DrilldownContext
  ) => {
    const cacheKey = generateCacheKey('drilldown', { brandId, context })
    
    // Verificar se já está em cache
    const cached = globalCache.get(cacheKey)
    if (cached && Date.now() - cached.timestamp < DEFAULT_TTL) {
      return // Já está em cache, não precisa buscar
    }

    try {
      const { fetchDrilldownData } = await import('./analytics')
      const result = await fetchDrilldownData(brandId, context)
      
      globalCache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      })
    } catch (error) {
      // Ignorar erros de prefetch silenciosamente
      console.warn('Prefetch failed:', error)
    }
  }, [])

  return prefetch
}







'use server'

import { clickhouse, executeWithRetry } from './clickhouse'
import { ClickHouseQueryBuilder, ClickHouseQueryParam } from './clickhouse-query-builder'
import { supabase } from './supabase'

// ============================================================================
// CONSTANTES E CONFIGURAÇÕES
// ============================================================================

// Dimensões permitidas (allowlist para segurança)
const ALLOWED_DIMENSIONS = ['none', 'createdAt', 'state', 'city', 'productTitle', 'categoryName', 'email', 'assetType']

// Colunas permitidas para tabela customizada
const ALLOWED_COLUMNS = ['email', 'userName', 'productTitle', 'categoryName', 'city', 'state', 'assetType', 'qty', 'createdAt', 'sketchupFileName', 'thumb', 'productId']

// Estados brasileiros válidos (27 UFs)
const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
]

// Flag para habilitar logs (apenas em desenvolvimento)
const DEBUG = process.env.NODE_ENV === 'development'

// ============================================================================
// CACHE DE BRAND (Otimização de Performance)
// ============================================================================

// Cache em memória para resolução brandId -> brandName
// TTL de 5 minutos para evitar dados desatualizados
const brandCache = new Map<string, { name: string; timestamp: number }>()
const BRAND_CACHE_TTL = 5 * 60 * 1000 // 5 minutos

/**
 * Resolve o UUID da brand para o nome, com cache em memória
 * Esta função centraliza a resolução e evita queries repetidas ao Supabase
 */
async function resolveBrandName(brandId: string): Promise<string | null> {
  // Verificar cache
  const cached = brandCache.get(brandId)
  if (cached && Date.now() - cached.timestamp < BRAND_CACHE_TTL) {
    if (DEBUG) console.log('[Cache HIT] Brand:', brandId, '->', cached.name)
    return cached.name
  }

  // Cache miss - buscar no Supabase
  if (DEBUG) console.log('[Cache MISS] Fetching brand:', brandId)
  
  const { data: brand, error } = await supabase
    .from('brands')
    .select('name')
    .eq('id', brandId)
    .single()

  if (error || !brand) {
    if (DEBUG) console.error('Error fetching brand name:', error)
    return null
  }

  // Armazenar no cache
  brandCache.set(brandId, { name: brand.name, timestamp: Date.now() })
  
  return brand.name
}

/**
 * Limpar cache de uma brand específica (útil após atualizações)
 * Nota: Esta é uma Server Action async para compatibilidade com 'use server'
 */
export async function invalidateBrandCache(brandId: string) {
  brandCache.delete(brandId)
}

/**
 * Limpar todo o cache de brands
 * Nota: Esta é uma Server Action async para compatibilidade com 'use server'
 */
export async function clearBrandCache() {
  brandCache.clear()
}

// ============================================================================
// FUNÇÕES UTILITÁRIAS
// ============================================================================

// Função para calcular data de início baseada no dateRange
function calculateStartDate(dateRange: string): Date | null {
  const now = new Date()
  let startDate = new Date()

  switch (dateRange) {
    case 'today':
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      break
    case 'yesterday':
      startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
      break
    case 'last_7_days':
      startDate.setDate(now.getDate() - 7)
      break
    case 'last_30_days':
      startDate.setDate(now.getDate() - 30)
      break
    case 'last_90_days':
      startDate.setDate(now.getDate() - 90)
      break
    case 'this_month':
      startDate = new Date(now.getFullYear(), now.getMonth(), 1)
      break
    case 'all_time':
      return null // Sem filtro de data
    default:
      startDate.setDate(now.getDate() - 30)
  }

  return startDate
}

type QueryParams = Record<string, ClickHouseQueryParam>

const FILTERABLE_FIELDS = ['city', 'state', 'email', 'productTitle', 'categoryName', 'assetType', 'sketchupFileName']
// Views de pré-agregação - usando prefixo collection. para garantir consistência
const BRAND_METRICS_VIEW = 'collection.brand_metrics_daily'
const BRAND_DIMENSION_VIEW = 'collection.brand_dimension_topk'

const PREAGG_METRIC_EXPRESSIONS: Record<string, string> = {
  count_projects: 'uniqExactMerge(projects_state)',
  count_users: 'uniqExactMerge(users_state)',
  product_count: 'sum(product_qty)',
  sum_total: 'sum(revenue)',
  avg_price: 'sum(revenue) / nullIf(sum(price_events), 0)',
}

const PREAGG_DIMENSION_EXPRESSIONS: Record<string, string> = {
  count_projects: 'uniqExactMerge(projects_state)',
  count_users: 'uniqExactMerge(users_state)',
  product_count: 'sum(product_qty)',
  sum_total: 'sum(revenue)',
}

const PREAGG_QUERY_HINTS = [BRAND_METRICS_VIEW, BRAND_DIMENSION_VIEW]

// Cache for coverage check results - avoids repeated queries to ClickHouse
// Key: `${brand}:metrics` or `${brand}:dimensions:${dimension}`
// Value: { minDate: Date | null, checkedAt: number }
const coverageCache = new Map<string, { minDate: Date | null; checkedAt: number }>()
const COVERAGE_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

function getCachedCoverage(key: string): Date | null | undefined {
  const cached = coverageCache.get(key)
  if (!cached) return undefined
  if (Date.now() - cached.checkedAt > COVERAGE_CACHE_TTL) {
    coverageCache.delete(key)
    return undefined
  }
  return cached.minDate
}

function setCachedCoverage(key: string, minDate: Date | null) {
  coverageCache.set(key, { minDate, checkedAt: Date.now() })
}

// Query optimization settings appended to heavy queries
const QUERY_OPTIMIZATION_SETTINGS = `
  SETTINGS 
    max_threads = 8,
    use_uncompressed_cache = 1,
    merge_tree_min_rows_for_concurrent_read = 10000
`

// Helper to add optimization settings to queries
function optimizeQuery(query: string, useOptimization: boolean = true): string {
  if (!useOptimization) return query
  // Only add settings for non-preagg queries (raw table queries)
  const isPreagg = PREAGG_QUERY_HINTS.some((hint) => query.includes(hint))
  if (isPreagg) return query
  return query + QUERY_OPTIMIZATION_SETTINGS
}

async function executeClickHouseQuery<T>(query: string, params: QueryParams = {}): Promise<T> {
  const start = Date.now()
  const normalizedQuery = query.replace(/\s+/g, ' ').trim()
  const preview = normalizedQuery.length > 160 ? `${normalizedQuery.slice(0, 157)}...` : normalizedQuery
  const isPreagg = PREAGG_QUERY_HINTS.some((hint) => normalizedQuery.includes(hint))
  
  try {
    const data = await executeWithRetry(async () => {
      const resultSet = await clickhouse.query({
        query,
        format: 'JSON',
        query_params: params,
      })
      return resultSet.json() as Promise<T>
    }, { context: isPreagg ? 'preagg' : 'analytics' })
    
    if (DEBUG) {
      const duration = Date.now() - start
      const logMethod = isPreagg ? console.warn : console.log
      logMethod(isPreagg ? `[ClickHouse:preagg] ${duration}ms` : `[ClickHouse] ${duration}ms`, {
        query: preview,
        params,
      })
    }
    return data
  } catch (error) {
    if (DEBUG) {
      console.error('ClickHouse query failed:', error)
      console.error('Failed query:', query)
      console.error('Query params:', params)
    }
    throw error
  }
}

function createFilterBuilder(
  brandName: string,
  options?: { dateRange?: string; filters?: Array<{ field: string; value: string[]; mode?: string }> }
) {
  const builder = new ClickHouseQueryBuilder()
  builder.addBrandFilter(brandName)

  if (options?.dateRange && options.dateRange !== 'all_time') {
    const startDate = calculateStartDate(options.dateRange)
    if (startDate) {
      const formatted = `${startDate.toISOString().split('T')[0]} 00:00:00`
      builder.addDateLowerBound('createdAt', formatted)
    }
  }

  if (options?.filters && Array.isArray(options.filters)) {
    options.filters.forEach((filter) => {
      if (!FILTERABLE_FIELDS.includes(filter.field)) return
      if (!filter.value || filter.value.length === 0) return
      builder.addArrayFilter(filter.field, filter.value, filter.mode === 'exclude' ? 'exclude' : 'include')
    })
  }

  return builder
}

function appendCondition(baseClause: string, condition: string) {
  if (!condition) return baseClause
  if (!baseClause) return `WHERE ${condition}`
  return `${baseClause} AND ${condition}`
}

function getDateBoundary(dateRange?: string) {
  if (!dateRange || dateRange === 'all_time') return null
  const startDate = calculateStartDate(dateRange)
  if (!startDate) return null
  return startDate.toISOString().split('T')[0]
}

async function fetchMetricFromPreAggregation(
  metric: string,
  brandName: string,
  options?: { dateRange?: string; from?: string; to?: string }
) {
  const expression = PREAGG_METRIC_EXPRESSIONS[metric]
  if (!expression) return null

  const params: QueryParams = { brand: brandName }
  const conditions = ['brand = {brand:String}']
  const boundaryFrom = options?.from || getDateBoundary(options?.dateRange)
  const boundaryTo = options?.to

  if (boundaryFrom) {
    params.date_from = boundaryFrom
    conditions.push('metric_date >= toDate({date_from:Date})')
  }

  if (boundaryTo) {
    params.date_to = boundaryTo
    conditions.push('metric_date < toDate({date_to:Date})')
  }

  // First, check if we have data coverage for the requested period
  // If the earliest data is after our requested start date, the preaggregation is incomplete
  if (boundaryFrom) {
    const cacheKey = `${brandName}:metrics`
    let minDateObj = getCachedCoverage(cacheKey)
    
    // If not in cache, query ClickHouse
    if (minDateObj === undefined) {
      try {
        const coverageQuery = `
          SELECT min(metric_date) as min_date
          FROM ${BRAND_METRICS_VIEW}
          WHERE brand = {brand:String}
        `
        const coverageData = await executeClickHouseQuery<{ data: Array<{ min_date: string }> }>(coverageQuery, { brand: brandName })
        const minDate = coverageData.data[0]?.min_date
        
        // Only cache valid dates (not null/undefined/empty)
        if (minDate && minDate !== '' && minDate !== '1970-01-01') {
          minDateObj = new Date(minDate)
          setCachedCoverage(cacheKey, minDateObj)
          if (DEBUG) console.log(`[Preaggregation:metrics:coverage] cached min_date=${minDate} for brand=${brandName}`)
        } else {
          // No valid data, force fallback
          if (DEBUG) console.warn(`[Preaggregation:metrics:coverage] no valid min_date returned (got: ${minDate}), using fallback`)
          return null
        }
      } catch (coverageError) {
        // If we can't check coverage, force fallback to raw table for safety
        if (DEBUG) console.warn('[Preaggregation:metrics] coverage check failed, using fallback:', coverageError)
        return null
      }
    }
    
    // Use Date objects for reliable comparison
    const boundaryDateObj = new Date(boundaryFrom)
    const hasIncompleteCoverage = !minDateObj || minDateObj > boundaryDateObj
    
    if (DEBUG) {
      console.log(`[Preaggregation:metrics:coverage] brand=${brandName}, metric=${metric}`)
      console.log(`  minDateObj=${minDateObj?.toISOString()}, boundaryDateObj=${boundaryDateObj.toISOString()}`)
      console.log(`  hasIncompleteCoverage=${hasIncompleteCoverage}, decision=${hasIncompleteCoverage ? 'FALLBACK' : 'USE_PREAGG'}`)
    }
    
    if (hasIncompleteCoverage) {
      if (DEBUG) console.warn(`[Preaggregation:metrics] incomplete data coverage: min_date=${minDateObj?.toISOString()}, requested=${boundaryFrom}`)
      return null // Force fallback to raw table
    }
  }

  const query = `
    SELECT ${expression} as value
    FROM ${BRAND_METRICS_VIEW}
    WHERE ${conditions.join(' AND ')}
  `

  try {
    const data = await executeClickHouseQuery<{ data: Array<{ value: number | string }> }>(query, params)
    return Number(data.data[0]?.value ?? 0)
  } catch (error) {
    if (DEBUG) console.warn('[Preaggregation:metrics] fallback para tabela bruta:', error)
    return null
  }
}

async function fetchDimensionFromPreAggregation(options: {
  metric: string
  dimension: string
  brandName: string
  dateRange?: string
  limit: number
  stateFilter?: boolean
}) {
  const expression = PREAGG_DIMENSION_EXPRESSIONS[options.metric]
  if (!expression) return null

  const params: QueryParams = {
    brand: options.brandName,
    dimension: options.dimension,
    limit: options.limit,
  }

  const conditions = [
    'brand = {brand:String}',
    'dimension = {dimension:String}',
  ]

  const boundary = getDateBoundary(options.dateRange)
  if (boundary) {
    params.date_from = boundary
    conditions.push('bucket_date >= toDate({date_from:Date})')
    
    // Check if we have data coverage for the requested period
    const cacheKey = `${options.brandName}:dimensions:${options.dimension}`
    let minDateObj = getCachedCoverage(cacheKey)
    
    // If not in cache, query ClickHouse
    if (minDateObj === undefined) {
      try {
        const coverageQuery = `
          SELECT min(bucket_date) as min_date
          FROM ${BRAND_DIMENSION_VIEW}
          WHERE brand = {brand:String} AND dimension = {dimension:String}
        `
        const coverageData = await executeClickHouseQuery<{ data: Array<{ min_date: string }> }>(
          coverageQuery, 
          { brand: options.brandName, dimension: options.dimension }
        )
        const minDate = coverageData.data[0]?.min_date
        
        // Only cache valid dates (not null/undefined/empty)
        if (minDate && minDate !== '' && minDate !== '1970-01-01') {
          minDateObj = new Date(minDate)
          setCachedCoverage(cacheKey, minDateObj)
          if (DEBUG) console.log(`[Preaggregation:dimensions:coverage] cached min_date=${minDate} for key=${cacheKey}`)
        } else {
          // No valid data, force fallback
          if (DEBUG) console.warn(`[Preaggregation:dimensions:coverage] no valid min_date returned (got: ${minDate}), using fallback`)
          return null
        }
      } catch (coverageError) {
        // If we can't check coverage, force fallback to raw table for safety
        if (DEBUG) console.warn('[Preaggregation:dimensions] coverage check failed, using fallback:', coverageError)
        return null
      }
    }
    
    // Use Date objects for reliable comparison
    const boundaryDateObj = new Date(boundary)
    const hasIncompleteCoverage = !minDateObj || minDateObj > boundaryDateObj
    
    if (DEBUG) {
      console.log(`[Preaggregation:dimensions:coverage] brand=${options.brandName}, dimension=${options.dimension}`)
      console.log(`  minDateObj=${minDateObj?.toISOString()}, boundaryDateObj=${boundaryDateObj.toISOString()}`)
      console.log(`  hasIncompleteCoverage=${hasIncompleteCoverage}, decision=${hasIncompleteCoverage ? 'FALLBACK' : 'USE_PREAGG'}`)
    }
    
    if (hasIncompleteCoverage) {
      if (DEBUG) console.warn(`[Preaggregation:dimensions] incomplete data coverage: min_date=${minDateObj?.toISOString()}, requested=${boundary}`)
      return null // Force fallback to raw table
    }
  }

  if (options.stateFilter) {
    params.state_whitelist = BRAZILIAN_STATES
    conditions.push('value IN {state_whitelist:Array(String)}')
  }

  const thumbSelect = options.dimension === 'productTitle' ? ', anyLast(any_thumb) as thumb' : ''
  const productsSelect = options.dimension === 'email' ? ', sum(product_qty) as products' : ''
  const usersSelect = (options.dimension === 'state' || options.dimension === 'city')
    ? ', uniqExactMerge(users_state) as users'
    : ''

  // Note: 'value' is the column in the table, we alias it to 'name'
  // The metric expression is aliased to 'metric_value' to avoid conflict
  const query = `
    SELECT 
      value as name,
      ${expression} as metric_value
      ${productsSelect}
      ${usersSelect}
      ${thumbSelect}
    FROM ${BRAND_DIMENSION_VIEW}
    WHERE ${conditions.join(' AND ')}
    GROUP BY value
    HAVING metric_value > 0
    ORDER BY metric_value DESC
    LIMIT {limit:Int32}
  `

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)
    return data.data
  } catch (error) {
    if (DEBUG) console.warn('[Preaggregation:dimensions] fallback para tabela bruta:', error)
    return null
  }
}

// Mapeamento de métricas SQL
const METRIC_SQL_MAP: Record<string, string> = {
  'count_projects': 'count(DISTINCT sketchupId)',
  'count_users': 'count(DISTINCT userId)',
  'product_count': 'sum(qty)',
  'unique_products': 'count(DISTINCT productId)',
  'sum_total': 'sum(total)',
  'avg_price': 'avg(salePrice)',
  'avg_projects_per_user': 'count(DISTINCT sketchupId) / nullif(count(DISTINCT userId), 0)',
  'count_distinct_states': 'count(DISTINCT state)',
  'count_distinct_cities': 'count(DISTINCT city)',
}

// ============================================================================
// FUNÇÕES DE ANALYTICS
// ============================================================================

// Verificar se a marca tem dados de preço
export async function checkBrandHasPriceData(brandId: string): Promise<boolean> {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return false

  const baseTable = 'collection.sketchup_project_product'

  try {
    const builder = createFilterBuilder(brandName)
    builder.addSalePriceFilter()
    const { prewhereClause, whereClause, params } = builder.compile()
    const query = `SELECT COUNT(*) as cnt FROM ${baseTable} ${prewhereClause} ${whereClause} LIMIT 1`
    const data = await executeClickHouseQuery<{ data: Array<{ cnt: number }> }>(query, params)
    return Number(data.data[0]?.cnt) > 0
  } catch (error) {
    if (DEBUG) console.error('Error checking price data:', error)
    return false
  }
}

// Retorna lista de métricas disponíveis para a marca
export async function getAvailableMetrics(brandId: string) {
  const hasPriceData = await checkBrandHasPriceData(brandId)
  
  const baseMetrics = [
    { id: 'count_projects', label: 'Total de Projetos', available: true },
    { id: 'count_users', label: 'Usuários Únicos', available: true },
    { id: 'product_count', label: 'Volume de Produtos', available: true },
    { id: 'unique_products', label: 'Produtos Únicos', available: true },
    { id: 'count_distinct_states', label: 'Estados Ativos', available: true },
    { id: 'count_distinct_cities', label: 'Cidades Ativas', available: true },
    { id: 'avg_projects_per_user', label: 'Média Projetos/Usuário', available: true },
    { id: 'sum_total', label: 'Receita Real', available: hasPriceData },
    { id: 'avg_price', label: 'Preço Médio', available: hasPriceData },
  ]
  
  return baseMetrics
}

export async function getFilterValues(brandId: string, field: string, search?: string) {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'

  // Sanitize field name to prevent SQL injection (allowlist approach)
  const allowedFields = ['city', 'state', 'email', 'productTitle', 'categoryName', 'assetType', 'sketchupFileName']
  if (!allowedFields.includes(field)) {
    if (DEBUG) console.error('Invalid filter field:', field)
    return []
  }

  const builder = createFilterBuilder(brandName)
  builder.addNotEmptyConstraint(field)

  if (field === 'state') {
    builder.addStateWhitelist(BRAZILIAN_STATES)
  }

  if (search) {
    builder.addSearchFilter(field, `%${search}%`)
  }

  const { prewhereClause, whereClause, params } = builder.compile()

  const query = `
    SELECT DISTINCT ${field} as value 
    FROM ${baseTable} 
    ${prewhereClause}
    ${whereClause}
    ORDER BY ${field} ASC 
    LIMIT 100
  `

  try {
    const data = await executeClickHouseQuery<{ data: Array<{ value: string }> }>(query, params)
    return data.data.map((row: any) => row.value)
  } catch (error) {
    if (DEBUG) console.error('ClickHouse query failed:', error)
    return []
  }
}

export async function fetchAnalyticsData(brandId: string, config: any) {
  if (DEBUG) console.log('fetchAnalyticsData called with:', { brandId, config })

  if (!config.metric || !brandId) {
    if (DEBUG) console.log('Missing metric or brandId')
    return []
  }

  // Validar dimensão
  const dimension = config.dimension || 'none'
  if (!ALLOWED_DIMENSIONS.includes(dimension)) {
    if (DEBUG) console.error('Invalid dimension:', dimension)
    return []
  }

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  if (DEBUG) console.log('Resolved brandName:', brandName)

  // Ajuste inteligente de métrica quando combinação não faz sentido
  let effectiveMetric = config.metric
  
  if (config.metric === 'count_users' && dimension === 'email') {
    if (DEBUG) console.log('Ajustando métrica: count_users com dimension=email -> count_projects')
    effectiveMetric = 'count_projects'
  }
  
  if (config.metric === 'unique_products' && dimension === 'productTitle') {
    if (DEBUG) console.log('Ajustando métrica: unique_products com dimension=productTitle -> product_count')
    effectiveMetric = 'product_count'
  }

  const metricSql = METRIC_SQL_MAP[effectiveMetric] || 'count(*)'
  const baseTable = 'collection.sketchup_project_product'
  const isKpiWithDimension = config.visualization === 'kpi' && dimension !== 'none'
  const hasCustomFilters = Array.isArray(config.filters) && config.filters.length > 0

  if (!hasCustomFilters) {
    if (dimension === 'none') {
      const preaggValue = await fetchMetricFromPreAggregation(effectiveMetric, brandName, { dateRange: config.dateRange })
      if (preaggValue !== null) {
        return [{ value: Number(preaggValue) || 0 }]
      }
    } else if (dimension !== 'createdAt' && !isKpiWithDimension) {
      const preaggRows = await fetchDimensionFromPreAggregation({
        metric: effectiveMetric,
        dimension,
        brandName,
        dateRange: config.dateRange,
        limit: 20,
        stateFilter: dimension === 'state',
      })

      // Check if preaggRows is not null AND has elements (empty array is truthy but means no data)
      if (preaggRows && preaggRows.length > 0) {
        return preaggRows.map((row: any) => ({
          ...row,
          value: Number(row.metric_value) || 0, // metric_value is the alias used in preagg query
          products: row.products !== undefined ? Number(row.products) || 0 : undefined,
          users: row.users !== undefined ? Number(row.users) || 0 : undefined,
        }))
      }
      
      // If preaggRows is empty array, fall through to raw table query
      if (preaggRows && preaggRows.length === 0) {
        if (DEBUG) console.warn('[Preaggregation:dimensions] empty result, falling back to raw table')
      }
    }
  }

  const builder = createFilterBuilder(brandName, { dateRange: config.dateRange, filters: config.filters })

  if (effectiveMetric === 'sum_total' || effectiveMetric === 'avg_price') {
    builder.addSalePriceFilter()
  }

  if (dimension === 'state' || effectiveMetric === 'count_distinct_states') {
    builder.addStateWhitelist(BRAZILIAN_STATES)
  }

  if (dimension && dimension !== 'none') {
    builder.addNotEmptyConstraint(dimension)
  }
  
  // LÓGICA ESPECIAL: KPI com dimension
  let query = ''
  const { prewhereClause, whereClause, params } = builder.compile()

  if (dimension && dimension !== 'none' && !isKpiWithDimension) {
    let dimensionSql = dimension
    let groupBySql = dimension
    
    if (dimension === 'createdAt') {
      dimensionSql = "formatDateTime(createdAt, '%Y-%m')"
      groupBySql = dimensionSql
    }
    
    const thumbColumn = dimension === 'productTitle' ? ', any(thumb) as thumb' : ''
    
    query = `
      SELECT ${dimensionSql} as name, ${metricSql} as value${thumbColumn}
      FROM ${baseTable} 
      ${prewhereClause}
      ${whereClause}
      GROUP BY ${groupBySql}
      HAVING value > 0
      ORDER BY ${dimension === 'createdAt' ? 'name ASC' : 'value DESC'}
      LIMIT 20
    `
  } else if (isKpiWithDimension) {
    if (DEBUG) console.log('KPI com dimension detectado:', dimension)
    query = `
      SELECT COUNT(DISTINCT ${dimension}) as value 
      FROM ${baseTable} 
      ${prewhereClause}
      ${whereClause}
    `
  } else {
    query = `
      SELECT ${metricSql} as value 
      FROM ${baseTable} 
      ${prewhereClause}
      ${whereClause}
    `
  }

  // Apply query optimizations for raw table queries
  const optimizedQuery = optimizeQuery(query)
  
  if (DEBUG) console.log('Generated ClickHouse Query:', optimizedQuery)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(optimizedQuery, params)
    
    if (DEBUG) {
      if (data.data.length === 0) {
        console.log('No data returned from ClickHouse')
      } else {
        console.log('ClickHouse Result count:', data.data.length)
      }
    }

    return data.data.map((item: any) => ({
      ...item,
      value: Number(item.value) || 0
    }))
  } catch (error) {
    if (DEBUG) console.error('ClickHouse query failed:', error)
    return []
  }
}

// ============================================================================
// CUSTOM TABLE
// ============================================================================

export interface CustomTableConfig {
  columns: string[]
  filters?: Array<{ field: string; value: string[] }>
  dateRange?: string
  orderBy?: string
  orderDir?: 'ASC' | 'DESC'
  limit?: number
}

export async function fetchCustomTable(brandId: string, config: CustomTableConfig) {
  if (DEBUG) console.log('fetchCustomTable called with:', { brandId, config })

  if (!config.columns || config.columns.length === 0) {
    if (DEBUG) console.log('No columns specified')
    return []
  }

  let validColumns = config.columns.filter(col => ALLOWED_COLUMNS.includes(col))
  if (validColumns.length === 0) {
    if (DEBUG) console.error('No valid columns specified')
    return []
  }

  if (validColumns.includes('productTitle') && !validColumns.includes('thumb')) {
    validColumns = [...validColumns, 'thumb']
  }

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'
  
  // Se inclui userName, precisamos fazer JOIN com product_download
  const needsUserNameJoin = validColumns.includes('userName')
  
  // Mapear colunas para o SELECT com alias quando necessário
  const selectColumns = validColumns.map(col => {
    if (col === 'userName') return 'pd.userName'
    return needsUserNameJoin ? `spp.${col}` : col
  }).join(', ')
  
  const orderBy = config.orderBy && ALLOWED_COLUMNS.includes(config.orderBy) 
    ? config.orderBy 
    : 'createdAt'
  const orderDir = config.orderDir || 'DESC'
  const limit = Math.min(config.limit || 50, 100)

  let query: string
  let params: QueryParams
  
  if (needsUserNameJoin) {
    // Quando precisa de JOIN, construir query com alias 'spp' manualmente
    const builder = createFilterBuilder(brandName, { dateRange: config.dateRange, filters: config.filters })

    if (validColumns.includes('state') || config.filters?.some(f => f.field === 'state')) {
      builder.addStateWhitelist(BRAZILIAN_STATES, true)
    }

    // Usar compileForAlias para gerar cláusulas com alias
    const aliasWhere = builder.compileForAlias('spp')
    params = builder.compile().params

    query = `
      SELECT DISTINCT ${selectColumns}
      FROM ${baseTable} spp
      LEFT JOIN (
        SELECT DISTINCT userId, userName 
        FROM collection.product_download 
        WHERE userName != ''
      ) pd ON spp.userId = pd.userId
      ${aliasWhere}
      ORDER BY spp.${orderBy} ${orderDir}
      LIMIT ${limit}
    `
  } else {
    // Sem JOIN, usar query normal
    const builder = createFilterBuilder(brandName, { dateRange: config.dateRange, filters: config.filters })

    if (validColumns.includes('state') || config.filters?.some(f => f.field === 'state')) {
      builder.addStateWhitelist(BRAZILIAN_STATES, true)
    }

    const { prewhereClause, whereClause, params: builderParams } = builder.compile()
    params = builderParams

    query = `
      SELECT DISTINCT ${selectColumns}
      FROM ${baseTable}
      ${prewhereClause}
      ${whereClause}
      ORDER BY ${orderBy} ${orderDir}
      LIMIT ${limit}
    `
  }

  if (DEBUG) console.log('Generated CustomTable Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)
    if (DEBUG) console.log('CustomTable Result count:', data.data.length)
    return data.data
  } catch (error) {
    if (DEBUG) console.error('ClickHouse custom table query failed:', error)
    return []
  }
}

// ============================================================================
// COMPARISON DATA
// ============================================================================

export async function fetchComparisonData(brandId: string, config: any) {
  if (!config.metric || !brandId || !config.dateRange || config.dateRange === 'all_time') {
    return null
  }

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return null

  const baseTable = 'collection.sketchup_project_product'
  const metricSql = METRIC_SQL_MAP[config.metric] || 'count(*)'

  // Calculate previous period
  const now = new Date()
  let previousStart = new Date()
  let previousEnd = new Date()

  switch (config.dateRange) {
    case 'last_7_days':
      previousEnd.setDate(now.getDate() - 7)
      previousStart.setDate(now.getDate() - 14)
      break
    case 'last_30_days':
      previousEnd.setDate(now.getDate() - 30)
      previousStart.setDate(now.getDate() - 60)
      break
    case 'last_90_days':
      previousEnd.setDate(now.getDate() - 90)
      previousStart.setDate(now.getDate() - 180)
      break
    case 'this_month':
      previousEnd = new Date(now.getFullYear(), now.getMonth(), 0)
      previousStart = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      break
    default:
      return null
  }

  const formatDate = (d: Date) => d.toISOString().split('T')[0]

  const hasFilters = Array.isArray(config.filters) && config.filters.length > 0

  if (!hasFilters) {
    const preaggValue = await fetchMetricFromPreAggregation(config.metric, brandName, {
      from: formatDate(previousStart),
      to: formatDate(previousEnd),
    })

    if (preaggValue !== null) {
      return Number(preaggValue) || 0
    }
  }

  const builder = createFilterBuilder(brandName, { filters: config.filters })
  builder.addDateLowerBound('createdAt', `${formatDate(previousStart)} 00:00:00`)
  builder.addDateUpperBound('createdAt', `${formatDate(previousEnd)} 00:00:00`)

  if (config.metric === 'sum_total' || config.metric === 'avg_price') {
    builder.addSalePriceFilter()
  }

  if (config.metric === 'count_distinct_states') {
    builder.addStateWhitelist(BRAZILIAN_STATES)
  }

  const { prewhereClause, whereClause, params } = builder.compile()
  const query = `SELECT ${metricSql} as value FROM ${baseTable} ${prewhereClause} ${whereClause}`

  try {
    const data = await executeClickHouseQuery<{ data: Array<{ value: number | string }> }>(query, params)
    return Number(data.data[0]?.value) || 0
  } catch (error) {
    if (DEBUG) console.error('Comparison query failed:', error)
    return null
  }
}

// ============================================================================
// RELATIONAL ANALYSIS
// ============================================================================

import { RelationalAnalysisConfig, RelationalAnalysisResult, AnalyticsFilter } from '@/types'

export async function fetchRelationalAnalysis(
  brandId: string, 
  config: RelationalAnalysisConfig
): Promise<RelationalAnalysisResult[]> {
  if (DEBUG) console.log('fetchRelationalAnalysis called with:', { brandId, config })

  if (!config.primaryDimension || !config.secondaryDimension) {
    if (DEBUG) console.error('Missing primary or secondary dimension')
    return []
  }

  const allowedDimensions = ['email', 'productTitle', 'categoryName', 'city', 'state', 'assetType']
  if (!allowedDimensions.includes(config.primaryDimension) || !allowedDimensions.includes(config.secondaryDimension)) {
    if (DEBUG) console.error('Invalid dimension specified')
    return []
  }

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'
  const primaryLimit = config.primaryLimit || 3
  const secondaryLimit = config.secondaryLimit || 1

  const builder = createFilterBuilder(brandName, { dateRange: config.dateRange, filters: config.filters })
  builder.addNotEmptyConstraint(config.primaryDimension)
  builder.addNotEmptyConstraint(config.secondaryDimension)

  if (config.primaryDimension === 'state' || config.secondaryDimension === 'state') {
    builder.addStateWhitelist(BRAZILIAN_STATES)
  }

  const includeThumb = config.secondaryDimension === 'productTitle'
  const includeUserName = config.primaryDimension === 'email'

  const { prewhereClause, whereClause, params } = builder.compile()
  const aliasWhere = builder.compileForAlias('p')

  const query = `
    WITH top_primary AS (
      SELECT 
        ${config.primaryDimension} as primary_value,
        ${includeUserName ? 'any(userId) as user_id,' : ''}
        SUM(qty) as total_qty
      FROM ${baseTable}
      ${prewhereClause}
      ${whereClause}
      GROUP BY ${config.primaryDimension}
      ORDER BY total_qty DESC
      LIMIT ${primaryLimit}
    ),
    secondary_per_primary AS (
      SELECT 
        p.${config.primaryDimension} as primary_value,
        p.${config.secondaryDimension} as secondary_value,
        ${includeThumb ? 'anyLast(p.thumb) as thumb,' : ''}
        SUM(p.qty) as secondary_qty
      FROM ${baseTable} p
      ANY INNER JOIN top_primary t ON p.${config.primaryDimension} = t.primary_value
      ${aliasWhere}
      GROUP BY p.${config.primaryDimension}, p.${config.secondaryDimension}
      ORDER BY secondary_qty DESC
      LIMIT ${secondaryLimit} BY p.${config.primaryDimension}
    )
    ${includeUserName ? `,
    user_names AS (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    )` : ''}
    SELECT 
      tp.primary_value,
      ${includeUserName ? 'un.userName as user_name,' : ''}
      tp.total_qty as primary_metric_value,
      sp.secondary_value,
      sp.secondary_qty as secondary_metric_value
      ${includeThumb ? ', sp.thumb' : ''}
    FROM top_primary tp
    ANY LEFT JOIN secondary_per_primary sp ON tp.primary_value = sp.primary_value
    ${includeUserName ? 'LEFT JOIN user_names un ON tp.user_id = un.userId' : ''}
    ORDER BY tp.total_qty DESC, sp.secondary_qty DESC
  `

  if (DEBUG) console.log('Generated Relational Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)
    
    if (DEBUG) console.log('Relational Analysis Result count:', data.data.length)
    
    return data.data.map((row: any) => ({
      primaryValue: row.primary_value,
      userName: row.user_name || undefined,
      primaryMetricValue: Number(row.primary_metric_value) || 0,
      secondaryValue: row.secondary_value,
      secondaryMetricValue: Number(row.secondary_metric_value) || 0,
      thumb: row.thumb || undefined
    }))
  } catch (error) {
    if (DEBUG) {
      console.error('ClickHouse relational query failed:', error)
      console.error('Failed query:', query)
    }
    return []
  }
}

// ============================================================================
// DRILLDOWN
// ============================================================================

export interface DrilldownContext {
  config: any
  clickedItem?: {
    name: string
    value: number
  }
}

export interface DrilldownResult {
  data: any[]
  title: string
  columns: { key: string; label: string; type: 'text' | 'number' | 'image' | 'date' | 'product_thumbs' }[]
  totalCount: number
}

// Labels para dimensões
const DIMENSION_LABELS: Record<string, string> = {
  state: 'Estado',
  city: 'Cidade',
  email: 'Arquiteto',
  productTitle: 'Produto',
  categoryName: 'Categoria',
  assetType: 'Tipo de Asset',
  createdAt: 'Período',
}

/**
 * Determina a dimensão de drill-down baseado no contexto
 * Usa validação contra ALLOWED_DIMENSIONS para garantir segurança
 */
function determineDrillDimension(config: any): string {
  let drillDimension = config.dimension || 'none'
  
  // Se a métrica é de contagem distinta, usar a dimensão correspondente
  if (config.metric === 'count_distinct_states') drillDimension = 'state'
  else if (config.metric === 'count_distinct_cities') drillDimension = 'city'
  else if (config.metric === 'count_users') drillDimension = 'email'
  else if (config.metric === 'unique_products') drillDimension = 'productTitle'
  
  // Se é um KPI com dimension específica no título, tentar inferir
  else if (config.visualization === 'kpi' && drillDimension === 'none') {
    const titleLower = config.title?.toLowerCase() || ''
    if (titleLower.includes('estado')) drillDimension = 'state'
    else if (titleLower.includes('cidade')) drillDimension = 'city'
    else if (titleLower.includes('arquiteto') || titleLower.includes('usuário')) drillDimension = 'email'
    else if (titleLower.includes('produto')) drillDimension = 'productTitle'
    else if (titleLower.includes('categoria')) drillDimension = 'categoryName'
  }
  
  // Fallback baseado na métrica
  if (drillDimension === 'none') {
    if (config.metric === 'count_projects' || config.metric === 'product_count') {
      drillDimension = 'email'
    } else if (config.metric === 'sum_total' || config.metric === 'avg_price') {
      drillDimension = 'productTitle'
    } else {
      drillDimension = 'email'
    }
  }
  
  // VALIDAÇÃO CRÍTICA: Garantir que a dimensão é válida
  // Remove 'none' da validação pois já tratamos acima
  const validDrillDimensions = ALLOWED_DIMENSIONS.filter(d => d !== 'none')
  if (!validDrillDimensions.includes(drillDimension)) {
    if (DEBUG) console.warn(`Invalid drill dimension "${drillDimension}", falling back to "email"`)
    drillDimension = 'email'
  }
  
  return drillDimension
}

export async function fetchDrilldownData(
  brandId: string,
  context: DrilldownContext
): Promise<DrilldownResult> {
  if (DEBUG) console.log('fetchDrilldownData called with:', { brandId, context })

  const { config, clickedItem } = context

  const brandName = await resolveBrandName(brandId)
  if (!brandName) {
    return { data: [], title: 'Erro', columns: [], totalCount: 0 }
  }

  const baseTable = 'collection.sketchup_project_product'
  const drillDimension = determineDrillDimension(config)

  const builder = createFilterBuilder(brandName, { dateRange: config.dateRange, filters: config.filters })

  // CORREÇÃO: Para dimension 'email', agrupamos por userId, então não devemos filtrar por email != ''
  // Isso causava lista vazia porque muitos registros têm userId válido mas email vazio
  // Para outras dimensões, mantemos o filtro de não-vazio
  if (drillDimension !== 'none' && drillDimension !== 'email') {
    builder.addNotEmptyConstraint(drillDimension)
  }

  if (drillDimension === 'state') {
    builder.addStateWhitelist(BRAZILIAN_STATES)
  }

  if (clickedItem && clickedItem.name && drillDimension !== 'none') {
    builder.addEqualityFilter(drillDimension, clickedItem.name)
  }

  if (config.metric === 'sum_total' || config.metric === 'avg_price') {
    builder.addSalePriceFilter()
  }

  const { prewhereClause, whereClause: baseWhereClause, params } = builder.compile()

  const buildFromClause = (customWhere?: string) => `
      FROM ${baseTable}
      ${prewhereClause}
      ${customWhere ?? baseWhereClause}
    `

  let query = ''
  let title = ''
  let columns: DrilldownResult['columns'] = []

  const metricSql = METRIC_SQL_MAP[config.metric] || 'sum(qty)'

  // Se clicou em item específico, mostrar detalhes daquele item
  if (clickedItem && clickedItem.name) {
    title = `Detalhes: ${clickedItem.name}`
    
    if (drillDimension === 'state' || drillDimension === 'city') {
      // OTIMIZAÇÃO: Usar agregação por userId ao invés de email
      // Isso agrupa corretamente por usuário único e busca o nome via JOIN
      // CORREÇÃO: Usar mesma estrutura do realtime com aliases explícitos
      columns = [
        { key: 'userId', label: 'ID', type: 'text' },
        { key: 'userName', label: 'Arquiteto', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'projects', label: 'Projetos', type: 'number' },
        { key: 'products', label: 'Produtos', type: 'number' },
        { key: 'topProductThumb', label: '', type: 'image' },
        { key: 'topProduct', label: 'Mais Usado', type: 'text' },
      ]
      const aliasWhere = builder.compileForAlias('spp')
      query = `
        SELECT 
          spp.userId,
          any(spp.email) as email,
          any(pd.userName) as userName,
          count(DISTINCT spp.sketchupId) as projects,
          sum(spp.qty) as products,
          argMax(spp.productTitle, spp.qty) as topProduct,
          argMax(spp.thumb, spp.qty) as topProductThumb
        FROM ${baseTable} spp
        LEFT JOIN (
          SELECT DISTINCT userId, userName 
          FROM collection.product_download 
          WHERE userName != ''
        ) pd ON spp.userId = pd.userId
        ${aliasWhere}
        AND spp.userId != ''
        GROUP BY spp.userId
        ORDER BY projects DESC
        LIMIT 50
      `
    } else if (drillDimension === 'email') {
      columns = [
        { key: 'thumb', label: '', type: 'image' },
        { key: 'productTitle', label: 'Produto', type: 'text' },
        { key: 'categoryName', label: 'Categoria', type: 'text' },
        { key: 'qty', label: 'Qtd', type: 'number' },
      ]
      query = `
        SELECT productTitle, categoryName, thumb, sum(qty) as qty
        ${buildFromClause(appendCondition(baseWhereClause, `productTitle != '' AND productTitle IS NOT NULL`))}
        GROUP BY productTitle, categoryName, thumb
        ORDER BY qty DESC
        LIMIT 100
      `
    } else if (drillDimension === 'productTitle') {
      // CORREÇÃO: Usar mesma estrutura do realtime com aliases explícitos
      columns = [
        { key: 'userId', label: 'ID', type: 'text' },
        { key: 'userName', label: 'Arquiteto', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'city', label: 'Cidade', type: 'text' },
        { key: 'state', label: 'Estado', type: 'text' },
        { key: 'qty', label: 'Qtd', type: 'number' },
      ]
      const aliasWhere = builder.compileForAlias('spp')
      query = `
        SELECT 
          spp.userId,
          any(spp.email) as email,
          any(pd.userName) as userName,
          any(spp.city) as city,
          any(spp.state) as state,
          sum(spp.qty) as qty
        FROM ${baseTable} spp
        LEFT JOIN (
          SELECT DISTINCT userId, userName 
          FROM collection.product_download 
          WHERE userName != ''
        ) pd ON spp.userId = pd.userId
        ${aliasWhere}
        AND spp.userId != ''
        GROUP BY spp.userId
        ORDER BY qty DESC
        LIMIT 100
      `
    } else {
      // CORREÇÃO: Usar mesma estrutura do realtime com aliases explícitos
      columns = [
        { key: 'userId', label: 'ID', type: 'text' },
        { key: 'userName', label: 'Arquiteto', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'productTitle', label: 'Produto', type: 'text' },
        { key: 'qty', label: 'Qtd', type: 'number' },
      ]
      const aliasWhere = builder.compileForAlias('spp')
      query = `
        SELECT 
          spp.userId,
          spp.email,
          pd.userName as userName,
          spp.productTitle,
          spp.thumb,
          spp.qty
        FROM ${baseTable} spp
        LEFT JOIN (
          SELECT DISTINCT userId, userName 
          FROM collection.product_download 
          WHERE userName != ''
        ) pd ON spp.userId = pd.userId
        ${aliasWhere}
        ORDER BY spp.createdAt DESC
        LIMIT 100
      `
    }
  } else {
    // Drill-down geral: mostrar lista agregada da dimensão
    const dimLabel = DIMENSION_LABELS[drillDimension] || drillDimension
    title = `Lista de ${dimLabel}s`

    if (drillDimension === 'productTitle') {
      columns = [
        { key: 'thumb', label: '', type: 'image' },
        { key: 'name', label: 'Produto', type: 'text' },
        { key: 'value', label: 'Quantidade', type: 'number' },
      ]
      const productWhere = appendCondition(baseWhereClause, `productTitle != '' AND productTitle IS NOT NULL`)
      const filteredWhere = appendCondition(productWhere, `${drillDimension} IN (SELECT top_value FROM top_products)`)
      query = `
        WITH top_products AS (
          SELECT arrayJoin(topK(200)(productTitle)) AS top_value
          FROM ${baseTable}
          ${prewhereClause}
          ${productWhere}
        )
        SELECT ${drillDimension} as name, ${metricSql} as value, any(thumb) as thumb
        ${buildFromClause(filteredWhere)}
        GROUP BY ${drillDimension}
        ORDER BY value DESC
        LIMIT 100
      `
    } else if (drillDimension === 'email') {
      // Agrupar por userId e buscar userName via JOIN
      // Inclui top 5 produtos por usuário para preview visual
      columns = [
        { key: 'userId', label: 'ID', type: 'text' },
        { key: 'userName', label: 'Arquiteto', type: 'text' },
        { key: 'city', label: 'Cidade', type: 'text' },
        { key: 'state', label: 'Estado', type: 'text' },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'value', label: 'Projetos', type: 'number' },
        { key: 'topProducts', label: 'Top Produtos', type: 'product_thumbs' },
        { key: 'products', label: 'Produtos', type: 'number' },
      ]
      // Usar compileForAlias para gerar cláusulas com alias 'spp'
      const aliasWhere = builder.compileForAlias('spp')
      
      // Query principal para usuários
      query = `
        SELECT 
          spp.userId,
          any(spp.email) as email,
          any(pd.userName) as userName,
          argMax(spp.city, spp.createdAt) as city,
          argMax(spp.state, spp.createdAt) as state,
          count(DISTINCT spp.sketchupId) as value,
          sum(spp.qty) as products
        FROM ${baseTable} spp
        LEFT JOIN (
          SELECT DISTINCT userId, userName 
          FROM collection.product_download 
          WHERE userName != ''
        ) pd ON spp.userId = pd.userId
        ${aliasWhere}
        AND spp.userId != ''
        GROUP BY spp.userId
        ORDER BY value DESC
        LIMIT 100
      `
      
      // Executar query principal e depois buscar top produtos
      if (DEBUG) console.log('Generated Drilldown Query (email):', query)
      
      try {
        const usersData = await executeClickHouseQuery<{ data: any[] }>(query, params)
        
        if (usersData.data.length === 0) {
          return { data: [], title, columns, totalCount: 0 }
        }
        
        // Buscar top 5 produtos para cada usuário
        const userIds = usersData.data.map((u: any) => u.userId)
        const topProductsQuery = `
          SELECT 
            userId,
            productTitle,
            any(thumb) as thumb,
            sum(qty) as qty
          FROM ${baseTable}
          WHERE brand ILIKE {brand:String}
            AND userId IN {user_ids:Array(String)}
            AND productTitle != ''
          GROUP BY userId, productTitle
          ORDER BY qty DESC
          LIMIT 5 BY userId
        `
        
        const topProductsData = await executeClickHouseQuery<{ data: any[] }>(topProductsQuery, {
          brand: brandName,
          user_ids: userIds
        })
        
        // Agrupar produtos por usuário
        const productsByUser = new Map<string, { productTitle: string; thumb: string; qty: number }[]>()
        for (const prod of topProductsData.data) {
          const uId = prod.userId
          if (!productsByUser.has(uId)) {
            productsByUser.set(uId, [])
          }
          productsByUser.get(uId)!.push({
            productTitle: prod.productTitle,
            thumb: prod.thumb || '',
            qty: Number(prod.qty) || 0,
          })
        }
        
        // Combinar dados
        const processedData = usersData.data.map((row: any) => ({
          ...row,
          value: Number(row.value) || 0,
          products: Number(row.products) || 0,
          topProducts: productsByUser.get(row.userId) || [],
        }))
        
        return {
          data: processedData,
          title,
          columns,
          totalCount: processedData.length
        }
      } catch (error) {
        if (DEBUG) console.error('ClickHouse drilldown query failed:', error)
        return { data: [], title: 'Erro ao carregar dados', columns: [], totalCount: 0 }
      }
    } else if (drillDimension === 'state' || drillDimension === 'city') {
      columns = [
        { key: 'name', label: dimLabel, type: 'text' },
        { key: 'value', label: 'Projetos', type: 'number' },
        { key: 'users', label: 'Arquitetos', type: 'number' },
      ]
      query = `
        SELECT 
          ${drillDimension} as name, 
          count(DISTINCT sketchupId) as value,
          count(DISTINCT userId) as users
        ${buildFromClause()}
        GROUP BY ${drillDimension}
        ORDER BY value DESC
        LIMIT 100
      `
    } else if (drillDimension === 'createdAt') {
      columns = [
        { key: 'name', label: 'Período', type: 'text' },
        { key: 'value', label: 'Quantidade', type: 'number' },
      ]
      query = `
        SELECT 
          formatDateTime(createdAt, '%Y-%m') as name, 
          ${metricSql} as value
        ${buildFromClause()}
        GROUP BY name
        ORDER BY name ASC
        LIMIT 100
      `
    } else {
      columns = [
        { key: 'name', label: dimLabel, type: 'text' },
        { key: 'value', label: 'Quantidade', type: 'number' },
      ]
      query = `
        SELECT ${drillDimension} as name, ${metricSql} as value
        ${buildFromClause()}
        GROUP BY ${drillDimension}
        ORDER BY value DESC
        LIMIT 100
      `
    }
  }

  if (DEBUG) console.log('Generated Drilldown Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)

    if (DEBUG) console.log('Drilldown Result count:', data.data.length)

    const processedData = data.data.map((row: any) => ({
      ...row,
      value: row.value !== undefined ? Number(row.value) || 0 : undefined,
      qty: row.qty !== undefined ? Number(row.qty) || 0 : undefined,
      products: row.products !== undefined ? Number(row.products) || 0 : undefined,
      users: row.users !== undefined ? Number(row.users) || 0 : undefined,
    }))

    return {
      data: processedData,
      title,
      columns,
      totalCount: processedData.length
    }
  } catch (error) {
    if (DEBUG) console.error('ClickHouse drilldown query failed:', error)
    return { data: [], title: 'Erro ao carregar dados', columns: [], totalCount: 0 }
  }
}

// ============================================================================
// DRILLDOWN DETAIL QUERIES (para sheet lateral)
// ============================================================================

export interface ArchitectProject {
  sketchupId: string
  sketchupFileName: string
  city: string
  state: string
  createdAt: string
  productCount: number
  topProduct: string
  topProductThumb: string
}

export interface ArchitectProduct {
  productId: string
  productTitle: string
  categoryName: string
  thumb: string
  qty: number
}

// Cache para projetos de arquiteto (evita queries repetidas)
const architectProjectsCache = new Map<string, { data: ArchitectProject[]; timestamp: number }>()
const ARCHITECT_CACHE_TTL = 2 * 60 * 1000 // 2 minutos

/**
 * Busca projetos de um arquiteto específico
 * @param identifier - pode ser userId ou email (detectado automaticamente)
 * 
 * NOTA: Não filtra por data para mostrar todo o histórico do usuário.
 * Usa cache de 2 minutos para evitar queries repetidas.
 */
export async function fetchArchitectProjects(
  brandId: string,
  identifier: string,
  _dateRange?: string // Ignorado - busca todo histórico
): Promise<ArchitectProject[]> {
  // Verificar cache
  const cacheKey = `${brandId}:${identifier}`
  const cached = architectProjectsCache.get(cacheKey)
  if (cached && Date.now() - cached.timestamp < ARCHITECT_CACHE_TTL) {
    if (DEBUG) console.log('[Cache HIT] ArchitectProjects:', cacheKey)
    return cached.data
  }

  if (DEBUG) console.log('fetchArchitectProjects called with:', { brandId, identifier })

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'

  // Detectar se é email (contém @) ou userId
  const isEmail = identifier.includes('@')
  const filterField = isEmail ? 'email' : 'userId'

  // Query única com todas as agregações
  const query = `
    SELECT 
      sketchupId,
      any(sketchupFileName) as sketchupFileName,
      any(city) as city,
      any(state) as state,
      min(createdAt) as createdAt,
      sum(qty) as productCount,
      argMax(productTitle, qty) as topProduct,
      argMax(thumb, qty) as topProductThumb
    FROM ${baseTable}
    WHERE brand ILIKE {brand:String}
      AND ${filterField} = {identifier:String}
    GROUP BY sketchupId
    ORDER BY createdAt DESC
    LIMIT 50
  `

  const params = {
    brand: brandName,
    identifier: identifier
  }

  if (DEBUG) console.log('Generated ArchitectProjects Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)

    if (DEBUG) console.log('ArchitectProjects Result count:', data.data.length)

    const result = data.data.map((row: any) => ({
      sketchupId: row.sketchupId,
      sketchupFileName: row.sketchupFileName || 'Projeto sem nome',
      city: row.city || '',
      state: row.state || '',
      createdAt: row.createdAt,
      productCount: Number(row.productCount) || 0,
      topProduct: row.topProduct || '',
      topProductThumb: row.topProductThumb || ''
    }))

    // Salvar no cache
    architectProjectsCache.set(cacheKey, { data: result, timestamp: Date.now() })

    return result
  } catch (error) {
    if (DEBUG) console.error('ClickHouse architect projects query failed:', error)
    return []
  }
}

/**
 * Busca produtos usados por um arquiteto específico
 * @param identifier - pode ser userId ou email (detectado automaticamente)
 */
export async function fetchArchitectProducts(
  brandId: string,
  identifier: string,
  dateRange?: string
): Promise<ArchitectProduct[]> {
  if (DEBUG) console.log('fetchArchitectProducts called with:', { brandId, identifier, dateRange })

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'

  // Detectar se é email (contém @) ou userId
  const isEmail = identifier.includes('@')
  const filterField = isEmail ? 'email' : 'userId'

  const builder = createFilterBuilder(brandName, { dateRange })
  builder.addEqualityFilter(filterField, identifier)
  const { prewhereClause, whereClause, params } = builder.compile()
  const whereWithProduct = appendCondition(whereClause, `productTitle != '' AND productTitle IS NOT NULL`)

  const query = `
    SELECT 
      any(productId) as productId,
      productTitle,
      any(categoryName) as categoryName,
      any(thumb) as thumb,
      sum(qty) as qty
    FROM ${baseTable}
    ${prewhereClause}
    ${whereWithProduct}
    GROUP BY productTitle
    ORDER BY qty DESC
    LIMIT 100
  `

  if (DEBUG) console.log('Generated ArchitectProducts Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)

    if (DEBUG) console.log('ArchitectProducts Result count:', data.data.length)

    return data.data.map((row: any) => ({
      productId: row.productId || '',
      productTitle: row.productTitle || '',
      categoryName: row.categoryName || '',
      thumb: row.thumb || '',
      qty: Number(row.qty) || 0
    }))
  } catch (error) {
    if (DEBUG) console.error('ClickHouse architect products query failed:', error)
    return []
  }
}

/**
 * Busca produtos de um projeto específico
 */
export async function fetchProjectProducts(
  brandId: string,
  sketchupId: string
): Promise<ArchitectProduct[]> {
  if (DEBUG) console.log('fetchProjectProducts called with:', { brandId, sketchupId })

  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const baseTable = 'collection.sketchup_project_product'

  const builder = createFilterBuilder(brandName)
  builder.addEqualityFilter('sketchupId', sketchupId)
  const { prewhereClause, whereClause, params } = builder.compile()
  const whereWithProduct = appendCondition(whereClause, `productTitle != '' AND productTitle IS NOT NULL`)

  const query = `
    SELECT 
      any(productId) as productId,
      productTitle,
      any(categoryName) as categoryName,
      any(thumb) as thumb,
      sum(qty) as qty
    FROM ${baseTable}
    ${prewhereClause}
    ${whereWithProduct}
    GROUP BY productTitle
    ORDER BY qty DESC
    LIMIT 100
  `

  if (DEBUG) console.log('Generated ProjectProducts Query:', query)

  try {
    const data = await executeClickHouseQuery<{ data: any[] }>(query, params)

    if (DEBUG) console.log('ProjectProducts Result count:', data.data.length)

    return data.data.map((row: any) => ({
      productId: row.productId || '',
      productTitle: row.productTitle || '',
      categoryName: row.categoryName || '',
      thumb: row.thumb || '',
      qty: Number(row.qty) || 0
    }))
  } catch (error) {
    if (DEBUG) console.error('ClickHouse project products query failed:', error)
    return []
  }
}

// ============================================================================
// FREEFORM SQL EXECUTION - Executa SQL gerado pela IA
// ============================================================================

import { validateSQL, sanitizeSQL, estimateQueryComplexity, getRecommendedTimeout } from './sql-validator'
import type { SQLExecutionResult, DynamicColumnDef, SQLValidationResult } from '@/types'

export interface FreeformSQLConfig {
  sql: string
  columns: DynamicColumnDef[]
  dateRange?: string
  maxLimit?: number
}

/**
 * Executa uma query SQL livre gerada pela IA
 * Inclui validação, sanitização, limits e timeout
 */
export async function executeFreeformSQL(
  brandId: string,
  config: FreeformSQLConfig
): Promise<SQLExecutionResult> {
  const startTime = Date.now()
  
  if (DEBUG) console.log('executeFreeformSQL called with:', { brandId, sql: config.sql.substring(0, 100) + '...' })

  // 1. Resolver nome da marca
  const brandName = await resolveBrandName(brandId)
  if (!brandName) {
    throw new Error('Brand not found')
  }

  // 2. Validar o SQL
  const validation = await validateSQL(config.sql)
  if (!validation.isValid) {
    throw new Error(`SQL inválido: ${validation.errors.join(', ')}`)
  }

  if (DEBUG && validation.warnings.length > 0) {
    console.log('SQL Warnings:', validation.warnings)
  }

  // 3. Sanitizar o SQL
  const sanitizedSQL = await sanitizeSQL(config.sql, brandName, {
    maxLimit: config.maxLimit || 100,
    addDateFilter: !!config.dateRange,
    dateRange: config.dateRange
  })

  if (DEBUG) console.log('Sanitized SQL:', sanitizedSQL)

  // 4. Estimar complexidade e definir timeout
  const complexity = await estimateQueryComplexity(sanitizedSQL)
  const timeout = await getRecommendedTimeout(complexity)

  if (DEBUG) console.log('Query complexity:', complexity, 'Timeout:', timeout)

  // 5. Executar a query com timeout
  try {
    const resultSet = await Promise.race([
      clickhouse.query({
        query: sanitizedSQL,
        format: 'JSON',
      }),
      new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Query timeout')), timeout)
      )
    ])

    const data = await resultSet.json() as { data: Record<string, any>[] }
    
    const executionTime = Date.now() - startTime

    if (DEBUG) {
      console.log('Freeform SQL Result count:', data.data.length)
      console.log('Execution time:', executionTime, 'ms')
    }

    // 6. Validar e auto-corrigir colunas se necessário
    let effectiveColumns = config.columns
    
    if (data.data.length > 0) {
      const actualKeys = Object.keys(data.data[0])
      const definedKeys = config.columns.map(c => c.key)
      
      // Verificar se há colunas definidas que não existem nos dados
      const missingKeys = definedKeys.filter(k => !actualKeys.includes(k))
      
      if (missingKeys.length > 0) {
        if (DEBUG) console.log('Colunas definidas não encontradas nos dados:', missingKeys)
        
        // Tentar auto-corrigir: usar colunas reais dos dados
        effectiveColumns = actualKeys.map(key => {
          // Tentar encontrar uma coluna definida com key similar
          const existingCol = config.columns.find(c => 
            c.key.toLowerCase() === key.toLowerCase() ||
            c.label.toLowerCase().includes(key.toLowerCase()) ||
            key.toLowerCase().includes(c.key.toLowerCase())
          )
          
          if (existingCol) {
            return { ...existingCol, key }
          }
          
          // Inferir tipo baseado no primeiro valor
          const sampleValue = data.data[0][key]
          const inferredType = typeof sampleValue === 'number' ? 'number' as const : 'text' as const
          
          // Gerar label amigável do key
          const label = key
            .replace(/_/g, ' ')
            .replace(/([A-Z])/g, ' $1')
            .trim()
            .split(' ')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ')
          
          return {
            key,
            label,
            type: inferredType
          }
        })
        
        if (DEBUG) console.log('Colunas auto-corrigidas:', effectiveColumns)
      }
    }
    
    // 7. Processar dados para garantir tipos corretos
    const processedData = data.data.map((row: Record<string, any>) => {
      const processed: Record<string, any> = {}
      for (const col of effectiveColumns) {
        const value = row[col.key]
        if (col.type === 'number') {
          processed[col.key] = Number(value) || 0
        } else {
          processed[col.key] = value ?? ''
        }
      }
      // Incluir campos extras que não estão nas colunas definidas
      for (const key of Object.keys(row)) {
        if (!(key in processed)) {
          processed[key] = row[key]
        }
      }
      return processed
    })

    return {
      data: processedData,
      columns: effectiveColumns,
      rowCount: processedData.length,
      executionTime
    }
  } catch (error: any) {
    if (DEBUG) {
      console.error('Freeform SQL execution failed:', error)
      console.error('Failed SQL:', sanitizedSQL)
    }
    
    if (error.message === 'Query timeout') {
      throw new Error('A query demorou muito para executar. Tente simplificar a análise.')
    }
    
    throw new Error(`Erro ao executar análise: ${error.message}`)
  }
}

/**
 * Valida uma query SQL sem executar
 * Útil para preview/debug
 */
export async function validateFreeformSQL(
  brandId: string,
  sql: string
): Promise<SQLValidationResult & { brandName?: string }> {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) {
    return {
      isValid: false,
      errors: ['Brand not found'],
      warnings: []
    }
  }

  const validation = await validateSQL(sql)
  return {
    ...validation,
    brandName
  }
}

/**
 * Testa uma query SQL com LIMIT 1 para verificar se é válida
 */
export async function testFreeformSQL(
  brandId: string,
  sql: string
): Promise<{ success: boolean; error?: string; sampleData?: any[] }> {
  try {
    const brandName = await resolveBrandName(brandId)
    if (!brandName) {
      return { success: false, error: 'Brand not found' }
    }

    // Sanitizar com limit muito baixo para teste
    const testSQL = await sanitizeSQL(sql, brandName, { maxLimit: 1 })

    const resultSet = await clickhouse.query({
      query: testSQL,
      format: 'JSON',
    })

    const data = await resultSet.json() as { data: any[] }

    return {
      success: true,
      sampleData: data.data
    }
  } catch (error: any) {
    return {
      success: false,
      error: error.message
    }
  }
}

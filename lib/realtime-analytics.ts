'use server'

import { clickhouse } from './clickhouse'
import { supabase } from './supabase'

// ============================================================================
// TIPOS
// ============================================================================

export type TimeRange = '1h' | '3h' | '6h' | '12h' | '24h' | '72h'

export interface StateRealtimeData {
  state: string
  projects: number
  users: number
}

export interface CityRealtimeData {
  city: string
  lat: number
  lng: number
  projects: number
  users: number
}

export interface RealtimeProject {
  sketchupId: string
  sketchupFileName: string
  city: string
  state: string
  createdAt: string
  userEmail?: string
  userName?: string
  products: {
    productTitle: string
    thumb: string
    qty: number
  }[]
}

export interface RealtimePerson {
  email: string
  userName?: string
  city: string
  state: string
  projectCount: number
  lastActivity: string
}

// ============================================================================
// CONSTANTES
// ============================================================================

const BRAZILIAN_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
]

const DEBUG = process.env.NODE_ENV === 'development'

// Cache de brand name
const brandCache = new Map<string, { name: string; timestamp: number }>()
const BRAND_CACHE_TTL = 5 * 60 * 1000

// ============================================================================
// FUNÇÕES AUXILIARES
// ============================================================================

function getHoursFromTimeRange(timeRange: TimeRange): number {
  const mapping: Record<TimeRange, number> = {
    '1h': 1,
    '3h': 3,
    '6h': 6,
    '12h': 12,
    '24h': 24,
    '72h': 72,
  }
  return mapping[timeRange]
}

/**
 * Cache de cutoff timestamps por timeRange.
 * Garante que todas as queries feitas no mesmo "minuto arredondado" 
 * usem exatamente o mesmo timestamp de corte.
 * 
 * Key: timeRange (ex: '24h')
 * Value: { cutoff: string, validUntil: number }
 */
const cutoffCache = new Map<string, { cutoff: string; validUntil: number }>()

/**
 * Calcula um timestamp estável arredondado para o minuto.
 * Isso evita flutuações nos resultados quando projetos estão no limite da janela de tempo.
 * 
 * O cache garante que:
 * 1. Queries feitas no mesmo período (60 segundos) usem o mesmo cutoff
 * 2. O hover do mapa e a lista de projetos mostrem dados consistentes
 */
function getStableTimestamp(hours: number): string {
  const cacheKey = `${hours}h`
  const now = Date.now()
  
  // Verificar se temos um cutoff válido em cache
  const cached = cutoffCache.get(cacheKey)
  if (cached && now < cached.validUntil) {
    return cached.cutoff
  }
  
  // Calcular novo cutoff arredondado para o minuto
  const nowDate = new Date()
  nowDate.setSeconds(0, 0)
  
  // Subtrai as horas + 1 minuto de margem
  const cutoffDate = new Date(nowDate.getTime() - (hours * 60 + 1) * 60 * 1000)
  const cutoff = cutoffDate.toISOString().replace('T', ' ').split('.')[0]
  
  // Cache válido por 60 segundos (até o próximo minuto)
  // Isso garante que todas as queries no mesmo minuto usem o mesmo cutoff
  const secondsUntilNextMinute = 60 - new Date().getSeconds()
  const validUntil = now + (secondsUntilNextMinute * 1000)
  
  cutoffCache.set(cacheKey, { cutoff, validUntil })
  
  if (DEBUG) {
    console.log(`[Cutoff Cache] New cutoff for ${cacheKey}: ${cutoff}, valid for ${secondsUntilNextMinute}s`)
  }
  
  return cutoff
}

async function resolveBrandName(brandId: string): Promise<string | null> {
  const cached = brandCache.get(brandId)
  if (cached && Date.now() - cached.timestamp < BRAND_CACHE_TTL) {
    return cached.name
  }

  const { data: brand, error } = await supabase
    .from('brands')
    .select('name')
    .eq('id', brandId)
    .single()

  if (error || !brand) {
    if (DEBUG) console.error('Error fetching brand name:', error)
    return null
  }

  brandCache.set(brandId, { name: brand.name, timestamp: Date.now() })
  return brand.name
}

// ============================================================================
// QUERIES DE TEMPO REAL
// ============================================================================

/**
 * Busca dados de projetos e usuários agregados por estado
 */
export async function fetchRealtimeStateData(
  brandId: string,
  timeRange: TimeRange
): Promise<StateRealtimeData[]> {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Usa uniqExact ao invés de count(DISTINCT) para resultados precisos
  // count(DISTINCT) usa HyperLogLog que é impreciso para conjuntos pequenos
  // Filtra userId != '' para consistência com a lista de usuários
  const query = `
    SELECT 
      state,
      uniqExact(sketchupId) as projects,
      uniqExact(userId) as users
    FROM ${baseTable}
    WHERE brand ILIKE {brand:String}
      AND createdAt >= {cutoff:DateTime}
      AND state IN {valid_states:Array(String)}
      AND state != ''
      AND userId != ''
    GROUP BY state
    ORDER BY projects DESC
  `

  try {
    const resultSet = await clickhouse.query({
      query,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        valid_states: BRAZILIAN_STATES,
      },
    })

    const data = await resultSet.json() as { data: any[] }

    if (DEBUG) console.log('[Realtime] State data count:', data.data.length)

    return data.data.map((row) => ({
      state: row.state,
      projects: Number(row.projects) || 0,
      users: Number(row.users) || 0,
    }))
  } catch (error) {
    if (DEBUG) console.error('Error fetching realtime state data:', error)
    return []
  }
}

/**
 * Busca dados de projetos e usuários por cidade dentro de um estado
 */
export async function fetchRealtimeCityData(
  brandId: string,
  state: string,
  timeRange: TimeRange
): Promise<CityRealtimeData[]> {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Primeiro busca os dados agregados por cidade
  // Usa uniqExact para resultados precisos
  // Filtra userId != '' para consistência com a lista de usuários
  const query = `
    SELECT 
      city,
      uniqExact(sketchupId) as projects,
      uniqExact(userId) as users
    FROM ${baseTable}
    WHERE brand ILIKE {brand:String}
      AND createdAt >= {cutoff:DateTime}
      AND state = {state:String}
      AND city != ''
      AND userId != ''
    GROUP BY city
    ORDER BY projects DESC
    LIMIT 100
  `

  try {
    const resultSet = await clickhouse.query({
      query,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        state,
      },
    })

    const data = await resultSet.json() as { data: any[] }

    if (DEBUG) console.log('[Realtime] City data count:', data.data.length)

    // Para coordenadas, usaremos a tabela de referência ou retornamos sem coordenadas
    // A UI buscará as coordenadas do arquivo brazil-cities.json
    return data.data.map((row) => ({
      city: row.city,
      lat: 0, // Será preenchido pela UI
      lng: 0, // Será preenchido pela UI
      projects: Number(row.projects) || 0,
      users: Number(row.users) || 0,
    }))
  } catch (error) {
    if (DEBUG) console.error('Error fetching realtime city data:', error)
    return []
  }
}

/**
 * Busca lista de projetos de um estado específico
 */
export async function fetchStateProjects(
  brandId: string,
  state: string,
  timeRange: TimeRange
): Promise<RealtimeProject[]> {
  if (DEBUG) console.log('[fetchStateProjects] Called with:', { brandId, state, timeRange })
  
  const brandName = await resolveBrandName(brandId)
  if (!brandName) {
    if (DEBUG) console.error('[fetchStateProjects] Could not resolve brand name for:', brandId)
    return []
  }

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  if (DEBUG) console.log('[fetchStateProjects] Resolved params:', { brandName, state, cutoffTime })

  // Busca os projetos usando LIMIT 1 BY para deduplicar por sketchupId
  // Inclui email e faz LEFT JOIN para pegar userName
  const projectsQuery = `
    SELECT 
      spp.sketchupId,
      spp.sketchupFileName,
      spp.city,
      spp.state,
      spp.createdAt,
      spp.email as userEmail,
      spp.userId,
      pd.userName
    FROM ${baseTable} spp
    LEFT JOIN (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    ) pd ON spp.userId = pd.userId
    WHERE spp.brand ILIKE {brand:String}
      AND spp.createdAt >= {cutoff:DateTime}
      AND spp.state = {state:String}
    ORDER BY spp.createdAt DESC
    LIMIT 1 BY spp.sketchupId
    LIMIT 50
  `

  try {
    const projectsResult = await clickhouse.query({
      query: projectsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        state,
      },
    })

    const projectsData = await projectsResult.json() as { data: any[] }

    if (DEBUG) console.log('[fetchStateProjects] Found projects:', projectsData.data.length)

    if (projectsData.data.length === 0) return []

    // Busca produtos para cada projeto
    const sketchupIds = projectsData.data.map((p) => p.sketchupId)
    
    const productsQuery = `
      SELECT 
        sketchupId,
        productTitle,
        any(thumb) as thumb,
        sum(qty) as qty
      FROM ${baseTable}
      WHERE brand = {brand:String}
        AND sketchupId IN {sketchup_ids:Array(String)}
        AND productTitle != ''
      GROUP BY sketchupId, productTitle
      ORDER BY qty DESC
      LIMIT 5 BY sketchupId
    `

    const productsResult = await clickhouse.query({
      query: productsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        sketchup_ids: sketchupIds,
      },
    })

    const productsData = await productsResult.json() as { data: any[] }

    // Agrupa produtos por projeto
    const productsByProject = new Map<string, { productTitle: string; thumb: string; qty: number }[]>()
    for (const prod of productsData.data) {
      const projectId = prod.sketchupId
      if (!productsByProject.has(projectId)) {
        productsByProject.set(projectId, [])
      }
      productsByProject.get(projectId)!.push({
        productTitle: prod.productTitle,
        thumb: prod.thumb || '',
        qty: Number(prod.qty) || 0,
      })
    }

    return projectsData.data.map((project) => ({
      sketchupId: project.sketchupId,
      sketchupFileName: project.sketchupFileName || 'Projeto sem nome',
      city: project.city || '',
      state: project.state || '',
      createdAt: project.createdAt,
      userEmail: project.userEmail || undefined,
      userName: project.userName || undefined,
      products: productsByProject.get(project.sketchupId) || [],
    }))
  } catch (error) {
    if (DEBUG) console.error('Error fetching state projects:', error)
    return []
  }
}

/**
 * Busca lista de pessoas ativas em um estado específico
 */
export async function fetchStatePeople(
  brandId: string,
  state: string,
  timeRange: TimeRange
): Promise<RealtimePerson[]> {
  if (DEBUG) console.log('[fetchStatePeople] Called with:', { brandId, state, timeRange })
  
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Agrupa por userId (mesma métrica do hover do mapa) e faz LEFT JOIN para pegar userName
  const query = `
    SELECT 
      spp.userId,
      any(spp.email) as email,
      any(pd.userName) as userName,
      uniqExact(spp.sketchupId) as projectCount,
      max(spp.createdAt) as lastActivity
    FROM ${baseTable} spp
    LEFT JOIN (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    ) pd ON spp.userId = pd.userId
    WHERE spp.brand ILIKE {brand:String}
      AND spp.createdAt >= {cutoff:DateTime}
      AND spp.state = {state:String}
      AND spp.userId != ''
    GROUP BY spp.userId
    ORDER BY projectCount DESC
    LIMIT 100
  `

  try {
    const resultSet = await clickhouse.query({
      query,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        state,
      },
    })

    const data = await resultSet.json() as { data: any[] }

    if (DEBUG) console.log('[fetchStatePeople] Found people:', data.data.length)

    return data.data.map((row) => ({
      email: row.email || row.userId,
      userName: row.userName || undefined,
      city: '',
      state: state,
      projectCount: Number(row.projectCount) || 0,
      lastActivity: row.lastActivity,
    }))
  } catch (error) {
    if (DEBUG) console.error('[fetchStatePeople] Error:', error)
    return []
  }
}

/**
 * Busca lista de projetos de uma cidade específica
 */
export async function fetchCityProjects(
  brandId: string,
  state: string,
  city: string,
  timeRange: TimeRange
): Promise<RealtimeProject[]> {
  if (DEBUG) console.log('[fetchCityProjects] Called with:', { brandId, state, city, timeRange })
  
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Busca projetos usando LIMIT 1 BY para deduplicar e JOIN para userName
  const projectsQuery = `
    SELECT 
      spp.sketchupId,
      spp.sketchupFileName,
      spp.city,
      spp.state,
      spp.createdAt,
      spp.email as userEmail,
      spp.userId,
      pd.userName
    FROM ${baseTable} spp
    LEFT JOIN (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    ) pd ON spp.userId = pd.userId
    WHERE spp.brand ILIKE {brand:String}
      AND spp.createdAt >= {cutoff:DateTime}
      AND spp.state = {state:String}
      AND spp.city = {city:String}
    ORDER BY spp.createdAt DESC
    LIMIT 1 BY spp.sketchupId
    LIMIT 50
  `

  try {
    const projectsResult = await clickhouse.query({
      query: projectsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        state,
        city,
      },
    })

    const projectsData = await projectsResult.json() as { data: any[] }

    if (projectsData.data.length === 0) return []

    const sketchupIds = projectsData.data.map((p) => p.sketchupId)
    
    const productsQuery = `
      SELECT 
        sketchupId,
        productTitle,
        any(thumb) as thumb,
        sum(qty) as qty
      FROM ${baseTable}
      WHERE brand = {brand:String}
        AND sketchupId IN {sketchup_ids:Array(String)}
        AND productTitle != ''
      GROUP BY sketchupId, productTitle
      ORDER BY qty DESC
      LIMIT 5 BY sketchupId
    `

    const productsResult = await clickhouse.query({
      query: productsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        sketchup_ids: sketchupIds,
      },
    })

    const productsData = await productsResult.json() as { data: any[] }

    const productsByProject = new Map<string, { productTitle: string; thumb: string; qty: number }[]>()
    for (const prod of productsData.data) {
      const projectId = prod.sketchupId
      if (!productsByProject.has(projectId)) {
        productsByProject.set(projectId, [])
      }
      productsByProject.get(projectId)!.push({
        productTitle: prod.productTitle,
        thumb: prod.thumb || '',
        qty: Number(prod.qty) || 0,
      })
    }

    if (DEBUG) console.log('[fetchCityProjects] Found projects:', projectsData.data.length)
    
    return projectsData.data.map((project) => ({
      sketchupId: project.sketchupId,
      sketchupFileName: project.sketchupFileName || 'Projeto sem nome',
      city: project.city || '',
      state: project.state || '',
      createdAt: project.createdAt,
      userEmail: project.userEmail || undefined,
      userName: project.userName || undefined,
      products: productsByProject.get(project.sketchupId) || [],
    }))
  } catch (error) {
    if (DEBUG) console.error('[fetchCityProjects] Error:', error)
    return []
  }
}

/**
 * Busca lista de pessoas ativas em uma cidade específica
 */
export async function fetchCityPeople(
  brandId: string,
  state: string,
  city: string,
  timeRange: TimeRange
): Promise<RealtimePerson[]> {
  if (DEBUG) console.log('[fetchCityPeople] Called with:', { brandId, state, city, timeRange })
  
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return []

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Agrupa por userId (mesma métrica do hover do mapa) e faz LEFT JOIN para pegar userName
  const query = `
    SELECT 
      spp.userId,
      any(spp.email) as email,
      any(pd.userName) as userName,
      uniqExact(spp.sketchupId) as projectCount,
      max(spp.createdAt) as lastActivity
    FROM ${baseTable} spp
    LEFT JOIN (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    ) pd ON spp.userId = pd.userId
    WHERE spp.brand ILIKE {brand:String}
      AND spp.createdAt >= {cutoff:DateTime}
      AND spp.state = {state:String}
      AND spp.city = {city:String}
      AND spp.userId != ''
    GROUP BY spp.userId
    ORDER BY projectCount DESC
    LIMIT 100
  `

  try {
    const resultSet = await clickhouse.query({
      query,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        state,
        city,
      },
    })

    const data = await resultSet.json() as { data: any[] }

    if (DEBUG) console.log('[fetchCityPeople] Found people:', data.data.length)
    
    return data.data.map((row) => ({
      email: row.email || row.userId,
      userName: row.userName || undefined,
      city: city,
      state: state,
      projectCount: Number(row.projectCount) || 0,
      lastActivity: row.lastActivity,
    }))
  } catch (error) {
    if (DEBUG) console.error('[fetchCityPeople] Error:', error)
    return []
  }
}

/**
 * Busca todos os projetos de uma marca (nível Brasil)
 */
export async function fetchAllProjects(
  brandId: string,
  timeRange: TimeRange,
  limit: number = 50
): Promise<RealtimeProject[]> {
  if (DEBUG) console.log('[fetchAllProjects] Called with:', { brandId, timeRange, limit })
  
  const brandName = await resolveBrandName(brandId)
  if (!brandName) {
    if (DEBUG) console.error('[fetchAllProjects] Could not resolve brand name for:', brandId)
    return []
  }

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Busca os projetos usando LIMIT 1 BY para deduplicar por sketchupId e JOIN para userName
  const projectsQuery = `
    SELECT 
      spp.sketchupId,
      spp.sketchupFileName,
      spp.city,
      spp.state,
      spp.createdAt,
      spp.email as userEmail,
      spp.userId,
      pd.userName
    FROM ${baseTable} spp
    LEFT JOIN (
      SELECT DISTINCT userId, userName 
      FROM collection.product_download 
      WHERE userName != ''
    ) pd ON spp.userId = pd.userId
    WHERE spp.brand ILIKE {brand:String}
      AND spp.createdAt >= {cutoff:DateTime}
      AND spp.state IN {valid_states:Array(String)}
    ORDER BY spp.createdAt DESC
    LIMIT 1 BY spp.sketchupId
    LIMIT {limit:UInt32}
  `

  try {
    const projectsResult = await clickhouse.query({
      query: projectsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        valid_states: BRAZILIAN_STATES,
        limit,
      },
    })

    const projectsData = await projectsResult.json() as { data: any[] }

    if (DEBUG) console.log('[fetchAllProjects] Found projects:', projectsData.data.length)

    if (projectsData.data.length === 0) return []

    // Busca produtos para cada projeto
    const sketchupIds = projectsData.data.map((p) => p.sketchupId)
    
    const productsQuery = `
      SELECT 
        sketchupId,
        productTitle,
        any(thumb) as thumb,
        sum(qty) as qty
      FROM ${baseTable}
      WHERE brand = {brand:String}
        AND sketchupId IN {sketchup_ids:Array(String)}
        AND productTitle != ''
      GROUP BY sketchupId, productTitle
      ORDER BY qty DESC
      LIMIT 5 BY sketchupId
    `

    const productsResult = await clickhouse.query({
      query: productsQuery,
      format: 'JSON',
      query_params: {
        brand: brandName,
        sketchup_ids: sketchupIds,
      },
    })

    const productsData = await productsResult.json() as { data: any[] }

    // Agrupa produtos por projeto
    const productsByProject = new Map<string, { productTitle: string; thumb: string; qty: number }[]>()
    for (const prod of productsData.data) {
      const projectId = prod.sketchupId
      if (!productsByProject.has(projectId)) {
        productsByProject.set(projectId, [])
      }
      productsByProject.get(projectId)!.push({
        productTitle: prod.productTitle,
        thumb: prod.thumb || '',
        qty: Number(prod.qty) || 0,
      })
    }

    return projectsData.data.map((project) => ({
      sketchupId: project.sketchupId,
      sketchupFileName: project.sketchupFileName || 'Projeto sem nome',
      city: project.city || '',
      state: project.state || '',
      createdAt: project.createdAt,
      userEmail: project.userEmail || undefined,
      userName: project.userName || undefined,
      products: productsByProject.get(project.sketchupId) || [],
    }))
  } catch (error) {
    if (DEBUG) console.error('Error fetching all projects:', error)
    return []
  }
}

/**
 * Busca resumo geral para o header
 */
export async function fetchRealtimeSummary(
  brandId: string,
  timeRange: TimeRange
): Promise<{ totalProjects: number; totalUsers: number; activeStates: number }> {
  const brandName = await resolveBrandName(brandId)
  if (!brandName) return { totalProjects: 0, totalUsers: 0, activeStates: 0 }

  const hours = getHoursFromTimeRange(timeRange)
  const cutoffTime = getStableTimestamp(hours)
  const baseTable = 'collection.sketchup_project_product'

  // Usa uniqExact para resultados precisos
  const query = `
    SELECT 
      uniqExact(sketchupId) as totalProjects,
      uniqExact(userId) as totalUsers,
      uniqExact(state) as activeStates
    FROM ${baseTable}
    WHERE brand ILIKE {brand:String}
      AND createdAt >= {cutoff:DateTime}
      AND state IN {valid_states:Array(String)}
  `

  try {
    const resultSet = await clickhouse.query({
      query,
      format: 'JSON',
      query_params: {
        brand: brandName,
        cutoff: cutoffTime,
        valid_states: BRAZILIAN_STATES,
      },
    })

    const data = await resultSet.json() as { data: any[] }
    const row = data.data[0] || {}

    return {
      totalProjects: Number(row.totalProjects) || 0,
      totalUsers: Number(row.totalUsers) || 0,
      activeStates: Number(row.activeStates) || 0,
    }
  } catch (error) {
    if (DEBUG) console.error('Error fetching realtime summary:', error)
    return { totalProjects: 0, totalUsers: 0, activeStates: 0 }
  }
}


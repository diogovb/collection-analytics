'use server'

import type { SQLValidationResult } from '@/types'

// ============================================================================
// SQL VALIDATOR - Validação e sanitização de SQL gerado pela IA
// ============================================================================

// Palavras-chave SQL perigosas que não devem ser permitidas
const DANGEROUS_KEYWORDS = [
  'DROP',
  'DELETE',
  'TRUNCATE',
  'ALTER',
  'CREATE',
  'INSERT',
  'UPDATE',
  'GRANT',
  'REVOKE',
  'EXEC',
  'EXECUTE',
  'SYSTEM',
  'INTO OUTFILE',
  'LOAD_FILE',
  'DUMPFILE',
]

// Funções ClickHouse permitidas (whitelist)
const ALLOWED_FUNCTIONS = [
  // Agregação
  'count', 'sum', 'avg', 'min', 'max', 'any', 'argMax', 'argMin',
  'uniq', 'uniqExact', 'uniqCombined', 'uniqHLL12',
  'groupArray', 'groupUniqArray', 'groupArrayInsertAt',
  // String
  'lower', 'upper', 'trim', 'trimLeft', 'trimRight',
  'substring', 'concat', 'length', 'like', 'notLike',
  'match', 'extract', 'replaceAll', 'replaceOne',
  'splitByChar', 'splitByString', 'arrayJoin',
  // Data/Tempo
  'now', 'today', 'yesterday', 'toDate', 'toDateTime',
  'toYear', 'toMonth', 'toQuarter', 'toStartOfMonth', 'toStartOfQuarter',
  'formatDateTime', 'dateDiff', 'dateAdd', 'dateSub',
  'toStartOfDay', 'toStartOfWeek', 'toStartOfYear',
  // Matemática
  'abs', 'round', 'floor', 'ceil', 'sqrt', 'pow', 'log', 'exp',
  // Condicionais
  'if', 'multiIf', 'case', 'coalesce', 'nullIf', 'ifNull',
  // Window Functions
  'row_number', 'rank', 'dense_rank', 'ntile',
  'lag', 'lead', 'first_value', 'last_value',
  // Array
  'array', 'arrayElement', 'arrayMap', 'arrayFilter',
  'arrayExists', 'arrayAll', 'arrayConcat',
  // Tipo
  'toString', 'toInt32', 'toFloat64', 'cast',
  // Outros
  'distinct', 'over', 'partition', 'interval',
]

// Tabela permitida
const ALLOWED_TABLES = [
  'collection.sketchup_project_product',
]

/**
 * Valida se o SQL gerado é seguro para execução
 */
export async function validateSQL(sql: string): Promise<SQLValidationResult> {
  const errors: string[] = []
  const warnings: string[] = []
  
  // Normalizar SQL para análise
  const normalizedSQL = sql.toUpperCase().replace(/\s+/g, ' ')
  
  // 1. Verificar palavras-chave perigosas
  for (const keyword of DANGEROUS_KEYWORDS) {
    const pattern = new RegExp(`\\b${keyword}\\b`, 'i')
    if (pattern.test(normalizedSQL)) {
      errors.push(`Operação não permitida: ${keyword}`)
    }
  }
  
  // 2. Verificar se é um SELECT
  if (!normalizedSQL.trim().startsWith('SELECT') && !normalizedSQL.trim().startsWith('WITH')) {
    errors.push('Apenas queries SELECT são permitidas')
  }
  
  // 3. Verificar se usa tabela permitida
  let hasAllowedTable = false
  for (const table of ALLOWED_TABLES) {
    if (normalizedSQL.includes(table.toUpperCase())) {
      hasAllowedTable = true
      break
    }
  }
  if (!hasAllowedTable) {
    errors.push('Query deve usar tabela collection.sketchup_project_product')
  }
  
  // 4. Verificar se tem filtro de brand
  if (!normalizedSQL.includes('BRAND')) {
    warnings.push('Query não parece filtrar por brand - será adicionado automaticamente')
  }
  
  // 5. Verificar se tem LIMIT
  if (!normalizedSQL.includes('LIMIT')) {
    warnings.push('Query sem LIMIT - será adicionado LIMIT 100 automaticamente')
  }
  
  // 6. Verificar funções usadas (básico)
  const functionPattern = /(\w+)\s*\(/g
  let match
  while ((match = functionPattern.exec(sql)) !== null) {
    const funcName = match[1].toLowerCase()
    // Ignorar palavras-chave SQL que parecem funções
    const sqlKeywords = ['select', 'from', 'where', 'and', 'or', 'in', 'not', 'values', 'as']
    if (!sqlKeywords.includes(funcName) && !ALLOWED_FUNCTIONS.includes(funcName)) {
      // Não bloquear, apenas avisar - pode ser uma função válida não listada
      warnings.push(`Função "${funcName}" não está na lista de funções conhecidas`)
    }
  }
  
  // 7. Verificar subqueries potencialmente perigosas
  const subqueryCount = (normalizedSQL.match(/SELECT/g) || []).length
  if (subqueryCount > 5) {
    warnings.push('Query com muitas subqueries pode ser lenta')
  }
  
  // 8. Verificar JOINs
  const joinCount = (normalizedSQL.match(/JOIN/g) || []).length
  if (joinCount > 3) {
    warnings.push('Query com muitos JOINs pode ser lenta')
  }
  
  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedSQL: errors.length === 0 ? sql : undefined
  }
}

/**
 * Encontra o índice do WHERE da query principal (não de CTEs)
 * Retorna -1 se não encontrar
 */
function findMainQueryWhereIndex(sql: string): number {
  const lowerSQL = sql.toLowerCase()
  
  // Se começa com WITH, precisamos pular todas as CTEs
  if (lowerSQL.trim().startsWith('with')) {
    // Encontrar onde as CTEs terminam (último parêntese antes do SELECT principal)
    let depth = 0
    let inCTE = false
    let lastSelectIndex = -1
    
    for (let i = 0; i < sql.length; i++) {
      const char = sql[i]
      
      if (char === '(') {
        depth++
        inCTE = true
      } else if (char === ')') {
        depth--
        if (depth === 0) inCTE = false
      }
      
      // Procurar SELECT fora de CTEs (query principal)
      if (!inCTE && depth === 0) {
        const remaining = lowerSQL.substring(i)
        if (remaining.match(/^\s*select\b/)) {
          lastSelectIndex = i
          break
        }
      }
    }
    
    // Agora procurar WHERE após o SELECT principal
    if (lastSelectIndex >= 0) {
      const mainQueryPart = lowerSQL.substring(lastSelectIndex)
      const whereMatch = mainQueryPart.match(/\bwhere\b/)
      if (whereMatch && whereMatch.index !== undefined) {
        return lastSelectIndex + whereMatch.index
      }
    }
    
    return -1
  }
  
  // Sem CTEs, procurar o primeiro WHERE
  const whereMatch = lowerSQL.match(/\bwhere\b/)
  return whereMatch?.index ?? -1
}

/**
 * Sanitiza e prepara o SQL para execução
 */
export async function sanitizeSQL(
  sql: string, 
  brandName: string,
  options?: {
    maxLimit?: number
    addDateFilter?: boolean
    dateRange?: string
  }
): Promise<string> {
  let sanitized = sql.trim()
  const escapedBrandName = brandName.replace(/'/g, "''")
  
  // 1. Remover comentários
  sanitized = sanitized.replace(/--.*$/gm, '')
  sanitized = sanitized.replace(/\/\*[\s\S]*?\*\//g, '')
  
  // 2. Substituir placeholder de brand se ainda existir
  sanitized = sanitized.replace(/\{BRAND_NAME\}/g, escapedBrandName)
  
  // 3. Garantir que tem filtro de brand na query principal
  if (!sanitized.toLowerCase().includes("brand = ") && !sanitized.toLowerCase().includes("brand=")) {
    const whereIndex = findMainQueryWhereIndex(sanitized)
    
    if (whereIndex >= 0) {
      // Adicionar após WHERE existente
      sanitized = sanitized.slice(0, whereIndex + 5) + 
                  ` brand = '${escapedBrandName}' AND ` + 
                  sanitized.slice(whereIndex + 5)
    } else {
      // Não tem WHERE na query principal - precisamos adicionar
      // Isso é mais complexo, vamos tentar encontrar onde inserir
      const lowerSQL = sanitized.toLowerCase()
      
      // Procurar por GROUP BY, ORDER BY, LIMIT, ou fim da query
      const insertPoints = [
        { pattern: /\bgroup\s+by\b/i, offset: 0 },
        { pattern: /\border\s+by\b/i, offset: 0 },
        { pattern: /\blimit\b/i, offset: 0 },
        { pattern: /\bhaving\b/i, offset: 0 },
      ]
      
      let insertIndex = sanitized.length
      for (const point of insertPoints) {
        const match = sanitized.match(point.pattern)
        if (match && match.index !== undefined && match.index < insertIndex) {
          insertIndex = match.index
        }
      }
      
      // Inserir WHERE antes do ponto encontrado
      sanitized = sanitized.slice(0, insertIndex) + 
                  ` WHERE brand = '${escapedBrandName}' ` + 
                  sanitized.slice(insertIndex)
    }
  }
  
  // 4. Garantir LIMIT
  const maxLimit = options?.maxLimit || 100
  if (!sanitized.toLowerCase().includes('limit')) {
    sanitized = sanitized.replace(/;?\s*$/, ` LIMIT ${maxLimit}`)
  } else {
    // Verificar se o LIMIT existente não é muito alto
    const limitMatch = sanitized.match(/LIMIT\s+(\d+)/i)
    if (limitMatch) {
      const currentLimit = parseInt(limitMatch[1], 10)
      if (currentLimit > maxLimit) {
        sanitized = sanitized.replace(/LIMIT\s+\d+/i, `LIMIT ${maxLimit}`)
      }
    }
  }
  
  // 5. Adicionar filtro de data se solicitado
  // NOTA: Não adicionar filtro de data em queries com CTEs pois o campo pode não estar disponível
  // na query principal (ex: seleciona de uma CTE que não tem createdAt)
  if (options?.addDateFilter && options.dateRange && options.dateRange !== 'all_time') {
    const hasCTE = sanitized.toLowerCase().trim().startsWith('with')
    const dateFilterSQL = getDateFilterSQL(options.dateRange)
    
    // Só adicionar filtro de data se:
    // 1. Não é uma CTE (que pode não ter acesso ao campo original)
    // 2. A query não tem filtro de data ainda
    if (dateFilterSQL && !hasCTE && !sanitized.toLowerCase().includes('createdat')) {
      const whereIndex = findMainQueryWhereIndex(sanitized)
      if (whereIndex >= 0) {
        sanitized = sanitized.slice(0, whereIndex + 5) + 
                    ` ${dateFilterSQL} AND ` + 
                    sanitized.slice(whereIndex + 5)
      }
    }
  }
  
  return sanitized
}

/**
 * Gera SQL de filtro de data baseado no dateRange
 */
function getDateFilterSQL(dateRange: string): string | null {
  switch (dateRange) {
    case 'today':
      return "createdAt >= today()"
    case 'yesterday':
      return "createdAt >= yesterday() AND createdAt < today()"
    case 'last_7_days':
      return "createdAt >= now() - INTERVAL 7 DAY"
    case 'last_30_days':
      return "createdAt >= now() - INTERVAL 30 DAY"
    case 'last_90_days':
      return "createdAt >= now() - INTERVAL 90 DAY"
    case 'this_month':
      return "createdAt >= toStartOfMonth(now())"
    case 'last_6_months':
      return "createdAt >= now() - INTERVAL 6 MONTH"
    case 'all_time':
    default:
      return null
  }
}

/**
 * Estima a complexidade da query para timeout
 */
export async function estimateQueryComplexity(sql: string): Promise<'low' | 'medium' | 'high'> {
  const normalizedSQL = sql.toUpperCase()
  
  let score = 0
  
  // Subqueries aumentam complexidade
  const selectCount = (normalizedSQL.match(/SELECT/g) || []).length
  score += (selectCount - 1) * 2
  
  // JOINs aumentam complexidade
  const joinCount = (normalizedSQL.match(/JOIN/g) || []).length
  score += joinCount * 2
  
  // Window functions são mais pesadas
  if (normalizedSQL.includes('OVER')) {
    score += 3
  }
  
  // GROUP BY aumenta complexidade
  if (normalizedSQL.includes('GROUP BY')) {
    score += 1
  }
  
  // ORDER BY com muitas colunas
  const orderByMatch = normalizedSQL.match(/ORDER BY[^)]+/g)
  if (orderByMatch) {
    const commaCount = (orderByMatch[0].match(/,/g) || []).length
    score += commaCount
  }
  
  // DISTINCT é pesado
  const distinctCount = (normalizedSQL.match(/DISTINCT/g) || []).length
  score += distinctCount
  
  if (score <= 2) return 'low'
  if (score <= 6) return 'medium'
  return 'high'
}

/**
 * Retorna timeout recomendado baseado na complexidade
 */
export async function getRecommendedTimeout(complexity: 'low' | 'medium' | 'high'): Promise<number> {
  switch (complexity) {
    case 'low':
      return 10000    // 10 segundos
    case 'medium':
      return 30000    // 30 segundos
    case 'high':
      return 60000    // 60 segundos
    default:
      return 30000
  }
}


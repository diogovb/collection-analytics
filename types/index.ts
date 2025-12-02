export type Brand = {
    id: string
    name: string
    slug: string
}

export type Report = {
    id: string
    brandId: string
    name: string
    description?: string
    layout: any // To be defined
    createdAt: string
    updatedAt: string
}

export type Widget = {
    id: string
    reportId: string
    title: string
    type: 'kpi' | 'bar' | 'line' | 'table' | 'pie' | 'custom_table' | 'relational_table' | 'dynamic_table'
    config: any // To be defined
}

// Tipos para filtros
export interface AnalyticsFilter {
    field: string
    value: string[]
    mode: 'include' | 'exclude'
}

// Tipos para análise relacional (multi-dimensão)
export interface RelationalAnalysisConfig {
    primaryDimension: string      // ex: 'email' (arquiteto)
    secondaryDimension: string    // ex: 'productTitle' (produto)
    metric: string                // ex: 'product_count' (SUM qty)
    primaryLimit: number          // ex: 3 (top 3 arquitetos)
    secondaryLimit?: number       // ex: 1 (top 1 produto por arquiteto)
    filters?: AnalyticsFilter[]   // ex: city = 'São Paulo'
    dateRange?: string
}

// Resultado de análise relacional
export interface RelationalAnalysisResult {
    primaryValue: string          // ex: email do arquiteto
    userName?: string             // nome do usuário (quando primaryDimension é email)
    primaryMetricValue: number    // ex: total de produtos do arquiteto
    secondaryValue: string        // ex: nome do produto mais usado
    secondaryMetricValue: number  // ex: quantidade do produto
    thumb?: string                // thumbnail do produto
}

// ============================================================================
// SQL LIVRE - Tipos para análise com SQL gerado pela IA
// ============================================================================

// Definição de coluna para tabela dinâmica
export interface DynamicColumnDef {
    key: string
    label: string
    type: 'text' | 'number' | 'date' | 'image' | 'product_thumbs'
}

// Resultado de análise SQL livre
export interface SQLAnalysisResult {
    reasoning: string             // Raciocínio da IA para construir a query
    sql: string                   // Query SQL gerada
    columns: DynamicColumnDef[]   // Definição das colunas de saída
    visualization: 'dynamic_table' | 'bar' | 'line' | 'pie' | 'kpi'
    title: string
    dateRange: string
}

// Configuração de widget com suporte a SQL livre
export interface AdvancedWidgetConfig {
    title: string
    visualization: string
    dateRange: string
    filters: AnalyticsFilter[]
    analysisType: 'simple' | 'relational' | 'sql_free'
    // Campos para análise simples
    metric?: string
    dimension?: string
    columns?: string[]
    // Campos para análise relacional
    primaryDimension?: string
    secondaryDimension?: string
    primaryLimit?: number
    // Campos para SQL livre
    sqlAnalysis?: SQLAnalysisResult
    explanation?: string
}

// Resultado de execução de SQL com dados
export interface SQLExecutionResult {
    data: Record<string, any>[]
    columns: DynamicColumnDef[]
    rowCount: number
    executionTime: number
}

// Resultado de validação SQL
export interface SQLValidationResult {
    isValid: boolean
    errors: string[]
    warnings: string[]
    sanitizedSQL?: string
}

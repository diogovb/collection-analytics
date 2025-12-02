import { createClient, ClickHouseClient } from '@clickhouse/client'

// Configurações de timeout e retry
const DEFAULT_REQUEST_TIMEOUT = 30_000
const MAX_RETRIES = 3
const INITIAL_RETRY_DELAY_MS = 100

// Database fixo - SEMPRE usar 'collection' onde as tabelas de pré-agregação existem
const CLICKHOUSE_DATABASE = 'collection'

// Settings customizados para otimização de queries
const CLICKHOUSE_SETTINGS = {
    max_threads: Number(process.env.CLICKHOUSE_MAX_THREADS || 8),
    max_block_size: Number(process.env.CLICKHOUSE_MAX_BLOCK_SIZE || 65536),
    max_execution_time: Number(process.env.CLICKHOUSE_MAX_EXECUTION_TIME || 60),
    max_memory_usage: Number(process.env.CLICKHOUSE_MAX_MEMORY_USAGE || 8000000000),
    max_bytes_before_external_group_by: process.env.CLICKHOUSE_MAX_BYTES_BEFORE_EXTERNAL_GROUP_BY || '6Gi',
    max_bytes_before_external_sort: process.env.CLICKHOUSE_MAX_BYTES_BEFORE_EXTERNAL_SORT || '6Gi',
    max_result_rows: Number(process.env.CLICKHOUSE_MAX_RESULT_ROWS || 1000000),
    format_csv_delimiter: ',',
    allow_experimental_analyzer: 1,
    join_algorithm: process.env.CLICKHOUSE_JOIN_ALGORITHM || 'auto',
} as Record<string, string | number | boolean | undefined>

// Criar cliente ClickHouse singleton
function createClickHouseClient(): ClickHouseClient {
    return createClient({
        url: process.env.CLICKHOUSE_URL,
        username: process.env.CLICKHOUSE_USER,
        password: process.env.CLICKHOUSE_PASSWORD,
        database: CLICKHOUSE_DATABASE,
        request_timeout: DEFAULT_REQUEST_TIMEOUT,
        clickhouse_settings: CLICKHOUSE_SETTINGS,
    })
}

export const clickhouse = createClickHouseClient()

// Tipos de erro que justificam retry
const RETRYABLE_ERROR_CODES = ['UNKNOWN_TABLE', 'NETWORK_ERROR', 'TIMEOUT_EXCEEDED', 'TOO_MANY_SIMULTANEOUS_QUERIES']

/**
 * Verifica se um erro é retryable
 */
function isRetryableError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false
    const errorObj = error as { code?: string; message?: string }
    if (errorObj.code && RETRYABLE_ERROR_CODES.includes(errorObj.code)) return true
    if (errorObj.message && (
        errorObj.message.includes('UNKNOWN_TABLE') ||
        errorObj.message.includes('network') ||
        errorObj.message.includes('timeout') ||
        errorObj.message.includes('ECONNRESET')
    )) return true
    return false
}

/**
 * Delay assíncrono
 */
function delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Executa uma query com retry automático usando backoff exponencial
 */
export async function executeWithRetry<T>(
    queryFn: () => Promise<T>,
    options: { maxRetries?: number; context?: string } = {}
): Promise<T> {
    const { maxRetries = MAX_RETRIES, context = 'query' } = options
    let lastError: unknown
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            return await queryFn()
        } catch (error) {
            lastError = error
            
            if (!isRetryableError(error) || attempt === maxRetries) {
                throw error
            }
            
            const delayMs = INITIAL_RETRY_DELAY_MS * Math.pow(2, attempt - 1)
            console.warn(`[ClickHouse:retry] ${context} attempt ${attempt}/${maxRetries} failed, retrying in ${delayMs}ms...`, {
                error: error instanceof Error ? error.message : String(error)
            })
            await delay(delayMs)
        }
    }
    
    throw lastError
}

// Exportar configurações para uso em outros módulos
export { CLICKHOUSE_DATABASE, MAX_RETRIES }

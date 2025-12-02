import * as dotenv from 'dotenv'
import { clickhouse } from '../lib/clickhouse'

dotenv.config({ path: '.env.local' })

type DescribeRow = {
    name: string
    type: string
    default_kind?: string
    default_expression?: string
}

async function fetchColumns(table: string) {
    const resultSet = await clickhouse.query({
        query: `DESCRIBE TABLE ${table}`,
        format: 'JSON',
    })

    const data = await resultSet.json() as { data: DescribeRow[] }
    return data.data
}

async function fetchTableMetadata(table: string) {
    const resultSet = await clickhouse.query({
        query: `
            SELECT 
                engine,
                primary_key,
                sorting_key,
                partition_key,
                data_paths
            FROM system.tables
            WHERE database = currentDatabase() AND name = {table:String}
            LIMIT 1
        `,
        format: 'JSON',
        query_params: { table },
    })

    const data = await resultSet.json() as { data: Array<Record<string, string>> }
    return data.data[0]
}

async function fetchSizeStats(table: string) {
    const resultSet = await clickhouse.query({
        query: `
            SELECT 
                sum(rows)                AS total_rows,
                formatReadableQuantity(sum(rows)) AS total_rows_human,
                formatReadableSize(sum(data_uncompressed_bytes)) AS uncompressed_size,
                formatReadableSize(sum(data_compressed_bytes))   AS compressed_size,
                min(min_date) AS oldest_partition,
                max(max_date) AS newest_partition
            FROM system.parts
            WHERE database = currentDatabase() AND table = {table:String}
        `,
        format: 'JSON',
        query_params: { table },
    })

    const data = await resultSet.json() as { data: Array<Record<string, string>> }
    return data.data[0]
}

async function main() {
    const table = process.argv[2] || 'collection.sketchup_project_product'

    try {
        const [columns, metadata, sizeStats] = await Promise.all([
            fetchColumns(table),
            fetchTableMetadata(table),
            fetchSizeStats(table),
        ])

        console.log('\n=== ClickHouse Table Overview ===')
        console.log('Table:', table)
        console.log('Engine:', metadata?.engine || 'unknown')
        console.log('Partition By:', metadata?.partition_key || 'n/a')
        console.log('Primary Key:', metadata?.primary_key || 'n/a')
        console.log('Order By:', metadata?.sorting_key || 'n/a')
        console.log('Paths:', metadata?.data_paths || 'n/a')

        console.log('\n=== Storage Stats ===')
        console.log(JSON.stringify(sizeStats, null, 2))

        console.log('\n=== Columns ===')
        console.log(
            columns
                .map(
                    (column) =>
                        `${column.name.padEnd(32)} ${column.type}${
                            column.default_kind ? ` DEFAULT (${column.default_kind})` : ''
                        }`,
                )
                .join('\n'),
        )

        const columnNames = new Set(columns.map((column) => column.name))

        if (!columnNames.has('brand_id') && !columnNames.has('brandId')) {
            console.warn(
                '\n⚠️  Nenhuma coluna de brand normalizada encontrada. Considere adicionar brand_id (UUID) e dicionários para joins rápidos.',
            )
        }

        if (!columnNames.has('state_code') && !columnNames.has('stateCode')) {
            console.warn(
                '⚠️  Nenhuma coluna state_code detectada. Estados dependem de texto livre; avalie normalização para evitar uso pesado de ILIKE/lower().',
            )
        }
    } catch (error) {
        console.error('Error querying ClickHouse:', error)
        process.exitCode = 1
    }
}

main()

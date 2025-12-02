import * as dotenv from 'dotenv'
import { clickhouse } from '../lib/clickhouse'

dotenv.config({ path: '.env.local' })

const METRIC_SQL: Record<string, string> = {
    count_projects: 'count(DISTINCT sketchupId)',
    product_count: 'sum(qty)',
    sum_total: 'sumIf(qty * salePrice, salePrice > 0)',
}

const PREAGG_EXPR: Record<string, string> = {
    count_projects: 'uniqExactMerge(projects_state)',
    product_count: 'sum(product_qty)',
    sum_total: 'sum(revenue)',
}

const DATE_RANGE_MAP: Record<string, number> = {
    last_7_days: 7,
    last_30_days: 30,
    last_90_days: 90,
}

function calculateStartDate(range: string) {
    const days = DATE_RANGE_MAP[range] ?? 30
    const now = new Date()
    now.setDate(now.getDate() - days)
    return now.toISOString().split('T')[0]
}

async function queryPreaggregated(metric: string, brand: string, dateFrom: string) {
    const query = `
        SELECT ${PREAGG_EXPR[metric]} AS value
        FROM collection.brand_metrics_daily
        WHERE brand = {brand:String} AND metric_date >= toDate({date_from:Date})
    `

    const result = await clickhouse.query({
        query,
        format: 'JSON',
        query_params: { brand, date_from: dateFrom },
    })

    const data = await result.json() as { data: Array<{ value: number | string }> }
    return Number(data.data[0]?.value ?? 0)
}

async function queryRaw(metric: string, brand: string, dateFrom: string) {
    const query = `
        SELECT ${METRIC_SQL[metric]} AS value
        FROM collection.sketchup_project_product
        PREWHERE brand ILIKE {brand:String} AND createdAt >= toDateTime({date_from:String})
    `

    const result = await clickhouse.query({
        query,
        format: 'JSON',
        query_params: { brand, date_from: `${dateFrom} 00:00:00` },
    })

    const data = await result.json() as { data: Array<{ value: number | string }> }
    return Number(data.data[0]?.value ?? 0)
}

async function main() {
    const brand = process.argv[2] || 'Portobello'
    const dateRange = process.argv[3] || 'last_30_days'
    const dateFrom = calculateStartDate(dateRange)

    for (const metric of Object.keys(METRIC_SQL)) {
        try {
            const [preagg, raw] = await Promise.all([
                queryPreaggregated(metric, brand, dateFrom),
                queryRaw(metric, brand, dateFrom),
            ])

            const delta = raw === 0 ? 0 : ((preagg - raw) / raw) * 100
            console.log(`${metric.padEnd(16)} → preagg=${preagg} raw=${raw} delta=${delta.toFixed(2)}%`)
        } catch (error) {
            console.error(`Erro validando ${metric}:`, error)
        }
    }
}

main()







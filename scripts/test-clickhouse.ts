import * as dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

async function main() {
    try {
        console.log('Testing ClickHouse connection...')
        // Dynamic import to ensure env vars are loaded first
        const { clickhouse } = await import('../lib/clickhouse')

        console.log('URL:', process.env.CLICKHOUSE_URL) // Debug print

        const result = await clickhouse.query({
            query: 'SELECT 1 as result',
            format: 'JSON',
        })
        const data = await result.json()
        console.log('ClickHouse Connection Success:', data)
    } catch (error) {
        console.error('ClickHouse Connection Failed:', error)
        process.exit(1)
    }
}

main()

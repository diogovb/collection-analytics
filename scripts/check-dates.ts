import * as dotenv from 'dotenv'
import { clickhouse } from '../lib/clickhouse'

dotenv.config({ path: '.env.local' })

async function main() {
    try {
        const resultSet = await clickhouse.query({
            query: 'SELECT min(createdAt) as minDate, max(createdAt) as maxDate FROM collection.sketchup_project_product',
            format: 'JSON',
        })
        const data = await resultSet.json()
        console.log('Date Range:', JSON.stringify(data.data, null, 2))
    } catch (error) {
        console.error('Error querying ClickHouse:', error)
    }
}

main()

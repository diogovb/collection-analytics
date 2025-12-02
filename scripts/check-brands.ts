import * as dotenv from 'dotenv'
import { clickhouse } from '../lib/clickhouse'

dotenv.config({ path: '.env.local' })

async function main() {
    try {
        const resultSet = await clickhouse.query({
            query: "SELECT DISTINCT brand FROM collection.sketchup_project_product WHERE brand != '' LIMIT 100",
            format: 'JSON',
        })
        const data = await resultSet.json()
        console.log('Brands in ClickHouse:', JSON.stringify(data.data, null, 2))
    } catch (error) {
        console.error('Error querying ClickHouse:', error)
    }
}

main()

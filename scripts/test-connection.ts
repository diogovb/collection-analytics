import * as dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@clickhouse/client'

async function main() {
    try {
        console.log('Testing ClickHouse connection...')
        console.log('URL:', process.env.CLICKHOUSE_URL)
        console.log('User:', process.env.CLICKHOUSE_USER)

        const client = createClient({
            url: process.env.CLICKHOUSE_URL,
            username: process.env.CLICKHOUSE_USER,
            password: process.env.CLICKHOUSE_PASSWORD,
            database: 'collection'
        })

        const result = await client.query({
            query: `
                SELECT DISTINCT email, city, state
                FROM collection.sketchup_project_product
                WHERE brand ILIKE 'Tarkett'
                LIMIT 5
            `,
            format: 'JSON',
        })
        const data = await result.json()
        console.log('Usuários Tarkett encontrados:')
        console.log(data.data.map((user: any, index: number) =>
            `${index + 1}. ${user.email} - ${user.city || 'N/A'}, ${user.state || 'N/A'}`
        ).join('\n'))
    } catch (error) {
        console.error('Connection failed:', error)
    }
}

main()

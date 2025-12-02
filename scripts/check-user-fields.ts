import * as dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@clickhouse/client'

async function main() {
    try {
        const client = createClient({
            url: process.env.CLICKHOUSE_URL,
            username: process.env.CLICKHOUSE_USER,
            password: process.env.CLICKHOUSE_PASSWORD,
            database: 'collection'
        })

        console.log('=== Listando TODAS as colunas da tabela ===\n')
        
        const describeResult = await client.query({
            query: 'DESCRIBE TABLE collection.sketchup_project_product',
            format: 'JSON',
        })
        const columns = await describeResult.json()
        
        console.log('Colunas encontradas:')
        columns.data.forEach((col: any) => {
            console.log(`  - ${col.name.padEnd(35)} ${col.type}`)
        })

        console.log('\n=== Verificando dados reais da Tarkett ===\n')
        
        const dataResult = await client.query({
            query: `
                SELECT 
                    userId,
                    email,
                    city,
                    state,
                    *
                FROM collection.sketchup_project_product
                WHERE brand ILIKE 'Tarkett'
                LIMIT 3
            `,
            format: 'JSON',
        })
        const data = await dataResult.json()
        
        console.log('Dados de exemplo (primeiros 3 registros):')
        console.log(JSON.stringify(data.data, null, 2))
        
        console.log('\n=== Verificando se há colunas com "name" ou "user" no nome ===\n')
        
        const nameColumns = columns.data.filter((col: any) => 
            col.name.toLowerCase().includes('name') || 
            col.name.toLowerCase().includes('user')
        )
        
        if (nameColumns.length > 0) {
            console.log('Colunas relacionadas a nome/usuário encontradas:')
            nameColumns.forEach((col: any) => {
                console.log(`  - ${col.name}: ${col.type}`)
            })
        } else {
            console.log('Nenhuma coluna com "name" ou "user" no nome encontrada.')
        }

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


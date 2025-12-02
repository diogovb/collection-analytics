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

        console.log('=== TODAS AS COLUNAS DA TABELA product_download ===\n')
        
        const descResult = await client.query({
            query: 'DESCRIBE TABLE collection.product_download',
            format: 'JSON',
        })
        const desc = await descResult.json()
        
        console.log('Colunas:')
        desc.data.forEach((col: any, index: number) => {
            console.log(`${(index + 1).toString().padStart(2)}. ${col.name.padEnd(35)} ${col.type}`)
        })

        console.log('\n=== Verificando se há mais tabelas com dados de usuário ===\n')
        
        const tablesResult = await client.query({
            query: `
                SELECT name 
                FROM system.tables 
                WHERE database = 'collection'
                ORDER BY name
            `,
            format: 'JSON',
        })
        const tables = await tablesResult.json()
        
        // Procurar tabelas relacionadas a usuário/perfil
        for (const table of tables.data as any[]) {
            if (table.name.toLowerCase().includes('user') || 
                table.name.toLowerCase().includes('profile') ||
                table.name.toLowerCase().includes('account') ||
                table.name.toLowerCase().includes('architect')) {
                console.log(`Tabela potencial de usuário: ${table.name}`)
            }
        }

        console.log('\n=== Verificando dados completos de um usuário Tarkett ===\n')
        
        const userResult = await client.query({
            query: `
                SELECT *
                FROM collection.product_download
                WHERE productBrand ILIKE 'Tarkett'
                LIMIT 1
            `,
            format: 'JSON',
        })
        const userData = await userResult.json()
        
        if (userData.data.length > 0) {
            console.log('Exemplo de registro completo:')
            console.log(JSON.stringify(userData.data[0], null, 2))
        }

        console.log('\n=== Verificando colunas que podem conter foto/avatar ===\n')
        
        // Buscar em todas as tabelas se há coluna de foto
        const allColumnsResult = await client.query({
            query: `
                SELECT table, name, type
                FROM system.columns
                WHERE database = 'collection'
                  AND (
                    name ILIKE '%photo%' OR 
                    name ILIKE '%avatar%' OR 
                    name ILIKE '%image%' OR 
                    name ILIKE '%picture%' OR
                    name ILIKE '%foto%'
                  )
            `,
            format: 'JSON',
        })
        const photoColumns = await allColumnsResult.json()
        
        if (photoColumns.data.length > 0) {
            console.log('Colunas de foto encontradas:')
            photoColumns.data.forEach((col: any) => {
                console.log(`  - ${col.table}.${col.name}: ${col.type}`)
            })
        } else {
            console.log('Nenhuma coluna de foto/avatar encontrada no ClickHouse.')
        }

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


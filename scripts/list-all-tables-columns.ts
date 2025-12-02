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

        console.log('=== TODAS AS TABELAS NO BANCO "collection" ===\n')
        
        const tablesResult = await client.query({
            query: `
                SELECT 
                    name,
                    engine,
                    total_rows,
                    total_bytes
                FROM system.tables 
                WHERE database = 'collection'
                ORDER BY name
            `,
            format: 'JSON',
        })
        const tables = await tablesResult.json()
        
        console.log(`Total de tabelas encontradas: ${tables.data.length}\n`)
        tables.data.forEach((table: any, index: number) => {
            console.log(`${index + 1}. ${table.name}`)
            console.log(`   Engine: ${table.engine || 'N/A'}`)
            console.log(`   Total de linhas: ${table.total_rows ? Number(table.total_rows).toLocaleString('pt-BR') : 'N/A'}`)
            console.log(`   Tamanho: ${table.total_bytes ? (Number(table.total_bytes) / 1024 / 1024).toFixed(2) + ' MB' : 'N/A'}`)
            console.log()
        })

        console.log('\n' + '='.repeat(100))
        console.log('=== COLUNAS DA TABELA PRINCIPAL: sketchup_project_product ===\n')
        
        const columnsResult = await client.query({
            query: 'DESCRIBE TABLE collection.sketchup_project_product',
            format: 'JSON',
        })
        const columns = await columnsResult.json()
        
        console.log(`Total de colunas: ${columns.data.length}\n`)
        columns.data.forEach((col: any, index: number) => {
            const defaultInfo = col.default_kind ? ` DEFAULT (${col.default_kind})` : ''
            console.log(`${(index + 1).toString().padStart(2)}. ${col.name.padEnd(35)} ${col.type}${defaultInfo}`)
        })

        console.log('\n' + '='.repeat(100))
        console.log('=== VERIFICANDO OUTRAS TABELAS IMPORTANTES ===\n')
        
        // Verificar outras tabelas principais (não views ou materialized views)
        const mainTables = tables.data.filter((t: any) => 
            !t.name.includes('_mv') && 
            !t.name.includes('_view') && 
            !t.name.includes('_distributed') &&
            t.engine !== 'View' &&
            t.engine !== 'MaterializedView'
        )
        
        if (mainTables.length > 1) {
            console.log('Tabelas principais encontradas (excluindo views e materialized views):\n')
            
            for (const table of mainTables) {
                if (table.name === 'sketchup_project_product') continue // Já mostramos acima
                
                console.log(`\n--- Tabela: ${table.name} ---`)
                try {
                    const descResult = await client.query({
                        query: `DESCRIBE TABLE collection.${table.name}`,
                        format: 'JSON',
                    })
                    const desc = await descResult.json()
                    
                    console.log(`Colunas (${desc.data.length}):`)
                    desc.data.forEach((col: any) => {
                        console.log(`  - ${col.name.padEnd(35)} ${col.type}`)
                    })
                } catch (error: any) {
                    console.log(`  Erro ao descrever: ${error.message}`)
                }
            }
        }

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


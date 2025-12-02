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

        console.log('=== Verificando outras tabelas no banco ===\n')
        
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
        
        console.log('Tabelas encontradas no banco "collection":')
        tables.data.forEach((table: any) => {
            console.log(`  - ${table.name}`)
        })

        console.log('\n=== Verificando conteúdo do campo integrationsData (JSON) ===\n')
        
        const jsonDataResult = await client.query({
            query: `
                SELECT 
                    userId,
                    email,
                    integrationsData
                FROM collection.sketchup_project_product
                WHERE brand ILIKE 'Tarkett'
                    AND integrationsData != '{}'
                LIMIT 5
            `,
            format: 'JSON',
        })
        const jsonData = await jsonDataResult.json()
        
        if (jsonData.data.length > 0) {
            console.log('Dados com integrationsData preenchido:')
            jsonData.data.forEach((row: any, index: number) => {
                console.log(`\nRegistro ${index + 1}:`)
                console.log(`  userId: ${row.userId}`)
                console.log(`  email: ${row.email}`)
                console.log(`  integrationsData: ${JSON.stringify(row.integrationsData, null, 2)}`)
            })
        } else {
            console.log('Nenhum registro com integrationsData preenchido encontrado.')
        }

        console.log('\n=== Verificando se há tabela de usuários ===\n')
        
        const userTables = tables.data.filter((t: any) => 
            t.name.toLowerCase().includes('user') || 
            t.name.toLowerCase().includes('profile') ||
            t.name.toLowerCase().includes('account')
        )
        
        if (userTables.length > 0) {
            console.log('Possíveis tabelas de usuários encontradas:')
            userTables.forEach((table: any) => {
                console.log(`  - ${table.name}`)
            })
            
            // Tentar descrever a primeira tabela de usuário encontrada
            if (userTables.length > 0) {
                console.log(`\n=== Estrutura da tabela ${userTables[0].name} ===`)
                const descResult = await client.query({
                    query: `DESCRIBE TABLE collection.${userTables[0].name}`,
                    format: 'JSON',
                })
                const desc = await descResult.json()
                desc.data.forEach((col: any) => {
                    console.log(`  - ${col.name.padEnd(35)} ${col.type}`)
                })
            }
        } else {
            console.log('Nenhuma tabela de usuários encontrada.')
        }

        console.log('\n=== Resumo: Campos relacionados a usuário na tabela principal ===\n')
        console.log('Campos disponíveis:')
        console.log('  - userId: ID único do usuário (UUID)')
        console.log('  - email: Email do usuário')
        console.log('  - city: Cidade')
        console.log('  - state: Estado')
        console.log('  - country: País')
        console.log('\n❌ NÃO há coluna de NOME de usuário na tabela sketchup_project_product')

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


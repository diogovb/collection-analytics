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

        console.log('=== VERIFICANDO TABELA product_download ===\n')
        console.log('Esta tabela possui as colunas: userName, userEmail, userId\n')
        
        console.log('=== Exemplos de dados da Tarkett na tabela product_download ===\n')
        
        const result = await client.query({
            query: `
                SELECT DISTINCT
                    userId,
                    userEmail,
                    userName,
                    productBrand
                FROM collection.product_download
                WHERE productBrand ILIKE 'Tarkett'
                LIMIT 10
            `,
            format: 'JSON',
        })
        const data = await result.json()
        
        if (data.data.length > 0) {
            console.log('Usuários encontrados:')
            data.data.forEach((user: any, index: number) => {
                console.log(`\n${index + 1}. userId: ${user.userId}`)
                console.log(`   userEmail: ${user.userEmail}`)
                console.log(`   userName: ${user.userName || '(vazio)'}`)
                console.log(`   productBrand: ${user.productBrand}`)
            })
        } else {
            console.log('Nenhum registro da Tarkett encontrado nesta tabela.')
        }

        console.log('\n' + '='.repeat(100))
        console.log('=== Comparação entre as tabelas ===\n')
        console.log('sketchup_project_product:')
        console.log('  - Tem: userId, email, city, state, country')
        console.log('  - NÃO tem: userName\n')
        console.log('product_download:')
        console.log('  - Tem: userId, userEmail, userName')
        console.log('  - NÃO tem: city, state, country\n')

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


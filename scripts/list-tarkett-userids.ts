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

        console.log('=== Listando userIds e emails da marca Tarkett ===\n')
        
        const result = await client.query({
            query: `
                SELECT DISTINCT
                    userId,
                    email,
                    city,
                    state,
                    country
                FROM collection.sketchup_project_product
                WHERE brand ILIKE 'Tarkett'
                ORDER BY email
                LIMIT 10
            `,
            format: 'JSON',
        })
        const data = await result.json()
        
        console.log('Usuários Tarkett encontrados:')
        console.log('='.repeat(100))
        data.data.forEach((user: any, index: number) => {
            console.log(`\n${index + 1}. userId: ${user.userId}`)
            console.log(`   email: ${user.email}`)
            console.log(`   localização: ${user.city || 'N/A'}, ${user.state || 'N/A'}, ${user.country || 'N/A'}`)
        })
        
        console.log('\n' + '='.repeat(100))
        console.log(`\nTotal de usuários únicos encontrados: ${data.data.length}`)
        console.log('\n❌ CONCLUSÃO: Não há coluna de NOME na tabela sketchup_project_product')
        console.log('   Os campos disponíveis são: userId (UUID), email, city, state, country')
        console.log('   Para obter o nome do usuário, seria necessário consultar o Supabase usando o userId ou email')

    } catch (error) {
        console.error('Erro:', error)
    }
}

main()


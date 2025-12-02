const path = require('path')
const { createClient } = require('@clickhouse/client')
const dotenv = require('dotenv')

dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') })

if (!process.env.CLICKHOUSE_URL) {
    console.error('CLICKHOUSE_URL não definido. Configure .env.local antes de executar o rollback.')
    process.exit(1)
}

const client = createClient({
    url: process.env.CLICKHOUSE_URL,
    username: process.env.CLICKHOUSE_USER,
    password: process.env.CLICKHOUSE_PASSWORD,
    database: process.env.CLICKHOUSE_DATABASE || 'default',
})

const statements = [
    'DROP TABLE IF EXISTS collection.brand_metrics_daily_mv',
    'DROP TABLE IF EXISTS collection.brand_metrics_daily',
    'DROP TABLE IF EXISTS collection.brand_dimension_topk_mv',
    'DROP TABLE IF EXISTS collection.brand_dimension_topk',
]

async function run() {
    for (const stmt of statements) {
        console.log(`Executando rollback: ${stmt}`)
        await client.command({ query: stmt })
    }
    await client.close()
    console.log('Rollback concluído. As tabelas/views de pré-agregação foram removidas.')
}

run().catch((error) => {
    console.error('Erro ao executar rollback das pré-agregações:', error)
    process.exit(1)
})







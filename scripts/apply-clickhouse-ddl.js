// Este script aplica todos os arquivos SQL da pasta clickhouse/
// Usado para criar tabelas/views de pré-agregação diretamente no cluster

const fs = require('fs')
const path = require('path')
const dotenv = require('dotenv')
const { createClient } = require('@clickhouse/client')

dotenv.config({ path: path.resolve(__dirname, '..', '.env.local') })

if (!process.env.CLICKHOUSE_URL || !process.env.CLICKHOUSE_USER || !process.env.CLICKHOUSE_PASSWORD) {
  console.error('Variáveis CLICKHOUSE_URL/USER/PASSWORD não configuradas')
  process.exit(1)
}

const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL,
  username: process.env.CLICKHOUSE_USER,
  password: process.env.CLICKHOUSE_PASSWORD,
  database: process.env.CLICKHOUSE_DATABASE || 'default',
})

const sqlDir = path.resolve(__dirname, '..', 'clickhouse')
const sqlFiles = [
  path.join(sqlDir, '001_brand_metrics_daily.sql'),
  path.join(sqlDir, '002_brand_dimension_topk.sql'),
]

async function applyFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8')
  const statements = content
    .split(';')
    .map((stmt) => stmt.trim())
    .filter(Boolean)

  console.log(`\n▶ Aplicando ${path.basename(filePath)} (${statements.length} statements)`)

  for (const stmt of statements) {
    const preview = stmt.split('\n').find((line) => line.trim().length)?.trim().slice(0, 80) || '[empty]'
    console.log(`  • Executando: ${preview}`)
    try {
      await clickhouse.command({ query: stmt })
    } catch (error) {
      console.error('    ↳ Statement que falhou:\n', stmt)
      throw error
    }
  }

  console.log(`✔ ${path.basename(filePath)} aplicado com sucesso`)
}

async function main() {
  try {
    for (const file of sqlFiles) {
      await applyFile(file)
    }
    console.log('\n✅ Todas as migrações ClickHouse foram aplicadas')
  } catch (error) {
    console.error('\n❌ Falha ao aplicar migrações ClickHouse:', error)
    process.exitCode = 1
  } finally {
    await clickhouse.close()
  }
}

main()


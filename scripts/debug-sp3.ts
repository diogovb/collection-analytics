import { createClient } from '@clickhouse/client'

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
})

async function debug() {
  console.log('=== DEBUG - uniqExact vs DISTINCT ===\n')
  
  // Usar timestamp fixo
  const cutoff = '2025-11-30 23:00:00'
  console.log(`Cutoff FIXO: ${cutoff}\n`)
  
  // Todas as queries no mesmo momento
  const queries = await Promise.all([
    ch.query({
      query: `SELECT uniqExact(userId) as cnt FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP'`,
      format: 'JSON',
    }),
    ch.query({
      query: `SELECT count() as cnt FROM (SELECT DISTINCT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP')`,
      format: 'JSON',
    }),
    ch.query({
      query: `SELECT count() as cnt FROM (SELECT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' GROUP BY userId)`,
      format: 'JSON',
    }),
  ])
  
  const r1 = await queries[0].json()
  const r2 = await queries[1].json()
  const r3 = await queries[2].json()
  
  console.log(`uniqExact(userId): ${r1.data[0].cnt}`)
  console.log(`SELECT DISTINCT:   ${r2.data[0].cnt}`)
  console.log(`GROUP BY:          ${r3.data[0].cnt}`)
  
  // Verificar com userId != ''
  console.log('\n--- Com userId != \'\' ---')
  const queries2 = await Promise.all([
    ch.query({
      query: `SELECT uniqExact(userId) as cnt FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != ''`,
      format: 'JSON',
    }),
    ch.query({
      query: `SELECT count() as cnt FROM (SELECT DISTINCT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != '')`,
      format: 'JSON',
    }),
  ])
  
  const r4 = await queries2[0].json()
  const r5 = await queries2[1].json()
  
  console.log(`uniqExact(userId) com filtro: ${r4.data[0].cnt}`)
  console.log(`SELECT DISTINCT com filtro:   ${r5.data[0].cnt}`)
  
  // Verificar userIds vazios
  console.log('\n--- Verificar userId vazio ---')
  const q6 = await ch.query({
    query: `
      SELECT 
        userId,
        length(userId) as len,
        hex(userId) as hex_val,
        count() as cnt
      FROM collection.sketchup_project_product 
      WHERE brand ILIKE 'Tarkett' 
        AND createdAt >= toDateTime('${cutoff}') 
        AND state = 'SP'
      GROUP BY userId
      ORDER BY len ASC
      LIMIT 5
    `,
    format: 'JSON',
  })
  const r6 = await q6.json()
  console.log('Primeiros userIds ordenados por tamanho:')
  r6.data.forEach((r: any) => {
    console.log(`  len=${r.len}, value="${r.userId.substring(0,30)}", cnt=${r.cnt}`)
  })

  await ch.close()
  console.log('\n=== FIM ===')
}

debug().catch(console.error)


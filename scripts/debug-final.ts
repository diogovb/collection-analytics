import { createClient } from '@clickhouse/client'

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
})

async function debug() {
  console.log('=== DEBUG FINAL ===\n')
  
  const cutoff = '2025-11-30 23:00:00'
  
  // Testar várias formas de contar
  console.log('1. uniqExact(userId):')
  const q1 = await ch.query({
    query: `SELECT uniqExact(userId) as cnt FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != ''`,
    format: 'JSON',
  })
  console.log(`   ${(await q1.json()).data[0].cnt}`)
  
  console.log('\n2. COUNT(GROUP BY userId):')
  const q2 = await ch.query({
    query: `SELECT count() as cnt FROM (SELECT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != '' GROUP BY userId)`,
    format: 'JSON',
  })
  console.log(`   ${(await q2.json()).data[0].cnt}`)
  
  console.log('\n3. COUNT(DISTINCT userId):')
  const q3 = await ch.query({
    query: `SELECT count(DISTINCT userId) as cnt FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != ''`,
    format: 'JSON',
  })
  console.log(`   ${(await q3.json()).data[0].cnt}`)
  
  console.log('\n4. Listar IDs do GROUP BY:')
  const q4 = await ch.query({
    query: `SELECT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != '' GROUP BY userId`,
    format: 'JSON',
  })
  const r4 = await q4.json()
  console.log(`   Total: ${r4.data.length}`)
  
  console.log('\n5. Listar IDs DISTINCT:')
  const q5 = await ch.query({
    query: `SELECT DISTINCT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= toDateTime('${cutoff}') AND state = 'SP' AND userId != ''`,
    format: 'JSON',
  })
  const r5 = await q5.json()
  console.log(`   Total: ${r5.data.length}`)
  
  // Verificar se os IDs são iguais
  const groupByIds = new Set(r4.data.map((r: any) => r.userId))
  const distinctIds = new Set(r5.data.map((r: any) => r.userId))
  
  console.log('\n6. Comparar sets:')
  console.log(`   GROUP BY: ${groupByIds.size} IDs únicos`)
  console.log(`   DISTINCT: ${distinctIds.size} IDs únicos`)
  
  // IDs que estão em GROUP BY mas não em DISTINCT
  const onlyInGroupBy = [...groupByIds].filter(id => !distinctIds.has(id))
  console.log(`   Só em GROUP BY: ${onlyInGroupBy.length}`)
  if (onlyInGroupBy.length > 0) {
    onlyInGroupBy.forEach(id => console.log(`     - ${id}`))
  }
  
  // IDs que estão em DISTINCT mas não em GROUP BY
  const onlyInDistinct = [...distinctIds].filter(id => !groupByIds.has(id))
  console.log(`   Só em DISTINCT: ${onlyInDistinct.length}`)
  if (onlyInDistinct.length > 0) {
    onlyInDistinct.forEach(id => console.log(`     - ${id}`))
  }

  await ch.close()
}

debug().catch(console.error)


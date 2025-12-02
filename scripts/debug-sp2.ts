import { createClient } from '@clickhouse/client'

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
})

function getStableTimestamp(hours: number): string {
  const nowDate = new Date()
  nowDate.setSeconds(0, 0)
  const cutoffDate = new Date(nowDate.getTime() - (hours * 60 + 1) * 60 * 1000)
  return cutoffDate.toISOString().replace('T', ' ').split('.')[0]
}

async function debug() {
  console.log('=== DEBUG SÃO PAULO - Parte 2 ===\n')
  
  const hours = 24
  const cutoff = getStableTimestamp(hours)
  console.log(`Cutoff: ${cutoff}\n`)
  
  // A query GROUP BY está retornando mais linhas. Vamos ver os userIds retornados
  console.log('1. UserIds do GROUP BY (31 resultados):')
  const q1 = await ch.query({
    query: `
      SELECT 
        userId,
        count() as rows,
        uniqExact(sketchupId) as projectCount
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND userId != ''
      GROUP BY userId
      ORDER BY projectCount DESC
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  const r1 = await q1.json()
  console.log(`   Total: ${r1.data.length} grupos`)
  
  // Vamos contar userIds únicos de outra forma
  console.log('\n2. Contagem de formas diferentes:')
  
  const q2a = await ch.query({
    query: `SELECT count() FROM (SELECT DISTINCT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= {cutoff:DateTime} AND state = 'SP' AND userId != '')`,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   SELECT DISTINCT: ${(await q2a.json()).data[0]['count()']}`)
  
  const q2b = await ch.query({
    query: `SELECT uniqExact(userId) FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= {cutoff:DateTime} AND state = 'SP' AND userId != ''`,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   uniqExact: ${(await q2b.json()).data[0]['uniqExact(userId)']}`)
  
  const q2c = await ch.query({
    query: `SELECT count() FROM (SELECT userId FROM collection.sketchup_project_product WHERE brand ILIKE 'Tarkett' AND createdAt >= {cutoff:DateTime} AND state = 'SP' AND userId != '' GROUP BY userId)`,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   COUNT(GROUP BY): ${(await q2c.json()).data[0]['count()']}`)
  
  // Talvez haja userIds duplicados com case diferente?
  console.log('\n3. Verificar case sensitivity:')
  const q3 = await ch.query({
    query: `
      SELECT 
        lower(userId) as lowerUserId,
        groupArray(DISTINCT userId) as variants,
        count() as cnt
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND userId != ''
      GROUP BY lower(userId)
      HAVING length(variants) > 1
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  const r3 = await q3.json()
  console.log(`   UserIds com variantes de case: ${r3.data.length}`)
  if (r3.data.length > 0) {
    r3.data.forEach((r: any) => console.log(`   - ${JSON.stringify(r.variants)}`))
  }
  
  // Verificar se os 31 são realmente únicos
  console.log('\n4. Listar todos os 31 userIds do GROUP BY:')
  r1.data.forEach((r: any, i: number) => {
    console.log(`   ${i+1}. "${r.userId}" (${r.projectCount} proj, ${r.rows} rows)`)
  })

  await ch.close()
  console.log('\n=== FIM ===')
}

debug().catch(console.error)


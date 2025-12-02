import { createClient } from '@clickhouse/client'

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
})

// Cache idêntico ao do realtime-analytics.ts
const cutoffCache = new Map<string, { cutoff: string; validUntil: number }>()

function getStableTimestamp(hours: number): string {
  const cacheKey = `${hours}h`
  const now = Date.now()
  
  const cached = cutoffCache.get(cacheKey)
  if (cached && now < cached.validUntil) {
    return cached.cutoff
  }
  
  const nowDate = new Date()
  nowDate.setSeconds(0, 0)
  const cutoffDate = new Date(nowDate.getTime() - (hours * 60 + 1) * 60 * 1000)
  const cutoff = cutoffDate.toISOString().replace('T', ' ').split('.')[0]
  
  const secondsUntilNextMinute = 60 - new Date().getSeconds()
  const validUntil = now + (secondsUntilNextMinute * 1000)
  
  cutoffCache.set(cacheKey, { cutoff, validUntil })
  
  return cutoff
}

async function debug() {
  console.log('=== DEBUG SÃO PAULO ===\n')
  
  const hours = 24
  const cutoff = getStableTimestamp(hours)
  console.log(`Cutoff: ${cutoff}\n`)
  
  // Query 1: HOVER (fetchRealtimeStateData) - uniqExact(userId)
  console.log('1. HOVER - uniqExact(userId):')
  const q1 = await ch.query({
    query: `
      SELECT 
        state,
        uniqExact(sketchupId) as projects,
        uniqExact(userId) as users
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND state != ''
      GROUP BY state
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  const r1 = await q1.json()
  console.log(`   Projetos: ${r1.data[0]?.projects}, Usuários: ${r1.data[0]?.users}`)
  
  // Query 2: DETALHES (fetchStatePeople) - GROUP BY userId
  console.log('\n2. DETALHES - GROUP BY userId (nova query):')
  const q2 = await ch.query({
    query: `
      SELECT 
        userId,
        any(email) as email,
        uniqExact(sketchupId) as projectCount,
        max(createdAt) as lastActivity
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND userId != ''
      GROUP BY userId
      ORDER BY projectCount DESC
      LIMIT 100
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  const r2 = await q2.json()
  console.log(`   Total de usuários: ${r2.data.length}`)
  
  // Query 3: Verificar se há diferença entre as condições
  console.log('\n3. Comparação de condições:')
  
  // Com state != ''
  const q3a = await ch.query({
    query: `
      SELECT uniqExact(userId) as users
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND state != ''
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   Com "state != ''": ${(await q3a.json()).data[0].users} usuários`)
  
  // Sem state != ''
  const q3b = await ch.query({
    query: `
      SELECT uniqExact(userId) as users
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   Sem "state != ''": ${(await q3b.json()).data[0].users} usuários`)
  
  // Com userId != ''
  const q3c = await ch.query({
    query: `
      SELECT uniqExact(userId) as users
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND userId != ''
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   Com "userId != ''": ${(await q3c.json()).data[0].users} usuários`)
  
  // Query 4: Verificar registros com userId vazio
  console.log('\n4. Registros com userId vazio em SP:')
  const q4 = await ch.query({
    query: `
      SELECT count() as cnt
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
        AND (userId = '' OR userId IS NULL)
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  console.log(`   ${(await q4.json()).data[0].cnt} registros`)
  
  // Query 5: Listar alguns userIds únicos para comparar
  console.log('\n5. Alguns userIds únicos:')
  const q5 = await ch.query({
    query: `
      SELECT DISTINCT userId
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= {cutoff:DateTime}
        AND state = 'SP'
      LIMIT 40
    `,
    format: 'JSON',
    query_params: { cutoff },
  })
  const r5 = await q5.json()
  console.log(`   Total DISTINCT: ${r5.data.length}`)
  r5.data.forEach((r: any, i: number) => {
    const id = r.userId || '(vazio)'
    console.log(`   ${i+1}. ${id.substring(0, 30)}...`)
  })

  await ch.close()
  console.log('\n=== FIM ===')
}

debug().catch(console.error)


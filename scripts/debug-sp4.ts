import { createClient } from '@clickhouse/client'

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
})

async function debug() {
  console.log('=== TESTE FINAL DE CONSISTÊNCIA ===\n')
  
  const cutoff = '2025-11-30 23:00:00'
  console.log(`Cutoff: ${cutoff}\n`)
  
  // Query do HOVER (CORRIGIDA com userId != '')
  console.log('1. HOVER (com userId != \'\'):')
  const q1 = await ch.query({
    query: `
      SELECT 
        state,
        uniqExact(sketchupId) as projects,
        uniqExact(userId) as users
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= toDateTime('${cutoff}')
        AND state = 'SP'
        AND state != ''
        AND userId != ''
      GROUP BY state
    `,
    format: 'JSON',
  })
  const r1 = await q1.json()
  console.log(`   Projetos: ${r1.data[0]?.projects}, Usuários: ${r1.data[0]?.users}`)
  
  // Query DETALHES (CORRIGIDA sem LEFT JOIN)
  console.log('\n2. DETALHES (GROUP BY userId):')
  const q2 = await ch.query({
    query: `
      SELECT 
        userId,
        any(email) as email,
        uniqExact(sketchupId) as projectCount,
        max(createdAt) as lastActivity
      FROM collection.sketchup_project_product
      WHERE brand ILIKE 'Tarkett'
        AND createdAt >= toDateTime('${cutoff}')
        AND state = 'SP'
        AND userId != ''
      GROUP BY userId
      ORDER BY projectCount DESC
      LIMIT 100
    `,
    format: 'JSON',
  })
  const r2 = await q2.json()
  console.log(`   Total usuários: ${r2.data.length}`)
  
  // Verificar consistência
  const hoverUsers = Number(r1.data[0]?.users || 0)
  const detailUsers = r2.data.length
  
  console.log('\n=== RESULTADO ===')
  console.log(`Hover: ${hoverUsers} usuários`)
  console.log(`Detalhes: ${detailUsers} usuários`)
  console.log(`Consistente: ${hoverUsers === detailUsers ? '✅ SIM' : '❌ NÃO'}`)

  await ch.close()
}

debug().catch(console.error)


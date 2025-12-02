import { createClient } from '@clickhouse/client';

const ch = createClient({
  url: 'https://clickhouse.collection.com.br:443',
  username: 'collection',
  password: 'sFc3rHAI',
  database: 'collection'
});

async function test() {
  try {
    // Verificar dados da Tarkett
    console.log('Conectando ao ClickHouse...');
    
    const result = await ch.query({
      query: `
        SELECT 
          brand,
          count(*) as total,
          min(createdAt) as first_date,
          max(createdAt) as last_date
        FROM collection.sketchup_project_product 
        WHERE brand ILIKE '%tarkett%'
        GROUP BY brand
      `,
      format: 'JSON'
    });
    
    const data = await result.json();
    console.log('Dados Tarkett:', JSON.stringify(data.data, null, 2));

    // Verificar dados recentes
    const recent = await ch.query({
      query: `
        SELECT 
          count(DISTINCT sketchupId) as projects,
          count(DISTINCT userId) as users,
          count(DISTINCT state) as states
        FROM collection.sketchup_project_product 
        WHERE brand ILIKE '%tarkett%'
          AND createdAt >= now() - INTERVAL 72 HOUR
      `,
      format: 'JSON'
    });
    
    const recentData = await recent.json();
    console.log('Dados últimas 72h:', JSON.stringify(recentData.data, null, 2));

    // Verificar dados por estado
    const states = await ch.query({
      query: `
        SELECT 
          state,
          count(DISTINCT sketchupId) as projects,
          count(DISTINCT userId) as users
        FROM collection.sketchup_project_product 
        WHERE brand ILIKE '%tarkett%'
          AND state IN ('AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO')
          AND state != ''
        GROUP BY state
        ORDER BY projects DESC
        LIMIT 10
      `,
      format: 'JSON'
    });
    
    const statesData = await states.json();
    console.log('Dados por estado:', JSON.stringify(statesData.data, null, 2));
    
  } catch (err) {
    console.error('Erro:', err);
  }
  process.exit(0);
}

test();


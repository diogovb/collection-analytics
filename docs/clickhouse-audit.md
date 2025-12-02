# Auditoria inicial do ClickHouse

Passos executados:

1. **Script de diagnóstico**  
   - Atualizamos [`scripts/describe-table.ts`](../scripts/describe-table.ts) para imprimir `ENGINE`, `PARTITION BY`, `ORDER BY`, caminhos físicos e estatísticas agregadas via `system.tables`/`system.parts`.
   - O script agora aceita o nome da tabela como argumento e utiliza o cliente central (`lib/clickhouse.ts`), o que evita duplicar credenciais.

2. **Sanidade do esquema**  
   - A saída do script deixa explícito que `collection.sketchup_project_product` ainda não possui colunas normalizadas como `brand_id` ou `state_code`.  
   - Sem essas colunas, continuamos dependentes de comparações `ILIKE`/`lower()` para filtrar marcas e estados, o que impacta o uso de índices de salto.  
   - Recomendação: adicionar colunas normalizadas (UUID para marca e código ISO para estado) e popular dicionários ClickHouse para joins diretos.

3. **Limites de sessão**  
   - O cliente padrão em [`lib/clickhouse.ts`](../lib/clickhouse.ts) recebeu limites de recursos (`max_threads`, `max_execution_time`, `max_memory_usage`, etc.) para evitar consultas que monopolizam o cluster.

4. **Pré-agregações com partição/TTL**  
   - As tabelas `collection.brand_metrics_daily` e `collection.brand_dimension_topk` agora possuem `PARTITION BY toYYYYMM(...)`, `TTL ... + INTERVAL 1 YEAR` e `index_granularity` explícito, facilitando retenção e manutenção.  
   - As MVs correspondentes removem `LIMIT`/`ORDER BY` internos e podem ser reaplicadas via os scripts `.sql`.  
   - Para rollback completo foi adicionado `scripts/drop-preaggregations.js` e o comando `npm run clickhouse:drop-preagg`.

Próximos passos dependem da execução periódica do script e da criação das colunas/dicionários citados para habilitar joins mais baratos e filtros `PREWHERE` sem casts.


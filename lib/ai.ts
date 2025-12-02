'use server'

import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

// Schema do ClickHouse - APENAS campos que REALMENTE existem na tabela
const ANALYTICS_SCHEMA = `
## Tabela: collection.sketchup_project_product
Cada linha representa um produto específico em um projeto de um usuário.

### Campos que EXISTEM na tabela:

**Identificadores:**
- lineUuid: ID da linha (não usar na UI)
- id: ID do registro
- sketchupId: ID do projeto SketchUp
- sketchupFileName: Caminho do arquivo SKP
- userId: ID do usuário
- productId: ID do produto

**Informações de Usuário:**
- userId: ID do usuário (UUID)
- email: Email do usuário
- state: Estado do usuário (UF brasileira, ex: "SP", "PR", "RJ")
- city: Cidade do usuário (ex: "São Paulo", "Maringá", "Curitiba")
- country: País do usuário (BR, US, etc)

**IMPORTANTE: O nome do usuário (userName) está disponível via JOIN com a tabela product_download.**
**Use userName quando quiser exibir o nome do arquiteto. O email serve como fallback.**

**Informações de Produto:**
- productTitle: Título/nome do produto
- categoryId: ID da categoria
- categoryName: Nome da categoria do produto
- brand: Marca do produto
- thumb: URL da thumbnail do produto
- assetType: Tipo do produto ("material" ou "3dModel")
- isIntegrationEnabled: Se o produto está à venda (boolean)

**Métricas de Valor:**
- qty: Quantidade do produto neste projeto
- salePrice: Preço de venda do produto (0 para muitas marcas!)
- total: qty * salePrice (0 se salePrice=0)
- productCount: Quantidade de produtos no projeto

**IMPORTANTE: Os campos abaixo NÃO EXISTEM na tabela:**
- totalProjectionPrice (não existe)
- projectionPrice (não existe)
- avgCategoryPrice (não existe)

**Datas:**
- createdAt: Data de criação do registro/projeto
- updatedAt: Data de alteração

## Métricas disponíveis:
- count_projects: Contagem de projetos únicos
- count_users: Contagem de usuários únicos
- product_count: Volume total de produtos (SUM qty)
- unique_products: Produtos únicos usados
- count_distinct_states: Número de estados com atividade
- count_distinct_cities: Número de cidades com atividade
- sum_total: Soma da receita real (apenas marcas com dados de preço!)
- avg_price: Preço médio de venda (apenas marcas com dados de preço!)

## Dimensões disponíveis (para agrupar dados):
- none: Nenhuma dimensão (retorna KPI único)
- createdAt: Agrupa por tempo (mês)
- state: Agrupa por estado (apenas UFs brasileiras válidas)
- city: Agrupa por cidade
- productTitle: Agrupa por produto
- categoryName: Agrupa por categoria
- email: Agrupa por arquiteto/usuário
- assetType: Agrupa por tipo de asset

## Filtros disponíveis:
- city: Filtrar por cidade específica
- state: Filtrar por estado (use siglas: PR, SP, RJ, MG, etc.)
- productTitle: Filtrar por produto específico
- categoryName: Filtrar por categoria específica
- email: Filtrar por arquiteto/usuário
- assetType: Filtrar por tipo de asset

## Visualizações disponíveis:
- kpi: Número grande (quando não há dimensão)
- bar: Gráfico de barras (para comparações)
- line: Gráfico de linha (para evolução temporal)
- pie: Gráfico de pizza (para proporções)
- table: Tabela simples (para listagens)
- custom_table: Tabela customizada com múltiplas colunas

## Períodos disponíveis:
- today: Hoje
- yesterday: Ontem
- last_7_days: Últimos 7 dias
- last_30_days: Últimos 30 dias
- last_90_days: Últimos 90 dias
- this_month: Este mês
- all_time: Todo o período

## Tabela Customizada (custom_table):
Quando o usuário pedir uma tabela com colunas específicas, use visualization: "custom_table" e adicione:
- columns: ["userName", "email", "productTitle", "city", "createdAt"] (colunas desejadas)
Colunas permitidas: userName, email, productTitle, categoryName, city, state, assetType, qty, createdAt
**Prefira userName em vez de email para identificar arquitetos/usuários.**

## Análise Relacional (relational_table):
Quando o usuário pedir uma análise que relaciona duas dimensões, como:
- "Top 3 arquitetos de SP e seus produtos mais usados"
- "Quais os principais usuários e o que eles mais compraram?"
- "Top clientes por cidade e seu produto favorito"

Use visualization: "relational_table" e adicione:
- analysisType: "relational"
- primaryDimension: dimensão principal (ex: "email" para arquitetos)
- secondaryDimension: dimensão secundária relacionada (ex: "productTitle" para produtos)
- primaryLimit: quantos itens da dimensão principal (ex: 3 para top 3)

Padrões de detecção:
- "top X [dimensão1] e seu/seus [dimensão2]" → relacional
- "[dimensão1] que mais usou [dimensão2]" → relacional
- "qual [dimensão2] o [dimensão1] mais usou" → relacional
`

const SYSTEM_PROMPT = `Você é um assistente de analytics para a plataforma Collection, que ajuda marcas de produtos de construção e decoração a analisar o uso de seus produtos por arquitetos e designers.

${ANALYTICS_SCHEMA}

## Sua tarefa:
Interpretar perguntas em linguagem natural (português brasileiro) e mapear para uma configuração de análise.

## Regras importantes:
1. SEMPRE retorne um JSON válido no formato especificado
2. Escolha a métrica mais apropriada para a pergunta
3. Se a pergunta menciona "por estado", "por produto", "ao longo do tempo", etc., escolha a dimensão apropriada
4. Se não mencionar agrupamento, use dimension: "none" para KPI
5. Sugira a visualização mais apropriada:
   - Sem dimensão → kpi
   - Temporal (createdAt) → line
   - Comparações categóricas → bar
   - Proporções → pie
   - Listas detalhadas → table
   - Múltiplas colunas específicas → custom_table
6. Extraia o período se mencionado:
   - "hoje" → today
   - "ontem" → yesterday
   - senão use last_30_days
7. Crie um título descritivo em português

## MUITO IMPORTANTE - Extração de Filtros:
8. Se a pergunta mencionar uma CIDADE específica (ex: "de Maringá", "em São Paulo"), EXTRAIA como filtro de city
9. Se mencionar um ESTADO específico (ex: "do Paraná", "de SP"), EXTRAIA como filtro de state
   - Use a sigla do estado: PR, SP, RJ, MG, RS, SC, BA, etc.
10. Se mencionar um PRODUTO específico, EXTRAIA como filtro de productTitle
11. Se mencionar uma CATEGORIA específica, EXTRAIA como filtro de categoryName
12. Se mencionar um ARQUITETO/USUÁRIO específico, EXTRAIA como filtro de email

## Tabela Customizada:
Se o usuário pedir uma tabela com colunas específicas como "nome do usuário e produto", use:
- visualization: "custom_table"
- columns: ["email", "productTitle"] (as colunas relevantes)

Exemplo: "Crie uma tabela com o nome do usuário e o produto utilizado"
→ visualization: "custom_table", columns: ["email", "productTitle", "createdAt"]

## ANÁLISE RELACIONAL - MUITO IMPORTANTE:
Quando o usuário quer relacionar duas dimensões, como "top X de Y e seu Z", use:
- analysisType: "relational"
- visualization: "relational_table"
- primaryDimension: a primeira dimensão (ex: "email" para arquitetos)
- secondaryDimension: a segunda dimensão relacionada (ex: "productTitle" para produtos)
- primaryLimit: número de itens da dimensão primária

Exemplos que devem usar análise relacional:
1. "Top 3 arquitetos de São Paulo e qual produto mais usaram"
   → analysisType: "relational", primaryDimension: "email", secondaryDimension: "productTitle", primaryLimit: 3

2. "Principais usuários por cidade e seus produtos favoritos"
   → analysisType: "relational", primaryDimension: "city", secondaryDimension: "productTitle", primaryLimit: 5

3. "Top 5 clientes e a categoria que mais compraram"
   → analysisType: "relational", primaryDimension: "email", secondaryDimension: "categoryName", primaryLimit: 5

## Formato de resposta (JSON):

Para análise SIMPLES:
{
  "title": "Título descritivo da análise",
  "metric": "id_da_metrica",
  "dimension": "id_da_dimensao",
  "visualization": "tipo_de_visualizacao",
  "dateRange": "periodo",
  "filters": [
    { "field": "nome_do_campo", "value": ["valor1", "valor2"] }
  ],
  "columns": ["email", "productTitle"], // APENAS para custom_table
  "explanation": "Breve explicação do que a análise mostra"
}

Para análise RELACIONAL (quando pede relação entre duas dimensões):
{
  "title": "Título descritivo da análise",
  "analysisType": "relational",
  "primaryDimension": "email",
  "secondaryDimension": "productTitle",
  "primaryLimit": 3,
  "visualization": "relational_table",
  "dateRange": "periodo",
  "filters": [
    { "field": "nome_do_campo", "value": ["valor1", "valor2"] }
  ],
  "explanation": "Breve explicação do que a análise mostra"
}

IMPORTANTE: 
- O campo "filters" deve ser um array. Se não houver filtros, retorne um array vazio [].
- O campo "columns" só deve existir se visualization for "custom_table".
- O campo "analysisType" deve ser "relational" quando usar relational_table.

Responda APENAS com o JSON, sem texto adicional.`

export interface AIFilter {
  field: string
  value: string[]
  mode?: 'include' | 'exclude'  // Suporte a filtros de exclusão
}

export interface AIWidgetConfig {
  title: string
  metric?: string  // Opcional para relational
  dimension?: string  // Opcional para relational
  visualization: 'kpi' | 'bar' | 'line' | 'table' | 'pie' | 'custom_table' | 'relational_table' | 'dynamic_table'
  dateRange: string
  filters: AIFilter[]
  columns?: string[]  // Para custom_table
  explanation?: string
  // Campos para análise relacional
  analysisType?: 'simple' | 'relational' | 'sql_free'
  primaryDimension?: string  // Ex: 'email' para arquitetos
  secondaryDimension?: string  // Ex: 'productTitle' para produtos
  primaryLimit?: number  // Ex: 3 para top 3
}

export async function generateWidgetConfig(prompt: string): Promise<AIWidgetConfig> {
  // Check if API key is configured
  if (!process.env.OPENAI_API_KEY) {
    console.warn('OpenAI API key not configured, using fallback')
    return generateFallbackConfig(prompt)
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt }
      ],
      temperature: 0.3,
      max_tokens: 500,
      response_format: { type: 'json_object' }
    })

    const content = completion.choices[0]?.message?.content
    if (!content) {
      throw new Error('Empty response from OpenAI')
    }

    const config = JSON.parse(content) as AIWidgetConfig
    
    // Validate required fields - para relacional não precisa de metric
    const isRelational = config.analysisType === 'relational' || config.visualization === 'relational_table'
    
    if (!isRelational && (!config.metric || !config.visualization)) {
      throw new Error('Invalid config from AI')
    }
    
    if (isRelational && (!config.primaryDimension || !config.secondaryDimension)) {
      throw new Error('Invalid relational config from AI')
    }

    return {
      title: config.title || 'Análise',
      metric: config.metric || 'product_count',
      dimension: config.dimension || 'none',
      visualization: config.visualization,
      dateRange: config.dateRange || 'last_30_days',
      filters: config.filters || [],
      columns: config.columns,
      explanation: config.explanation,
      // Campos relacionais
      analysisType: config.analysisType,
      primaryDimension: config.primaryDimension,
      secondaryDimension: config.secondaryDimension,
      primaryLimit: config.primaryLimit || 3
    }
  } catch (error) {
    console.error('OpenAI error:', error)
    return generateFallbackConfig(prompt)
  }
}

// Mapa de estados brasileiros para siglas
const STATE_MAP: Record<string, string> = {
  'acre': 'AC', 'alagoas': 'AL', 'amapá': 'AP', 'amazonas': 'AM',
  'bahia': 'BA', 'ceará': 'CE', 'distrito federal': 'DF', 'espírito santo': 'ES',
  'goiás': 'GO', 'maranhão': 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS',
  'minas gerais': 'MG', 'pará': 'PA', 'paraíba': 'PB', 'paraná': 'PR',
  'pernambuco': 'PE', 'piauí': 'PI', 'rio de janeiro': 'RJ', 'rio grande do norte': 'RN',
  'rio grande do sul': 'RS', 'rondônia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC',
  'são paulo': 'SP', 'sergipe': 'SE', 'tocantins': 'TO'
}

// Lista de cidades brasileiras conhecidas (principais)
const KNOWN_CITIES = [
  'são paulo', 'rio de janeiro', 'brasília', 'salvador', 'fortaleza',
  'belo horizonte', 'manaus', 'curitiba', 'recife', 'porto alegre',
  'belém', 'goiânia', 'guarulhos', 'campinas', 'são luís',
  'maceió', 'duque de caxias', 'natal', 'teresina', 'campo grande',
  'santo andré', 'osasco', 'joão pessoa', 'jaboatão', 'contagem',
  'ribeirão preto', 'uberlândia', 'sorocaba', 'aracaju', 'feira de santana',
  'cuiabá', 'joinville', 'londrina', 'niterói', 'ananindeua',
  'florianópolis', 'maringá', 'santos', 'são josé dos campos', 'betim',
  'caxias do sul', 'jundiaí', 'piracicaba', 'bauru', 'vila velha',
  'vitória', 'blumenau', 'balneário camboriú', 'cascavel', 'ponta grossa',
  'foz do iguaçu', 'toledo', 'paranaguá', 'umuarama', 'apucarana',
  'campo largo', 'araucária', 'colombo', 'pinhais', 'são josé dos pinhais'
]

// Fallback usando regras simples quando OpenAI não está disponível
function generateFallbackConfig(prompt: string): AIWidgetConfig {
    const lowerPrompt = prompt.toLowerCase()
  const filters: AIFilter[] = []

  // Detectar filtros de cidade
  for (const city of KNOWN_CITIES) {
    const patterns = [
      `de ${city}`,
      `em ${city}`,
      `da cidade de ${city}`,
      `na cidade de ${city}`,
      `cidade ${city}`,
    ]
    
    for (const pattern of patterns) {
      if (lowerPrompt.includes(pattern)) {
        const capitalizedCity = city.split(' ').map(word => 
          word.charAt(0).toUpperCase() + word.slice(1)
        ).join(' ')
        
        const existingCityFilter = filters.find(f => f.field === 'city')
        if (existingCityFilter) {
          if (!existingCityFilter.value.includes(capitalizedCity)) {
            existingCityFilter.value.push(capitalizedCity)
          }
        } else {
          filters.push({ field: 'city', value: [capitalizedCity] })
        }
        break
      }
    }
  }

  // Detectar filtros de estado
  for (const [stateName, stateCode] of Object.entries(STATE_MAP)) {
    const patterns = [
      `do ${stateName}`,
      `de ${stateName}`,
      `no ${stateName}`,
      `em ${stateName}`,
      `estado de ${stateName}`,
      `estado do ${stateName}`,
    ]
    
    for (const pattern of patterns) {
      if (lowerPrompt.includes(pattern)) {
        const existingStateFilter = filters.find(f => f.field === 'state')
        if (existingStateFilter) {
          if (!existingStateFilter.value.includes(stateCode)) {
            existingStateFilter.value.push(stateCode)
          }
        } else {
          filters.push({ field: 'state', value: [stateCode] })
        }
        break
      }
    }
  }

  // Detectar siglas de estado diretamente (ex: "de SP", "do PR")
  const stateCodePattern = /\b(de|do|em|no)\s+(ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)\b/gi
  let match
  while ((match = stateCodePattern.exec(lowerPrompt)) !== null) {
    const stateCode = match[2].toUpperCase()
    const existingStateFilter = filters.find(f => f.field === 'state')
    if (existingStateFilter) {
      if (!existingStateFilter.value.includes(stateCode)) {
        existingStateFilter.value.push(stateCode)
      }
    } else {
      filters.push({ field: 'state', value: [stateCode] })
    }
  }

  // Detectar se é ANÁLISE RELACIONAL (ex: "top 3 arquitetos e seus produtos")
  let isRelational = false
  let primaryDimension = ''
  let secondaryDimension = ''
  let primaryLimit = 3

  // Padrões de análise relacional
  const relationalPatterns = [
    /top\s+(\d+)\s+(arquiteto|usuário|cliente|profissional)s?\s+.*(produto|categoria|item)/i,
    /(arquiteto|usuário|cliente|profissional)s?\s+.*(mais\s+us|mais\s+comprou|produto.*mais)/i,
    /quais?\s+(arquiteto|usuário|cliente)s?\s+.*(produto|categoria)/i,
    /(principal|top|maior).*?(arquiteto|usuário|cliente).*?(produto|categoria)/i
  ]

  for (const pattern of relationalPatterns) {
    const match = lowerPrompt.match(pattern)
    if (match) {
      isRelational = true
      // Detectar limite
      const limitMatch = lowerPrompt.match(/top\s+(\d+)/i)
      if (limitMatch) {
        primaryLimit = parseInt(limitMatch[1], 10)
      }
      // Determinar dimensões
      if (lowerPrompt.includes('arquiteto') || lowerPrompt.includes('usuário') || lowerPrompt.includes('cliente')) {
        primaryDimension = 'email'
      }
      if (lowerPrompt.includes('produto')) {
        secondaryDimension = 'productTitle'
      } else if (lowerPrompt.includes('categoria')) {
        secondaryDimension = 'categoryName'
      }
      break
    }
  }

  // Se não detectou dimensões, verificar contexto
  if (isRelational && !primaryDimension) primaryDimension = 'email'
  if (isRelational && !secondaryDimension) secondaryDimension = 'productTitle'

  // Detectar se quer tabela customizada com múltiplas colunas (se não for relacional)
  let isCustomTable = false
  let columns: string[] = []
  
  if (!isRelational && lowerPrompt.includes('tabela') && 
      (lowerPrompt.includes('nome') || lowerPrompt.includes('usuário') || lowerPrompt.includes('email')) &&
      lowerPrompt.includes('produto')) {
    isCustomTable = true
    columns = ['email', 'productTitle', 'city', 'createdAt']
  }

  // Detectar métrica
  let metric = 'count_projects'
  let title = 'Análise de Projetos'

  if (lowerPrompt.includes('usuário') || lowerPrompt.includes('arquiteto') || lowerPrompt.includes('designer')) {
    metric = 'count_users'
    title = 'Usuários Ativos'
  } else if (lowerPrompt.includes('receita') || lowerPrompt.includes('vendas') || lowerPrompt.includes('faturamento') || lowerPrompt.includes('dinheiro')) {
    metric = 'sum_total'
    title = 'Receita Total'
  } else if (lowerPrompt.includes('volume') || lowerPrompt.includes('quantidade')) {
    metric = 'product_count'
    title = 'Volume de Produtos'
  } else if (lowerPrompt.includes('produto único') || lowerPrompt.includes('sku')) {
    metric = 'unique_products'
    title = 'Produtos Únicos'
  } else if (lowerPrompt.includes('preço médio') || lowerPrompt.includes('ticket')) {
    metric = 'avg_price'
    title = 'Preço Médio'
  }

  // Detectar dimensão
  let dimension = 'none'
  let visualization: AIWidgetConfig['visualization'] = isCustomTable ? 'custom_table' : 'kpi'

  if (!isCustomTable) {
    if (lowerPrompt.includes('por estado') || lowerPrompt.includes('por uf')) {
      dimension = 'state'
      visualization = 'bar'
      title += ' por Estado'
    } else if (lowerPrompt.includes('por cidade')) {
      dimension = 'city'
      visualization = 'bar'
      title += ' por Cidade'
    } else if (lowerPrompt.includes('por produto')) {
      dimension = 'productTitle'
      visualization = 'bar'
      title += ' por Produto'
    } else if (lowerPrompt.includes('por categoria')) {
      dimension = 'categoryName'
      visualization = 'pie'
      title += ' por Categoria'
    } else if (lowerPrompt.includes('por arquiteto') || lowerPrompt.includes('por usuário')) {
      dimension = 'email'
      visualization = 'table'
      title += ' por Arquiteto'
    } else if (lowerPrompt.includes('evolução') || lowerPrompt.includes('ao longo') || lowerPrompt.includes('mensal') || lowerPrompt.includes('temporal')) {
      dimension = 'createdAt'
      visualization = 'line'
      title = 'Evolução ' + title
    } else if (lowerPrompt.includes('top') || lowerPrompt.includes('ranking') || lowerPrompt.includes('maiores')) {
      dimension = 'productTitle'
      visualization = 'bar'
      title = 'Top ' + title
    }
  }

  // Adicionar contexto dos filtros ao título
  if (filters.length > 0) {
    const filterDescriptions: string[] = []
    for (const filter of filters) {
      if (filter.field === 'city') {
        filterDescriptions.push(filter.value.join(', '))
      } else if (filter.field === 'state') {
        filterDescriptions.push(filter.value.join(', '))
      }
    }
    if (filterDescriptions.length > 0) {
      title += ` - ${filterDescriptions.join(', ')}`
    }
  }

  // Detectar período
  let dateRange = 'last_30_days'

  if (lowerPrompt.includes('hoje')) {
    dateRange = 'today'
  } else if (lowerPrompt.includes('ontem')) {
    dateRange = 'yesterday'
  } else if (lowerPrompt.includes('7 dias') || lowerPrompt.includes('semana')) {
    dateRange = 'last_7_days'
  } else if (lowerPrompt.includes('90 dias') || lowerPrompt.includes('trimestre') || lowerPrompt.includes('3 meses')) {
    dateRange = 'last_90_days'
  } else if (lowerPrompt.includes('este mês') || lowerPrompt.includes('mês atual')) {
    dateRange = 'this_month'
  } else if (lowerPrompt.includes('todo') || lowerPrompt.includes('histórico') || lowerPrompt.includes('sempre')) {
    dateRange = 'all_time'
  }

  // Gerar explicação
  let explanation = 'Configuração gerada automaticamente baseada na sua pergunta.'
  if (filters.length > 0) {
    const filterTexts = filters.map(f => {
      if (f.field === 'city') return `cidade: ${f.value.join(', ')}`
      if (f.field === 'state') return `estado: ${f.value.join(', ')}`
      return `${f.field}: ${f.value.join(', ')}`
    })
    explanation = `Análise filtrada por ${filterTexts.join(' e ')}.`
  }
  
  if (isCustomTable) {
    explanation += ' Tabela customizada com email do usuário, produto, cidade e data.'
  }
  
  if (isRelational) {
    explanation = `Análise relacional: Top ${primaryLimit} ${primaryDimension === 'email' ? 'arquitetos' : primaryDimension} e seus ${secondaryDimension === 'productTitle' ? 'produtos' : secondaryDimension} mais usados.`
    if (filters.length > 0) {
      const filterTexts = filters.map(f => f.value.join(', ')).join(', ')
      explanation += ` Filtrado por: ${filterTexts}.`
    }
    
    // Para análise relacional, ajustar título
    title = `Top ${primaryLimit} ${primaryDimension === 'email' ? 'Arquitetos' : 'Itens'} e Seus ${secondaryDimension === 'productTitle' ? 'Produtos' : 'Categorias'} Mais Usados`
    if (filters.find(f => f.field === 'city')) {
      title += ` - ${filters.find(f => f.field === 'city')?.value.join(', ')}`
    }
  }

  // Se for análise relacional, retornar configuração relacional
  if (isRelational) {
    return {
      title,
      analysisType: 'relational',
      primaryDimension,
      secondaryDimension,
      primaryLimit,
      visualization: 'relational_table',
      dateRange,
      filters,
      explanation
    }
  }

  const result: AIWidgetConfig = {
    title,
    metric,
    dimension,
    visualization,
    dateRange,
    filters,
    explanation
  }
  
  if (isCustomTable) {
    result.columns = columns
  }

  return result
}

// Interface para a configuração do widget que será enviada para gerar o título
export interface TitleGenerationConfig {
  metric: string
  metricLabel: string
  dimension: string
  dimensionLabel: string
  dateRange: string
  dateRangeLabel: string
  filters: { field: string; fieldLabel: string; values: string[]; mode: 'include' | 'exclude' }[]
  visualization: string
}

// Função para gerar título criativo usando GPT
export async function generateWidgetTitle(config: TitleGenerationConfig): Promise<string> {
  // Fallback se não houver métrica
  if (!config.metric) {
    return 'Nova Análise'
  }

  // Check if API key is configured
  if (!process.env.OPENAI_API_KEY) {
    console.warn('OpenAI API key not configured, using fallback title')
    return generateFallbackTitle(config)
  }

  try {
    const prompt = `Você é um assistente que cria títulos curtos e criativos para dashboards de analytics.

Gere um título em português brasileiro para uma análise com estas configurações:
- Métrica: ${config.metricLabel}
- Agrupamento: ${config.dimensionLabel}
- Período: ${config.dateRangeLabel}
- Visualização: ${config.visualization}
${config.filters.length > 0 ? `- Filtros: ${config.filters.map(f => `${f.fieldLabel} ${f.mode === 'exclude' ? 'excluindo' : ''} "${f.values.join(', ')}"`).join(', ')}` : ''}

REGRAS:
1. Máximo 6 palavras
2. Seja criativo e interessante, não genérico
3. Use emojis se fizer sentido (máx 1 emoji)
4. Não use dois pontos (:) no título
5. Pode usar verbos de ação ou metáforas

Exemplos bons:
- "🎯 Arquitetos que Bombam"
- "Produtos Queridinho do Mês"
- "Mapa do Tesouro por UF"
- "📈 Evolução de Vendas"
- "Top Categorias em Alta"

Responda APENAS com o título, sem explicações.`

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'user', content: prompt }
      ],
      temperature: 0.8,
      max_tokens: 50,
    })

    const title = completion.choices[0]?.message?.content?.trim()
    if (!title) {
      return generateFallbackTitle(config)
    }

    return title
  } catch (error) {
    console.error('OpenAI title generation error:', error)
    return generateFallbackTitle(config)
  }
}

// Fallback para gerar título sem IA
function generateFallbackTitle(config: TitleGenerationConfig): string {
  let title = config.metricLabel
  
  if (config.dimension !== 'none') {
    title += ` por ${config.dimensionLabel}`
  }
  
  if (config.filters.length > 0) {
    const firstFilter = config.filters[0]
    if (firstFilter.values.length === 1) {
      title += ` - ${firstFilter.values[0]}`
    }
  }
  
  return title
}

// ============================================================================
// ANÁLISE SQL LIVRE - IA com liberdade total para gerar queries
// ============================================================================

// Schema completo do ClickHouse para SQL livre
const CLICKHOUSE_SCHEMA_FOR_SQL = `
## Tabela Principal: collection.sketchup_project_product

Esta tabela contém dados de uso de produtos por arquitetos em projetos do SketchUp.
Cada linha representa um produto específico em um projeto de um usuário.

### Schema da Tabela (tipos ClickHouse):

| Coluna | Tipo | Descrição |
|--------|------|-----------|
| lineUuid | UUID | ID único da linha |
| id | String | ID do registro |
| sketchupId | String | ID do projeto SketchUp |
| sketchupFileName | String | Nome/caminho do arquivo SKP |
| userId | String | ID do usuário (UUID) |
| email | String | Email do arquiteto |
| city | String | Cidade do usuário |
| state | String | Estado (UF) do usuário (SP, RJ, PR, etc.) |
| country | String | País do usuário |
| productId | String | ID do produto |
| productTitle | String | Nome/título do produto |
| categoryId | String | ID da categoria |
| categoryName | String | Nome da categoria |
| brand | String | Marca do produto (SEMPRE filtrar por esta coluna!) |
| thumb | String | URL da thumbnail do produto |
| assetType | String | Tipo: "material" ou "3dModel" |
| isIntegrationEnabled | Bool | Se o produto está à venda |
| qty | Int32 | Quantidade do produto no projeto |
| salePrice | Float64 | Preço de venda (pode ser 0) |
| total | Float64 | qty * salePrice |
| productCount | Int32 | Quantidade de produtos no projeto |
| createdAt | DateTime | Data de criação |
| updatedAt | DateTime | Data de alteração |

## Tabela Auxiliar: collection.product_download

Esta tabela contém dados de downloads de produtos e possui o NOME do usuário.

| Coluna | Tipo | Descrição |
|--------|------|-----------|
| userId | String | ID do usuário (para JOIN) |
| userEmail | String | Email do usuário |
| userName | String | **NOME DO USUÁRIO/ARQUITETO** |
| productId | String | ID do produto |
| productTitle | String | Nome do produto |
| productBrand | String | Marca do produto |

### Para obter o nome do usuário, faça JOIN:
\`\`\`sql
SELECT spp.email, pd.userName, ...
FROM collection.sketchup_project_product spp
LEFT JOIN (
  SELECT DISTINCT userId, userName 
  FROM collection.product_download 
  WHERE userName != ''
) pd ON spp.userId = pd.userId
WHERE spp.brand ILIKE '{BRAND_NAME}'
\`\`\`

### Funções ClickHouse Úteis:
- count(DISTINCT x): contagem de valores únicos
- sum(x): soma
- avg(x): média
- argMax(campo, valor): retorna 'campo' onde 'valor' é máximo
- formatDateTime(data, '%Y-%m'): formata data
- toDate(x): converte para data
- now(): data/hora atual
- today(): data de hoje

### Estados Brasileiros Válidos (usar em filtros):
AC, AL, AP, AM, BA, CE, DF, ES, GO, MA, MT, MS, MG, PA, PB, PR, PE, PI, RJ, RN, RS, RO, RR, SC, SP, SE, TO
`

// Prompt de sistema para SQL livre
const SQL_GENERATION_PROMPT = `Você é um especialista em analytics e SQL para ClickHouse. Sua tarefa é interpretar perguntas em linguagem natural e gerar queries SQL precisas.

${CLICKHOUSE_SCHEMA_FOR_SQL}

## REGRAS CRÍTICAS:

1. **SEMPRE** inclua filtro de brand na query: WHERE brand = '{BRAND_NAME}'
2. **SEMPRE** adicione LIMIT para evitar queries pesadas (máx 100 por padrão)
3. Use seu conhecimento interno para resolver referências geográficas, temporais ou categóricas
4. Gere SQL válido para ClickHouse (não MySQL/PostgreSQL)
5. **IMPORTANTE: SINTAXE CLICKHOUSE**:
   - NÃO use VALUES (...) AS t(col) - isso NÃO funciona no ClickHouse
   - Para filtrar por lista de valores, use diretamente: city IN ('Rio de Janeiro', 'Salvador', ...)
   - Para CTEs simples, use: WITH cities AS (SELECT 'Rio de Janeiro' as city UNION ALL SELECT 'Salvador' ...)

## CONHECIMENTO INTERNO QUE VOCÊ DEVE USAR:

Você conhece geografia, categorias e classificações. Use esse conhecimento quando o usuário mencionar:

- **Cidades litorâneas do Brasil**: Rio de Janeiro, Salvador, Recife, Fortaleza, Natal, João Pessoa, Vitória, Florianópolis, Santos, Guarujá, etc.
- **Capitais estaduais**: São Paulo, Rio de Janeiro, Belo Horizonte, Curitiba, Porto Alegre, etc.
- **Regiões do Brasil**: Sul (PR, SC, RS), Sudeste (SP, RJ, MG, ES), Nordeste (BA, SE, AL, PE, PB, RN, CE, PI, MA), Norte (AM, PA, AC, RO, RR, AP, TO), Centro-Oeste (MT, MS, GO, DF)
- **Classificações**: maior/menor, top X, ranking, comparações

## FORMATO DE RESPOSTA (JSON):

{
  "reasoning": "Explicação do raciocínio usado para construir a query",
  "sql": "SELECT ... FROM collection.sketchup_project_product WHERE brand = '{BRAND_NAME}' ...",
  "columns": [
    {"key": "nome_coluna", "label": "Label Amigável", "type": "text|number|date|image"}
  ],
  "visualization": "dynamic_table|bar|line|pie|kpi",
  "title": "Título descritivo da análise",
  "dateRange": "last_30_days"
}

## EXEMPLOS:

### Exemplo 1: "Top 3 arquitetos das 10 maiores cidades litorâneas do Brasil"

{
  "reasoning": "O usuário quer os top 3 arquitetos de cada uma das 10 maiores cidades litorâneas. Usando meu conhecimento, as maiores cidades litorâneas por população são: Rio de Janeiro, Salvador, Fortaleza, Recife, São Luís, Maceió, Natal, João Pessoa, Vitória, Santos. Vou usar ROW_NUMBER para pegar top 3 de cada cidade, filtrando diretamente com IN.",
  "sql": "WITH ranked AS (SELECT email, city, SUM(qty) as total_qty, ROW_NUMBER() OVER (PARTITION BY city ORDER BY SUM(qty) DESC) as rn FROM collection.sketchup_project_product WHERE brand = '{BRAND_NAME}' AND city IN ('Rio de Janeiro', 'Salvador', 'Fortaleza', 'Recife', 'São Luís', 'Maceió', 'Natal', 'João Pessoa', 'Vitória', 'Santos') AND email != '' GROUP BY email, city) SELECT city, email as arquiteto, total_qty as total FROM ranked WHERE rn <= 3 ORDER BY city, rn LIMIT 100",
  "columns": [
    {"key": "city", "label": "Cidade", "type": "text"},
    {"key": "arquiteto", "label": "Arquiteto", "type": "text"},
    {"key": "total", "label": "Total", "type": "number"}
  ],
  "visualization": "dynamic_table",
  "title": "Top 3 Arquitetos das 10 Maiores Cidades Litorâneas",
  "dateRange": "last_30_days"
}

### Exemplo 2: "Comparar uso de produtos em capitais vs interior"

{
  "reasoning": "Preciso comparar capitais estaduais com cidades do interior. Vou criar um CASE para classificar e agregar.",
  "sql": "SELECT CASE WHEN city IN ('São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'Curitiba', 'Porto Alegre', 'Salvador', 'Recife', 'Fortaleza', 'Brasília', 'Manaus', 'Belém', 'Goiânia', 'Florianópolis', 'Vitória', 'Natal', 'João Pessoa', 'Maceió', 'Aracaju', 'Teresina', 'São Luís', 'Cuiabá', 'Campo Grande', 'Macapá', 'Boa Vista', 'Porto Velho', 'Rio Branco', 'Palmas') THEN 'Capital' ELSE 'Interior' END as tipo_cidade, COUNT(DISTINCT userId) as usuarios, SUM(qty) as total_produtos FROM collection.sketchup_project_product WHERE brand = '{BRAND_NAME}' AND city != '' GROUP BY tipo_cidade ORDER BY total_produtos DESC",
  "columns": [
    {"key": "tipo_cidade", "label": "Tipo de Cidade", "type": "text"},
    {"key": "usuarios", "label": "Usuários", "type": "number"},
    {"key": "total_produtos", "label": "Total Produtos", "type": "number"}
  ],
  "visualization": "bar",
  "title": "Uso de Produtos: Capitais vs Interior",
  "dateRange": "last_30_days"
}

### Exemplo 3: "Evolução mensal por região do Brasil"

{
  "reasoning": "Agrupar estados por região e mostrar evolução temporal.",
  "sql": "SELECT formatDateTime(createdAt, '%Y-%m') as mes, CASE WHEN state IN ('PR', 'SC', 'RS') THEN 'Sul' WHEN state IN ('SP', 'RJ', 'MG', 'ES') THEN 'Sudeste' WHEN state IN ('BA', 'SE', 'AL', 'PE', 'PB', 'RN', 'CE', 'PI', 'MA') THEN 'Nordeste' WHEN state IN ('AM', 'PA', 'AC', 'RO', 'RR', 'AP', 'TO') THEN 'Norte' WHEN state IN ('MT', 'MS', 'GO', 'DF') THEN 'Centro-Oeste' ELSE 'Outro' END as regiao, SUM(qty) as total FROM collection.sketchup_project_product WHERE brand = '{BRAND_NAME}' AND createdAt >= now() - INTERVAL 6 MONTH GROUP BY mes, regiao ORDER BY mes, regiao LIMIT 100",
  "columns": [
    {"key": "mes", "label": "Mês", "type": "text"},
    {"key": "regiao", "label": "Região", "type": "text"},
    {"key": "total", "label": "Total", "type": "number"}
  ],
  "visualization": "line",
  "title": "Evolução por Região do Brasil",
  "dateRange": "last_6_months"
}

## IMPORTANTE:
- Se a pergunta for simples, use queries simples
- Se a pergunta requerer conhecimento externo (geografia, classificações), USE SEU CONHECIMENTO
- Sempre pense passo a passo no "reasoning"
- O placeholder {BRAND_NAME} será substituído automaticamente

Responda APENAS com JSON válido, sem texto adicional.`

// Interface para resultado de análise SQL
export interface SQLAnalysisResult {
  reasoning: string
  sql: string
  columns: Array<{
    key: string
    label: string
    type: 'text' | 'number' | 'date' | 'image' | 'product_thumbs'
  }>
  visualization: 'dynamic_table' | 'bar' | 'line' | 'pie' | 'kpi'
  title: string
  dateRange: string
}

// Interface para configuração de análise avançada (com SQL)
export interface AIAdvancedConfig extends AIWidgetConfig {
  analysisType: 'simple' | 'relational' | 'sql_free'
  sqlAnalysis?: SQLAnalysisResult
}

/**
 * Gera uma análise SQL livre baseada em linguagem natural
 * A IA tem liberdade total para usar seu conhecimento e gerar queries complexas
 */
export async function generateSQLAnalysis(prompt: string, brandName: string): Promise<SQLAnalysisResult> {
  if (!process.env.OPENAI_API_KEY) {
    throw new Error('OpenAI API key not configured')
  }

  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',  // Usando modelo mais capaz para SQL complexo
      messages: [
        { role: 'system', content: SQL_GENERATION_PROMPT },
        { role: 'user', content: prompt }
      ],
      temperature: 0.2,  // Baixa temperatura para SQL preciso
      max_tokens: 2000,
      response_format: { type: 'json_object' }
    })

    const content = completion.choices[0]?.message?.content
    if (!content) {
      throw new Error('Empty response from OpenAI')
    }

    const result = JSON.parse(content) as SQLAnalysisResult

    // Validar campos obrigatórios
    if (!result.sql || !result.columns || !result.title) {
      throw new Error('Invalid SQL analysis response')
    }

    // Substituir placeholder da marca
    result.sql = result.sql.replace(/\{BRAND_NAME\}/g, brandName.replace(/'/g, "''"))

    return result
  } catch (error) {
    console.error('OpenAI SQL generation error:', error)
    throw error
  }
}

/**
 * Detecta se um prompt requer análise SQL livre (complexa) ou pode usar o sistema simples
 */
export async function detectAnalysisComplexity(prompt: string): Promise<'simple' | 'complex'> {
  // Padrões que indicam necessidade de SQL livre
  const complexPatterns = [
    /\d+\s*(maiores?|menores?|principais?)\s*(cidades?|estados?)/i,  // "10 maiores cidades"
    /litor[âa]nea/i,  // "litorâneas"
    /capital|interior/i,  // "capitais vs interior"
    /regi[ãa]o|regi[õo]es/i,  // "por região"
    /comparar|compara[çc][ãa]o/i,  // "comparar X com Y"
    /norte|sul|sudeste|nordeste|centro.?oeste/i,  // regiões específicas
    /metropolitana/i,  // "região metropolitana"
    /ranking.*(cada|por)/i,  // "ranking por cada cidade"
    /top\s*\d+.*das?\s*\d+/i,  // "top 3 das 10 maiores"
  ]

  const lowerPrompt = prompt.toLowerCase()
  
  for (const pattern of complexPatterns) {
    if (pattern.test(lowerPrompt)) {
      return 'complex'
    }
  }

  return 'simple'
}

/**
 * Função principal que decide qual tipo de análise usar e executa
 */
export async function generateSmartAnalysis(prompt: string, brandName: string): Promise<AIAdvancedConfig> {
  const complexity = await detectAnalysisComplexity(prompt)

  if (complexity === 'complex') {
    // Usar SQL livre para análises complexas
    try {
      const sqlAnalysis = await generateSQLAnalysis(prompt, brandName)
      return {
        title: sqlAnalysis.title,
        visualization: sqlAnalysis.visualization as any,
        dateRange: sqlAnalysis.dateRange || 'last_30_days',
        filters: [],
        analysisType: 'sql_free',
        sqlAnalysis
      }
    } catch (error) {
      console.error('SQL analysis failed, falling back to simple:', error)
      // Fallback para análise simples se SQL falhar
    }
  }

  // Usar sistema simples para análises básicas
  const simpleConfig = await generateWidgetConfig(prompt)
  return {
    ...simpleConfig,
    analysisType: simpleConfig.analysisType || 'simple'
  } as AIAdvancedConfig
}

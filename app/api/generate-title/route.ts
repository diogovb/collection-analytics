import { NextResponse } from 'next/server'
import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
})

export async function POST(request: Request) {
  try {
    const config = await request.json()

    // Fallback se não houver métrica
    if (!config.metric) {
      return NextResponse.json({ title: 'Nova Análise' })
    }

    // Check if API key is configured
    if (!process.env.OPENAI_API_KEY) {
      console.warn('OpenAI API key not configured, using fallback title')
      return NextResponse.json({ title: generateFallbackTitle(config) })
    }

    const prompt = `Você é um assistente que cria títulos curtos e criativos para dashboards de analytics.

Gere um título em português brasileiro para uma análise com estas configurações:
- Métrica: ${config.metricLabel}
- Agrupamento: ${config.dimensionLabel}
- Período: ${config.dateRangeLabel}
- Visualização: ${config.visualization}
${config.filters?.length > 0 ? `- Filtros: ${config.filters.map((f: any) => `${f.fieldLabel} ${f.mode === 'exclude' ? 'excluindo' : ''} "${f.values.join(', ')}"`).join(', ')}` : ''}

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

    let title = completion.choices[0]?.message?.content?.trim()
    
    if (!title) {
      return NextResponse.json({ title: generateFallbackTitle(config) })
    }

    // Remove aspas do início e fim se existirem
    title = title.replace(/^["']|["']$/g, '')

    return NextResponse.json({ title })
  } catch (error) {
    console.error('Error generating title:', error)
    return NextResponse.json({ title: 'Nova Análise' }, { status: 500 })
  }
}

function generateFallbackTitle(config: any): string {
  let title = config.metricLabel || 'Análise'
  
  if (config.dimension !== 'none' && config.dimensionLabel) {
    title += ` por ${config.dimensionLabel}`
  }
  
  if (config.filters?.length > 0) {
    const firstFilter = config.filters[0]
    if (firstFilter.values?.length === 1) {
      title += ` - ${firstFilter.values[0]}`
    }
  }
  
  return title
}


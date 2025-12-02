'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Sparkles, Loader2, Check, Edit3, BarChart3, Users, DollarSign, Package, Calendar, MapPin, Hash, LineChart, PieChart, Table2, Zap, Code2, Play, CheckCircle2, XCircle } from 'lucide-react'
import { generateWidgetConfig, generateSmartAnalysis, AIWidgetConfig, AIAdvancedConfig } from '@/lib/ai'
import { testFreeformSQL } from '@/lib/analytics'
import { cn } from '@/lib/utils'

interface AIAssistantProps {
  isOpen: boolean
  onClose: () => void
  onApply: (config: AIWidgetConfig | AIAdvancedConfig) => void
  onEdit: (config: AIWidgetConfig | AIAdvancedConfig) => void
  brandName?: string  // Nome da marca para SQL livre
}

const EXAMPLE_PROMPTS = [
  { text: 'Quantos projetos foram criados nos últimos 30 dias?', type: 'simple' as const },
  { text: 'Quais são os produtos mais usados?', type: 'simple' as const },
  { text: 'Como está a evolução mensal de usuários?', type: 'simple' as const },
]

const ADVANCED_EXAMPLE_PROMPTS = [
  { text: 'Top 3 arquitetos das 10 maiores cidades litorâneas do Brasil', type: 'advanced' as const },
  { text: 'Ranking de produtos por região (Sul, Sudeste, Nordeste)', type: 'advanced' as const },
  { text: 'Arquitetos com mais de 5 projetos e seus produtos favoritos', type: 'advanced' as const },
  { text: 'Evolução de uso por categoria nas capitais brasileiras', type: 'advanced' as const },
]

const METRIC_LABELS: Record<string, { label: string; icon: any }> = {
  count_projects: { label: 'Total de Projetos', icon: BarChart3 },
  count_users: { label: 'Usuários Únicos', icon: Users },
  sum_total: { label: 'Receita Real', icon: DollarSign },
  sum_projection: { label: 'Receita Projetada', icon: DollarSign },
  product_count: { label: 'Volume de Produtos', icon: Package },
  unique_products: { label: 'Produtos Únicos', icon: Package },
  avg_price: { label: 'Preço Médio', icon: DollarSign },
  avg_category_price: { label: 'Preço Médio Categoria', icon: DollarSign },
}

const DIMENSION_LABELS: Record<string, { label: string; icon: any }> = {
  none: { label: 'Nenhuma (KPI)', icon: Hash },
  createdAt: { label: 'Tempo (Mês)', icon: Calendar },
  state: { label: 'Estado', icon: MapPin },
  city: { label: 'Cidade', icon: MapPin },
  productTitle: { label: 'Produto', icon: Package },
  categoryName: { label: 'Categoria', icon: Package },
  name: { label: 'Arquiteto', icon: Users },
  email: { label: 'Arquiteto', icon: Users },
  assetType: { label: 'Tipo de Asset', icon: Package },
}

const VIZ_LABELS: Record<string, { label: string; icon: any }> = {
  kpi: { label: 'Número', icon: Hash },
  bar: { label: 'Barras', icon: BarChart3 },
  line: { label: 'Linha', icon: LineChart },
  pie: { label: 'Pizza', icon: PieChart },
  table: { label: 'Tabela', icon: Table2 },
  custom_table: { label: 'Tabela Customizada', icon: Table2 },
  relational_table: { label: 'Tabela Relacional', icon: Table2 },
  dynamic_table: { label: 'Tabela Inteligente', icon: Zap },
}

const DATE_LABELS: Record<string, string> = {
  last_7_days: 'Últimos 7 dias',
  last_30_days: 'Últimos 30 dias',
  last_90_days: 'Últimos 90 dias',
  this_month: 'Este mês',
  all_time: 'Todo o período',
}

const FILTER_LABELS: Record<string, string> = {
  city: 'Cidade',
  state: 'Estado',
  productTitle: 'Produto',
  categoryName: 'Categoria',
  name: 'Arquiteto',
  assetType: 'Tipo de Asset',
}

export function AIAssistant({ isOpen, onClose, onApply, onEdit, brandName, brandId }: AIAssistantProps & { brandId?: string }) {
  const [prompt, setPrompt] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [result, setResult] = useState<AIAdvancedConfig | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingMessage, setLoadingMessage] = useState('Analisando...')
  
  // Estado para teste de SQL
  const [sqlTestState, setSqlTestState] = useState<'idle' | 'testing' | 'success' | 'error'>('idle')
  const [sqlTestError, setSqlTestError] = useState<string | null>(null)
  
  // Função para testar o SQL antes de aplicar
  const handleTestSQL = async () => {
    if (!result?.sqlAnalysis?.sql || !brandId) return
    
    setSqlTestState('testing')
    setSqlTestError(null)
    
    try {
      await testFreeformSQL(brandId, result.sqlAnalysis.sql)
      setSqlTestState('success')
    } catch (err: any) {
      setSqlTestState('error')
      setSqlTestError(err.message || 'Erro ao testar SQL')
    }
  }

  const handleGenerate = async () => {
    if (!prompt.trim()) return

    setIsLoading(true)
    setError(null)
    setResult(null)
    setSqlTestState('idle')
    setSqlTestError(null)

    try {
      // Se tem brandName, usar análise inteligente com SQL livre
      if (brandName) {
        setLoadingMessage('Analisando complexidade...')
        const config = await generateSmartAnalysis(prompt, brandName)
        
        // Se for SQL livre, ajustar a visualização
        if (config.analysisType === 'sql_free' && config.sqlAnalysis) {
          setLoadingMessage('Gerando query inteligente...')
          // Mapear visualization para o tipo correto
          const vizMap: Record<string, AIWidgetConfig['visualization']> = {
            'dynamic_table': 'dynamic_table',
            'bar': 'bar',
            'line': 'line',
            'pie': 'pie',
            'kpi': 'kpi',
          }
          config.visualization = vizMap[config.sqlAnalysis.visualization] || 'dynamic_table'
        }
        
        setResult(config)
      } else {
        // Fallback para análise simples se não tem brandName
        setLoadingMessage('Gerando análise...')
        const config = await generateWidgetConfig(prompt)
        setResult({ ...config, analysisType: config.analysisType || 'simple' } as AIAdvancedConfig)
      }
    } catch (err: any) {
      setError(err.message || 'Erro ao processar sua pergunta. Tente novamente.')
      console.error(err)
    } finally {
      setIsLoading(false)
      setLoadingMessage('Analisando...')
    }
  }

  const handleApply = () => {
    if (result) {
      onApply(result)
      handleClose()
    }
  }

  const handleEdit = () => {
    if (result) {
      onEdit(result)
      handleClose()
    }
  }

  const handleClose = () => {
    setPrompt('')
    setResult(null)
    setError(null)
    onClose()
  }

  const handleExampleClick = (example: string) => {
    setPrompt(example)
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[600px] bg-card max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            Assistente IA
          </DialogTitle>
          <DialogDescription>
            Descreva o que você quer analisar em linguagem natural
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 overflow-y-auto flex-1 pr-2">
          {/* Input */}
          <div className="space-y-2">
            <div className="ai-input-wrapper">
              <Textarea
                placeholder="Ex: Quantos usuários usaram meus produtos nos últimos 30 dias?"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleGenerate()
                  }
                }}
                className="min-h-[100px] bg-background/50 resize-none"
                disabled={isLoading}
              />
            </div>
            
            {/* Example prompts */}
            {!result && (
              <div className="space-y-3">
                {/* Prompts simples */}
                <div>
                  <p className="text-xs text-muted-foreground mb-1.5">Exemplos básicos:</p>
                  <div className="flex flex-wrap gap-2">
                    {EXAMPLE_PROMPTS.map((example, i) => (
                      <button
                        key={i}
                        onClick={() => handleExampleClick(example.text)}
                        className="text-xs px-2 py-1 rounded-md bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        {example.text}
                      </button>
                    ))}
                  </div>
                </div>
                
                {/* Prompts avançados */}
                <div>
                  <p className="text-xs text-muted-foreground mb-1.5 flex items-center gap-1">
                    <Zap className="w-3 h-3 text-amber-400" />
                    Análises inteligentes (IA usa conhecimento próprio):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {ADVANCED_EXAMPLE_PROMPTS.map((example, i) => (
                      <button
                        key={i}
                        onClick={() => handleExampleClick(example.text)}
                        className="text-xs px-2 py-1 rounded-md bg-amber-500/10 text-amber-300/80 hover:bg-amber-500/20 hover:text-amber-300 transition-colors border border-amber-500/20"
                      >
                        {example.text}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Generate button */}
          {!result && (
            <Button
              onClick={handleGenerate}
              disabled={!prompt.trim() || isLoading}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground border-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {loadingMessage}
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 mr-2" />
                  Gerar Análise
                </>
              )}
            </Button>
          )}

          {/* Error */}
          {error && (
            <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
              {error}
            </div>
          )}

          {/* Result */}
          {result && (
            <div className="space-y-4 animate-fade-in">
              {/* Title */}
              <div className="p-4 rounded-lg bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20">
                <h3 className="font-semibold text-foreground mb-1 break-words">{result.title}</h3>
                {result.explanation && (
                  <p className="text-sm text-muted-foreground">{result.explanation}</p>
                )}
              </div>

              {/* Config summary */}
              {result.analysisType === 'sql_free' && result.sqlAnalysis ? (
                // Layout para análise SQL livre
                <div className="space-y-3">
                  {/* Badge de análise inteligente */}
                  <div className="p-3 rounded-lg bg-gradient-to-r from-purple-500/10 to-pink-500/10 border border-purple-500/20">
                    <div className="flex items-center gap-2 mb-2">
                      <Zap className="w-4 h-4 text-purple-400" />
                      <span className="text-xs text-purple-400 font-medium uppercase tracking-wider">Análise Inteligente</span>
                    </div>
                    <p className="text-sm text-muted-foreground break-words">
                      {result.sqlAnalysis.reasoning}
                    </p>
                  </div>
                  
                  {/* Colunas que serão geradas */}
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                    <div className="text-xs text-muted-foreground mb-2">Colunas da Análise</div>
                    <div className="flex flex-wrap gap-1.5">
                      {result.sqlAnalysis.columns.map((col, i) => (
                        <span 
                          key={i}
                          className={cn(
                            "text-xs px-2 py-1 rounded-md border",
                            col.type === 'number' ? "bg-amber-500/10 border-amber-500/20 text-amber-400" :
                            col.type === 'image' ? "bg-pink-500/10 border-pink-500/20 text-pink-400" :
                            "bg-muted border-border text-foreground"
                          )}
                        >
                          {col.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {/* Visualization */}
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                      <div className="text-xs text-muted-foreground mb-1">Visualização</div>
                      <div className="flex items-center gap-2">
                        {VIZ_LABELS[result.sqlAnalysis.visualization] && (
                          <>
                            {(() => {
                              const Icon = VIZ_LABELS[result.sqlAnalysis!.visualization].icon
                              return <Icon className="w-4 h-4 text-purple-400" />
                            })()}
                            <span className="text-sm font-medium">{VIZ_LABELS[result.sqlAnalysis.visualization].label}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Date Range */}
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                      <div className="text-xs text-muted-foreground mb-1">Período</div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-amber-400" />
                        <span className="text-sm font-medium">{DATE_LABELS[result.dateRange] || result.dateRange}</span>
                      </div>
                    </div>
                  </div>
                  
                  {/* SQL Preview (colapsável) com botão de teste */}
                  <details className="group" open>
                    <summary className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer hover:text-foreground transition-colors">
                      <Code2 className="w-3 h-3" />
                      <span>Ver SQL gerado</span>
                    </summary>
                    <div className="mt-2 space-y-2">
                      <pre className="p-2 rounded bg-black/50 text-xs text-green-400 overflow-x-auto max-h-32 whitespace-pre-wrap break-all">
                        {result.sqlAnalysis.sql}
                      </pre>
                      
                      {/* Botão de teste e resultado */}
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleTestSQL}
                          disabled={sqlTestState === 'testing' || !brandId}
                          className={cn(
                            "text-xs",
                            sqlTestState === 'success' && "border-green-500/50 text-green-400",
                            sqlTestState === 'error' && "border-red-500/50 text-red-400"
                          )}
                        >
                          {sqlTestState === 'testing' ? (
                            <>
                              <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                              Testando...
                            </>
                          ) : sqlTestState === 'success' ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 mr-1" />
                              SQL Válido!
                            </>
                          ) : sqlTestState === 'error' ? (
                            <>
                              <XCircle className="w-3 h-3 mr-1" />
                              Erro no SQL
                            </>
                          ) : (
                            <>
                              <Play className="w-3 h-3 mr-1" />
                              Testar SQL
                            </>
                          )}
                        </Button>
                        
                        {sqlTestState === 'success' && (
                          <span className="text-xs text-green-400">A consulta executou com sucesso!</span>
                        )}
                      </div>
                      
                      {/* Mensagem de erro do teste */}
                      {sqlTestState === 'error' && sqlTestError && (
                        <div className="p-2 rounded bg-red-500/10 border border-red-500/20 text-xs text-red-400">
                          {sqlTestError}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
              ) : result.analysisType === 'relational' ? (
                // Layout para análise relacional
                <div className="space-y-3">
                  {/* Info de análise relacional */}
                  <div className="p-3 rounded-lg bg-gradient-to-r from-amber-500/10 to-purple-500/10 border border-amber-500/20">
                    <div className="text-xs text-amber-400 mb-2 font-medium uppercase tracking-wider">Análise Relacional</div>
                    <div className="grid grid-cols-3 gap-2 text-sm">
                      <div>
                        <span className="text-muted-foreground">Primário:</span>
                        <span className="ml-1 font-medium">{DIMENSION_LABELS[result.primaryDimension || '']?.label || result.primaryDimension}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Secundário:</span>
                        <span className="ml-1 font-medium">{DIMENSION_LABELS[result.secondaryDimension || '']?.label || result.secondaryDimension}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Limite:</span>
                        <span className="ml-1 font-medium">Top {result.primaryLimit || 3}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3">
                    {/* Visualization */}
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                      <div className="text-xs text-muted-foreground mb-1">Visualização</div>
                      <div className="flex items-center gap-2">
                        <Table2 className="w-4 h-4 text-purple-400" />
                        <span className="text-sm font-medium">Tabela Relacional</span>
                      </div>
                    </div>

                    {/* Date Range */}
                    <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                      <div className="text-xs text-muted-foreground mb-1">Período</div>
                      <div className="flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-amber-400" />
                        <span className="text-sm font-medium">{DATE_LABELS[result.dateRange]}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                // Layout padrão
                <div className="grid grid-cols-2 gap-3">
                  {/* Metric */}
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                    <div className="text-xs text-muted-foreground mb-1">Métrica</div>
                    <div className="flex items-center gap-2">
                      {result.metric && METRIC_LABELS[result.metric] && (
                        <>
                          {(() => {
                            const Icon = METRIC_LABELS[result.metric!].icon
                            return <Icon className="w-4 h-4 text-amber-400" />
                          })()}
                          <span className="text-sm font-medium">{METRIC_LABELS[result.metric!].label}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Dimension */}
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                    <div className="text-xs text-muted-foreground mb-1">Agrupamento</div>
                    <div className="flex items-center gap-2">
                      {result.dimension && DIMENSION_LABELS[result.dimension] && (
                        <>
                          {(() => {
                            const Icon = DIMENSION_LABELS[result.dimension!].icon
                            return <Icon className="w-4 h-4 text-green-400" />
                          })()}
                          <span className="text-sm font-medium">{DIMENSION_LABELS[result.dimension!].label}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Visualization */}
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                    <div className="text-xs text-muted-foreground mb-1">Visualização</div>
                    <div className="flex items-center gap-2">
                      {VIZ_LABELS[result.visualization] && (
                        <>
                          {(() => {
                            const Icon = VIZ_LABELS[result.visualization].icon
                            return <Icon className="w-4 h-4 text-purple-400" />
                          })()}
                          <span className="text-sm font-medium">{VIZ_LABELS[result.visualization].label}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Date Range */}
                  <div className="p-3 rounded-lg bg-muted/30 border border-border/50">
                    <div className="text-xs text-muted-foreground mb-1">Período</div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-amber-400" />
                      <span className="text-sm font-medium">{DATE_LABELS[result.dateRange]}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Filters - Show if any filters were detected */}
              {result.filters && result.filters.length > 0 && (
                <div className="p-3 rounded-lg bg-gradient-to-br from-amber-500/10 to-orange-500/10 border border-amber-500/20">
                  <div className="flex items-center gap-2 mb-2">
                    <MapPin className="w-4 h-4 text-amber-400" />
                    <span className="text-xs font-medium text-amber-400 uppercase tracking-wider">Filtros Aplicados</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {result.filters.map((filter, index) => (
                      <div 
                        key={index} 
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/30"
                      >
                        <span className="text-xs text-amber-300">{FILTER_LABELS[filter.field] || filter.field}:</span>
                        <span className="text-xs font-medium text-foreground">{filter.value.join(', ')}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={handleEdit}
                  className="flex-1"
                >
                  <Edit3 className="w-4 h-4 mr-2" />
                  Editar
                </Button>
                <Button
                  onClick={handleApply}
                  className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground border-0"
                >
                  <Check className="w-4 h-4 mr-2" />
                  Aplicar
                </Button>
              </div>

              {/* Reset */}
              <button
                onClick={() => {
                  setResult(null)
                  setPrompt('')
                }}
                className="w-full text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Fazer outra pergunta
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}



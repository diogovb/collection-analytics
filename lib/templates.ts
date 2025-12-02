export interface TemplateWidget {
  title: string
  metric: string
  dimension: string
  visualization: 'kpi' | 'bar' | 'line' | 'table' | 'pie' | 'custom_table'
  dateRange: string
  filters?: any[]
  columns?: string[]  // Para custom_table
  position: { x: number; y: number; w: number; h: number }
}

export interface Template {
  id: string
  name: string
  description: string
  iconName: 'BarChart3' | 'Package' | 'MapPin' | 'Users'
  color: 'cyan' | 'emerald' | 'purple' | 'amber'
  widgets: TemplateWidget[]
  previewWidgets: string[]
}

export const TEMPLATES: Template[] = [
  {
    id: 'overview',
    name: 'Visão Geral',
    description: 'Dashboard completo com KPIs principais, evolução temporal e top produtos',
    iconName: 'BarChart3',
    color: 'cyan',
    previewWidgets: ['Projetos', 'Usuários', 'Receita', 'Evolução'],
    widgets: [
      {
        title: 'Total de Projetos',
        metric: 'count_projects',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 0, y: 0, w: 3, h: 2 }
      },
      {
        title: 'Usuários Ativos',
        metric: 'count_users',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 3, y: 0, w: 3, h: 2 }
      },
      {
        title: 'Receita Total',
        metric: 'sum_total',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 6, y: 0, w: 3, h: 2 }
      },
      {
        title: 'Volume de Produtos',
        metric: 'product_count',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 9, y: 0, w: 3, h: 2 }
      },
      {
        title: 'Evolução Mensal',
        metric: 'count_projects',
        dimension: 'createdAt',
        visualization: 'line',
        dateRange: 'last_90_days',
        position: { x: 0, y: 2, w: 8, h: 4 }
      },
      {
        title: 'Top 10 Produtos',
        metric: 'product_count',
        dimension: 'productTitle',
        visualization: 'bar',
        dateRange: 'last_30_days',
        position: { x: 8, y: 2, w: 4, h: 4 }
      }
    ]
  },
  {
    id: 'products',
    name: 'Performance de Produtos',
    description: 'Análise detalhada de produtos por receita, volume e categorias',
    iconName: 'Package',
    color: 'emerald',
    previewWidgets: ['Ranking', 'Categorias', 'Volume', 'Receita'],
    widgets: [
      {
        title: 'Produtos Únicos',
        metric: 'unique_products',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 0, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Volume Total',
        metric: 'product_count',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 4, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Receita Total',
        metric: 'sum_total',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 8, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Top Produtos por Volume',
        metric: 'product_count',
        dimension: 'productTitle',
        visualization: 'bar',
        dateRange: 'last_30_days',
        position: { x: 0, y: 2, w: 6, h: 4 }
      },
      {
        title: 'Receita por Categoria',
        metric: 'sum_total',
        dimension: 'categoryName',
        visualization: 'pie',
        dateRange: 'last_30_days',
        position: { x: 6, y: 2, w: 6, h: 4 }
      },
      {
        title: 'Detalhamento por Produto',
        metric: 'sum_total',
        dimension: 'productTitle',
        visualization: 'table',
        dateRange: 'last_30_days',
        position: { x: 0, y: 6, w: 12, h: 4 }
      }
    ]
  },
  {
    id: 'geography',
    name: 'Análise Geográfica',
    description: 'Distribuição de uso e receita por estado, cidade e região',
    iconName: 'MapPin',
    color: 'purple',
    previewWidgets: ['Estados', 'Cidades', 'Distribuição', 'Top Regiões'],
    widgets: [
      {
        title: 'Estados Ativos',
        metric: 'count_distinct_states',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 0, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Cidades Ativas',
        metric: 'count_distinct_cities',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 4, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Total de Usuários',
        metric: 'count_users',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 8, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Projetos por Estado',
        metric: 'count_projects',
        dimension: 'state',
        visualization: 'bar',
        dateRange: 'last_30_days',
        position: { x: 0, y: 2, w: 6, h: 4 }
      },
      {
        title: 'Usuários por Estado',
        metric: 'count_users',
        dimension: 'state',
        visualization: 'pie',
        dateRange: 'last_30_days',
        position: { x: 6, y: 2, w: 6, h: 4 }
      },
      {
        title: 'Top Cidades',
        metric: 'count_projects',
        dimension: 'city',
        visualization: 'table',
        dateRange: 'last_30_days',
        position: { x: 0, y: 6, w: 12, h: 4 }
      }
    ]
  },
  {
    id: 'users',
    name: 'Análise de Usuários',
    description: 'Performance e engajamento dos arquitetos e designers',
    iconName: 'Users',
    color: 'amber',
    previewWidgets: ['Usuários', 'Ativos', 'Top Arquitetos', 'Engajamento'],
    widgets: [
      {
        title: 'Total de Usuários',
        metric: 'count_users',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'all_time',
        position: { x: 0, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Novos Usuários (30 dias)',
        metric: 'count_users',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 4, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Média de Projetos/Usuário',
        metric: 'avg_projects_per_user',
        dimension: 'none',
        visualization: 'kpi',
        dateRange: 'last_30_days',
        position: { x: 8, y: 0, w: 4, h: 2 }
      },
      {
        title: 'Top Arquitetos por Projetos',
        metric: 'count_projects',
        dimension: 'email',
        visualization: 'bar',
        dateRange: 'last_30_days',
        position: { x: 0, y: 2, w: 6, h: 4 }
      },
      {
        title: 'Top Arquitetos por Receita',
        metric: 'sum_total',
        dimension: 'email',
        visualization: 'table',
        dateRange: 'last_30_days',
        position: { x: 6, y: 2, w: 6, h: 4 }
      }
    ]
  }
]

export interface QuickAnalysis {
  id: string
  question: string
  description: string
  iconName: 'BarChart3' | 'Users' | 'DollarSign' | 'Package' | 'TrendingUp' | 'MapPin'
  color: 'cyan' | 'emerald' | 'purple' | 'amber'
  config: {
    title: string
    metric: string
    dimension: string
    visualization: 'kpi' | 'bar' | 'line' | 'table' | 'pie' | 'custom_table'
    dateRange: string
    columns?: string[]  // Para custom_table
  }
}

export const QUICK_ANALYSES: QuickAnalysis[] = [
  {
    id: 'total-projects',
    question: 'Quantos projetos foram criados?',
    description: 'Total de projetos nos últimos 30 dias',
    iconName: 'BarChart3',
    color: 'cyan',
    config: {
      title: 'Total de Projetos',
      metric: 'count_projects',
      dimension: 'none',
      visualization: 'kpi',
      dateRange: 'last_30_days'
    }
  },
  {
    id: 'active-users',
    question: 'Quantos usuários estão ativos?',
    description: 'Usuários únicos com projetos recentes',
    iconName: 'Users',
    color: 'emerald',
    config: {
      title: 'Usuários Ativos',
      metric: 'count_users',
      dimension: 'none',
      visualization: 'kpi',
      dateRange: 'last_30_days'
    }
  },
  {
    id: 'revenue',
    question: 'Qual foi a receita total?',
    description: 'Soma de vendas nos últimos 30 dias',
    iconName: 'DollarSign',
    color: 'purple',
    config: {
      title: 'Receita Total',
      metric: 'sum_total',
      dimension: 'none',
      visualization: 'kpi',
      dateRange: 'last_30_days'
    }
  },
  {
    id: 'top-products',
    question: 'Quais são os produtos mais usados?',
    description: 'Ranking de produtos por volume',
    iconName: 'Package',
    color: 'amber',
    config: {
      title: 'Top Produtos',
      metric: 'product_count',
      dimension: 'productTitle',
      visualization: 'bar',
      dateRange: 'last_30_days'
    }
  },
  {
    id: 'growth',
    question: 'Como está a evolução mensal?',
    description: 'Tendência de projetos ao longo do tempo',
    iconName: 'TrendingUp',
    color: 'cyan',
    config: {
      title: 'Evolução de Projetos',
      metric: 'count_projects',
      dimension: 'createdAt',
      visualization: 'line',
      dateRange: 'last_90_days'
    }
  },
  {
    id: 'geography',
    question: 'Onde estão meus usuários?',
    description: 'Distribuição por estado',
    iconName: 'MapPin',
    color: 'emerald',
    config: {
      title: 'Usuários por Estado',
      metric: 'count_users',
      dimension: 'state',
      visualization: 'bar',
      dateRange: 'last_30_days'
    }
  }
]

export function getTemplateById(id: string): Template | undefined {
  return TEMPLATES.find(t => t.id === id)
}

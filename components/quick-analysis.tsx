'use client'

import { QuickAnalysis } from '@/lib/templates'
import { BarChart3, Users, DollarSign, Package, TrendingUp, MapPin } from 'lucide-react'

interface QuickAnalysisCardProps {
  analysis: QuickAnalysis
  onSelect: (analysis: QuickAnalysis) => void
}

const ICONS = {
  BarChart3,
  Users,
  DollarSign,
  Package,
  TrendingUp,
  MapPin,
}

const colorClasses = {
  cyan: {
    bg: 'bg-amber-500/10',
    border: 'hover:border-amber-500/30',
    text: 'text-amber-400',
    iconBg: 'bg-amber-500/20',
  },
  emerald: {
    bg: 'bg-green-500/10',
    border: 'hover:border-green-500/30',
    text: 'text-green-400',
    iconBg: 'bg-green-500/20',
  },
  purple: {
    bg: 'bg-purple-500/10',
    border: 'hover:border-purple-500/30',
    text: 'text-purple-400',
    iconBg: 'bg-purple-500/20',
  },
  amber: {
    bg: 'bg-orange-500/10',
    border: 'hover:border-orange-500/30',
    text: 'text-orange-400',
    iconBg: 'bg-orange-500/20',
  },
}

export function QuickAnalysisCard({ analysis, onSelect }: QuickAnalysisCardProps) {
  const colors = colorClasses[analysis.color]
  const Icon = ICONS[analysis.iconName]

  return (
    <button
      onClick={() => onSelect(analysis)}
      className={`quick-card group w-full text-left ${colors.border}`}
    >
      <div className={`quick-card-icon ${colors.iconBg}`}>
        <Icon className={`w-5 h-5 ${colors.text}`} />
      </div>
      <h4 className="font-medium text-foreground mb-1 group-hover:text-white transition-colors">
        {analysis.question}
      </h4>
      <p className="text-xs text-muted-foreground">
        {analysis.description}
      </p>
    </button>
  )
}

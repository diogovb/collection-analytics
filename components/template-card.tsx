'use client'

import { Template } from '@/lib/templates'
import { ArrowRight, BarChart3, Package, MapPin, Users } from 'lucide-react'

interface TemplateCardProps {
  template: Template
  onSelect: (template: Template) => void
  disabled?: boolean
}

const ICONS = {
  BarChart3,
  Package,
  MapPin,
  Users,
}

const colorClasses = {
  cyan: {
    bg: 'bg-amber-500/10',
    border: 'border-amber-500/20',
    text: 'text-amber-400',
    glow: 'group-hover:shadow-amber-500/20',
    iconBg: 'bg-amber-500/20',
  },
  emerald: {
    bg: 'bg-green-500/10',
    border: 'border-green-500/20',
    text: 'text-green-400',
    glow: 'group-hover:shadow-green-500/20',
    iconBg: 'bg-green-500/20',
  },
  purple: {
    bg: 'bg-purple-500/10',
    border: 'border-purple-500/20',
    text: 'text-purple-400',
    glow: 'group-hover:shadow-purple-500/20',
    iconBg: 'bg-purple-500/20',
  },
  amber: {
    bg: 'bg-orange-500/10',
    border: 'border-orange-500/20',
    text: 'text-orange-400',
    glow: 'group-hover:shadow-orange-500/20',
    iconBg: 'bg-orange-500/20',
  },
}

export function TemplateCard({ template, onSelect, disabled }: TemplateCardProps) {
  const colors = colorClasses[template.color]
  const Icon = ICONS[template.iconName]

  return (
    <button
      onClick={() => onSelect(template)}
      disabled={disabled}
      className={`group template-card w-full text-left transition-all duration-300 cursor-pointer ${
        disabled 
          ? 'opacity-50 cursor-not-allowed' 
          : `hover:shadow-lg ${colors.glow}`
      }`}
    >
      {/* Preview Area */}
      <div className="template-card-preview p-4">
        <div className="relative z-10 grid grid-cols-4 gap-2 opacity-60 group-hover:opacity-80 transition-opacity">
          {template.previewWidgets.map((widget, i) => (
            <div
              key={i}
              className={`h-8 rounded ${colors.bg} ${colors.border} border flex items-center justify-center`}
            >
              <span className={`text-[10px] font-medium ${colors.text}`}>{widget}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="p-5">
        <div className="flex items-start gap-4">
          <div className={`w-12 h-12 rounded-xl ${colors.iconBg} flex items-center justify-center flex-shrink-0`}>
            <Icon className={`w-6 h-6 ${colors.text}`} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground mb-1 group-hover:text-white transition-colors">
              {template.name}
            </h3>
            <p className="text-sm text-muted-foreground line-clamp-2">
              {template.description}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {template.widgets.length} widgets incluídos
          </span>
          <span className={`flex items-center gap-1 text-sm font-medium ${colors.text} opacity-0 group-hover:opacity-100 transition-opacity`}>
            Usar template
            <ArrowRight className="w-4 h-4" />
          </span>
        </div>
      </div>
    </button>
  )
}

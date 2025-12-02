'use client'

import { Template } from '@/lib/templates'
import { TEMPLATES } from '@/lib/templates'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { 
  FileText, 
  ArrowRight, 
  BarChart3, 
  Package, 
  MapPin, 
  Users,
  Sparkles,
  Plus
} from 'lucide-react'

interface NewReportModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreateBlank: () => void
  onSelectTemplate: (template: Template) => void
  isCreating?: boolean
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

export function NewReportModal({
  open,
  onOpenChange,
  onCreateBlank,
  onSelectTemplate,
  isCreating = false,
}: NewReportModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] xl:max-w-[1400px] bg-[#262626] border-border/50 p-0 gap-0 overflow-hidden">
        <DialogHeader className="p-6 pb-2">
          <DialogTitle className="text-xl font-semibold text-foreground flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            Novo Relatório
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Escolha como você quer começar
          </p>
        </DialogHeader>

        <div className="p-6 pt-4">
          {/* Horizontal cards grid */}
          <div className="grid grid-cols-5 gap-5">
            {/* Blank Report Card - with gradient border */}
            <button
              onClick={onCreateBlank}
              disabled={isCreating}
              className="group relative w-full text-left transition-all duration-300 cursor-pointer 
                disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-amber-500/30
                rounded-2xl p-[2px] bg-gradient-to-br from-amber-500 via-orange-500 to-amber-500
                hover:from-amber-400 hover:via-orange-400 hover:to-amber-400"
            >
              <div className="h-full rounded-[14px] bg-[#1f1f1f] overflow-hidden flex flex-col">
                {/* Preview Area */}
                <div className="h-[100px] bg-gradient-to-b from-[#262626] to-[#1f1f1f] p-4 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-xl border-2 border-dashed border-amber-500/40 
                    flex items-center justify-center group-hover:border-amber-400 group-hover:scale-110 transition-all">
                    <Plus className="w-7 h-7 text-amber-400/60 group-hover:text-amber-300 transition-colors" />
                  </div>
                </div>

                {/* Content */}
                <div className="p-4 flex-1 flex flex-col">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/30 to-orange-500/30 
                    flex items-center justify-center flex-shrink-0 border border-amber-500/30 mb-3">
                    <FileText className="w-5 h-5 text-amber-400" />
                  </div>
                  
                  <h3 className="font-semibold text-foreground group-hover:text-white transition-colors">
                    Em branco
                  </h3>
                  <p className="text-sm text-muted-foreground mt-1 flex-1">
                    Comece do zero
                  </p>

                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs text-amber-400/80 font-medium">
                      Recomendado
                    </span>
                    <ArrowRight className="w-4 h-4 text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                </div>
              </div>
            </button>

            {/* Template Cards */}
            {TEMPLATES.map((template) => {
              const colors = colorClasses[template.color]
              const Icon = ICONS[template.iconName]

              return (
                <button
                  key={template.id}
                  onClick={() => onSelectTemplate(template)}
                  disabled={isCreating}
                  className={`group w-full text-left transition-all duration-300 cursor-pointer 
                    disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg ${colors.glow}
                    rounded-2xl overflow-hidden border border-white/5 hover:border-white/10
                    bg-gradient-to-b from-[#262626] to-[#1f1f1f] flex flex-col`}
                >
                  {/* Preview Area */}
                  <div className="h-[100px] bg-black/30 p-4 border-b border-white/5">
                    <div className="relative z-10 grid grid-cols-2 gap-2 opacity-60 group-hover:opacity-80 transition-opacity h-full">
                      {template.previewWidgets.map((widget, i) => (
                        <div
                          key={i}
                          className={`rounded-md ${colors.bg} ${colors.border} border flex items-center justify-center`}
                        >
                          <span className={`text-[10px] font-medium ${colors.text} truncate px-1`}>{widget}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-4 flex-1 flex flex-col">
                    <div className={`w-10 h-10 rounded-xl ${colors.iconBg} flex items-center justify-center flex-shrink-0 mb-3`}>
                      <Icon className={`w-5 h-5 ${colors.text}`} />
                    </div>
                    
                    <h3 className="font-semibold text-foreground group-hover:text-white transition-colors leading-tight">
                      {template.name}
                    </h3>
                    <p className="text-sm text-muted-foreground line-clamp-2 mt-1 flex-1">
                      {template.description}
                    </p>

                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        {template.widgets.length} widgets
                      </span>
                      <ArrowRight className={`w-4 h-4 ${colors.text} opacity-0 group-hover:opacity-100 transition-opacity`} />
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {isCreating && (
          <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center rounded-lg">
            <div className="flex items-center gap-3 text-foreground">
              <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              <span>Criando relatório...</span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

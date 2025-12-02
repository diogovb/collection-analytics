'use client'

import { FolderKanban, Users, Eye } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { StateRealtimeData } from '@/lib/realtime-analytics'
import { STATE_NAMES } from './constants'

interface StateHoverCardProps {
  state: string
  data: StateRealtimeData
  position: { x: number; y: number }
  onViewDetails: () => void
}

export function StateHoverCard({ state, data, position, onViewDetails }: StateHoverCardProps) {
  // Ajusta posição para não sair da tela
  const adjustedPosition = {
    x: position.x + 20,
    y: position.y - 10,
  }

  return (
    <div
      className="absolute pointer-events-auto"
      style={{
        left: adjustedPosition.x,
        top: adjustedPosition.y,
        transform: 'translateY(-50%)',
        zIndex: 9999,
        isolation: 'isolate',
      }}
    >
      <div className="rounded-xl p-4 min-w-[200px]" style={{ 
        backgroundColor: '#1f1f1f', 
        borderColor: 'rgba(255,255,255,0.15)', 
        borderWidth: 1, 
        borderStyle: 'solid',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8)',
      }}>
        {/* Header */}
        <div className="mb-3">
          <h3 className="text-lg font-semibold" style={{ color: '#f0f0f5' }}>
            {STATE_NAMES[state] || state}
          </h3>
          <span className="text-xs" style={{ color: '#71717a' }}>{state}</span>
        </div>

        {/* Stats */}
        <div className="space-y-2 mb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2" style={{ color: '#71717a' }}>
              <FolderKanban className="w-4 h-4" />
              <span className="text-sm">Projetos</span>
            </div>
            <span className="text-sm font-semibold" style={{ color: '#f0f0f5' }}>
              {data.projects.toLocaleString('pt-BR')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2" style={{ color: '#71717a' }}>
              <Users className="w-4 h-4" />
              <span className="text-sm">Usuários</span>
            </div>
            <span className="text-sm font-semibold" style={{ color: '#f0f0f5' }}>
              {data.users.toLocaleString('pt-BR')}
            </span>
          </div>
        </div>

        {/* Action */}
        <Button
          size="sm"
          onClick={(e) => {
            e.stopPropagation()
            onViewDetails()
          }}
          className="w-full hover:opacity-90"
          style={{ backgroundColor: '#FFC400', color: '#171717', border: 'none' }}
        >
          <Eye className="w-4 h-4 mr-2" />
          Ver mais
        </Button>
      </div>
    </div>
  )
}





'use client'

import { Clock } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { TimeRange } from '@/lib/realtime-analytics'

interface TimeRangeSelectProps {
  value: TimeRange
  onChange: (value: TimeRange) => void
}

const TIME_RANGE_OPTIONS: { value: TimeRange; label: string }[] = [
  { value: '1h', label: 'Última hora' },
  { value: '3h', label: 'Últimas 3 horas' },
  { value: '6h', label: 'Últimas 6 horas' },
  { value: '12h', label: 'Últimas 12 horas' },
  { value: '24h', label: 'Últimas 24 horas' },
  { value: '72h', label: 'Últimos 3 dias' },
]

export function TimeRangeSelect({ value, onChange }: TimeRangeSelectProps) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as TimeRange)}>
      <SelectTrigger className="w-[200px] bg-background/50 border-border/50">
        <Clock className="w-4 h-4 mr-2 text-muted-foreground" />
        <SelectValue placeholder="Selecione o período" />
      </SelectTrigger>
      <SelectContent>
        {TIME_RANGE_OPTIONS.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}







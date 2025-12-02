'use client'

import { useEffect, useState, useRef } from 'react'
import { MapContainer, GeoJSON, useMap } from 'react-leaflet'
import type { Layer, LeafletMouseEvent } from 'leaflet'
import type { Feature, GeoJsonObject } from 'geojson'
import type { StateRealtimeData } from '@/lib/realtime-analytics'
import 'leaflet/dist/leaflet.css'

interface BrazilMapProps {
  stateData: StateRealtimeData[]
  onStateHover: (state: string | null, data: StateRealtimeData | null, position: { x: number; y: number } | null) => void
  onStateClick: (state: string, data: StateRealtimeData) => void
  selectedState: string | null
}

// Escala de cores baseada na quantidade de projetos (tons âmbar)
function getColorByProjects(projects: number): string {
  if (projects === 0) return '#374151' // gray-700
  if (projects <= 5) return '#fde68a'  // amber-200
  if (projects <= 20) return '#fbbf24' // amber-400
  if (projects <= 50) return '#d97706' // amber-600
  return '#92400e' // amber-800
}

// Nomes dos estados
const STATE_NAMES: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia',
  CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo', GO: 'Goiás',
  MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais',
  PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí',
  RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul',
  RO: 'Rondônia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'São Paulo',
  SE: 'Sergipe', TO: 'Tocantins'
}

// Componente para ajustar os bounds do mapa com zoom extends
function MapBounds({ geojson }: { geojson: GeoJsonObject | null }) {
  const map = useMap()
  
  useEffect(() => {
    if (geojson) {
      // Bounds ajustados do Brasil para ocupar o máximo do espaço
      // Coordenadas precisas do território brasileiro com margem mínima
      map.fitBounds([
        [-33.75, -73.99], // SW - Sul (RS) e Oeste (Acre)
        [5.27, -34.79]    // NE - Norte (Roraima) e Leste (Paraíba)
      ], { 
        padding: [0, 0], // Sem margem - o mapa vai ocupar tudo
        animate: false
      })
    }
  }, [map, geojson])
  
  return null
}

export function BrazilMap({ stateData, onStateHover, onStateClick, selectedState }: BrazilMapProps) {
  const [geojson, setGeojson] = useState<GeoJsonObject | null>(null)
  const geoJsonRef = useRef<L.GeoJSON | null>(null)

  // Carrega o GeoJSON dos estados
  useEffect(() => {
    fetch('/geojson/brazil-states.json')
      .then((res) => res.json())
      .then((data) => setGeojson(data))
      .catch((err) => console.error('Error loading GeoJSON:', err))
  }, [])

  // Cria um mapa de dados por estado
  const dataByState = new Map(stateData.map((d) => [d.state, d]))

  // Estilo de cada feature
  const getStyle = (feature: Feature | undefined) => {
    if (!feature?.properties) return {}
    
    const sigla = feature.properties.sigla
    const data = dataByState.get(sigla)
    const projects = data?.projects || 0
    const isSelected = selectedState === sigla

    return {
      fillColor: getColorByProjects(projects),
      weight: isSelected ? 3 : 1,
      opacity: 1,
      color: isSelected ? '#FFC400' : '#1f2937',
      fillOpacity: isSelected ? 0.9 : 0.7,
    }
  }

  // Handlers de evento para cada feature
  const onEachFeature = (feature: Feature, layer: Layer) => {
    const sigla = feature.properties?.sigla
    if (!sigla) return

    layer.on({
      mouseover: (e: LeafletMouseEvent) => {
        const data = dataByState.get(sigla) || { state: sigla, projects: 0, users: 0 }
        
        // Destaca o estado
        const target = e.target
        target.setStyle({
          weight: 2,
          color: '#FFC400',
          fillOpacity: 0.85,
        })
        target.bringToFront()

        // Notifica o hover com posição do mouse
        const rect = (e.originalEvent.target as HTMLElement)?.closest('.leaflet-container')?.getBoundingClientRect()
        if (rect) {
          onStateHover(sigla, data, {
            x: e.originalEvent.clientX - rect.left,
            y: e.originalEvent.clientY - rect.top,
          })
        }
      },
      mouseout: (e: LeafletMouseEvent) => {
        // Remove destaque se não for o estado selecionado
        if (selectedState !== sigla && geoJsonRef.current) {
          geoJsonRef.current.resetStyle(e.target)
        }
        onStateHover(null, null, null)
      },
      click: () => {
        const data = dataByState.get(sigla) || { state: sigla, projects: 0, users: 0 }
        onStateClick(sigla, data)
      },
    })
  }

  if (!geojson) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-background/50 rounded-xl">
        <div className="text-muted-foreground">Carregando mapa...</div>
      </div>
    )
  }

  return (
    <div className="w-full h-full rounded-xl overflow-hidden border border-border/50 relative">
      <MapContainer
        center={[-15.0, -54.0]}
        zoom={3.5}
        style={{ height: '100%', width: '100%', background: '#0f0f14' }}
        zoomControl={false}
        attributionControl={false}
        scrollWheelZoom={true}
        doubleClickZoom={false}
      >
        <MapBounds geojson={geojson} />
        <GeoJSON
          ref={geoJsonRef as any}
          data={geojson}
          style={getStyle}
          onEachFeature={onEachFeature}
        />
      </MapContainer>
      
      {/* Legenda */}
      <div className="absolute bottom-4 left-4 bg-background/90 backdrop-blur-sm rounded-lg p-3 border border-border/50 text-xs">
        <div className="font-medium text-foreground mb-2">Projetos</div>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-4 h-3 rounded" style={{ backgroundColor: '#374151' }} />
            <span className="text-muted-foreground">0</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-3 rounded" style={{ backgroundColor: '#fde68a' }} />
            <span className="text-muted-foreground">1-5</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-3 rounded" style={{ backgroundColor: '#fbbf24' }} />
            <span className="text-muted-foreground">6-20</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-3 rounded" style={{ backgroundColor: '#d97706' }} />
            <span className="text-muted-foreground">21-50</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-3 rounded" style={{ backgroundColor: '#92400e' }} />
            <span className="text-muted-foreground">50+</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// STATE_NAMES moved to constants.ts to avoid SSR issues


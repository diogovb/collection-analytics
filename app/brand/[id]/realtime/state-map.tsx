'use client'

import { useEffect, useState, useMemo } from 'react'
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from 'react-leaflet'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CityRealtimeData } from '@/lib/realtime-analytics'
import { STATE_NAMES } from './constants'
import 'leaflet/dist/leaflet.css'

interface StateMapProps {
  state: string
  cityData: CityRealtimeData[]
  onBack: () => void
  onCityClick: (city: string, data: CityRealtimeData) => void
  loading?: boolean
}

// Coordenadas centrais aproximadas de cada estado
const STATE_CENTERS: Record<string, [number, number]> = {
  AC: [-9.02, -70.81],
  AL: [-9.57, -36.78],
  AP: [1.41, -51.77],
  AM: [-3.47, -65.10],
  BA: [-12.96, -41.68],
  CE: [-5.20, -39.53],
  DF: [-15.83, -47.86],
  ES: [-19.19, -40.34],
  GO: [-15.98, -49.86],
  MA: [-5.42, -45.44],
  MT: [-12.64, -55.42],
  MS: [-20.51, -54.54],
  MG: [-18.10, -44.38],
  PA: [-3.79, -52.48],
  PB: [-7.28, -36.72],
  PR: [-24.89, -51.55],
  PE: [-8.38, -37.86],
  PI: [-6.60, -42.28],
  RJ: [-22.25, -42.66],
  RN: [-5.81, -36.59],
  RS: [-29.75, -53.25],
  RO: [-10.83, -63.34],
  RR: [1.99, -61.33],
  SC: [-27.45, -50.95],
  SP: [-22.19, -48.79],
  SE: [-10.57, -37.45],
  TO: [-9.46, -48.26],
}

// Zoom recomendado por estado (estados maiores precisam de zoom menor)
const STATE_ZOOM: Record<string, number> = {
  AC: 7, AL: 8, AP: 7, AM: 6, BA: 6, CE: 7, DF: 10, ES: 8, GO: 7,
  MA: 6, MT: 6, MS: 7, MG: 6, PA: 6, PB: 8, PR: 7, PE: 7, PI: 7,
  RJ: 8, RN: 8, RS: 7, RO: 7, RR: 7, SC: 8, SP: 7, SE: 9, TO: 7,
}

interface CityCoordinates {
  [cidade: string]: [number, number]
}

// Componente para ajustar o mapa ao estado
function MapController({ state }: { state: string }) {
  const map = useMap()
  
  useEffect(() => {
    const center = STATE_CENTERS[state] || [-15.77, -47.92]
    const zoom = STATE_ZOOM[state] || 7
    map.setView(center, zoom)
  }, [map, state])
  
  return null
}

// Função para calcular o tamanho do círculo baseado em projetos
function getCircleRadius(projects: number, maxProjects: number): number {
  const minRadius = 8
  const maxRadius = 30
  if (maxProjects === 0) return minRadius
  const ratio = projects / maxProjects
  return minRadius + (maxRadius - minRadius) * Math.sqrt(ratio)
}

// Função para obter cor baseada em projetos (tons âmbar)
function getCircleColor(projects: number): string {
  if (projects <= 2) return '#fde68a'  // amber-200
  if (projects <= 10) return '#fbbf24' // amber-400
  if (projects <= 25) return '#d97706' // amber-600
  return '#92400e' // amber-800
}

export function StateMap({ state, cityData, onBack, onCityClick, loading = false }: StateMapProps) {
  const [cityCoordinates, setCityCoordinates] = useState<CityCoordinates>({})

  // Carrega coordenadas das cidades do arquivo JSON
  useEffect(() => {
    fetch('/geojson/brazil-cities.json')
      .then((res) => res.json())
      .then((data) => {
        const coords: CityCoordinates = {}
        for (const feature of data.features) {
          if (feature.properties.estado === state) {
            const [lng, lat] = feature.geometry.coordinates
            coords[feature.properties.nome] = [lat, lng]
          }
        }
        setCityCoordinates(coords)
      })
      .catch((err) => console.error('Error loading city coordinates:', err))
  }, [state])

  // Calcula o máximo de projetos para escala
  const maxProjects = useMemo(() => {
    return Math.max(...cityData.map((c) => c.projects), 1)
  }, [cityData])

  // Filtra cidades que têm coordenadas
  const citiesWithCoords = useMemo(() => {
    return cityData
      .map((city) => ({
        ...city,
        coordinates: cityCoordinates[city.city],
      }))
      .filter((city) => city.coordinates)
  }, [cityData, cityCoordinates])

  const center = STATE_CENTERS[state] || [-15.77, -47.92]
  const zoom = STATE_ZOOM[state] || 7

  return (
    <div className="w-full h-full rounded-xl overflow-hidden border border-border/50 relative">
      {/* Header com botão de voltar */}
      <div className="absolute top-4 left-4 z-[1000] flex items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onBack}
          className="bg-background/90 backdrop-blur-sm border-border/50"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Voltar ao Brasil
        </Button>
        <div className="bg-background/90 backdrop-blur-sm rounded-lg px-3 py-1.5 border border-border/50">
          <span className="text-sm font-medium text-foreground">
            {STATE_NAMES[state] || state}
          </span>
        </div>
      </div>

      {/* Loading overlay */}
      {loading && (
        <div className="absolute inset-0 z-[999] flex items-center justify-center bg-background/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            <span className="text-sm text-muted-foreground">Carregando cidades...</span>
          </div>
        </div>
      )}

      <MapContainer
        center={center}
        zoom={zoom}
        style={{ height: '100%', width: '100%', background: '#0f0f14' }}
        zoomControl={false}
        attributionControl={false}
        scrollWheelZoom={true}
      >
        <MapController state={state} />
        
        {/* Tile layer escuro */}
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        />

        {/* Círculos para cada cidade */}
        {citiesWithCoords.map((city) => (
          <CircleMarker
            key={city.city}
            center={city.coordinates!}
            radius={getCircleRadius(city.projects, maxProjects)}
            pathOptions={{
              fillColor: getCircleColor(city.projects),
              color: '#FFC400',
              weight: 2,
              opacity: 0.8,
              fillOpacity: 0.6,
            }}
            eventHandlers={{
              click: () => onCityClick(city.city, city),
            }}
          >
            <Popup>
              <div className="text-center" style={{ color: '#f0f0f5' }}>
                <div className="font-semibold" style={{ color: '#f0f0f5' }}>{city.city}</div>
                <div className="text-sm" style={{ color: '#a1a1aa' }}>
                  {city.projects} projeto{city.projects !== 1 ? 's' : ''} • {city.users} usuário{city.users !== 1 ? 's' : ''}
                </div>
                <button
                  onClick={() => onCityClick(city.city, city)}
                  className="mt-2 text-xs hover:underline"
                  style={{ color: '#fbbf24' }}
                >
                  Ver detalhes
                </button>
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      {/* Legenda */}
      <div className="absolute bottom-4 left-4 bg-background/90 backdrop-blur-sm rounded-lg p-3 border border-border/50 text-xs z-[1000]">
        <div className="font-medium text-foreground mb-2">Cidades</div>
        <div className="text-muted-foreground">
          Tamanho = quantidade de projetos
        </div>
        <div className="flex items-center gap-2 mt-2">
          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: '#fde68a' }} />
          <span className="text-muted-foreground">1-2</span>
          <div className="w-3 h-3 rounded-full ml-2" style={{ backgroundColor: '#fbbf24' }} />
          <span className="text-muted-foreground">3-10</span>
          <div className="w-3 h-3 rounded-full ml-2" style={{ backgroundColor: '#d97706' }} />
          <span className="text-muted-foreground">11+</span>
        </div>
      </div>

      {/* Info de cidades sem coordenadas */}
      {cityData.length > citiesWithCoords.length && (
        <div className="absolute bottom-4 right-4 bg-background/90 backdrop-blur-sm rounded-lg px-3 py-2 border border-border/50 text-xs z-[1000]">
          <span className="text-muted-foreground">
            {cityData.length - citiesWithCoords.length} cidade{cityData.length - citiesWithCoords.length !== 1 ? 's' : ''} não mapeada{cityData.length - citiesWithCoords.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}
    </div>
  )
}


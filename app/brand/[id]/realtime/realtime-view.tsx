'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { FolderKanban, Users, MapPinned, Loader2 } from 'lucide-react'
import { StateHoverCard } from './state-hover-card'
import { TimeRangeSelect } from './time-range-select'
import { StatePanel } from './state-panel'
import { STATE_NAMES } from './constants'
import {
  fetchRealtimeStateData,
  fetchRealtimeCityData,
  fetchRealtimeSummary,
  fetchAllProjects,
  fetchStateProjects,
  fetchCityProjects,
  fetchStatePeople,
  fetchCityPeople,
  type TimeRange,
  type StateRealtimeData,
  type CityRealtimeData,
  type RealtimeProject,
  type RealtimePerson,
} from '@/lib/realtime-analytics'

// Import dinâmico para evitar SSR com Leaflet
const BrazilMap = dynamic(() => import('./brazil-map').then((mod) => mod.BrazilMap), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-background/50 rounded-xl">
      <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
    </div>
  ),
})

const StateMap = dynamic(() => import('./state-map').then((mod) => mod.StateMap), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-background/50 rounded-xl">
      <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
    </div>
  ),
})

interface RealtimeViewProps {
  brandId: string
  brandName: string
}

interface HoverState {
  state: string
  data: StateRealtimeData
  position: { x: number; y: number }
}

export function RealtimeView({ brandId, brandName }: RealtimeViewProps) {
  // Time range state - gerenciado internamente
  const [timeRange, setTimeRange] = useState<TimeRange>('24h')
  
  // Estados de dados do mapa
  const [stateData, setStateData] = useState<StateRealtimeData[]>([])
  const [cityData, setCityData] = useState<CityRealtimeData[]>([])
  const [summary, setSummary] = useState({ totalProjects: 0, totalUsers: 0, activeStates: 0 })
  const [loading, setLoading] = useState(true)

  // Estados de projetos e pessoas para painel lateral
  const [projects, setProjects] = useState<RealtimeProject[]>([])
  const [people, setPeople] = useState<RealtimePerson[]>([])
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [loadingPeople, setLoadingPeople] = useState(false)

  // UI States
  const [hoveredState, setHoveredState] = useState<HoverState | null>(null)
  const [selectedState, setSelectedState] = useState<string | null>(null)
  const [selectedCity, setSelectedCity] = useState<string | null>(null)
  const [isDrilledDown, setIsDrilledDown] = useState(false)
  const [loadingCities, setLoadingCities] = useState(false)

  // Contexto atual para a lista de projetos
  const [listContext, setListContext] = useState<{
    type: 'brazil' | 'state' | 'city'
    state?: string
    city?: string
  }>({ type: 'brazil' })

  // Summary cards dinâmicos baseado no contexto
  const contextSummary = useMemo(() => {
    // Quando estamos em um estado (drill-down)
    if (isDrilledDown && selectedState && cityData.length > 0) {
      const totalProjects = cityData.reduce((sum, city) => sum + city.projects, 0)
      const totalUsers = cityData.reduce((sum, city) => sum + city.users, 0)
      const activeCities = cityData.filter(city => city.projects > 0).length
      
      return {
        projects: totalProjects,
        users: totalUsers,
        third: activeCities,
        thirdLabel: 'Cidades Ativas',
        isState: true,
        stateName: STATE_NAMES[selectedState] || selectedState,
      }
    }
    
    // Contexto Brasil (padrão)
    return {
      projects: summary.totalProjects,
      users: summary.totalUsers,
      third: summary.activeStates,
      thirdLabel: 'Estados Ativos',
      isState: false,
      stateName: null,
    }
  }, [isDrilledDown, selectedState, cityData, summary])

  // Carrega dados do mapa do Brasil
  const loadBrazilData = useCallback(async () => {
    setLoading(true)
    try {
      const [stateResults, summaryResults] = await Promise.all([
        fetchRealtimeStateData(brandId, timeRange),
        fetchRealtimeSummary(brandId, timeRange),
      ])
      setStateData(stateResults)
      setSummary(summaryResults)
    } catch (error) {
      console.error('Error loading realtime data:', error)
    } finally {
      setLoading(false)
    }
  }, [brandId, timeRange])

  // Carrega dados de cidades de um estado
  const loadStateData = useCallback(async (state: string) => {
    setLoadingCities(true)
    setCityData([]) // Limpa dados anteriores
    try {
      const cityResults = await fetchRealtimeCityData(brandId, state, timeRange)
      setCityData(cityResults)
    } catch (error) {
      console.error('Error loading city data:', error)
    } finally {
      setLoadingCities(false)
    }
  }, [brandId, timeRange])

  // Carrega projetos e pessoas baseado no contexto atual
  const loadDataForContext = useCallback(async () => {
    setLoadingProjects(true)
    
    // Só carrega pessoas se tiver um estado selecionado
    const shouldLoadPeople = listContext.type !== 'brazil'
    if (shouldLoadPeople) {
      setLoadingPeople(true)
    }
    
    try {
      let projectsData: RealtimeProject[] = []
      let peopleData: RealtimePerson[] = []
      
      if (listContext.type === 'city' && listContext.state && listContext.city) {
        const [projects, people] = await Promise.all([
          fetchCityProjects(brandId, listContext.state, listContext.city, timeRange),
          fetchCityPeople(brandId, listContext.state, listContext.city, timeRange),
        ])
        projectsData = projects
        peopleData = people
      } else if (listContext.type === 'state' && listContext.state) {
        const [projects, people] = await Promise.all([
          fetchStateProjects(brandId, listContext.state, timeRange),
          fetchStatePeople(brandId, listContext.state, timeRange),
        ])
        projectsData = projects
        peopleData = people
      } else {
        projectsData = await fetchAllProjects(brandId, timeRange, 100)
        peopleData = []
      }
      
      setProjects(projectsData)
      setPeople(peopleData)
    } catch (error) {
      console.error('Error loading data:', error)
      setProjects([])
      setPeople([])
    } finally {
      setLoadingProjects(false)
      setLoadingPeople(false)
    }
  }, [brandId, timeRange, listContext])

  // Carrega dados iniciais e quando timeRange muda
  useEffect(() => {
    loadBrazilData()
  }, [loadBrazilData])

  // Carrega dados do estado quando faz drill-down
  useEffect(() => {
    if (isDrilledDown && selectedState) {
      loadStateData(selectedState)
    }
  }, [isDrilledDown, selectedState, loadStateData])

  // Carrega projetos e pessoas quando o contexto muda
  useEffect(() => {
    loadDataForContext()
  }, [loadDataForContext])

  // Handlers
  const handleStateHover = (
    state: string | null,
    data: StateRealtimeData | null,
    position: { x: number; y: number } | null
  ) => {
    if (state && data && position) {
      setHoveredState({ state, data, position })
    } else {
      setHoveredState(null)
    }
  }

  const handleStateClick = (state: string, data: StateRealtimeData) => {
    setSelectedState(state)
    setSelectedCity(null)
    setListContext({ type: 'state', state })
  }

  const handleEnterState = () => {
    setIsDrilledDown(true)
    if (selectedState) {
      setListContext({ type: 'state', state: selectedState })
    }
  }

  const handleBackToBrazil = () => {
    setIsDrilledDown(false)
    setSelectedState(null)
    setSelectedCity(null)
    setCityData([])
    setPeople([])
    setListContext({ type: 'brazil' })
  }

  const handleCityClick = (city: string, data: CityRealtimeData) => {
    setSelectedCity(city)
    if (selectedState) {
      setListContext({ type: 'city', state: selectedState, city })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header com Time Range */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-foreground">
          Atividade em Tempo Real
        </h2>
        <TimeRangeSelect value={timeRange} onChange={setTimeRange} />
      </div>

      {/* Summary Cards - Dinâmicos baseado no contexto */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-card/50 rounded-xl p-4 border border-border/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
              <FolderKanban className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-foreground">
                {loading || (isDrilledDown && loadingCities) ? '-' : contextSummary.projects.toLocaleString('pt-BR')}
              </div>
              <div className="text-sm text-muted-foreground">
                {contextSummary.isState ? `Projetos em ${contextSummary.stateName}` : 'Projetos'}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-card/50 rounded-xl p-4 border border-border/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center">
              <Users className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-foreground">
                {loading || (isDrilledDown && loadingCities) ? '-' : contextSummary.users.toLocaleString('pt-BR')}
              </div>
              <div className="text-sm text-muted-foreground">
                {contextSummary.isState ? `Usuários em ${contextSummary.stateName}` : 'Usuários'}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-card/50 rounded-xl p-4 border border-border/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
              <MapPinned className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="text-2xl font-bold text-foreground">
                {loading || (isDrilledDown && loadingCities) ? '-' : contextSummary.third}
              </div>
              <div className="text-sm text-muted-foreground">{contextSummary.thirdLabel}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Split Layout: Map + State Panel */}
      <div className="flex gap-6 h-[calc(100vh-320px)] min-h-[500px]">
        {/* Map Container - Left Side (Fixed/Sticky) */}
        <div className="w-1/2 flex-shrink-0">
          <div className="sticky top-6 h-full relative bg-background/30 rounded-xl border border-border/30">
            {loading ? (
              <div className="w-full h-full flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : isDrilledDown && selectedState ? (
              <StateMap
                state={selectedState}
                cityData={cityData}
                onBack={handleBackToBrazil}
                onCityClick={handleCityClick}
                loading={loadingCities}
              />
            ) : (
              <BrazilMap
                stateData={stateData}
                onStateHover={handleStateHover}
                onStateClick={handleStateClick}
                selectedState={selectedState}
              />
            )}
            
            {/* Hover Card - fora do contexto Leaflet */}
            {hoveredState && !isDrilledDown && (
              <StateHoverCard
                state={hoveredState.state}
                data={hoveredState.data}
                position={hoveredState.position}
                onViewDetails={() => {
                  setSelectedState(hoveredState.state)
                  setSelectedCity(null)
                  setListContext({ type: 'state', state: hoveredState.state })
                }}
              />
            )}
          </div>
        </div>

        {/* State Panel - Right Side (Scrollable) */}
        <div className="w-1/2 bg-card/30 rounded-xl border border-border/30 p-6 overflow-hidden">
          <StatePanel
            projects={projects}
            people={people}
            loadingProjects={loadingProjects}
            loadingPeople={loadingPeople}
            selectedState={selectedState}
            selectedCity={selectedCity}
            isDrilledDown={isDrilledDown}
            onEnterState={handleEnterState}
            onBackToBrazil={handleBackToBrazil}
          />
        </div>
      </div>
    </div>
  )
}

'use client'

import { useState, useEffect } from 'react'
import { FolderKanban, Users, Loader2, ChevronDown, ChevronRight, ArrowLeft, MapPin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ProjectCard } from '@/components/project-card'
import { STATE_NAMES } from './constants'
import type { RealtimeProject, RealtimePerson } from '@/lib/realtime-analytics'

interface StatePanelProps {
  // Dados
  projects: RealtimeProject[]
  people: RealtimePerson[]
  loadingProjects: boolean
  loadingPeople: boolean
  
  // Contexto
  selectedState: string | null
  selectedCity: string | null
  isDrilledDown: boolean
  
  // Ações
  onEnterState: () => void
  onBackToBrazil: () => void
  
  // Opcional
  onProjectHover?: (projectId: string | null) => void
  hoveredProjectId?: string | null
}

const ITEMS_PER_PAGE = 8

export function StatePanel({
  projects,
  people,
  loadingProjects,
  loadingPeople,
  selectedState,
  selectedCity,
  isDrilledDown,
  onEnterState,
  onBackToBrazil,
  onProjectHover,
  hoveredProjectId,
}: StatePanelProps) {
  const [activeTab, setActiveTab] = useState<'projects' | 'people'>('projects')
  const [visibleProjectCount, setVisibleProjectCount] = useState(ITEMS_PER_PAGE)
  const [visiblePeopleCount, setVisiblePeopleCount] = useState(ITEMS_PER_PAGE)

  // Reset visible counts when data changes
  useEffect(() => {
    setVisibleProjectCount(ITEMS_PER_PAGE)
    setVisiblePeopleCount(ITEMS_PER_PAGE)
  }, [selectedState, selectedCity, isDrilledDown])

  // Determina o label do contexto
  const contextLabel = selectedCity && selectedState
    ? `${selectedCity}, ${selectedState}`
    : selectedState
      ? STATE_NAMES[selectedState] || selectedState
      : 'Brasil'

  // Mostra tabs quando há um estado selecionado ou em drilldown
  const showTabs = selectedState !== null

  // Dados visíveis com paginação
  const visibleProjects = projects.slice(0, visibleProjectCount)
  const visiblePeople = people.slice(0, visiblePeopleCount)
  const hasMoreProjects = visibleProjectCount < projects.length
  const hasMorePeople = visiblePeopleCount < people.length

  const formatDate = (dateStr: string) => {
    const utcDateStr = dateStr.includes('Z') || dateStr.includes('+') ? dateStr : dateStr.replace(' ', 'T') + 'Z'
    const date = new Date(utcDateStr)
    return date.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    })
  }

  // Componente de lista de projetos
  const ProjectsContent = () => (
    <ScrollArea className="h-full -mr-4 pr-4">
      {loadingProjects ? (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-muted/30 rounded-lg p-4 border border-border/30">
              <Skeleton className="h-5 w-3/4 mb-2" />
              <Skeleton className="h-4 w-1/2 mb-3" />
              <div className="flex gap-2">
                {[...Array(3)].map((_, j) => (
                  <Skeleton key={j} className="w-10 h-10 rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
            <FolderKanban className="w-8 h-8 text-muted-foreground" />
          </div>
          <p className="text-muted-foreground">
            Nenhum projeto encontrado no período selecionado
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleProjects.map((project) => (
            <div
              key={project.sketchupId}
              onMouseEnter={() => onProjectHover?.(project.sketchupId)}
              onMouseLeave={() => onProjectHover?.(null)}
            >
              <ProjectCard
                project={project}
                isHovered={hoveredProjectId === project.sketchupId}
              />
            </div>
          ))}

          {hasMoreProjects && (
            <div className="pt-2 pb-4">
              <Button
                variant="outline"
                onClick={() => setVisibleProjectCount(prev => prev + ITEMS_PER_PAGE)}
                className="w-full border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted/50"
              >
                <ChevronDown className="w-4 h-4 mr-2" />
                Carregar mais ({projects.length - visibleProjectCount} restante{projects.length - visibleProjectCount !== 1 ? 's' : ''})
              </Button>
            </div>
          )}
        </div>
      )}
    </ScrollArea>
  )

  // Componente de lista de pessoas
  const PeopleContent = () => (
    <ScrollArea className="h-full -mr-4 pr-4">
      {loadingPeople ? (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-muted/30 rounded-lg p-4 border border-border/30">
              <Skeleton className="h-5 w-3/4 mb-2" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : people.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mb-4">
            <Users className="w-8 h-8 text-muted-foreground" />
          </div>
          <p className="text-muted-foreground">
            Nenhuma pessoa encontrada no período selecionado
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border/50">
                <th className="text-left text-xs font-medium text-muted-foreground pb-3">
                  Nome
                </th>
                <th className="text-right text-xs font-medium text-muted-foreground pb-3">
                  Projetos
                </th>
                <th className="text-right text-xs font-medium text-muted-foreground pb-3">
                  Última Atividade
                </th>
              </tr>
            </thead>
            <tbody>
              {visiblePeople.map((person) => (
                <tr
                  key={person.email}
                  className="border-b border-border/20 last:border-0"
                >
                  <td className="py-3">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-foreground">
                        {person.userName || person.email}
                      </span>
                      {person.userName && (
                        <span className="text-xs text-muted-foreground">
                          {person.email}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 text-sm text-foreground text-right">
                    {person.projectCount}
                  </td>
                  <td className="py-3 text-sm text-muted-foreground text-right">
                    {formatDate(person.lastActivity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {hasMorePeople && (
            <div className="pt-2 pb-4">
              <Button
                variant="outline"
                onClick={() => setVisiblePeopleCount(prev => prev + ITEMS_PER_PAGE)}
                className="w-full border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted/50"
              >
                <ChevronDown className="w-4 h-4 mr-2" />
                Carregar mais ({people.length - visiblePeopleCount} restante{people.length - visiblePeopleCount !== 1 ? 's' : ''})
              </Button>
            </div>
          )}
        </div>
      )}
    </ScrollArea>
  )

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-border/30">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
            <MapPin className="w-5 h-5 text-amber-400" />
          </div>
          <div>
            <h3 className="font-semibold text-foreground">
              {contextLabel}
            </h3>
            <p className="text-sm text-muted-foreground">
              {loadingProjects ? 'Carregando...' : `${projects.length} projeto${projects.length !== 1 ? 's' : ''}`}
              {showTabs && !loadingPeople && ` • ${people.length} usuário${people.length !== 1 ? 's' : ''}`}
            </p>
          </div>
        </div>
      </div>

      {/* Botões de navegação */}
      <div className="flex gap-2 pt-4">
        {/* Botão Voltar para o Brasil - aparece quando há estado selecionado */}
        {selectedState && (
          <Button
            variant="outline"
            onClick={onBackToBrazil}
            className="border-border/50 text-muted-foreground hover:text-foreground hover:bg-muted/50"
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Voltar para o Brasil
          </Button>
        )}
        
        {/* Botão Entrar no Estado - aparece quando estado selecionado mas não em drilldown */}
        {selectedState && !isDrilledDown && !selectedCity && (
          <Button
            onClick={onEnterState}
            className="bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20"
          >
            Entrar no Estado
            <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        )}
      </div>

      {/* Conteúdo com ou sem Tabs */}
      {showTabs ? (
        <Tabs 
          value={activeTab} 
          onValueChange={(v) => setActiveTab(v as 'projects' | 'people')} 
          className="flex-1 flex flex-col mt-4 min-h-0"
        >
          <TabsList className="bg-muted/50 w-fit">
            <TabsTrigger value="projects" className="data-[state=active]:bg-background">
              <FolderKanban className="w-4 h-4 mr-2" />
              Projetos {!loadingProjects && `(${projects.length})`}
            </TabsTrigger>
            <TabsTrigger value="people" className="data-[state=active]:bg-background">
              <Users className="w-4 h-4 mr-2" />
              Usuários {!loadingPeople && `(${people.length})`}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="projects" className="flex-1 mt-4 min-h-0 overflow-hidden">
            <ProjectsContent />
          </TabsContent>

          <TabsContent value="people" className="flex-1 mt-4 min-h-0 overflow-hidden">
            <PeopleContent />
          </TabsContent>
        </Tabs>
      ) : (
        <div className="flex-1 mt-4 min-h-0 overflow-hidden">
          <ProjectsContent />
        </div>
      )}
    </div>
  )
}


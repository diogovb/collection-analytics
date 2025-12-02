'use client'

import { useState, useEffect } from 'react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Loader2, FolderOpen, Package, Calendar, MapPin, ChevronRight } from 'lucide-react'
import {
  fetchArchitectProjects,
  fetchArchitectProducts,
  fetchProjectProducts,
  type ArchitectProject,
  type ArchitectProduct,
} from '@/lib/analytics'
import { cn } from '@/lib/utils'

// ============================================================================
// TYPES
// ============================================================================

export type DetailSheetType = 'projects' | 'products' | 'project-products'

export interface DetailSheetContext {
  type: DetailSheetType
  userId?: string          // Identificador único do arquiteto
  userName?: string        // Nome para exibição
  email?: string           // Email como fallback/info secundária
  sketchupId?: string
  projectName?: string
  dateRange?: string
}

interface DrilldownDetailSheetProps {
  isOpen: boolean
  onClose: () => void
  brandId: string
  context: DetailSheetContext | null
}

// ============================================================================
// SUB-COMPONENTES
// ============================================================================

function ProductCard({ product }: { product: ArchitectProduct }) {
  return (
    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
      {product.thumb ? (
        <img
          src={product.thumb}
          alt={product.productTitle}
          className="w-12 h-12 rounded-md object-cover bg-muted flex-shrink-0"
          onError={(e) => {
            (e.target as HTMLImageElement).src = ''
            ;(e.target as HTMLImageElement).style.display = 'none'
          }}
        />
      ) : (
        <div className="w-12 h-12 rounded-md bg-muted/50 flex items-center justify-center flex-shrink-0">
          <Package className="w-5 h-5 text-muted-foreground/50" />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm truncate">{product.productTitle}</p>
        {product.categoryName && (
          <p className="text-xs text-muted-foreground truncate">{product.categoryName}</p>
        )}
      </div>
      <div className="text-right flex-shrink-0">
        <span className="text-sm font-semibold tabular-nums text-amber-400">
          {new Intl.NumberFormat('pt-BR').format(product.qty)}
        </span>
        <p className="text-xs text-muted-foreground">unidades</p>
      </div>
    </div>
  )
}

function ProjectCard({ 
  project, 
  onViewProducts 
}: { 
  project: ArchitectProject
  onViewProducts: (sketchupId: string, projectName: string) => void 
}) {
  const formattedDate = (() => {
    try {
      const date = new Date(project.createdAt)
      return date.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    } catch {
      return project.createdAt
    }
  })()

  const location = [project.city, project.state].filter(Boolean).join(', ')

  return (
    <div className="p-4 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <FolderOpen className="w-4 h-4 text-amber-400 flex-shrink-0" />
            <p className="font-medium text-sm truncate">{project.sketchupFileName}</p>
          </div>
          
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {formattedDate}
            </span>
            {location && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3 h-3" />
                {location}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Package className="w-3 h-3" />
              {new Intl.NumberFormat('pt-BR').format(project.productCount)} produtos
            </span>
          </div>
        </div>

        {project.topProductThumb && (
          <div 
            className="flex-shrink-0 cursor-pointer group"
            onClick={() => onViewProducts(project.sketchupId, project.sketchupFileName)}
            title={`Mais usado: ${project.topProduct}`}
          >
            <img
              src={project.topProductThumb}
              alt={project.topProduct}
              className="w-10 h-10 rounded object-cover bg-muted ring-2 ring-transparent group-hover:ring-amber-400/50 transition-all"
            />
          </div>
        )}
      </div>

      <button
        onClick={() => onViewProducts(project.sketchupId, project.sketchupFileName)}
        className="mt-3 w-full flex items-center justify-between p-2 rounded bg-background/50 hover:bg-amber-500/10 text-xs text-muted-foreground hover:text-amber-400 transition-colors group"
      >
        <span>Ver produtos do projeto</span>
        <ChevronRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
      </button>
    </div>
  )
}

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

export function DrilldownDetailSheet({
  isOpen,
  onClose,
  brandId,
  context,
}: DrilldownDetailSheetProps) {
  const [loading, setLoading] = useState(false)
  const [projects, setProjects] = useState<ArchitectProject[]>([])
  const [products, setProducts] = useState<ArchitectProduct[]>([])
  
  // Para navegação interna (ver produtos de um projeto específico)
  const [internalContext, setInternalContext] = useState<DetailSheetContext | null>(null)
  
  // Contexto atual (pode ser o externo ou o interno)
  const currentContext = internalContext || context

  // Carregar dados quando contexto muda
  useEffect(() => {
    if (!isOpen || !currentContext) {
      setProjects([])
      setProducts([])
      setInternalContext(null)
      return
    }

    loadData(currentContext)
  }, [isOpen, currentContext?.type, currentContext?.userId, currentContext?.sketchupId])

  const loadData = async (ctx: DetailSheetContext) => {
    setLoading(true)

    try {
      // Usa userId como identificador principal, email como fallback
      const identifier = ctx.userId || ctx.email
      
      if (ctx.type === 'projects' && identifier) {
        const data = await fetchArchitectProjects(brandId, identifier, ctx.dateRange)
        setProjects(data)
        setProducts([])
      } else if (ctx.type === 'products' && identifier) {
        const data = await fetchArchitectProducts(brandId, identifier, ctx.dateRange)
        setProducts(data)
        setProjects([])
      } else if (ctx.type === 'project-products' && ctx.sketchupId) {
        const data = await fetchProjectProducts(brandId, ctx.sketchupId)
        setProducts(data)
        setProjects([])
      }
    } catch (error) {
      console.error('Error loading detail data:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleViewProjectProducts = (sketchupId: string, projectName: string) => {
    setInternalContext({
      type: 'project-products',
      sketchupId,
      projectName,
    })
  }

  const handleBack = () => {
    if (internalContext) {
      setInternalContext(null)
    } else {
      onClose()
    }
  }

  const handleClose = () => {
    setInternalContext(null)
    onClose()
  }

  // Determinar título
  const getTitle = () => {
    if (!currentContext) return 'Detalhes'
    
    if (currentContext.type === 'projects') {
      return 'Projetos'
    } else if (currentContext.type === 'products') {
      return 'Produtos Utilizados'
    } else if (currentContext.type === 'project-products') {
      return currentContext.projectName || 'Produtos do Projeto'
    }
    
    return 'Detalhes'
  }

  // Determinar descrição - mostra userName (se disponível) ou email como fallback
  const getDescription = () => {
    if (!currentContext) return ''
    
    const displayName = currentContext.userName || currentContext.email
    
    if (currentContext.type === 'projects' && displayName) {
      return displayName
    } else if (currentContext.type === 'products' && displayName) {
      return displayName
    } else if (currentContext.type === 'project-products') {
      return 'Lista de produtos usados neste projeto'
    }
    
    return ''
  }

  const totalItems = currentContext?.type === 'projects' ? projects.length : products.length

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <SheetContent 
        side="right" 
        className="w-full sm:max-w-lg flex flex-col p-0 gap-0 bg-card/95 backdrop-blur-sm border-l border-border/50"
      >
        {/* Header */}
        <SheetHeader className="flex-shrink-0 p-4 border-b border-border/50 bg-gradient-to-r from-amber-500/5 to-orange-500/5">
          <div className="flex items-center gap-3">
            {internalContext && (
              <button
                onClick={handleBack}
                className="w-8 h-8 rounded-lg bg-muted/50 flex items-center justify-center hover:bg-muted transition-colors"
              >
                <ChevronRight className="w-4 h-4 rotate-180" />
              </button>
            )}
            <div className={cn(
              "w-10 h-10 rounded-lg flex items-center justify-center",
              currentContext?.type === 'projects' ? "bg-green-500/10" : "bg-amber-500/10"
            )}>
              {currentContext?.type === 'projects' ? (
                <FolderOpen className="w-5 h-5 text-green-400" />
              ) : (
                <Package className="w-5 h-5 text-amber-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <SheetTitle className="text-lg font-semibold truncate">
                {loading ? 'Carregando...' : getTitle()}
              </SheetTitle>
              <SheetDescription className="text-xs truncate">
                {getDescription()}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        {/* Content */}
        <div className="flex-1 overflow-auto p-4">
          {loading ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3">
              <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
              <span className="text-sm text-muted-foreground">Carregando dados...</span>
            </div>
          ) : totalItems === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 gap-3 text-muted-foreground">
              <div className="w-12 h-12 rounded-full bg-muted/30 flex items-center justify-center">
                {currentContext?.type === 'projects' ? (
                  <FolderOpen className="w-6 h-6 text-muted-foreground/50" />
                ) : (
                  <Package className="w-6 h-6 text-muted-foreground/50" />
                )}
              </div>
              <span className="text-sm">Nenhum dado encontrado</span>
            </div>
          ) : currentContext?.type === 'projects' ? (
            <div className="space-y-3">
              {projects.map((project) => (
                <ProjectCard
                  key={project.sketchupId}
                  project={project}
                  onViewProducts={handleViewProjectProducts}
                />
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              {products.map((product, index) => (
                <ProductCard key={`${product.productId}-${index}`} product={product} />
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && totalItems > 0 && (
          <div className="flex-shrink-0 px-4 py-3 border-t border-border/50 bg-muted/20">
            <span className="text-xs text-muted-foreground">
              {totalItems} {totalItems === 1 ? 'item' : 'itens'}
              {currentContext?.type === 'products' && products.length > 0 && (
                <> • Total: {new Intl.NumberFormat('pt-BR').format(
                  products.reduce((acc, p) => acc + p.qty, 0)
                )} unidades</>
              )}
            </span>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}







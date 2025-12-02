import { notFound } from 'next/navigation'
import { getBrandBySlug, getReports } from '@/lib/data'
import { BrandTabs } from './brand-tabs'
import Image from 'next/image'

interface PageProps {
  params: Promise<{
    id: string
  }>
}

export default async function BrandPage({ params }: PageProps) {
  const { id } = await params
  const brand = await getBrandBySlug(id)

  if (!brand) return notFound()

  const reports = await getReports(brand.id)

  return (
    <div className="min-h-screen">
      <div className="container mx-auto px-6 py-8">
        {/* Header com Logo */}
        <header className="mb-8">
          <div className="flex items-center gap-3 mb-6">
            <Image 
              src="/logo.png" 
              alt="Logo" 
              width={40} 
              height={40}
              className="object-contain"
            />
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold text-foreground">B2B</span>
              <span className="px-3 py-1 text-sm font-medium bg-primary text-primary-foreground rounded-full">
                Marcas
              </span>
            </div>
          </div>
          
          {/* Título da Página */}
          <h1 className="text-3xl font-bold tracking-tight">
            <span className="text-muted-foreground font-normal">Analytics</span>
            <span className="mx-3 text-muted-foreground/50">—</span>
            <span className="text-gradient">
              {brand.name}
            </span>
          </h1>
        </header>

        <main>
          <BrandTabs 
            brandId={brand.id} 
            brandSlug={id} 
            brandName={brand.name}
            reports={reports} 
          />
        </main>
      </div>
    </div>
  )
}

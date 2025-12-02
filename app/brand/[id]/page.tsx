import { notFound } from 'next/navigation'
import { getBrandBySlug, getReports } from '@/lib/data'
import { BrandTabs } from './brand-tabs'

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

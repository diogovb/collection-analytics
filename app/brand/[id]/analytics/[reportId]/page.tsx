import { notFound } from 'next/navigation'
import { getReport, getBrandBySlug } from '@/lib/data'
import { ReportEditor } from '@/components/report-editor'

interface PageProps {
  params: Promise<{
    id: string
    reportId: string
  }>
}

export default async function ReportPage({ params }: PageProps) {
  const { id, reportId } = await params
  const [report, brand] = await Promise.all([
    getReport(reportId),
    getBrandBySlug(id)
  ])

  if (!report || !brand) return notFound()

  return (
    <div className="min-h-screen p-4 pb-2">
      <ReportEditor report={report} brandSlug={id} brandName={brand.name} />
    </div>
  )
}

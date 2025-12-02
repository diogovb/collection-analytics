'use client'

import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createReport } from '@/lib/data'

interface CreateReportButtonProps {
    brandId: string
}

export function CreateReportButton({ brandId }: CreateReportButtonProps) {
    const router = useRouter()

    const handleCreate = async () => {
        const report = await createReport(brandId, 'New Report')
        if (report) {
            router.refresh()
            // Optionally navigate to the new report
            // router.push(`/brand/${brandId}/analytics/${report.id}`)
        }
    }

    return (
        <Button onClick={handleCreate}>
            <Plus className="mr-2 h-4 w-4" />
            Create Report
        </Button>
    )
}

import { supabase } from './supabase'
import { Brand, Report, Widget } from '@/types'

export async function getBrandBySlug(slug: string): Promise<Brand | null> {
    const { data, error } = await supabase
        .from('brands')
        .select('*')
        .eq('slug', slug)
        .single()

    if (error) {
        console.error('Error fetching brand:', error)
        return null
    }

    return data
}

export async function getBrandById(id: string): Promise<Brand | null> {
    const { data, error } = await supabase
        .from('brands')
        .select('*')
        .eq('id', id)
        .single()

    if (error) {
        console.error('Error fetching brand by id:', error)
        return null
    }

    return data
}

export async function getReports(brandId: string): Promise<(Report & { widgets?: { type: string; title: string }[] })[]> {
    const { data, error } = await supabase
        .from('analytics_reports')
        .select(`
            *,
            analytics_widgets (
                id,
                title,
                config
            )
        `)
        .eq('brand_id', brandId)
        .order('updated_at', { ascending: false })

    if (error) {
        console.error('Error fetching reports:', error)
        return []
    }

    return data.map((row: any) => ({
        id: row.id,
        brandId: row.brand_id,
        name: row.name,
        description: row.description,
        layout: row.layout,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        widgets: row.analytics_widgets?.map((w: any) => ({
            type: w.config?.visualization || 'unknown',
            title: w.title
        })) || []
    }))
}

export async function updateReport(reportId: string, updates: Partial<Report>): Promise<Report | null> {
    // Map updates back to DB columns if necessary
    const dbUpdates: any = { ...updates }
    if (updates.brandId) dbUpdates.brand_id = updates.brandId
    if (updates.createdAt) dbUpdates.created_at = updates.createdAt
    // updatedAt is handled automatically below

    // Remove camelCase keys
    delete dbUpdates.brandId
    delete dbUpdates.createdAt
    delete dbUpdates.updatedAt

    const { data, error } = await supabase
        .from('analytics_reports')
        .update({
            ...dbUpdates,
            updated_at: new Date().toISOString(),
        })
        .eq('id', reportId)
        .select()
        .single()

    if (error) {
        console.error('Error updating report:', error)
        return null
    }

    return {
        id: data.id,
        brandId: data.brand_id,
        name: data.name,
        description: data.description,
        layout: data.layout,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
    }
}

export async function createReport(brandId: string, name: string): Promise<Report | null> {
    const { data, error } = await supabase
        .from('analytics_reports')
        .insert({
            brand_id: brandId,
            name,
            layout: [], // Empty layout initially
        })
        .select()
        .single()

    if (error) {
        console.error('Error creating report:', error)
        return null
    }

    return {
        id: data.id,
        brandId: data.brand_id,
        name: data.name,
        description: data.description,
        layout: data.layout,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
    }
}

export async function getReport(reportId: string): Promise<Report | null> {
    const { data, error } = await supabase
        .from('analytics_reports')
        .select('*')
        .eq('id', reportId)
        .single()

    if (error) {
        console.error('Error fetching report:', error)
        return null
    }

    return {
        id: data.id,
        brandId: data.brand_id,
        name: data.name,
        description: data.description,
        layout: data.layout,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
    }
}

export async function getWidgets(reportId: string): Promise<Widget[]> {
    console.log('[getWidgets] Fetching widgets for report:', reportId)
    
    const { data, error, status, statusText } = await supabase
        .from('analytics_widgets')
        .select('*')
        .eq('report_id', reportId)

    console.log('[getWidgets] Response:', { 
        dataLength: data?.length ?? 0, 
        error: error?.message, 
        status, 
        statusText 
    })

    if (error) {
        console.error('[getWidgets] Error fetching widgets:', error)
        return []
    }

    if (!data || data.length === 0) {
        console.warn('[getWidgets] No widgets found for report:', reportId)
        return []
    }

    // Map DB columns to Widget type
    const widgets = data.map((row: any) => ({
        id: row.id,
        reportId: row.report_id,
        title: row.title,
        type: row.config?.visualization || 'kpi', // Derived from config for now
        config: row.config,
    }))

    console.log('[getWidgets] Mapped widgets:', widgets.map(w => ({ id: w.id, title: w.title })))
    return widgets
}

export async function upsertWidget(widget: Widget): Promise<Widget | null> {
    const { data, error } = await supabase
        .from('analytics_widgets')
        .upsert({
            id: widget.id.includes('widget-') ? undefined : widget.id, // Let DB generate UUID if it's a temp ID
            report_id: widget.reportId,
            title: widget.title,
            config: widget.config,
            updated_at: new Date().toISOString(),
        })
        .select()
        .single()

    if (error) {
        console.error('Error upserting widget:', error)
        return null
    }

    return {
        id: data.id,
        reportId: data.report_id,
        title: data.title,
        type: data.config.visualization,
        config: data.config,
    }
}

export async function deleteWidget(widgetId: string): Promise<boolean> {
    const { error } = await supabase
        .from('analytics_widgets')
        .delete()
        .eq('id', widgetId)

    if (error) {
        console.error('Error deleting widget:', JSON.stringify(error, null, 2))
        return false
    }

    return true
}

export async function deleteReport(reportId: string): Promise<boolean> {
    // First delete all widgets associated with this report
    const { error: widgetsError } = await supabase
        .from('analytics_widgets')
        .delete()
        .eq('report_id', reportId)

    if (widgetsError) {
        console.error('Error deleting report widgets:', widgetsError)
        return false
    }

    // Then delete the report
    const { error } = await supabase
        .from('analytics_reports')
        .delete()
        .eq('id', reportId)

    if (error) {
        console.error('Error deleting report:', error)
        return false
    }

    return true
}

export async function duplicateReport(reportId: string): Promise<Report | null> {
    // Get the original report
    const original = await getReport(reportId)
    if (!original) return null

    // Create a new report with the same data
    const { data: newReport, error: reportError } = await supabase
        .from('analytics_reports')
        .insert({
            brand_id: original.brandId,
            name: `${original.name} (cópia)`,
            description: original.description,
            layout: [], // Will update after creating widgets
        })
        .select()
        .single()

    if (reportError || !newReport) {
        console.error('Error duplicating report:', reportError)
        return null
    }

    // Get original widgets
    const originalWidgets = await getWidgets(reportId)

    // Map old widget IDs to new ones for layout update
    const idMap: Record<string, string> = {}

    // Duplicate widgets
    for (const widget of originalWidgets) {
        const { data: newWidget, error: widgetError } = await supabase
            .from('analytics_widgets')
            .insert({
                report_id: newReport.id,
                title: widget.title,
                config: widget.config,
            })
            .select()
            .single()

        if (!widgetError && newWidget) {
            idMap[widget.id] = newWidget.id
        }
    }

    // Update layout with new widget IDs
    const newLayout = (original.layout || []).map((item: any) => ({
        ...item,
        i: idMap[item.i] || item.i,
    }))

    await supabase
        .from('analytics_reports')
        .update({ layout: newLayout })
        .eq('id', newReport.id)

    return {
        id: newReport.id,
        brandId: newReport.brand_id,
        name: newReport.name,
        description: newReport.description,
        layout: newLayout,
        createdAt: newReport.created_at,
        updatedAt: newReport.updated_at,
    }
}
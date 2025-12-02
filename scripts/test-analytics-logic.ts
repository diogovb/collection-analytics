import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'
import type { ClickHouseClient } from '@clickhouse/client'

dotenv.config({ path: '.env.local' })

// Supabase Setup
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const clickhouseClientPromise: Promise<ClickHouseClient> = import('../lib/clickhouse').then((mod) => mod.clickhouse)

async function testAnalytics(brandSlug: string) {
    console.log(`Testing analytics for brand slug: ${brandSlug}`)

    const clickhouse = await clickhouseClientPromise

    // 1. Get Brand ID from Supabase
    const { data: brand, error: brandError } = await supabase
        .from('brands')
        .select('id, name')
        .eq('slug', brandSlug)
        .single()

    if (brandError || !brand) {
        console.error('Error fetching brand:', brandError)
        return
    }

    console.log(`Found Brand: ${brand.name} (ID: ${brand.id})`)

    // 2. Query ClickHouse using Brand Name
    const query = `
    SELECT count(DISTINCT sketchupId) as value 
    FROM collection.sketchup_project_product 
    WHERE brand = '${brand.name}'
  `

    console.log(`Executing ClickHouse Query: ${query}`)

    try {
        const resultSet = await clickhouse.query({
            query,
            format: 'JSON',
        })
        const data = await resultSet.json()
        console.log('ClickHouse Result:', JSON.stringify(data.data, null, 2))
    } catch (error) {
        console.error('ClickHouse Query Failed:', error)
    }

    try {
        const { fetchComparisonData } = await import('../lib/analytics')
        const comparison = await fetchComparisonData(brand.id, {
            metric: 'count_projects',
            dateRange: 'last_30_days',
            filters: [
                {
                    field: 'state',
                    value: ['PR'],
                },
            ],
        })
        console.log('Comparison metric for state=PR (last 30d):', comparison)
    } catch (error) {
        console.error('fetchComparisonData with filters failed:', error)
    }
}

// Test with Portobello
testAnalytics('portobello')

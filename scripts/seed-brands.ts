import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const brands = [
    "Portobello",
    "Deca",
    "Docol",
    "Duratex",
    "Eliane",
    "Tramontina",
    "Tarkett",
    "Ceusa",
    "Villagres",
    "Panasonic",
    "Herman Miller"
]

async function seed() {
    console.log('Seeding brands...')

    for (const name of brands) {
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
        const { error } = await supabase
            .from('brands')
            .upsert({
                name,
                slug
            }, { onConflict: 'slug' })

        if (error) {
            console.error(`Error seeding ${name}:`, error)
        } else {
            console.log(`Seeded ${name} (${slug})`)
        }
    }

    console.log('Done!')
}

seed()

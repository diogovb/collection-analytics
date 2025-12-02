import Link from 'next/link'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ArrowRight, BarChart3 } from 'lucide-react'

export default function Home() {
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="max-w-3xl w-full space-y-8">
        <div className="text-center space-y-4">
          <h1 className="text-4xl font-bold tracking-tight lg:text-5xl">
            Collection Analytics
          </h1>
          <p className="text-xl text-muted-foreground">
            Self-service analytics dashboard for brands.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Demo Brand</CardTitle>
              <CardDescription>Access the analytics dashboard for a demo brand.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/brand/demo-brand">
                <Button className="w-full">
                  View Dashboard <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Documentation</CardTitle>
              <CardDescription>Learn how to configure widgets and reports.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="w-full" disabled>
                Coming Soon
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="text-center text-sm text-muted-foreground">
          <p>
            To access a specific brand, navigate to <code className="bg-muted px-1 py-0.5 rounded">/brand/[slug]</code>
          </p>
        </div>
      </div>
    </div>
  )
}

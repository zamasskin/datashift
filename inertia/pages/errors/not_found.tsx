import { Head, Link } from '@inertiajs/react'
import { Button } from '~/components/ui/button'

export default function NotFound() {
  return (
    <div className="min-h-screen w-full bg-background text-foreground flex items-center justify-center p-6">
      <Head title="Страница не найдена" />
      <div className="max-w-xl w-full text-center space-y-4">
        <div className="space-y-2">
          <div className="text-7xl font-black tracking-tighter">404</div>
          <div className="text-2xl font-semibold">Страница не найдена</div>
          <p className="text-muted-foreground">
            Кажется, вы перешли по некорректной ссылке или страница была перемещена.
          </p>
        </div>

        <div className="flex items-center justify-center gap-3">
          <Button asChild>
            <Link href="/">На главную</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/help">Справка</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

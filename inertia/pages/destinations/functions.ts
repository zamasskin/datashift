import { router } from '@inertiajs/react'

export async function DestinationsDelete(ids: number[], confirmText?: string) {
  if (!confirm(confirmText || 'Вы точно уверены?')) return
  router.delete('/destinations', {
    data: { ids },
    preserveScroll: true,
  })
}

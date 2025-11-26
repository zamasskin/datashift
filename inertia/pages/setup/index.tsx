import React, { useState } from 'react'
import { Head, Link, usePage } from '@inertiajs/react'
import { SetupLayout } from '~/components/layouts/setup-layout'
import { Button } from '~/components/ui/button'
import { Input } from '~/components/ui/input'
import { Label } from '~/components/ui/label'

type SetupProps = {
  csrfToken?: string
}

const Setup = () => {
  const { props } = usePage<SetupProps>()
  const csrfToken = props.csrfToken || ''
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setErrors({})
    try {
      const res = await fetch('/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfToken },
        body: JSON.stringify({ email, fullName: fullName || undefined, password }),
      })
      if (res.redirected) {
        window.location.href = res.url
        return
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setErrors((data && data.errors) || { error: 'Validation failed' })
      } else {
        window.location.href = '/'
      }
    } catch (err) {
      setErrors({ error: 'Network error' })
    }
  }

  return (
    <>
      <Head title="Первичная настройка" />
      <div className="px-4 lg:px-6">
        <div className="max-w-md mx-auto py-8">
          <h1 className="text-xl font-semibold mb-4">Создание администратора</h1>
          <p className="text-sm text-muted-foreground mb-6">
            В базе нет пользователей. Создайте первого пользователя с правами администратора.
          </p>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
              />
              {errors?.email && <p className="text-sm text-destructive">{errors.email}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="fullName">Полное имя (опционально)</Label>
              <Input
                id="fullName"
                value={fullName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFullName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Пароль</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPassword(e.target.value)}
              />
              {errors?.password && <p className="text-sm text-destructive">{errors.password}</p>}
            </div>
            {errors?.error && <p className="text-sm text-destructive">{errors.error}</p>}
            <div className="flex items-center gap-2">
              <Button type="submit">Создать</Button>
            </div>
          </form>
        </div>
      </div>
    </>
  )
}

Setup.layout = (page: React.ReactNode) => {
  return <SetupLayout title="Первичная настройка">{page}</SetupLayout>
}

export default Setup

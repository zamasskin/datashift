import { test, expect } from '@playwright/test'

test('guest is redirected from protected page', async ({ page }) => {
  await page.goto('/migrations')
  await expect(page).toHaveURL(/\/login$/)
})

test('invalid credentials show a login error', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('wrong-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Неверный', { exact: false })).toBeVisible()
})

test('login opens dashboard and protected pages', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  for (const path of [
    '/sources',
    '/destinations',
    '/datasets',
    '/migrations',
    '/settings',
    '/profile',
    '/errors',
  ]) {
    await page.goto(path)
    await expect(page).toHaveURL(`http://127.0.0.1:3334${path}`)
    await expect(page.locator('body')).not.toContainText('Internal server error')
    await expect(page.locator('main')).toBeVisible()
  }
})

test('module editors open from the migration menu', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Module editor check')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+$/)
  await page.getByRole('button', { name: 'Добавить датасет' }).click()
  await expect(page.getByRole('menuitem', { name: 'SQL запрос' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Объединение' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'SQL запрос' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('source and destination creation have separate screens', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.getByRole('link', { name: 'Приёмники', exact: true }).click()
  await expect(page).toHaveURL(/\/destinations$/)
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Новый приёмник', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.getByRole('link', { name: 'Источники', exact: true }).click()
  await expect(page).toHaveURL(/\/sources$/)
  await page.getByRole('button', { name: 'Создать', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Новый источник', exact: true })).toBeVisible()
})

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
  for (const path of ['/sources', '/datasets', '/migrations', '/settings', '/profile', '/errors']) {
    await page.goto(path)
    await expect(page).toHaveURL(`http://127.0.0.1:3334${path}`)
    await expect(page.locator('body')).not.toContainText('Internal server error')
    await expect(page.locator('main')).toBeVisible()
  }
})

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
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 })
    for (const name of ['SQL запрос', 'Редактор запроса', 'Объединение', 'Модификация']) {
      await page.getByRole('button', { name: 'Добавить датасет' }).click()
      await page.getByRole('menuitem', { name, exact: true }).click()
      const drawer = page.getByRole('dialog')
      await expect(drawer).toBeVisible()
      await expect(drawer).toHaveAttribute('data-slot', 'sheet-content')
      await expect
        .poll(async () => {
          const bounds = await drawer.boundingBox()
          return Math.round(bounds!.x + bounds!.width)
        })
        .toBe(width)
      const bounds = await drawer.boundingBox()
      expect(bounds!.height).toBe(720)
      const footer = drawer.locator('[data-slot="sheet-footer"]')
      await expect(footer).toBeInViewport()
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
      await expect(page.getByRole('button', { name: 'Добавить датасет' })).toBeFocused()
    }
  }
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

test('export editor selects strategy and columns and persists changes', async ({ page }) => {
  await page.route('**/migrations/fetch-config-test', (route) =>
    route.fulfill({
      json: {
        data: {
          dataType: 'array_columns',
          datasetId: 'read',
          data: [],
          meta: { columns: ['id', 'name'] },
        },
        meta: { params: {}, progressList: [], suggestions: {} },
      },
    })
  )
  await page.route('**/destinations/sql/tables', (route) =>
    route.fulfill({ json: { tables: ['items'] } })
  )
  await page.route('**/destinations/sql/columns', (route) =>
    route.fulfill({ json: { columns: { items: ['id', 'name'] } } })
  )
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Export strategy check')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+$/)
  // Seed the editor via its real save endpoint; SQL metadata and preview are isolated above.
  await page.reload()
  const props = JSON.parse((await page.locator('#app').getAttribute('data-page'))!).props
  const response = await page.request.put(page.url(), {
    headers: { 'X-CSRF-TOKEN': props.csrfToken },
    maxRedirects: 0,
    data: {
      name: 'Export strategy check',
      isActive: false,
      params: [],
      fetchConfigs: [
        { id: 'read', type: 'sql', params: { sourceId: 1, query: 'SELECT id, name FROM items' } },
      ],
      saveMappings: [
        {
          id: 'save',
          destinationId: 1,
          table: 'items',
          strategy: 'upsert',
          savedMapping: [
            { tableColumn: 'id', resultColumn: 'id' },
            { tableColumn: 'name', resultColumn: 'name' },
          ],
          updateOn: [{ tableColumn: 'id', aliasColumn: 'id', operator: '=' }],
        },
      ],
    },
  })
  expect(response.status()).toBe(302)
  await page.reload()
  const outputs = page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText('Выгрузки', { exact: true }) })
  await outputs
    .getByRole('button')
    .filter({ has: page.locator('svg.lucide-settings') })
    .click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Поля для обновления', { exact: true })).toBeVisible()
  const strategy = dialog
    .getByRole('combobox')
    .filter({ hasText: 'Обновить или добавить по условиям' })
  await strategy.click()
  await page.getByRole('option', { name: 'Очистить и загрузить заново' }).click()
  await expect(dialog.getByText('Поля для обновления', { exact: true })).toBeHidden()
  await expect(dialog.getByText('Все записи таблицы будут удалены', { exact: false })).toBeVisible()
  await dialog.getByRole('combobox').filter({ hasText: 'Очистить и загрузить заново' }).click()
  await page.getByRole('option', { name: 'Только обновлять', exact: true }).click()
  await dialog.getByLabel('Все поля из соответствий').uncheck()
  await dialog.getByLabel('id', { exact: true }).uncheck()
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(outputs).toContainText('Только обновлять')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Миграция сохранена', { exact: true })).toBeVisible()
  await page.reload()
  await expect(outputs).toContainText('Только обновлять')
  await expect(outputs).toContainText('Поля для обновления: name')
  await page.route('**/migrations/fetch-config-test', (route) =>
    route.fulfill({ json: { error: 'Preview unavailable' } })
  )
  await page.reload()
  await expect(outputs).toContainText('Preview unavailable')
  await outputs.getByRole('button', { name: 'Настроить', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveAttribute('data-slot', 'sheet-content')
})

test('Cron menu manages multiple schedules for one migration', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Cron integration')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+$/)
  const migrationId = page.url().split('/').pop()
  await page.getByRole('link', { name: 'Cron', exact: true }).click()
  await expect(page).toHaveURL(/\/cron$/)
  await page.goto(`/cron?migrationId=${migrationId}`)
  for (const name of ['First cron job', 'Second cron job']) {
    await page.getByRole('button', { name: 'Добавить задание' }).click()
    await page.getByLabel('Название', { exact: true }).fill(name)
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect(page.getByRole('dialog')).not.toBeVisible()
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  }
  await expect(page.getByRole('switch', { name: 'Задание включено' })).toHaveCount(2)
  await page.getByRole('switch', { name: 'Задание включено' }).first().click()
  await expect(page.getByRole('switch', { name: 'Задание включено' }).first()).not.toBeChecked()
  await page.getByRole('button', { name: 'Изменить', exact: true }).first().click()
  await page.getByLabel('Название', { exact: true }).fill('Edited cron job')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.getByText('Edited cron job', { exact: true })).toBeVisible()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Удалить задание' }).first().click()
  await expect(page.getByRole('switch', { name: 'Задание включено' })).toHaveCount(1)
})

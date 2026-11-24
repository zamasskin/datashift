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

test('full width flow uses drawers, contextual actions and a preview dialog', async ({ page }) => {
  await page.route('**/migrations/fetch-config-test', (route) => {
    const configs = route.request().postDataJSON().fetchConfigs
    const id = configs.at(-1)?.id
    return route.fulfill({
      json: {
        data: {
          dataType: 'array_columns',
          datasetId: id,
          data: [{ id: 1, name: id }],
          meta: { columns: ['id', 'name'] },
        },
        meta: {
          params: {},
          progressList: [],
          suggestions: Object.fromEntries(configs.map((item: any) => [item.id, ['id', 'name']])),
        },
      },
    })
  })
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Multi input flow')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+\/edit$/)
  await expect(page.getByRole('tablist')).toHaveCount(0)
  await page.getByRole('button', { name: 'Добавить данные', exact: true }).click()
  await page.getByRole('menuitem', { name: 'SQL запрос', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveAttribute('data-slot', 'sheet-content')
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Применить', exact: true })
  ).toBeInViewport()
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true })
  ).toBeInViewport()
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.reload()
  const props = JSON.parse((await page.locator('#app').getAttribute('data-page'))!).props
  const url = page.url().replace(/\/edit$/, '')
  const seeded = await page.request.put(url, {
    headers: { 'X-CSRF-TOKEN': props.csrfToken },
    maxRedirects: 0,
    data: {
      name: 'Multi input flow',
      isActive: false,
      params: [],
      saveMappings: [],
      fetchConfigs: [
        {
          id: 'products',
          label: 'Товары',
          type: 'sql',
          params: { sourceId: 1, query: 'SELECT 1' },
        },
        { id: 'stock', label: 'Остатки', type: 'sql', params: { sourceId: 2, query: 'SELECT 1' } },
        { id: 'prices', label: 'Цены', type: 'sql', params: { sourceId: 3, query: 'SELECT 1' } },
      ],
    },
  })
  expect(seeded.status()).toBe(302)
  await page.reload()
  await page.getByRole('button', { name: 'Выбрать датасет Товары', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('table')).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия блока Товары', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Предпросмотр блока', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'products', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.getByRole('button', { name: 'Действия блока Товары', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Объединить с…', exact: true }).click()
  const inspector = page.getByRole('dialog').locator('[data-slot="inline-editor"]')
  await expect(inspector.getByTitle('Левый датасет')).toContainText('Товары')
  await inspector.getByTitle('Правый датасет').click()
  await page.getByRole('option', { name: 'Остатки · stock', exact: true }).click()
  await page.getByLabel('Название датасета').fill('Товары с остатками')
  await inspector.getByRole('button', { name: 'Добавить правило', exact: false }).click()
  await inspector.locator('input').nth(0).fill('products.id')
  await inspector.locator('input').nth(1).fill('stock.id')
  await inspector.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Выбрать датасет Товары с остатками', exact: true })
  ).toBeInViewport()
  await page.getByRole('button', { name: 'Действия блока Товары с остатками', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Объединить с…', exact: true }).click()
  await expect(inspector.getByTitle('Левый датасет')).toContainText('Товары с остатками')
  await inspector.getByTitle('Правый датасет').click()
  await page.getByRole('option', { name: 'Цены · prices', exact: true }).click()
  await inspector.getByRole('button', { name: 'Применить', exact: true }).click()
  await page.getByRole('button', { name: 'Действия блока merge_2', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Запросить данные', exact: true }).hover()
  await page.getByRole('menuitem', { name: 'SQL запрос', exact: true }).click()
  await expect(page.getByLabel('Выполнить после', { exact: true })).toContainText('merge_2')
  await page.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.getByRole('button', { name: 'Сохранить миграцию', exact: true }).click()
  await expect(page.getByText('Миграция сохранена', { exact: true })).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Выбрать датасет Товары с остатками', exact: true })
  ).toBeVisible()
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.getByRole('button', { name: 'Выбрать датасет Товары', exact: true }).click()
    await page.evaluate('new Promise(requestAnimationFrame)')
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true)
    const products = await page
      .getByRole('group', { name: 'Блок Товары', exact: true })
      .boundingBox()
    const stock = await page.getByRole('group', { name: 'Блок Остатки', exact: true }).boundingBox()
    const merged = await page
      .getByRole('group', { name: 'Блок Товары с остатками', exact: true })
      .boundingBox()
    expect(merged!.y).toBeGreaterThan(products!.y + products!.height)
    expect(merged!.y).toBeGreaterThan(stock!.y + stock!.height)
    expect(
      await page
        .getByLabel('Схема потока данных', { exact: true })
        .evaluate((element) => element.clientHeight)
    ).toBeGreaterThanOrEqual(200)
    expect(
      await page
        .getByLabel('Схема потока данных', { exact: true })
        .evaluate(
          (element) =>
            element.scrollHeight <= element.clientHeight &&
            element.scrollWidth <= element.clientWidth
        )
    ).toBe(true)
    if (width < 640) {
      expect(stock!.x).toBe(products!.x)
      expect(stock!.y).toBeGreaterThan(products!.y + products!.height)
    }
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: 'Настроить Товары', exact: true }).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByRole('button', { name: 'Применить', exact: true })).toBeInViewport()
    await expect(drawer.getByRole('button', { name: 'Отмена', exact: true })).toBeInViewport()
    await page.getByLabel('Название датасета').fill('Cancelled name')
    await drawer.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(drawer).toBeHidden()
    await expect(
      page.getByRole('button', { name: 'Выбрать датасет Товары', exact: true })
    ).toBeFocused()
    await page.getByRole('button', { name: 'Настроить Товары', exact: true }).click()
    await expect(page.getByLabel('Название датасета')).toHaveValue('Товары')
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await page.getByRole('button', { name: 'Действия блока Товары', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Предпросмотр блока', exact: true }).click()
    await expect(drawer.getByRole('heading', { name: 'Предпросмотр блока: Товары' })).toBeVisible()
    await expect(drawer.getByRole('cell', { name: 'products', exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: 'Обновить', exact: true })).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
  }
  await page.getByRole('button', { name: 'Выбрать датасет Остатки', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Действия блока Остатки', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Предпросмотр блока', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'stock', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Обновить', exact: true }).click()
  await expect(page.getByRole('cell', { name: 'stock', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('button', { name: 'Действия блока Товары', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Удалить блок', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Товары с остатками')
  await expect(dialog).toContainText('merge_2')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await expect(
    page.getByRole('button', { name: 'Выбрать датасет Товары', exact: true })
  ).toBeVisible()
  await page.getByRole('button', { name: 'Параметры', exact: true }).click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Параметры', exact: true })
  ).toBeVisible()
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
  await expect(page).toHaveURL(/\/migrations\/\d+\/edit$/)
  // Seed the editor via its real save endpoint; SQL metadata and preview are isolated above.
  await page.reload()
  const props = JSON.parse((await page.locator('#app').getAttribute('data-page'))!).props
  const response = await page.request.put(page.url().replace(/\/edit$/, ''), {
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
  await page.getByRole('button', { name: 'Настроить items', exact: true }).click()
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
  await dialog.getByRole('button', { name: 'Применить', exact: true }).click()
  await expect(dialog.getByRole('combobox').filter({ hasText: 'Только обновлять' })).toBeVisible()
  await page.getByRole('button', { name: 'Сохранить миграцию', exact: true }).click()
  await expect(page.getByText('Миграция сохранена', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Настроить items', exact: true }).click()
  await expect(dialog.getByRole('combobox').filter({ hasText: 'Только обновлять' })).toBeVisible()
  await expect(dialog.getByLabel('name', { exact: true })).toBeChecked()
  await expect(dialog.getByLabel('id', { exact: true })).not.toBeChecked()
  await page.route('**/migrations/fetch-config-test', (route) =>
    route.fulfill({ json: { error: 'Preview unavailable' } })
  )
  await page.reload()
  await page.getByRole('button', { name: 'Настроить items', exact: true }).click()
  await expect(page.getByText('Preview unavailable', { exact: true }).first()).toBeVisible()
  await expect(dialog).toBeVisible()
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
  await expect(page).toHaveURL(/\/migrations\/\d+\/edit$/)
  const migrationId = page.url().split('/').at(-2)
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

test('overview is the default destination and refreshes failed run history', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Overview browser check')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+\/edit$/)
  const overviewUrl = page.url().replace(/\/edit$/, '')
  await expect(page.getByText('Активность миграции', { exact: true })).toBeHidden()
  await page.getByRole('link', { name: 'Вернуться к обзору' }).click()
  await expect(page).toHaveURL(overviewUrl)
  await expect(page.getByRole('button', { name: 'Запустить', exact: true })).toBeDisabled()
  await expect(page.getByText('История запусков', { exact: true })).toBeVisible()
  await page.reload()
  const props = JSON.parse((await page.locator('#app').getAttribute('data-page'))!).props
  // Missing connections fail before any data can be written.
  const response = await page.request.put(overviewUrl, {
    headers: { 'X-CSRF-TOKEN': props.csrfToken },
    maxRedirects: 0,
    data: {
      name: 'Overview browser check',
      isActive: false,
      params: [],
      fetchConfigs: [
        { id: 'missing', type: 'sql', params: { sourceId: 9999999, query: 'SELECT 1 AS id' } },
      ],
      saveMappings: [
        {
          id: 'missing_destination',
          destinationId: 9999999,
          table: 'unused',
          strategy: 'insert',
          savedMapping: [{ resultColumn: 'id', tableColumn: 'id' }],
          updateOn: [],
        },
      ],
    },
  })
  expect(response.status()).toBe(302)
  await page.reload()
  await page.getByRole('button', { name: 'Запустить', exact: true }).click()
  await expect(page.getByText('Последняя ошибка', { exact: false })).toBeVisible({ timeout: 15000 })
  const history = page
    .locator('[data-slot="card"]')
    .filter({ has: page.getByText('История запусков', { exact: true }) })
  await expect(history.getByText('Ошибка', { exact: true })).toBeVisible()
  await history.locator('summary').click()
  await expect(
    history.getByRole('link', { name: 'Подробности ошибки', exact: false })
  ).toBeVisible()
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate('new Promise(requestAnimationFrame)')
    expect(await page.evaluate('document.documentElement.scrollWidth <= innerWidth')).toBe(true)
  }
  await page.getByRole('link', { name: 'Настроить', exact: true }).click()
  await expect(page).toHaveURL(`${overviewUrl}/edit`)
  await expect(page.getByText('Поток данных', { exact: true })).toBeVisible()
})

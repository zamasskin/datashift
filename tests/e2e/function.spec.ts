import { expect, test } from '@playwright/test'

test('function completion and JSON tree select an array inside an indexed element', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.goto('/login')
  await page.getByLabel('Email').fill('browser@example.test')
  await page.getByLabel('Пароль', { exact: true }).fill('browser-password')
  await page.getByRole('button', { name: 'Авторизоваться' }).click()
  await expect(page).toHaveURL('http://127.0.0.1:3334/')
  await page.goto('/migrations')
  await page.getByRole('button', { name: 'Добавить миграцию' }).click()
  await page.getByLabel('Имя миграции').fill('Function JSON tree')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page).toHaveURL(/\/migrations\/\d+\/edit$/)
  const props = JSON.parse((await page.locator('#app').getAttribute('data-page'))!).props
  const url = page.url()
  const seeded = await page.request.put(url.replace(/\/edit$/, ''), {
    headers: { 'X-CSRF-TOKEN': props.csrfToken },
    maxRedirects: 0,
    data: {
      name: 'Function JSON tree',
      isActive: false,
      params: [],
      saveMappings: [],
      fetchConfigs: [
        {
          type: 'function',
          id: 'catalog',
          label: 'Каталог',
          params: {
            code: 'export async function main() { return { groups: [{ items: [{ id: 1, name: "One" }] }] }; }',
            entrypoint: 'main',
          },
        },
        {
          type: 'function',
          id: 'rows',
          label: 'Строки',
          params: {
            code: 'export async function main() { return [{ id: 1, source: getBlock("catalog").label }]; }',
            entrypoint: 'main',
          },
        },
      ],
    },
  })
  expect(seeded.status()).toBe(302)
  await page.reload()
  await page.getByRole('button', { name: 'Настроить Строки', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog
    .getByRole('button', { name: 'Обновить данные предыдущих блоков', exact: true })
    .click()
  await expect(dialog.getByText('Каталог · catalog ✓', { exact: true })).toBeVisible()
  await expect(dialog.getByText('main.js', { exact: true })).toBeVisible()
  await page.locator('.monaco-editor .view-lines').click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText('const block = getBlock("catalog");\nblock.data.groups[0].')
  await page.keyboard.press('Control+Space')
  await expect(page.locator('.suggest-widget.visible')).toContainText('items')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await page.locator('.monaco-editor .view-lines').click()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.insertText(
    'export async function main() {\n  const moment = await loadModule("moment");\n  return moment.ut'
  )
  await page.keyboard.press('Control+Space')
  await expect(page.locator('.suggest-widget.visible')).toContainText('utc')
  await page.keyboard.press('Escape')
  await dialog.getByText('Каталог · catalog ✓', { exact: true }).click()
  await dialog
    .getByRole('button', { name: 'Вставить getBlock("catalog").data', exact: true })
    .click()
  await expect(page.locator('.monaco-editor .view-lines')).toContainText('getBlock("catalog").data')
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
  await page.getByRole('button', { name: 'Объединить', exact: true }).click()
  await dialog.getByTitle('Левый датасет').click()
  await page.getByRole('option', { name: 'Каталог · catalog', exact: true }).click()
  await dialog.getByTitle('Правый датасет').click()
  await page.getByRole('option', { name: 'Строки · rows', exact: true }).click()
  await dialog.getByTitle('data.groups', { exact: true }).click()
  await dialog.getByTitle('data.groups[0]', { exact: true }).click()
  await dialog
    .getByRole('button', { name: 'Выбрать массив data.groups[0].items', exact: true })
    .click()
  await expect(dialog.getByText('data.groups[0].items', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Добавить правило', exact: false }).click()
  const fields = dialog.locator('[data-slot="inline-editor"] input')
  await fields.nth(0).fill('catalog.id')
  await fields.nth(1).fill('rows.id')
  await page.getByLabel('Название датасета').fill('Объединённый JSON')
  await dialog.getByRole('button', { name: 'Применить', exact: true }).click()
  await page.getByRole('button', { name: 'Сохранить миграцию', exact: true }).click()
  await expect(page.getByText('Миграция сохранена', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Действия блока Объединённый JSON', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Предпросмотр блока', exact: true }).click()
  await expect(dialog.getByRole('cell', { name: 'One', exact: true })).toBeVisible()
  await expect(dialog.getByRole('cell', { name: 'Каталог', exact: true })).toBeVisible()
})

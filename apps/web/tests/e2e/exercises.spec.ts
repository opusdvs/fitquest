import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'

const password = 'FitQuest test account password'
const viewports = [[320, 844], [359, 844], [360, 844], [390, 844], [768, 1024], [1023, 800], [1024, 800], [1280, 800], [1440, 900]]
const createLabel = 'Создать личное упражнение'

async function registerAndSignIn(page: Page) {
  const email = `fitquest-${randomUUID()}@example.test`
  await page.goto('/register')
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/workouts$/)
  await page.getByRole('link', { name: 'Упражнения', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Упражнения', exact: true })).toBeVisible()
  await expect(page.getByText('Жим гантелей', { exact: true }).filter({ visible: true })).toBeVisible()
}

function category(page: Page, label: string) {
  return page.getByRole('button', { name: label, exact: true })
}

function createButton(page: Page) {
  return page.getByRole('button', { name: createLabel, exact: true })
}

async function openCreate(page: Page) {
  await createButton(page).click()
  const dialog = page.getByRole('dialog', { name: createLabel })
  await expect(dialog).toBeVisible()
  return dialog
}

async function createExercise(page: Page, name: string, categoryLabel: string, typeLabel: string) {
  const dialog = await openCreate(page)
  await dialog.getByLabel('Название', { exact: true }).fill(name)
  await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: categoryLabel })
  await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: typeLabel })
  const response = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/exercises') && response.request().method() === 'POST',
  )
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  expect((await response).status()).toBe(201)
  await expect(dialog).not.toBeVisible()
}

test('каталог, фильтр, создание обоих типов, адаптивность и сохранение после перезагрузки', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  await registerAndSignIn(page)
  await expect(category(page, 'Все категории')).toHaveAttribute('aria-pressed', 'true')
  await category(page, 'Кардио').click()
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByText('Жим гантелей', { exact: true }).filter({ visible: true })).not.toBeVisible()
  await expect(category(page, 'Кардио')).toHaveAttribute('aria-pressed', 'true')
  const filteredUrl = page.url()
  expect(new URL(filteredUrl).searchParams.get('categoryId')).toMatch(/^[0-9a-f-]{36}$/)
  await page.reload()
  await expect(category(page, 'Кардио')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()

  const strengthName = `Личное силовое ${randomUUID()}`
  const cardioName = `Личное кардио ${randomUUID()}`
  await createExercise(page, strengthName, 'Верх тела', 'Силовое')
  await expect(page).toHaveURL(filteredUrl)
  await expect(page.getByRole('status').filter({ hasText: 'Упражнение добавлено.' })).toContainText('Верх тела')
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).not.toBeVisible()
  await createExercise(page, cardioName, 'Кардио', 'Кардио')
  await expect(page.getByText(cardioName, { exact: true }).filter({ visible: true })).toBeVisible()
  await category(page, 'Все категории').click()
  await expect(page).toHaveURL(/\/exercises$/)
  await expect(page.getByRole('row').filter({ hasText: strengthName })).toContainText('Силовое')
  await expect(page.getByRole('row').filter({ hasText: strengthName })).toContainText('Личный')
  await expect(page.getByRole('row').filter({ hasText: cardioName })).toContainText('Кардио')
  await expect(page.getByRole('row').filter({ hasText: 'Жим гантелей' })).toContainText('Общий')
  await page.goBack()
  await expect(page).toHaveURL(filteredUrl)
  await expect(category(page, 'Кардио')).toHaveAttribute('aria-pressed', 'true')
  await page.goForward()
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByText(cardioName, { exact: true }).filter({ visible: true })).toBeVisible()

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`exercises-${width}.png`) })
    const dialog = await openCreate(page)
    const name = dialog.getByLabel('Название', { exact: true })
    await expect(name).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(name).toBeFocused()
    await name.fill('Пример личного упражнения')
    await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Низ тела' })
    await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
    await page.screenshot({ path: testInfo.outputPath(`exercise-dialog-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(createButton(page)).toBeFocused()
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  for (const [width, height] of [[320, 844], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(createButton(page)).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`exercises-${width}-200-percent.png`) })
    const dialog = await openCreate(page)
    const name = dialog.getByLabel('Название', { exact: true })
    await name.fill('Пример личного упражнения')
    await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Кардио' })
    await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Кардио' })
    await expect.poll(() => dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`exercise-dialog-${width}-200-percent.png`) })
    await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(dialog).not.toBeVisible()
  }
  expect(errors).toEqual([])
})

test('личный каталог и черновик очищаются при смене аккаунта в той же вкладке', async ({ page, context }) => {
  await registerAndSignIn(page)
  const exerciseName = `Только владелец ${randomUUID()}`
  await createExercise(page, exerciseName, 'Низ тела', 'Силовое')
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).toBeVisible()
  const draftName = 'Несохранённый черновик первого аккаунта'
  const dialog = await openCreate(page)
  await dialog.getByLabel('Название', { exact: true }).fill(draftName)

  const other = await context.newPage()
  await other.goto('/profile')
  await other.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(dialog).not.toBeVisible()
  await registerAndSignIn(page)
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).not.toBeVisible()
  await expect(page.getByText('Жим гантелей', { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  const newDialog = await openCreate(page)
  await expect(newDialog.getByLabel('Название', { exact: true })).toHaveValue('')
  await expect(page.getByText(draftName, { exact: true }).filter({ visible: true })).not.toBeVisible()
})

test('ошибки чтения и создания не теряют введённые значения', async ({ page }) => {
  await registerAndSignIn(page)
  // Сбой чтения моделируется браузером, а повтор идёт в настоящий API.
  await page.route('**/api/v1/exercises*', async (route) => {
    await route.abort('failed')
  }, { times: 1 })
  await category(page, 'Кардио').click()
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()

  const dialog = await openCreate(page)
  const name = dialog.getByLabel('Название', { exact: true })
  const categorySelect = dialog.getByLabel('Категория', { exact: true })
  const type = dialog.getByLabel('Тип упражнения', { exact: true })
  const save = dialog.getByRole('button', { name: 'Сохранить', exact: true })
  const exerciseName = `Упражнение после повтора ${randomUUID()}`
  await name.fill('   ')
  await categorySelect.selectOption({ label: 'Кардио' })
  await type.selectOption({ label: 'Кардио' })
  await save.click()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toBeFocused()
  await name.fill(exerciseName)

  for (const [field, control] of [['/categoryId', categorySelect], ['/type', type]] as const) {
    const message = field === '/categoryId' ? 'Проверьте категорию.' : 'Проверьте тип.'
    await page.route('**/api/v1/exercises', async (route) => {
      await route.fulfill({
        status: 422,
        json: {
          code: 'validation_failed',
          message: 'Проверьте значения полей.',
          requestId: randomUUID(),
          fieldErrors: [{ location: 'body', field, message }],
        },
      })
    }, { times: 1 })
    await save.click()
    await expect(control).toHaveAttribute('aria-invalid', 'true')
    await expect(control).toBeFocused()
    await expect(dialog.getByText(message, { exact: true })).toBeVisible()
    await expect(name).toHaveValue(exerciseName)
    await expect(type).toHaveValue('cardio')
  }

  let attempts = 0
  await page.route('**/api/v1/exercises', async (route) => {
    attempts++
    await route.fulfill({
      status: 404,
      json: { code: 'not_found', message: 'Категория недоступна', requestId: randomUUID() },
    })
  }, { times: 1 })
  const categoriesResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/exercise-categories') && response.status() === 200,
  )
  await save.click()
  await categoriesResponse
  await expect(dialog).toBeVisible()
  await expect(name).toHaveValue(exerciseName)
  await expect(type).toHaveValue('cardio')
  expect(attempts).toBe(1)
  await categorySelect.selectOption({ label: 'Кардио' })
  await save.click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).toBeVisible()
})

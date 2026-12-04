import { randomUUID } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { type Page, expect, test } from '@playwright/test'

const accountsFile = process.env.FITQUEST_E2E_ACCOUNTS_FILE

function recordAccount(record: { email: string, id?: string }) {
  if (accountsFile) appendFileSync(accountsFile, JSON.stringify(record) + '\n', { mode: 0o600 })
}
const workoutDate = '2026-10-20'
const month = workoutDate.slice(0, 7)

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

function nav(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true }).filter({ visible: true })
}

async function registerAndSignIn(page: Page, fromLogin = false) {
  const email = `fitquest-${randomUUID()}@example.test`
  const password = randomUUID()
  // Keep an inventory of synthetic accounts even if a registration response is lost.
  recordAccount({ email })
  if (fromLogin) await nav(page, 'Создать аккаунт').click()
  else await page.goto('/register')
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  async function fillCredentials() {
    await page.getByLabel('Электронная почта', { exact: true }).fill(email)
    await page.getByLabel('Пароль', { exact: true }).fill(password)
  }
  await fillCredentials()
  const registered = page.waitForResponse(response =>
    response.request().method() === 'POST' && response.url().endsWith('/api/v1/auth/register'))
  await button(page, 'Зарегистрироваться').click()
  const response = await registered
  expect(response.status()).toBe(201)
  const account = await response.json()
  expect(account.email).toBe(email)
  expect(account.id).toMatch(/^[0-9a-f-]{36}$/)
  recordAccount({ email, id: account.id })
  await expect(page).toHaveURL(/\/login$/)
  await fillCredentials()
  await button(page, 'Войти').click()
  await expect(page).toHaveURL(/\/workouts$/)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`MVP ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, locale: 'ru-RU', timezoneId: 'America/New_York' })
    test('вход, личное упражнение, смешанная тренировка, история, календарь и выход', async ({ page }, testInfo) => {
      test.setTimeout(120_000)
      const target = new URL(testInfo.project.use.baseURL!)
      if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)) {
        expect(target.protocol).toBe('https:')
        expect(accountsFile, 'Для HTTPS-стенда укажите закрытый файл FITQUEST_E2E_ACCOUNTS_FILE').toBeTruthy()
      }
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => {
        if (response.status() >= 400 && !(response.status() === 401 && response.url().endsWith('/auth/refresh'))) {
          errors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
        }
      })
      page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(`${request.method()} ${new URL(request.url()).pathname}: ${request.failure()?.errorText}`)
      })
      page.on('console', message => {
        if (message.type() === 'error' && !/status of 401\b/.test(message.text())) errors.push(message.text())
      })
      async function capture(name: string) {
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
        await page.screenshot({ path: testInfo.outputPath(`${name}.png`) })
        if (viewport.width === 1440) {
          for (const [width, height] of [[768, 1024], [1280, 800]]) {
            await page.setViewportSize({ width, height })
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
            await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`) })
          }
          await page.setViewportSize(viewport)
        }
      }

      await registerAndSignIn(page)
      await nav(page, 'Профиль').click()
      await page.getByLabel('Часовой пояс', { exact: true }).selectOption('Europe/Vilnius')
      await button(page, 'Сохранить').click()
      await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
      await page.reload()
      await expect(page.getByLabel('Часовой пояс', { exact: true })).toHaveValue('Europe/Vilnius')
      await capture('profile')
      await nav(page, 'Упражнения').click()
      await button(page, 'Создать личное упражнение').click()
      const dialog = page.getByRole('dialog')
      const name = `Личное упражнение ${randomUUID()}`
      await dialog.getByLabel('Название', { exact: true }).fill(name)
      await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Верх тела' })
      await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
      const exerciseResponse = page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/exercises'))
      await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
      expect((await exerciseResponse).status()).toBe(201)
      await expect(page.getByText(name, { exact: true }).filter({ visible: true })).toBeVisible()
      await capture('catalog')

      await nav(page, 'История').click()
      await button(page, 'Записать тренировку').click()
      await page.getByRole('button', { name: /Начало тренировки/ }).click()
      await page.getByLabel('Дата', { exact: true }).fill(workoutDate)
      await page.getByLabel('Время', { exact: true }).fill('12:15')
      await button(page, 'Добавить упражнение').click()
      await page.getByText(name, { exact: true }).filter({ visible: true }).click()
      await button(page, 'Добавить подход').last().click()
      await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('12')
      await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('12,345')
      await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
      await button(page, 'Добавить подход').click()
      await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('10')
      await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('20')
      await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
      await button(page, 'Добавить упражнение').click()
      await page.getByText('Бег', { exact: true }).filter({ visible: true }).click()
      await button(page, 'Добавить подход').last().click()
      await page.getByRole('dialog').getByLabel('Минуты', { exact: true }).fill('8')
      await page.getByRole('dialog').getByLabel('Секунды', { exact: true }).fill('30')
      await page.getByRole('dialog').getByLabel('Дистанция', { exact: true }).fill('1,234')
      await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
      await button(page, 'Добавить подход').nth(1).click()
      await page.getByRole('dialog').getByLabel('Минуты', { exact: true }).fill('2')
      await page.getByRole('dialog').getByLabel('Секунды', { exact: true }).fill('20')
      await page.getByRole('dialog').getByLabel('Дистанция', { exact: true }).fill('0,345')
      await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
      await capture('editor')
      const saved = page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/workouts'))
      await button(page, 'Сохранить').click()
      const created = await saved
      expect(created.status()).toBe(201)
      expect(created.request().postDataJSON().startedAt).toBe('2026-10-20T09:15:00Z')
      expect(created.request().postDataJSON().exercises.map((exercise: { sets: unknown[] }) => exercise.sets.length)).toEqual([2, 2])
      await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
      const detailPath = new URL(page.url()).pathname
      await page.reload()
      await expect(page.locator('header time')).toContainText('12:15')
      await expect(page.getByText(name, { exact: true })).toBeVisible()
      await expect(page.getByText('Бег', { exact: true })).toBeVisible()
      await expect(page.getByRole('cell', { name: '12,345 кг', exact: true })).toBeVisible()
      await expect(page.getByRole('cell', { name: '1,234 км', exact: true })).toBeVisible()
      await capture('details')
      await nav(page, 'История').click()
      await page.locator(`a[href="${detailPath}"]`).filter({ visible: true }).click()
      await expect(page).toHaveURL(new RegExp(`${detailPath}$`))
      await expect(page.getByText(name, { exact: true })).toBeVisible()
      await expect(page.getByRole('cell', { name: '12,345 кг', exact: true })).toBeVisible()
      await button(page, 'Редактировать').click()
      await button(page, `Подход №2: ${name}`).click()
      await expect(page.getByRole('dialog').getByLabel('Повторения', { exact: true })).toHaveValue('10')
      await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('21,5')
      await button(page, 'Применить').click()
      const changed = page.waitForResponse(response =>
        response.request().method() === 'PATCH' && response.url().endsWith(`/api/v1${detailPath}`))
      await button(page, 'Сохранить').click()
      expect((await changed).status()).toBe(200)
      await expect(page).toHaveURL(new RegExp(`${detailPath}$`))
      await page.reload()
      await expect(page.getByRole('cell', { name: '21,5 кг', exact: true })).toBeVisible()
      await nav(page, 'История').click()
      await button(page, 'Записать тренировку').click()
      await page.getByRole('button', { name: /Начало тренировки/ }).click()
      await page.getByLabel('Дата', { exact: true }).fill(workoutDate)
      await page.getByLabel('Время', { exact: true }).fill('14:00')
      await button(page, 'Добавить упражнение').click()
      await page.getByText(name, { exact: true }).filter({ visible: true }).click()
      await button(page, 'Добавить подход').last().click()
      await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('8')
      await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('15')
      await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
      await button(page, 'Сохранить').click()
      await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
      const secondPath = new URL(page.url()).pathname
      expect(secondPath).not.toBe(detailPath)
      await page.clock.setFixedTime(new Date(`${workoutDate}T12:00:00Z`))
      await nav(page, 'Календарь').click()
      await page.getByRole('grid').getByRole('button', { name: /20 октября/ }).click()
      const calendarLinks = page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')
      await expect(calendarLinks).toHaveCount(2)
      await expect(calendarLinks.first()).toHaveAttribute('href', detailPath)
      await expect(calendarLinks.last()).toHaveAttribute('href', secondPath)
      await capture('calendar')
      await calendarLinks.last().click()
      await expect(page.getByText(name, { exact: true })).toBeVisible()
      await button(page, 'Дополнительные действия').click()
      await button(page, 'Удалить тренировку').click()
      const deleted = page.waitForResponse(response =>
        response.request().method() === 'DELETE' && response.url().endsWith(`/api/v1${secondPath}`))
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
      expect((await deleted).status()).toBe(204)
      await expect(page).toHaveURL(/\/workouts$/)
      await expect(page.locator(`a[href="${secondPath}"]`)).toHaveCount(0)
      await nav(page, 'Календарь').click()
      await page.getByRole('grid').getByRole('button', { name: /20 октября/ }).click()
      await expect(calendarLinks).toHaveCount(1)
      await expect(calendarLinks.first()).toHaveAttribute('href', detailPath)

      await nav(page, 'Профиль').click()
      await button(page, 'Выйти').click()
      await expect(page).toHaveURL(/\/login$/)
      await registerAndSignIn(page, true)
      await expect(page.getByText('Пока нет тренировок', { exact: true })).toBeVisible()
      await expect(page.locator(`a[href="${detailPath}"]`)).toHaveCount(0)
      await nav(page, 'Упражнения').click()
      await expect(page.getByText('Жим гантелей', { exact: true }).filter({ visible: true })).toBeVisible()
      await expect(page.getByText(name, { exact: true })).toHaveCount(0)
      await nav(page, 'Календарь').click()
      await expect(page).toHaveURL(new RegExp(`month=${month}`))
      await expect(page.getByText('В этом месяце нет тренировок')).toBeVisible()
      await nav(page, 'Профиль').click()
      await button(page, 'Выйти').click()
      await expect(page).toHaveURL(/\/login$/)
      for (const path of [detailPath, '/exercises', '/calendar', '/profile']) {
        await page.goto(path)
        await expect(page).toHaveURL(/\/login$/)
        await expect(page.getByText(name, { exact: true })).toHaveCount(0)
      }
      expect(errors).toEqual([])
    })
  })
}

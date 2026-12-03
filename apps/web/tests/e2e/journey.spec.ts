import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'

const password = 'FitQuest test account password'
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
  if (fromLogin) await nav(page, 'Создать аккаунт').click()
  else await page.goto('/register')
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  async function fillCredentials() {
    await page.getByLabel('Электронная почта', { exact: true }).fill(email)
    await page.getByLabel('Пароль', { exact: true }).fill(password)
  }
  await fillCredentials()
  await button(page, 'Зарегистрироваться').click()
  await expect(page).toHaveURL(/\/login$/)
  await fillCredentials()
  await button(page, 'Войти').click()
  await expect(page).toHaveURL(/\/workouts$/)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`MVP ${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, locale: 'ru-RU', timezoneId: 'America/New_York' })
    test('вход, личное упражнение, смешанная тренировка, история, календарь и выход', async ({ page }, testInfo) => {
      test.setTimeout(90_000)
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
      }

      await registerAndSignIn(page)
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
      await page.getByLabel('Дата', { exact: true }).fill(workoutDate)
      await page.getByLabel('Время', { exact: true }).fill('12:15')
      await button(page, 'Добавить упражнение').click()
      await page.getByText(name, { exact: true }).filter({ visible: true }).click()
      await page.getByLabel(/Повторения/).first().fill('12')
      await page.getByLabel(/Вес/).first().fill('12,345')
      await button(page, 'Добавить упражнение').click()
      await page.getByText('Бег', { exact: true }).filter({ visible: true }).click()
      await page.getByLabel(/Минуты/).first().fill('8')
      await page.getByLabel(/Секунды/).first().fill('30')
      await page.getByLabel(/Дистанция/).first().fill('1,234')
      await capture('editor')
      const saved = page.waitForResponse(response =>
        response.request().method() === 'POST' && response.url().endsWith('/api/v1/workouts'))
      await button(page, 'Сохранить').click()
      expect((await saved).status()).toBe(201)
      await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
      const detailPath = new URL(page.url()).pathname
      await page.reload()
      await expect(page.getByText(name, { exact: true })).toBeVisible()
      await expect(page.getByText('Бег', { exact: true })).toBeVisible()
      await expect(page.getByText(/12[,.]345/)).toBeVisible()
      await expect(page.getByText(/1[,.]234/)).toBeVisible()
      await capture('details')
      await nav(page, 'История').click()
      await page.locator(`a[href="${detailPath}"]`).filter({ visible: true }).click()
      await expect(page).toHaveURL(new RegExp(`${detailPath}$`))
      await expect(page.getByText(name, { exact: true })).toBeVisible()
      await expect(page.getByText(/12[,.]345/)).toBeVisible()
      await page.clock.setFixedTime(new Date(`${workoutDate}T12:00:00Z`))
      await nav(page, 'Календарь').click()
      await page.getByRole('grid').getByRole('button', { name: /20 октября/ }).click()
      const calendarLink = page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')
      await expect(calendarLink).toHaveAttribute('href', detailPath)
      await capture('calendar')
      await calendarLink.click()
      await expect(page.getByText(name, { exact: true })).toBeVisible()

      await nav(page, 'Профиль').click()
      await button(page, 'Выйти').click()
      await expect(page).toHaveURL(/\/login$/)
      await registerAndSignIn(page, true)
      await expect(page.getByText('Пока нет тренировок', { exact: true })).toBeVisible()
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

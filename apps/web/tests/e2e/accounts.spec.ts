import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'

const password = 'FitQuest test account password'
const refreshEndpoint = '**/api/v1/auth/refresh'

async function fillCredentials(page: Page, email: string) {
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
}

async function signIn(page: Page, email: string) {
  await fillCredentials(page, email)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByRole('link', { name: 'История', exact: true })).toHaveCount(0)
}

async function registerAndSignIn(page: Page, beforeRegister?: () => Promise<void>) {
  const email = `fitquest-${randomUUID()}@example.test`
  await page.goto('/register')
  if (beforeRegister) await beforeRegister()
  await fillCredentials(page, email)
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Аккаунт создан. Войдите в FitQuest.')).toBeVisible()
  await signIn(page, email)
  return email
}

async function expectProfile(page: Page, email: string) {
  await expect(page).toHaveURL(/\/profile$/)
  const heading = page.getByRole('heading', { name: 'Профиль', exact: true })
  await expect(heading).toHaveCSS('position', 'absolute')
  await expect(heading).toHaveCSS('height', '1px')
  await expect(page.getByText(email, { exact: true })).toBeVisible()
}

test('регистрация, профиль, обновление JWT и выход', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  const email = await registerAndSignIn(page, async () => {
    await expect(page.getByLabel('Пароль', { exact: true })).toBeVisible()
    for (const [width, height] of [[320, 844], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: testInfo.outputPath(`register-${width}.png`) })
    }
  })

  await page.getByRole('link', { name: 'Профиль', exact: true }).first().click()
  await expectProfile(page, email)
  await expect(page.getByLabel('Часовой пояс', { exact: true })).toHaveValue('UTC')

  const profileWrites: number[] = []
  const refreshStatuses: number[] = []
  // Первый запрос действительно проходит через Go API, который отклоняет отсутствующий JWT.
  await page.route('**/api/v1/profile', async (route) => {
    const request = route.request()
    if (request.method() === 'PATCH') {
      const headers = request.headers()
      delete headers.authorization
      await route.continue({ headers })
      return
    }
    await route.continue()
  }, { times: 1 })
  page.on('response', (response) => {
    if (response.url().endsWith('/api/v1/profile') && response.request().method() === 'PATCH') {
      profileWrites.push(response.status())
    }
    if (response.url().endsWith('/api/v1/auth/refresh')) refreshStatuses.push(response.status())
  })

  await page.getByLabel('Часовой пояс', { exact: true }).selectOption('Europe/Vilnius')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
  expect(profileWrites).toEqual([401, 200])
  expect(refreshStatuses).toEqual([200])

  await page.reload()
  await expectProfile(page, email)
  await expect(page.getByLabel('Часовой пояс', { exact: true })).toHaveValue('Europe/Vilnius')
  for (const [width, height] of [[1440, 900], [1280, 800], [768, 1024], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`profile-${width}.png`) })
  }
  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/')
  await page.getByRole('link', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.screenshot({ path: testInfo.outputPath('login-390.png') })
  await page.goto('/profile')
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expect(page.getByText(email, { exact: true })).toHaveCount(0)
  expect(errors).toEqual([])
})

test('две вкладки последовательно обновляют общую cookie и обе завершают сеанс', async ({ page, context }) => {
  const email = await registerAndSignIn(page)
  const other = await context.newPage()
  const refreshStatuses: number[] = []
  context.on('response', (response) => {
    if (response.url().endsWith('/api/v1/auth/refresh')) refreshStatuses.push(response.status())
  })

  await Promise.all([page.goto('/profile'), other.goto('/profile')])
  await Promise.all([expectProfile(page, email), expectProfile(other, email)])
  expect(refreshStatuses).toEqual([200, 200])

  await other.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(other).toHaveURL(url => url.pathname === '/')
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expect(page.getByText(email, { exact: true })).toHaveCount(0)
})

test('потерянный ответ после ротации требует повторного входа в обеих вкладках', async ({ page, context }) => {
  const email = await registerAndSignIn(page)
  const other = await context.newPage()
  const serverStatuses: number[] = []
  let refreshRequests = 0
  await context.route(refreshEndpoint, async (route) => {
    refreshRequests++
    if (refreshRequests !== 1) {
      await route.continue()
      return
    }
    const response = await route.fetch({ maxRetries: 0 })
    serverStatuses.push(response.status())
    await route.abort()
  })

  await Promise.all([page.goto('/profile'), other.goto('/profile')])
  for (const tab of [page, other]) {
    await expect(tab).toHaveURL(url => url.pathname === '/')
    await expect(tab.getByText(/войдите снова/i)).toBeVisible()
    await expect(tab.getByText(email, { exact: true })).toHaveCount(0)
  }

  await other.reload()
  await expect(other.getByRole('link', { name: 'Войти', exact: true })).toBeVisible()
  expect(serverStatuses).toEqual([200])
  expect(refreshRequests).toBe(1)

  await context.unroute(refreshEndpoint)
  await page.getByRole('link', { name: 'Войти', exact: true }).click()
  await expect(page.getByText(/войдите снова/i)).toBeVisible()
  await signIn(page, email)
  await expect(other).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
})

test('выход можно повторить после потери ответа и перезагрузки', async ({ page }) => {
  const email = await registerAndSignIn(page)
  await page.getByRole('link', { name: 'Профиль', exact: true }).first().click()
  await expectProfile(page, email)
  const serverStatuses: number[] = []
  await page.route('**/api/v1/auth/logout', async (route) => {
    const response = await route.fetch({ maxRetries: 0 })
    serverStatuses.push(response.status())
    await route.abort()
  }, { times: 1 })

  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Повторить выход', exact: true })).toBeVisible()
  expect(serverStatuses).toEqual([204])
  await expect(page.getByText(email, { exact: true })).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: 'Повторить выход', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/')
})

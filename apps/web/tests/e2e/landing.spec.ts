import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { type Locator, type Page, expect, test } from '@playwright/test'
import { button, newWorkout } from './workout-helpers'

const password = 'FitQuest test account password'
const refreshEndpoint = '**/api/v1/auth/refresh'
const calendarUrl = /\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test.use({ colorScheme: 'light', locale: 'ru-RU', timezoneId: 'UTC', reducedMotion: 'reduce' })

function heading(page: Page) {
  return page.getByRole('heading', { name: 'Ваш дневник тренировок', exact: true })
}

function login(page: Page) {
  return page.getByRole('link', { name: 'Войти', exact: true })
}

function register(page: Page) {
  return page.getByRole('link', { name: 'Создать аккаунт', exact: true })
}

async function expectLanding(page: Page) {
  await expect(page).toHaveURL(url => url.pathname === '/' && !url.search && !url.hash)
  await expect(heading(page)).toBeVisible()
  await expect(page).toHaveTitle('FitQuest')
  await expect(page.getByRole('link', { name: 'Профиль', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Календарь', exact: true })).toHaveCount(0)
}

async function pauseRefresh(page: Page) {
  let release!: () => void
  const paused = new Promise<void>(resolve => { release = resolve })
  await page.route(refreshEndpoint, async route => {
    await paused
    await route.continue()
  }, { times: 1 })
  return release
}

async function expectChecking(page: Page, path: string) {
  await expect(page.getByText('Проверяем сессию…', { exact: true })).toBeVisible()
  await expect(heading(page)).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Профиль', exact: true })).toHaveCount(0)
  await expect(page).toHaveURL(url => url.pathname === path)
}

test('гость ждёт проверки сессии, видит главную страницу и переходит к формам и обратно', async ({ page }) => {
  const apiRequests: string[] = []
  const errors: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/v1/')) apiRequests.push(`${request.method()} ${path}`)
  })
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    if (response.status() >= 400 && !(response.status() === 401 && path === '/api/v1/auth/refresh')) {
      errors.push(`${response.status()} ${path}`)
    }
  })

  const release = await pauseRefresh(page)
  try {
    await page.goto('/')
    await expectChecking(page, '/')
  } finally {
    release()
  }
  await expectLanding(page)
  await expect(page.getByText('Жим гантелей лёжа', { exact: true })).toBeVisible()
  await expect(page.getByText('Бег', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Добавить подход|Действия упражнения|Подход №/ })).toHaveCount(0)
  await expect(login(page)).toHaveAttribute('href', '/login')
  await expect(register(page)).toHaveCount(2)
  for (const link of await register(page).all()) await expect(link).toHaveAttribute('href', '/register')

  await login(page).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
  await page.locator('header a[href="/"]').click()
  await expectLanding(page)
  await register(page).first().click()
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await page.locator('header a[href="/"]').click()
  await expectLanding(page)
  await register(page).last().click()
  await expect(page).toHaveURL(/\/register$/)

  // A protected deep link is replaced, not left in history as a redirect loop.
  await page.goto('/profile')
  await expectLanding(page)
  await page.goBack()
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()

  for (const path of [
    '/calendar?month=2026-12&day=2026-12-05',
    '/profile',
    '/workouts',
    '/workouts/new',
    '/workouts/6af70c3c-00e6-477b-9767-f5ae245ca23b',
    '/exercises',
    '/exercises/50fcfdbe-c90f-5eef-bc04-cc794b1f0330',
  ]) {
    await page.goto(path)
    await expectLanding(page)
  }
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
  await page.goto('/register')
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await page.goto('/unknown-page')
  await expect(page.getByRole('heading', { name: 'Страница не найдена', exact: true })).toBeVisible()

  // The presentation example never reads a profile, workout or catalog.
  expect(apiRequests.length).toBeGreaterThan(0)
  expect([...new Set(apiRequests)]).toEqual(['POST /api/v1/auth/refresh'])
  expect(errors).toEqual([])
})

test('регистрация с главной, восстановление сессии и выход сохраняют доступ только владельцу', async ({ page }) => {
  await page.goto('/')
  await expectLanding(page)
  await register(page).first().click()
  const email = `fitquest-${randomUUID()}@example.test`
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await button(page, 'Зарегистрироваться').click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByText('Аккаунт создан. Войдите в FitQuest.')).toBeVisible()
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await button(page, 'Войти').click()
  await expect(page).toHaveURL(calendarUrl)

  const workout = await newWorkout(page)
  const workoutPath = `/workouts/${workout.id}`
  const release = await pauseRefresh(page)
  try {
    await page.goto('/profile')
    await expectChecking(page, '/profile')
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByText(email, { exact: true })).toBeVisible()

  for (const path of ['/', '/login', '/register']) {
    await page.goto(path)
    await expect(page).toHaveURL(calendarUrl)
    await expect(heading(page)).toHaveCount(0)
  }
  await page.goto(workoutPath)
  await expect(page).toHaveURL(url => url.pathname === workoutPath)
  await expect(page.getByText('Пока нет упражнений', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Профиль', exact: true }).first().click()
  await button(page, 'Выйти').click()
  await expectLanding(page)
  await expect(page.getByText(email, { exact: true })).toHaveCount(0)
  await page.goto(workoutPath)
  await expectLanding(page)
  await expect(page.getByText('Пока нет упражнений', { exact: true })).toHaveCount(0)
  // The Go API still enforces authentication, independently of the router.
  for (const path of ['/profile', '/calendar?month=2026-12', '/exercises', workoutPath]) {
    const response = await page.request.get(`/api/v1${path}`)
    expect(response.status()).toBe(401)
  }
})

async function tabTo(page: Page, target: Locator) {
  for (let count = 0; count < 12; count++) {
    if (await target.evaluate(el => el === document.activeElement)) break
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
  expect(await target.evaluate(el => {
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    const outline = Number.parseFloat(style.outlineWidth)
    const offset = Number.parseFloat(style.outlineOffset)
    const clearance = outline + Math.max(0, offset)
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return el.matches(':focus-visible') && style.outlineStyle !== 'none' && outline >= 2
      && rect.left >= clearance && rect.top >= clearance
      && rect.right + clearance <= window.innerWidth && rect.bottom + clearance <= window.innerHeight
      && (hit === el || el.contains(hit))
  })).toBe(true)
}

test('адаптивные варианты главной в обеих темах доступны с клавиатуры', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 400 && !(response.status() === 401 && new URL(response.url()).pathname === '/api/v1/auth/refresh')) {
      errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
    }
  })
  await page.goto('/')
  await expectLanding(page)
  for (const appearance of ['light', 'dark'] as const) {
    const theme = page.getByRole('button', { name: /^Тема:/ })
    await theme.click()
    await page.getByRole('menuitemradio', { name: appearance === 'light' ? 'Светлая' : 'Тёмная', exact: true }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', appearance)
    for (const [width, height] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => document.fonts.ready)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await expect(heading(page)).toBeVisible()
      const results = await new AxeBuilder({ page }).withTags(tags).analyze()
      await info.attach(`axe-landing-${appearance}-${width}`, { contentType: 'application/json', body: JSON.stringify(results.violations, null, 2) })
      expect.soft(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), `${appearance} ${width}`).toEqual([])
      await page.screenshot({ path: info.outputPath(`landing-${appearance}-${width}.png`), fullPage: true })
    }

    for (const width of [320, 359, 360, 1023, 1024]) {
      await page.setViewportSize({ width, height: 844 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await expect(heading(page)).toBeVisible()
      await expect(login(page)).toBeVisible()
      await expect(register(page).first()).toBeVisible()
    }

    await page.setViewportSize({ width: 320, height: 844 })
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    for (const text of ['Жим гантелей лёжа', 'Бег', '12 кг', '10 повт.', '15:00', '2 км', 'Каталог упражнений']) {
      await expect(page.getByText(text, { exact: true }).first()).toBeVisible()
    }
    await page.screenshot({ path: info.outputPath(`landing-${appearance}-320-text200.png`), fullPage: true })
    await tabTo(page, register(page).first())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/register$/)
    await page.locator('header a[href="/"]').click()
    await expectLanding(page)
    await tabTo(page, login(page))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/login$/)
    await page.locator('header a[href="/"]').click()
    await expectLanding(page)
    await tabTo(page, register(page).last())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/register$/)
    await page.locator('header a[href="/"]').click()
    await expectLanding(page)
    await page.evaluate(() => { document.documentElement.style.fontSize = '' })
    await page.setViewportSize({ width: 390, height: 844 })
    await tabTo(page, login(page))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.locator('html')).toHaveAttribute('data-theme', appearance)
    await page.locator('header a[href="/"]').click()
    await expectLanding(page)
    await tabTo(page, register(page).first())
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/register$/)
    await expect(page.locator('html')).toHaveAttribute('data-theme', appearance)
    await page.locator('header a[href="/"]').click()
    await expectLanding(page)
  }
  expect(errors).toEqual([])
})

import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { button, newWorkout, signIn } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

const workoutsEndpoint = '**/api/v1/workouts'

test('создание: блокировка повторного нажатия, ошибка и ручной повтор, старый адрес', async ({ page }, info) => {
  await signIn(page)
  let writes = 0
  const inputs: unknown[] = []
  let finish!: () => void
  const blocked = new Promise<void>(resolve => { finish = resolve })
  await page.route(workoutsEndpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    inputs.push(route.request().postDataJSON())
    if (writes > 1) return route.continue()
    await blocked
    await route.fulfill({ status: 422, json: { code: 'validation_failed', message: 'Ошибка создания', requestId: randomUUID() } })
  })
  await expect(page.getByText('В этот день нет тренировок', { exact: true })).toBeVisible()
  const create = page.locator('#calendar-create-workout')
  try {
    await create.click()
    await expect(page.getByRole('status').filter({ hasText: 'Создаём тренировку' })).toHaveText('Создаём тренировку…')
    await expect(create).toHaveAttribute('aria-disabled', 'true')
    await create.dispatchEvent('click')
    for (const [width, height] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: info.outputPath(`create-loading-${width}.png`) })
    }
  } finally {
    finish()
  }
  await expect(page.getByText('Не удалось создать тренировку. Повторите попытку.', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  expect(writes).toBe(1)
  for (const [width, height] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath(`create-error-${width}.png`) })
  }
  await button(page, 'Повторить создание').click()
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
  expect(writes).toBe(2)
  expect(inputs[1]).toEqual(inputs[0])
  await page.goto('/workouts')
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByRole('link', { name: 'История', exact: true })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')).toHaveCount(1)
  await page.goto('/workouts/new')
  await expect(page).toHaveURL(/\/calendar(?:\?|$)/)
  expect(writes).toBe(2)
})

test('смена аккаунта во время создания не открывает запись предыдущего аккаунта', async ({ page, context }) => {
  await signIn(page)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let confirmCommit!: () => void
  const committed = new Promise<void>(resolve => { confirmCommit = resolve })
  await page.route(workoutsEndpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue()
    const response = await route.fetch({ maxRetries: 0 })
    expect(response.status()).toBe(201)
    confirmCommit()
    await pending
    // The old session aborts its authorized request on logout.
    await route.fulfill({ response }).catch(() => {})
  })
  try {
    await button(page, 'Создать тренировку').click()
    await committed
    const other = await context.newPage()
    await other.goto('/profile')
    await button(other, 'Выйти').click()
    await expect(page).toHaveURL(url => url.pathname === '/')
    await signIn(page)
  } finally {
    release()
  }
  await expect(page.getByText('В этот день нет тренировок', { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByRole('list', { name: 'Тренировки дня' })).toHaveCount(0)
})

test('создание из календаря выбирает допустимое время при переходе DST', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Профиль', exact: true }).filter({ visible: true }).click()
  await page.getByLabel('Часовой пояс', { exact: true }).selectOption('Europe/Vilnius')
  await button(page, 'Сохранить').click()
  await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
  await page.clock.setFixedTime(new Date('2026-12-02T01:30:00Z'))
  for (const [date, instant, time] of [
    ['2026-03-29', '2026-03-29T01:30:00Z', '04:30'],
    ['2026-10-25', '2026-10-25T00:30:00Z', '03:30'],
  ]) {
    await page.goto(`/calendar?month=${date.slice(0, 7)}&day=${date}`)
    const created = await newWorkout(page)
    expect(created.startedAt).toBe(instant)
    await page.reload()
    await expect(page.getByRole('button', { name: /Начало тренировки/ })).toContainText(time)
    await page.getByRole('button', { name: /Начало тренировки/ }).click()
    await expect(page.getByLabel('Дата', { exact: true })).toHaveValue(date)
  }
})

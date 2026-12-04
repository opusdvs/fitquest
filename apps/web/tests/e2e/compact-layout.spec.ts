import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const sizes = [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]
const names = [
  'Фронтальные приседания со штангой',
  'Тяга штанги в наклоне',
  'Горизонтальная тяга сидя на нижнем блоке',
  'Сгибание рук с супинацией',
  'Сгибание рук с гантелями молотковым хватом',
]

test('короткие экраны и пять свёрнутых упражнений в мобильном редакторе', async ({ page, baseURL }, info) => {
  const origin = new URL(baseURL!).origin
  const credentials = { email: `compact-${randomUUID()}@example.test`, password: 'FitQuest layout test password' }
  const options = { headers: { origin }, data: credentials }
  expect((await page.request.post('/api/v1/auth/register', options)).status()).toBe(201)
  const login = await page.request.post('/api/v1/auth/login', options)
  expect(login.status()).toBe(200)
  const headers = { origin, authorization: `Bearer ${(await login.json()).accessToken}` }

  for (const [url, title] of [['/workouts', 'Пока нет тренировок'], ['/workouts/new', 'Добавьте первое упражнение']]) {
    await page.goto(url)
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
      ])).toEqual([width, height])
    }
  }

  const catalog = await page.request.get('/api/v1/exercise-categories', { headers })
  expect(catalog.status()).toBe(200)
  const [{ id: categoryId }] = await catalog.json()
  const exercises = []
  for (const name of names) {
    const exercise = await page.request.post('/api/v1/exercises', { headers, data: { categoryId, name, type: 'strength' } })
    expect(exercise.status()).toBe(201)
    exercises.push({ exerciseId: (await exercise.json()).id, sets: [{ type: 'strength', repetitions: 8, weightGrams: 20000 }] })
  }
  const saved = await page.request.post('/api/v1/workouts', { headers, data: { startedAt: '2026-12-04T10:00:00Z', exercises } })
  expect(saved.status()).toBe(201)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/workouts/${(await saved.json()).id}/edit`)
  const rows = page.locator('[data-exercise-key]')
  await expect(rows).toHaveCount(names.length)
  await page.evaluate(() => document.fonts.ready)
  const header = await page.getByRole('banner').boundingBox()
  const navigation = await page.getByRole('navigation', { name: 'Разделы FitQuest' }).boundingBox()
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  for (const [index, name] of names.entries()) {
    const row = rows.nth(index)
    const toggle = row.getByRole('button', { name: new RegExp(name), expanded: false })
    await expect(toggle).toBeVisible()
    await expect(toggle.getByText('1 подход', { exact: true })).toBeVisible()
    await expect(row.getByRole('button', { name: 'Добавить подход', exact: true })).toHaveAccessibleDescription(name)
  }
  const add = page.getByRole('button', { name: 'Добавить упражнение', exact: true })
  for (const target of [...await rows.all(), add]) {
    const rect = await target.boundingBox()
    expect(rect).not.toBeNull()
    expect(rect!.y).toBeGreaterThanOrEqual(header!.y + header!.height)
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(navigation!.y)
  }
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath(`compact-editor-${width}.png`) })
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  const last = rows.last()
  await last.getByRole('button', { name: 'Добавить подход', exact: true }).click()
  const repetitions = last.getByLabel('Повторения', { exact: true })
  await expect(repetitions).toHaveCount(2)
  await expect(repetitions.last()).toBeFocused()
  await repetitions.last().fill('12')
  await last.getByLabel('Вес', { exact: true }).last().fill('25')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
})

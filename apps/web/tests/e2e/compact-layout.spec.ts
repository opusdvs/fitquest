import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { newWorkout, updateWorkout } from './workout-helpers'

const sizes = [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]
const names = [
  'Фронтальные приседания со штангой',
  'Тяга штанги в наклоне',
  'Горизонтальная тяга сидя на нижнем блоке',
  'Сгибание рук с супинацией',
  'Сгибание рук с гантелями молотковым хватом',
]

test('короткие экраны и пять упражнений в редакторе тренировки', async ({ page, baseURL }, info) => {
  const origin = new URL(baseURL!).origin
  const credentials = { email: `compact-${randomUUID()}@example.test`, password: 'FitQuest layout test password' }
  const options = { headers: { origin }, data: credentials }
  expect((await page.request.post('/api/v1/auth/register', options)).status()).toBe(201)
  const login = await page.request.post('/api/v1/auth/login', options)
  expect(login.status()).toBe(200)
  const headers = { origin, authorization: `Bearer ${(await login.json()).accessToken}` }

  await page.goto('/workouts')
  for (const title of ['Пока нет тренировок', 'Пока нет упражнений']) {
    if (title === 'Пока нет упражнений') await newWorkout(page)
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
  const categories: { id: string; code: string }[] = await catalog.json()
  const exercises = []
  for (const name of names) {
    const category = categories.find(item => item.code === (name === names[0] ? 'lower-body' : 'upper-body'))
    expect(category).toBeDefined()
    const categoryId = category!.id
    const exercise = await page.request.post('/api/v1/exercises', { headers, data: { categoryId, name, type: 'strength' } })
    expect(exercise.status()).toBe(201)
    const sets = [{ type: 'strength', repetitions: 8, weightGrams: 20000 }]
    if (name === names[0]) sets.push({ type: 'strength', repetitions: 6, weightGrams: 22500 })
    exercises.push({ exerciseId: (await exercise.json()).id, sets })
  }
  const saved = await page.request.post('/api/v1/workouts', { headers, data: { startedAt: '2026-12-04T10:00:00Z', exercises } })
  expect(saved.status()).toBe(201)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/workouts/${(await saved.json()).id}`)
  const metrics = page.getByLabel('Сводка тренировки')
  await expect(metrics).toBeInViewport({ ratio: 1 })
  await expect(metrics.locator('dd')).toHaveText(['5', '6', '46', '935 кг'])
  const metricRows = await metrics.locator('dd').evaluateAll(values => values.map(value => value.getBoundingClientRect().top))
  expect(new Set(metricRows).size).toBe(1)
  await expect(metrics.getByText(/(?:длительность|время)/i)).toHaveCount(0)
  const rows = page.locator('[data-exercise-key]')
  await expect(rows).toHaveCount(names.length)
  await page.evaluate(() => document.fonts.ready)
  for (const [index, name] of names.entries()) {
    const row = rows.nth(index)
    await expect(row.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(row.getByRole('button', { name: /^Подход №/ })).toHaveCount(index === 0 ? 2 : 1)
    await expect(row.getByRole('button', { name: `Подход №1: ${name}` })).toBeVisible()
    await expect(row.getByRole('button', { name: 'Добавить подход', exact: true })).toHaveAccessibleDescription(name)
  }
  for (const [width, height] of [[320, 844], ...sizes]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const add = page.getByRole('button', { name: 'Добавить упражнение', exact: true })
    if (width < 1024) {
      await expect(add).toHaveCSS('position', 'fixed')
      const box = (await add.boundingBox())!
      const nav = (await page.locator('nav[aria-label="Разделы FitQuest"]').boundingBox())!
      expect(box.y + box.height).toBeLessThan(nav.y)
      expect(box.x + box.width).toBeGreaterThan(width - 32)
    } else {
      await expect(add).not.toHaveCSS('position', 'fixed')
    }
    await page.screenshot({ path: info.outputPath(`compact-editor-${width}.png`) })
  }

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.screenshot({ path: info.outputPath('compact-editor-dark.png') })
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
  const darkAudit = await new AxeBuilder({ page }).withTags(tags).analyze()
  expect(darkAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: /Начало тренировки/ }).click()
  const dateAudit = await new AxeBuilder({ page }).include('#workout-start-fields').withTags(tags).analyze()
  expect(dateAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  const actions = rows.nth(1).getByRole('button', { name: 'Действия упражнения' })
  await actions.click()
  const menuSelector = `[id="${await actions.getAttribute('aria-controls')}"]`
  const menuAudit = await new AxeBuilder({ page }).include(menuSelector).withTags(tags).analyze()
  expect(menuAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  await page.keyboard.press('Escape')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  const last = rows.last()
  await last.getByRole('button', { name: 'Добавить подход', exact: true }).click()
  await updateWorkout(page, () => page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click())
  const newSet = last.getByRole('button', { name: `Подход №2: ${names.at(-1)}` })
  await expect(last.getByRole('button', { name: 'Добавить подход', exact: true })).toBeFocused()
  await newSet.click()
  await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('12')
  await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('25')
  await updateWorkout(page, () => page.getByRole('button', { name: 'Применить', exact: true }).click())
  await expect(newSet).toBeFocused()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.reload()
  await expect(newSet).toContainText('25 кг')
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
})

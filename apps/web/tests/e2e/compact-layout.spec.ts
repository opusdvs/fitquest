import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

const sizes = [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]
const names = [
  'Фронтальные приседания со штангой',
  'Тяга штанги в наклоне',
  'Горизонтальная тяга сидя на нижнем блоке',
  'Сгибание рук с супинацией',
  'Сгибание рук с гантелями молотковым хватом',
]

test('короткие экраны и пять упражнений в деталях и компактном редакторе', async ({ page, baseURL }, info) => {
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
  await expect(metrics.getByText(/(?:длительность|время)/i)).toHaveCount(0)
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(names.length)
  await expect(cards.first().getByRole('heading', { level: 2, name: new RegExp(names[0]) })).toBeVisible()
  await expect(cards.first()).toContainText('Низ тела')
  const lastTable = page.getByRole('table', { name: `Подходы: ${names.at(-1)}` })
  await expect(lastTable.getByRole('cell')).toHaveText(['20 кг', '8', '160 кг'])
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [[320, 844], ...sizes]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width === 320) {
      const firstColumn = cards.first().getByRole('columnheader', { name: 'Подход' })
      expect(await firstColumn.evaluate(cell => {
        const range = document.createRange()
        range.selectNodeContents(cell)
        return range.getClientRects().length
      })).toBe(1)
    }
    if (width === 1440) {
      expect((await metrics.boundingBox())!.width).toBeLessThan(width * 0.9)
    }
    await page.screenshot({ path: info.outputPath(`compact-details-${width}.png`) })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const card = cards.last()
  const lightColor = await card.evaluate(el => getComputedStyle(el).backgroundColor)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => card.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe(lightColor)
  await page.screenshot({ path: info.outputPath('compact-details-390-dark.png') })
  const darkAudit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(darkAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.setViewportSize({ width: 320, height: 844 })
  await lastTable.scrollIntoViewIfNeeded()
  await expect(lastTable.getByRole('cell', { name: '160 кг', exact: true })).toBeInViewport()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await cards.nth(names.length - 2).getByRole('button').focus()
  await page.keyboard.press('Tab')
  const disclosure = card.getByRole('button')
  await expect(disclosure).toBeFocused()
  expect(await disclosure.evaluate(el => {
    const style = getComputedStyle(el)
    return el.matches(':focus-visible') && style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) >= 2
  })).toBe(true)
  await page.keyboard.press('Enter')
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false')
  await expect(lastTable).toBeHidden()
  await page.keyboard.press('Enter')
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true')
  await expect(lastTable).toBeVisible()
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Редактировать' }).click()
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
    await expect(toggle.getByText(index === 0 ? '2 подхода' : '1 подход', { exact: true })).toBeVisible()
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
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  const repetitions = last.getByLabel('Повторения', { exact: true })
  await expect(repetitions).toHaveCount(2)
  await expect(last.getByRole('button', { name: 'Добавить подход', exact: true })).toBeFocused()
  await repetitions.last().fill('12')
  await last.getByLabel('Вес', { exact: true }).last().fill('25')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
})

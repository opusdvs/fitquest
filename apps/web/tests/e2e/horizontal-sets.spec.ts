import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { button, saveWorkout } from './workout-helpers'

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`столбцы подходов и правка второго подхода второго упражнения, ${viewport.width}px`, async ({ page, baseURL }, info) => {
    await page.setViewportSize(viewport)
    const origin = new URL(baseURL!).origin
    const credentials = { email: `sets-${randomUUID()}@example.test`, password: 'FitQuest exercise sets password' }
    const options = { headers: { origin }, data: credentials }
    expect((await page.request.post('/api/v1/auth/register', options)).status()).toBe(201)
    const login = await page.request.post('/api/v1/auth/login', options)
    expect(login.status()).toBe(200)
    const headers = { origin, authorization: `Bearer ${(await login.json()).accessToken}` }
    const categories = await page.request.get('/api/v1/exercise-categories', { headers })
    expect(categories.status()).toBe(200)
    const categoryId = (await categories.json())[0].id
    const bench = 'Жим лёжа (наклон) · штанга'
    const run = 'Беговая дорожка'
    async function exercise(name: string, type: string) {
      const result = await page.request.post('/api/v1/exercises', { headers, data: { categoryId, name, type } })
      expect(result.status()).toBe(201)
      return (await result.json()).id as string
    }
    const strength = { exerciseId: await exercise(bench, 'strength'), sets: [
      { type: 'strength', weightGrams: 110000, repetitions: 5 },
      { type: 'strength', weightGrams: 120000, repetitions: 5 },
      { type: 'strength', weightGrams: 130000, repetitions: 5 },
      { type: 'strength', weightGrams: 130000, repetitions: 4 },
      { type: 'strength', weightGrams: 0 },
    ] }
    const cardio = { exerciseId: await exercise(run, 'cardio'), sets: [
      { type: 'cardio', durationSeconds: 735, distanceMeters: 2000 },
      { type: 'cardio', distanceMeters: 1000 },
    ] }
    async function workout(startedAt: string, exercises: (typeof strength | typeof cardio)[]) {
      const result = await page.request.post('/api/v1/workouts', { headers, data: { startedAt, exercises } })
      expect(result.status()).toBe(201)
      return (await result.json()).id as string
    }
    await workout('2026-12-02T13:01:00Z', [
      { ...strength, sets: [{ type: 'strength', weightGrams: 100000, repetitions: 5 }] },
      { ...cardio, sets: [{ type: 'cardio', durationSeconds: 720, distanceMeters: 2000 }] },
    ])
    const designWorkout = await workout('2026-12-04T13:01:00Z', [strength, cardio])
    await page.goto(`/workouts/${designWorkout}/edit`)
    const rows = page.locator('[data-exercise-key]')
    const strengthButtons = rows.first().getByRole('button', { name: /^Подход №/ })
    await expect(strengthButtons).toHaveCount(5)
    await expect(rows.last().getByRole('button', { name: /^Подход №/ })).toHaveCount(2)
    await expect(rows.first()).toContainText('100 кг')
    await expect(rows.last().getByRole('button', { name: 'Действия истории' })).toContainText('2 км')
    await page.evaluate(() => document.fonts.ready)
    const positions = await strengthButtons.evaluateAll(elements => elements.map(el => {
      const { x, y } = el.getBoundingClientRect()
      return { x, y }
    }))
    expect(positions.slice(0, 4).map(point => point.y)).toEqual(Array(4).fill(positions[0].y))
    expect(positions[1].x).toBeGreaterThan(positions[0].x)
    if (viewport.width === 390) {
      expect(positions[4].y).toBeGreaterThan(positions[0].y)
      expect(positions[4].x).toBe(positions[0].x)
    } else {
      expect(positions[4].y).toBe(positions[0].y)
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width)
    await page.screenshot({ path: info.outputPath(`horizontal-sets-${viewport.width}.png`) })

    const editWorkout = await workout('2026-12-05T13:01:00Z', [cardio, strength])
    await page.goto(`/workouts/${editWorkout}/edit`)
    const selected = rows.nth(1).getByRole('button', { name: `Подход №2: ${bench}`, exact: true })
    await selected.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Подход №2', exact: true })
    const repetitions = dialog.getByLabel('Повторения', { exact: true })
    await expect(dialog.getByLabel('Вес', { exact: true })).toHaveValue('120')
    await expect(repetitions).toHaveValue('5')
    await repetitions.fill('11')
    await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(selected).toBeFocused()
    await selected.press('Space')
    await expect(repetitions).toHaveValue('5')
    await repetitions.fill('7')
    await button(page, 'Применить').click()
    await expect(selected).toBeFocused()
    const saved = await saveWorkout(page, 'PATCH')
    expect(saved.exercises.map((item: { sets: unknown[] }) => item.sets)).toEqual([
      cardio.sets, strength.sets.map((set, index) => index === 1 ? { ...set, repetitions: 7 } : set),
    ])
    await page.reload()
    await expect(page.getByRole('table', { name: `Подходы: ${bench}` }).getByRole('row').nth(2)
      .getByRole('cell')).toHaveText(['120 кг', '7', '840 кг'])
    await expect(page.getByRole('table', { name: `Подходы: ${run}` }).getByRole('row').nth(2)
      .getByRole('cell')).toHaveText(['—', '1 км'])
  })
}

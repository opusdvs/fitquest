import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { saveWorkout } from './workout-helpers'

for (const width of [390, 1440]) {
  test(`предыдущее выполнение и копирование в старую тренировку, ${width}px`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    const origin = new URL(baseURL!).origin
    const credentials = { email: `history-${randomUUID()}@example.test`, password: 'FitQuest history test password' }
    const options = { headers: { origin }, data: credentials }
    expect((await page.request.post('/api/v1/auth/register', options)).status()).toBe(201)
    const login = await page.request.post('/api/v1/auth/login', options)
    expect(login.status()).toBe(200)
    const headers = { origin, authorization: `Bearer ${(await login.json()).accessToken}` }
    const catalog = await page.request.get('/api/v1/exercise-categories', { headers })
    const categoryId = (await catalog.json())[0].id
    const name = 'Жим гантелей сидя'
    const exercise = await page.request.post('/api/v1/exercises', { headers, data: { categoryId, name, type: 'strength' } })
    expect(exercise.status()).toBe(201)
    const exerciseId = (await exercise.json()).id

    async function record(startedAt: string, repetitions: number) {
      const sets = [{ type: 'strength', repetitions }]
      const response = await page.request.post('/api/v1/workouts', {
        headers, data: { startedAt, exercises: [{ exerciseId, sets }] },
      })
      expect(response.status()).toBe(201)
      return (await response.json()).id as string
    }
    await record('2026-07-14T08:00:00Z', 5)
    const current = await record('2026-07-14T09:00:00Z', 8)
    await record('2026-07-14T10:00:00Z', 11)
    await page.goto(`/workouts/${current}/edit`)
    const item = page.locator('[data-exercise-key]').first()
    const actions = item.getByRole('button', { name: 'Действия истории' })
    await actions.click()
    await item.getByRole('button', { name: 'Вся история' }).click()
    const history = page.getByRole('dialog', { name: `История упражнения: ${name}` })
    await expect(history.getByText('11 повт.', { exact: true })).toBeVisible()
    await expect(history.getByText('5 повт.', { exact: true })).toBeVisible()
    await expect(history.getByText('8 повт.', { exact: true })).toHaveCount(0)
    await history.getByLabel('С даты').fill('2026-07-15')
    await expect(history.getByText('За этот период записанных результатов нет.')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.keyboard.press('Escape')

    const copy = item.getByRole('button', { name: 'Скопировать подходы' })
    await copy.click()
    const confirmation = page.getByRole('dialog', { name: 'Заменить введённые значения?' })
    await confirmation.getByRole('button', { name: 'Отмена' }).click()
    await expect(item.getByRole('button', { name: `Подход №1: ${name}`, exact: true })).toContainText('8 повт.')
    await copy.click()
    await confirmation.getByRole('button', { name: 'Заменить', exact: true }).click()
    await expect(item.getByRole('button', { name: `Подход №1: ${name}`, exact: true })).toContainText('5 повт.')
    await page.screenshot({ path: info.outputPath('exercise-history.png') })
    await saveWorkout(page, 'PATCH')
    await page.reload()
    await expect(page.getByRole('table').getByRole('cell', { name: '5', exact: true })).toBeVisible()
  })
}

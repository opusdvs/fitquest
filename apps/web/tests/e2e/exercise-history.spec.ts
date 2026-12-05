import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { updateWorkout } from './workout-helpers'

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
    const name = 'Личный жим гантелей сидя'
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
    await page.goto(`/workouts/${current}`)
    const item = page.locator('[data-exercise-key]').first()
    const trigger = item.getByRole('button', { name: 'Действия упражнения' })
    const previous = page.getByRole('dialog', { name: `Прошлое выполнение: ${name}` })
    const currentSet = item.getByRole('button', { name: `Подход №1: ${name}` })
    await expect(currentSet).toContainText('8 повт.')
    await expect(item.getByRole('button', { name: /Действия истории|Вся история/ })).toHaveCount(0)
    await expect(item.getByText('5 повт.', { exact: true })).toHaveCount(0)
    await trigger.click()
    await item.getByRole('button', { name: 'Прошлое выполнение', exact: true }).click()
    await expect(previous.getByRole('listitem')).toHaveText(['5 повт.'])
    await expect(previous.locator('time')).toContainText('08:00')
    await expect(previous.getByText('11 повт.')).toHaveCount(0)
    const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
    await page.screenshot({ path: info.outputPath('previous-performance.png') })
    const fullHistory = previous.getByRole('button', { name: 'Вся история' })
    await fullHistory.click()
    const history = page.getByRole('dialog', { name: `История упражнения: ${name}` })
    await expect(history.getByText('11 повт.', { exact: true })).toBeVisible()
    await expect(history.getByText('5 повт.', { exact: true })).toBeVisible()
    await expect(history.getByText('8 повт.', { exact: true })).toHaveCount(0)
    await history.getByLabel('С даты').fill('2026-07-15')
    await expect(history.getByText('За этот период записанных результатов нет.')).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.keyboard.press('Escape')

    await expect(fullHistory).toBeFocused()
    const copy = previous.getByRole('button', { name: 'Скопировать подходы' })
    await copy.click()
    const confirmation = page.getByRole('dialog', { name: 'Заменить введённые значения?' })
    await confirmation.getByRole('button', { name: 'Отмена' }).click()
    await expect(copy).toBeFocused()
    await previous.getByRole('button', { name: 'Закрыть' }).click()
    await expect(trigger).toBeFocused()
    await expect(currentSet).toContainText('8 повт.')
    await trigger.click()
    await item.getByRole('button', { name: 'Прошлое выполнение', exact: true }).click()
    await copy.click()
    await updateWorkout(page, () => confirmation.getByRole('button', { name: 'Заменить', exact: true }).click())
    await expect(previous).toBeVisible()
    await expect(previous.getByText('Подходы скопированы в тренировку.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await expect(currentSet).toContainText('5 повт.')
    await page.reload()
    await expect(currentSet).toContainText('5 повт.')
  })
}

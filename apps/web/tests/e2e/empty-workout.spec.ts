import { expect, test } from '@playwright/test'
import { button, newWorkout, saveNewWorkout, selectExercise, signIn, updateWorkout } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

for (const [width, height] of [[390, 844], [1440, 900]]) {
  for (const source of ['history', 'calendar'] as const) {
    test(`пустая тренировка из ${source === 'history' ? 'истории' : 'календаря'} (${width}px)`, async ({ page }, info) => {
      test.setTimeout(90_000)
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('console', message => {
        if (message.type() === 'error' && !/status of 401\b/.test(message.text())) errors.push(message.text())
      })
      page.on('response', response => {
        if (response.status() >= 400 && !(response.status() === 401 && response.url().endsWith('/auth/refresh'))) {
          errors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
        }
      })
      await page.setViewportSize({ width, height })
      await signIn(page)
      const calendarUrl = '/calendar?month=2026-10&day=2026-10-25'
      if (source === 'calendar') {
        await page.goto(calendarUrl)
        await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
        await button(page, 'Создать тренировку').click()
        await expect(page).toHaveURL(/\/workouts\/new$/)
      } else {
        await newWorkout(page)
      }
      await page.getByRole('button', { name: /Начало тренировки/ }).click()
      if (source === 'calendar') {
        await expect(page.getByLabel('Дата', { exact: true })).toHaveValue('2026-10-25')
      } else {
        await page.getByLabel('Дата', { exact: true }).fill('2026-10-25')
      }
      await page.getByLabel('Время', { exact: true }).fill('12:15')
      const creation = page.waitForResponse(response => response.url().endsWith('/api/v1/workouts') && response.request().method() === 'POST')
      const input = await saveNewWorkout(page)
      expect(input.exercises).toEqual([])
      const created = await (await creation).json()
      expect(created.exercises).toEqual([])
      const path = `/workouts/${created.id}`
      const summary = page.getByLabel('Сводка тренировки').locator('dd')
      const empty = page.getByText('Пока нет упражнений', { exact: true })
      const addExercise = button(page, 'Добавить упражнение')

      async function assertEmpty() {
        await expect(summary).toHaveText(['0', '0'])
        await expect(empty).toBeVisible()
        await expect(addExercise).toBeVisible()
        await expect(page.locator('[data-exercise-key]')).toHaveCount(0)
        await expect(page.getByRole('button', { name: /Начало тренировки/ })).toContainText('12:15')
        await expect(page).toHaveURL(new RegExp(`${path}$`))
      }

      await assertEmpty()
      await page.reload()
      await assertEmpty()
      await page.goto('/workouts')
      await page.locator(`a[href="${path}"]`).click()
      await assertEmpty()
      await page.goto(calendarUrl)
      await page.getByRole('list', { name: 'Тренировки дня' }).locator(`a[href="${path}"]`).click()
      await assertEmpty()

      const added = await updateWorkout(page, () => selectExercise(page, 'Жим гантелей'))
      expect(added.startedAt).toBe(created.startedAt)
      await expect(summary).toHaveText(['1', '0'])
      await button(page, 'Добавить подход').click()
      await page.getByLabel('Повторения', { exact: true }).fill('8')
      await updateWorkout(page, () => button(page, 'Добавить').click())
      await expect(summary).toHaveText(['1', '1', '8'])

      await button(page, 'Действия упражнения').click()
      const remove = button(page, 'Удалить упражнение')
      await expect(remove).toBeEnabled()
      const cleared = await updateWorkout(page, () => remove.click())
      expect(cleared).toEqual({ startedAt: created.startedAt, exercises: [] })
      await assertEmpty()
      await expect(addExercise).toBeFocused()
      await page.reload()
      await assertEmpty()

      // The empty detail uses the same compact layout on all supported viewports.
      for (const [w, h] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
        await page.setViewportSize({ width: w, height: h })
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(w)
        await page.screenshot({ path: info.outputPath(`empty-workout-${w}.png`) })
      }
      await page.setViewportSize({ width, height })
      const readded = await updateWorkout(page, () => selectExercise(page, 'Бег'))
      expect(readded.startedAt).toBe(created.startedAt)
      await expect(summary).toHaveText(['1', '0'])
      await page.reload()
      await expect(page.locator('[data-exercise-key]').getByRole('heading')).toHaveText('Бег')
      await button(page, 'Действия упражнения').click()
      await updateWorkout(page, () => button(page, 'Удалить упражнение').click())
      await assertEmpty()

      await button(page, 'Действия тренировки').click()

      await button(page, 'Удалить тренировку').click()
      await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click()
      await assertEmpty()
      await button(page, 'Действия тренировки').click()
      await button(page, 'Удалить тренировку').click()
      await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
      await expect(page).toHaveURL(/\/workouts$/)
      await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0)
      await page.goto(calendarUrl)
      await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
      expect(errors).toEqual([])
    })
  }
}

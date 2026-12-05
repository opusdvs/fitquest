import { expect, test } from '@playwright/test'
import { button, newWorkout, selectExercise, signIn, updateWorkout } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

for (const [width, height] of [[390, 844], [1440, 900]]) {
  for (const source of ['today', 'selected'] as const) {
    test(`пустая тренировка из календаря (${source === 'today' ? 'сегодня' : 'выбранный день'}) (${width}px)`, async ({ page }, info) => {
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
      await page.clock.setFixedTime(new Date(source === 'today' ? '2026-10-25T12:15:00Z' : '2026-11-01T12:15:00Z'))
      await signIn(page)
      const calendarUrl = '/calendar?month=2026-10&day=2026-10-25'
      if (source === 'selected') {
        await page.goto(calendarUrl)
        await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
      }
      const created = await newWorkout(page)
      expect(created.startedAt).toBe('2026-10-25T12:15:00Z')
      await expect(page.getByRole('button', { name: 'Сохранить' })).toHaveCount(0)
      const path = `/workouts/${created.id}`
      const empty = page.getByText('Пока нет упражнений', { exact: true })
      const addExercise = button(page, 'Добавить упражнение')

      async function assertEmpty() {
        await expect(empty).toBeVisible()
        await expect(addExercise).toBeVisible()
        await expect(page.locator('[data-exercise-key]')).toHaveCount(0)
        await expect(page.getByRole('button', { name: /Начало тренировки/ })).toContainText('12:15')
        await expect(page).toHaveURL(new RegExp(`${path}$`))
      }

      await assertEmpty()
      await page.reload()
      await assertEmpty()
      await button(page, 'Назад').click()
      await expect(page).toHaveURL(new RegExp(calendarUrl.replace('?', '\\?') + '$'))
      await page.locator(`a[href="${path}"]`).click()
      await assertEmpty()
      await page.goto(calendarUrl)
      await page.getByRole('list', { name: 'Тренировки дня' }).locator(`a[href="${path}"]`).click()
      await assertEmpty()

      const added = await updateWorkout(page, () => selectExercise(page, 'Грудь', 'Жим гантелей лёжа'))
      expect(added.startedAt).toBe(created.startedAt)
      await button(page, 'Добавить подход').click()
      await page.getByLabel('Повторения', { exact: true }).fill('8')
      await updateWorkout(page, () => button(page, 'Добавить').click())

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
      const readded = await updateWorkout(page, () => selectExercise(page, 'Кардио', 'Бег'))
      expect(readded.startedAt).toBe(created.startedAt)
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
      await expect(page).toHaveURL(new RegExp(calendarUrl.replace('?', '\\?') + '$'))
      await expect(page.getByText('Тренировка удалена', { exact: true })).toBeVisible()
      await expect(page.locator(`a[href="${path}"]`)).toHaveCount(0)
      await page.goto(calendarUrl)
      await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
      expect(errors).toEqual([])
    })
  }
}

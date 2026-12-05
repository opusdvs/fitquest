import { expect, test } from '@playwright/test'
import { newWorkout, selectExercise, signIn, updateWorkout } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const scenario of [
    { category: 'Грудь', exercise: 'Жим гантелей лёжа', field: 'Вес', value: '0', values: ['0 кг', '—'] },
    { category: 'Кардио', exercise: 'Бег', field: 'Дистанция', value: '1,234', values: ['—', '1,234 км'] },
  ]) {
    test(`диалог подхода при заполнении тренировки, ${scenario.exercise}, ${viewport.width}px`, async ({ page }, info) => {
      await page.setViewportSize(viewport)
      await signIn(page)
      await newWorkout(page)
      await updateWorkout(page, () => selectExercise(page, 'Квадрицепс', 'Приседания со штангой'))
      await updateWorkout(page, () => selectExercise(page, scenario.category, scenario.exercise))
      const rows = page.locator('[data-exercise-key]')
      const opener = rows.nth(1).getByRole('button', { name: 'Добавить подход', exact: true })
      const sets = rows.nth(1).locator('[data-set-key]')

      for (const number of [1, 2]) {
        await opener.click()
        const dialog = page.getByRole('dialog', { name: `Подход №${number}`, exact: true })
        const field = dialog.getByLabel(scenario.field, { exact: true })
        const first = dialog.getByRole('textbox').first()
        await expect(dialog.getByText(scenario.exercise, { exact: true })).toBeVisible()
        await expect(first).toBeFocused()
        await field.fill('12')
        if (number === 1) {
          await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
        } else {
          await page.keyboard.press('Escape')
        }
        await expect(opener).toBeFocused()
        await expect(rows.first().getByRole('button', { name: /^Подход №/ })).toHaveCount(0)
        await expect(rows.nth(1).getByRole('button', { name: /^Подход №/ })).toHaveCount(number - 1)

        await opener.click()
        await expect(field).toHaveValue('')
        const add = dialog.getByRole('button', { name: 'Добавить', exact: true })
        await add.focus()
        await page.keyboard.press('Tab')
        await expect(first).toBeFocused()
        await page.keyboard.press('Shift+Tab')
        await expect(add).toBeFocused()
        if (number === 1) await page.screenshot({ path: info.outputPath('add-set.png') })
        if (viewport.width === 390) await page.setViewportSize({ width: 390, height: 340 })
        if (scenario.field === 'Вес') {
          await dialog.getByRole('button', { name: 'Увеличить вес' }).click()
          await dialog.getByRole('button', { name: 'Уменьшить вес' }).press('Enter')
          await expect(field).toBeFocused()
          await expect(field).toHaveValue('0')
        } else {
          await field.fill(scenario.value)
        }
        if (number === 1) await updateWorkout(page, () => add.click())
        else await updateWorkout(page, () => field.press('Enter'))
        await expect(opener).toBeFocused()
        await page.setViewportSize(viewport)
        await page.reload()
        await expect(rows).toHaveCount(2)
        await expect(rows.first().locator('[data-set-key]')).toHaveCount(0)
        await expect(sets).toHaveCount(number)
        await expect(sets.nth(number - 1)).toHaveAccessibleName(new RegExp(`^Подход №${number}: ${scenario.exercise}`))
        for (const value of scenario.values) await expect(sets.nth(number - 1)).toContainText(value)
      }
    })
  }
}

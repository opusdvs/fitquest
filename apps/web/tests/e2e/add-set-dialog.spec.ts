import { expect, test } from '@playwright/test'
import { action, newWorkout, saveWorkout, selectExercise, signIn } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const scenario of [
    { exercise: 'Жим гантелей', field: 'Вес', value: '0', cells: ['0 кг', '—', '—'] },
    { exercise: 'Бег', field: 'Дистанция', value: '1,234', cells: ['—', '1,234 км'] },
  ]) {
    test(`диалог подхода при создании и редактировании, ${scenario.exercise}, ${viewport.width}px`, async ({ page }, info) => {
      await page.setViewportSize(viewport)
      await signIn(page)
      await newWorkout(page)
      await selectExercise(page, 'Приседания')
      await selectExercise(page, scenario.exercise)
      const rows = page.locator('[data-exercise-key]')
      const opener = rows.nth(1).getByRole('button', { name: 'Добавить подход', exact: true })
      const results = page.getByRole('table', { name: `Подходы: ${scenario.exercise}`, exact: true })

      for (const number of [1, 2]) {
        if (number === 2) await action(page, 'Редактировать').click()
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
        await expect(rows.first().getByText('0 подходов', { exact: true })).toBeVisible()
        await expect(rows.nth(1).getByText(number === 1 ? '0 подходов' : '1 подход', { exact: true })).toBeVisible()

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
        if (number === 1) await add.click()
        else await field.press('Enter')
        await expect(opener).toBeFocused()
        await page.setViewportSize(viewport)
        await saveWorkout(page, number === 1 ? 'POST' : 'PATCH')
        await page.reload()
        await expect(page.getByRole('article').first().getByText('Подходов пока нет')).toBeVisible()
        await expect(results.getByRole('rowheader')).toHaveText(number === 1 ? ['1'] : ['1', '2'])
        await expect(results.getByRole('row').nth(number).getByRole('cell')).toHaveText(scenario.cells)
      }
    })
  }
}

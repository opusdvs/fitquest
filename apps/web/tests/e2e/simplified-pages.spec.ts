import { expect, test } from '@playwright/test'
import { button, newWorkout, signIn } from './workout-helpers'

const viewports = [[390, 844], [768, 1024], [1280, 800], [1440, 900]]

test('компактные заголовки, поиск и навигация без истории', async ({ page }, info) => {
  await signIn(page)
  await page.goto('/workouts')
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(page.getByRole('link', { name: 'История', exact: true })).toHaveCount(0)
  const calendar = page.url()
  const now = new URL(calendar)
  const month = now.searchParams.get('month')
  await page.goto(`/calendar?month=${month}`)
  await expect(page.getByRole('heading', { name: 'Тренировки дня', exact: true })).toHaveCSS('clip-path', 'inset(50%)')
  await page.goto(calendar)
  await expect(button(page, 'Создать тренировку')).toBeVisible()
  const workout = await newWorkout(page)
  const pages = [
    { path: calendar, name: 'calendar', heading: 'Календарь' },
    { path: '/exercises', name: 'exercises', heading: 'Упражнения' },
    { path: '/profile', name: 'profile', heading: 'Профиль' },
    { path: `/workouts/${workout.id}`, name: 'workout', heading: 'Упражнения' },
  ]

  for (const item of pages) {
    await page.goto(item.path)
    await expect(page.getByRole('heading', { name: item.heading, exact: true })).toHaveCSS('clip-path', 'inset(50%)')
    if (item.name === 'exercises') {
      const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
      await expect(search).toHaveAttribute('placeholder', 'Поиск упражнений')
      await expect(page.getByLabel('Поиск упражнений', { exact: true })).toBeVisible()
      await expect(page.getByRole('list', { name: 'Упражнения' })).toBeVisible()
      await expect(page.getByText(/^Найдено:/)).toHaveCount(0)
    }
    if (item.name === 'calendar') await expect(page.getByRole('list', { name: 'Тренировки дня' })).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    for (const [width, height] of viewports) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: info.outputPath(`${item.name}-${width}.png`) })
    }
  }
})

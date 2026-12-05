import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { button, selectExercise, updateWorkout } from './workout-helpers'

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
    const run = 'Личное кардио · дорожка'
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
    await expect(page).toHaveURL(new RegExp(`/workouts/${designWorkout}$`))
    const rows = page.locator('[data-exercise-key]')
    const strengthButtons = rows.first().getByRole('button', { name: /^Подход №/ })
    await expect(strengthButtons).toHaveCount(5)
    await expect(rows.last().getByRole('button', { name: /^Подход №/ })).toHaveCount(2)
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
    await page.goto(`/workouts/${editWorkout}`)
    const selected = rows.nth(1).getByRole('button', { name: `Подход №2: ${bench}` })
    const trigger = rows.nth(1).getByRole('button', { name: 'Действия упражнения' })
    const menu = rows.nth(1).getByRole('group', { name: 'Действия упражнения' })
    const command = (name: string) => menu.getByRole('button', { name, exact: true })
    await trigger.click()
    await expect(menu.getByRole('button')).toHaveText(['Заменить упражнение', 'Удалить упражнение', 'Прошлое выполнение'])
    await expect(command('Прошлое выполнение')).toBeEnabled()
    for (const name of ['Сохранить', 'Отменить правки', 'Отмена']) await expect(button(page, name)).toHaveCount(0)
    const menuBox = (await menu.boundingBox())!
    const header = (await page.getByRole('banner').boundingBox())!
    const mobileNav = await page.locator('nav[aria-label="Разделы FitQuest"]').boundingBox()
    expect(menuBox.y).toBeGreaterThanOrEqual(header.y + header.height)
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(mobileNav?.y ?? viewport.height)
    await page.screenshot({ path: info.outputPath('workout-actions.png') })
    await command('Прошлое выполнение').click()
    const previous = page.getByRole('dialog', { name: `Прошлое выполнение: ${bench}` })
    await expect(previous.getByRole('listitem').nth(1)).toHaveText('120 кг · 5 повт.')
    await expect(previous.getByRole('button', { name: 'Скопировать подходы' })).toBeVisible()
    await expect(previous.getByText('1 км', { exact: true })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(previous).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(rows.getByRole('button', { name: /Действия истории|Вся история/ })).toHaveCount(0)
    const addSet = rows.nth(1).getByRole('button', { name: 'Добавить подход' })
    await addSet.click()
    await expect(page.getByRole('dialog', { name: 'Подход №6' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(addSet).toBeFocused()
    await selected.press('Space')
    const dialog = page.getByRole('dialog', { name: 'Подход №2', exact: true })
    const repetitions = dialog.getByLabel('Повторения', { exact: true })
    await expect(dialog.getByLabel('Вес', { exact: true })).toHaveValue('120')
    await expect(repetitions).toHaveValue('5')
    const patches: string[] = []
    page.on('request', request => {
      if (request.method() === 'PATCH' && request.url().endsWith(editWorkout)) patches.push(request.url())
    })
    await repetitions.fill('11')
    await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(selected).toBeFocused()
    expect(patches).toHaveLength(0)
    await selected.click()
    await expect(repetitions).toHaveValue('5')
    await repetitions.fill('7')
    await page.route(`**/api/v1/workouts/${editWorkout}`, route => route.fulfill({
      status: 422, json: { code: 'validation_failed', message: 'Повторите сохранение.', requestId: randomUUID(), fieldErrors: [] },
    }), { times: 1 })
    await button(page, 'Применить').click()
    await expect(page.getByRole('alert')).toContainText('Повторите сохранение.')
    await expect(selected).toContainText('7 повт.')
    const updated = await updateWorkout(page, () => button(page, 'Повторить сохранение').click())
    expect(updated.exercises.map((item: { sets: unknown[] }) => item.sets)).toEqual([
      cardio.sets, strength.sets.map((set, index) => index === 1 ? { ...set, repetitions: 7 } : set),
    ])
    await page.getByRole('button', { name: /Начало тренировки/ }).click()
    await page.getByLabel('Дата', { exact: true }).fill('2026-12-06')
    const time = page.getByLabel('Время', { exact: true })
    await time.fill('16:47')
    await updateWorkout(page, () => page.getByRole('button', { name: /Начало тренировки/ }).focus())
    await updateWorkout(page, () => selectExercise(page, 'Квадрицепс', 'Приседания со штангой'))
    await rows.nth(1).getByRole('button', { name: `Подход №5: ${bench}` }).click()
    await updateWorkout(page, () => page.getByRole('dialog').getByRole('button', { name: 'Удалить подход' }).click())
    await page.reload()
    await expect(page.getByRole('button', { name: /Начало тренировки/ })).toContainText('6 декабря 2026 г. · 16:47')
    await expect(rows.last().getByRole('heading', { name: 'Приседания со штангой' })).toBeVisible()
    await expect(rows.nth(1).locator('[data-set-key]')).toHaveCount(4)
    await expect(selected).toContainText('120 кг')
    await expect(selected).toContainText('7 повт.')
    await expect(rows.first().getByRole('button', { name: `Подход №2: ${run}` })).toContainText('1 км')
    const lastActions = rows.last().getByRole('button', { name: 'Действия упражнения' })
    await expect(rows.last().getByRole('button', { name: /Действия истории|Вся история/ })).toHaveCount(0)
    const back = await button(page, 'Назад').boundingBox()
    const remove = await button(page, 'Действия тренировки').boundingBox()
    expect(remove!.x).toBeGreaterThan(back!.x + back!.width)
    expect(Math.abs((back!.y + back!.height / 2) - (remove!.y + remove!.height / 2))).toBeLessThan(1)
    await lastActions.click()
    const lastMenu = rows.last().getByRole('group', { name: 'Действия упражнения' })
    await expect(lastMenu.getByRole('button')).toHaveText(['Заменить упражнение', 'Удалить упражнение', 'Прошлое выполнение'])
    const unavailableHistory = lastMenu.getByRole('button', { name: 'Прошлое выполнение' })
    await expect(unavailableHistory).toBeDisabled()
    const unavailableBox = (await unavailableHistory.boundingBox())!
    await page.mouse.click(unavailableBox.x + unavailableBox.width / 2, unavailableBox.y + unavailableBox.height / 2)
    await expect(lastMenu).toBeVisible()
    await expect(lastActions).toHaveAttribute('aria-expanded', 'true')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await unavailableHistory.press('Enter')
    await unavailableHistory.press('Space')
    await expect(lastMenu).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('workout-actions-without-history.png') })
    await button(page, 'Заменить упражнение').click()
    await page.getByRole('dialog').getByRole('button', { name: 'Грудь', exact: true }).click()
    await updateWorkout(page, () => page.getByRole('dialog').getByText('Жим гантелей лёжа', { exact: true }).click())
    await page.reload()
    await expect(rows.last().getByRole('heading', { name: 'Жим гантелей лёжа' })).toBeVisible()
    await lastActions.click()
    await updateWorkout(page, () => button(page, 'Удалить упражнение').click())
    await page.reload()
    await expect(rows).toHaveCount(2)
    await expect(selected).toContainText('7 повт.')
  })
}

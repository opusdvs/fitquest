import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'
import { action, button, newWorkout, readWorkout, selectExercise, setButton, signIn, updateWorkout } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

const workoutsEndpoint = '**/api/v1/workouts'
const viewportSizes = [[320, 844], [359, 844], [360, 844], [390, 844], [768, 1024], [1023, 800], [1024, 800], [1280, 800], [1440, 900]]

async function fillStrength(page: Page) {
  await selectExercise(page, 'Грудь', 'Жим гантелей лёжа')
  await button(page, 'Добавить подход').last().click()
  await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('12')
  await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('12,345')
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
}

async function fillCardio(page: Page) {
  await selectExercise(page, 'Кардио', 'Бег')
  await button(page, 'Добавить подход').last().click()
  await page.getByRole('dialog').getByLabel('Минуты', { exact: true }).fill('8')
  await page.getByRole('dialog').getByLabel('Секунды', { exact: true }).fill('30')
  await page.getByRole('dialog').getByLabel('Дистанция', { exact: true }).fill('1,234')
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
}

test('смешанная тренировка, полная точность, редактирование, перезагрузка, адаптивность и удаление', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && !/status of (401|404)\b/.test(message.text())) errors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() < 400) return
    const path = new URL(response.url()).pathname
    // First session bootstrap and the intentionally deleted workout are expected.
    if (response.status() === 401 && path === '/api/v1/auth/refresh') return
    if (response.status() === 404 && /^\/api\/v1\/workouts\/[^/]+$/.test(path)) return
    errors.push(`${response.status()} ${response.request().method()} ${path}`)
  })
  await signIn(page)
  await newWorkout(page)
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: testInfo.outputPath(`workout-new-empty-${width}.png`) })
  }
  await page.getByRole('button', { name: /Начало тренировки/ }).click()
  await page.getByLabel('Дата', { exact: true }).fill('2026-11-30')
  await page.getByLabel('Время', { exact: true }).fill('12:15')
  await fillStrength(page)
  await fillCardio(page)

  for (const [width, height] of viewportSizes) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`workout-editor-${width}.png`) })
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  for (const [width, height] of [[320, 844], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(button(page, 'Добавить упражнение')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`workout-editor-${width}-200-percent.png`) })
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await button(page, 'Добавить упражнение').focus()
  await page.keyboard.press('Enter')
  const picker = page.getByRole('dialog', { name: /Выб(рать|ерите) упражнение/ })
  await expect(picker).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(picker).not.toBeVisible()
  await expect(button(page, 'Добавить упражнение')).toBeFocused()

  const created = await readWorkout(page)
  expect(created.exercises).toMatchObject([
    { exerciseId: expect.any(String), sets: [{ type: 'strength', repetitions: 12, weightGrams: 12345 }] },
    { exerciseId: expect.any(String), sets: [{ type: 'cardio', durationSeconds: 510, distanceMeters: 1234 }] },
  ])
  const detailsUrl = page.url()
  await page.reload()
  await expect(page.getByText('Жим гантелей лёжа', { exact: true })).toBeVisible()
  await expect(page.getByText('Бег', { exact: true })).toBeVisible()
  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('12,345 кг')
  await expect(setButton(page, 1, 'Бег')).toContainText('1,234 км')
  await page.screenshot({ path: testInfo.outputPath('workout-details-1440.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: testInfo.outputPath('workout-details-390.png') })

  await action(page, 'Назад').click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await page.goto('/calendar?month=2026-11&day=2026-11-30')
  const workoutLink = page.locator(`a[href="${new URL(detailsUrl).pathname}"]`)
  await workoutLink.click()
  await expect(page).toHaveURL(detailsUrl)
  await setButton(page, 1, 'Жим гантелей лёжа').click()
  await expect(page.getByLabel('Повторения', { exact: true })).toHaveValue('12')
  await page.getByLabel('Повторения', { exact: true }).fill('13')
  await updateWorkout(page, () => button(page, 'Применить').click())
  await setButton(page, 1, 'Бег').click()
  await page.getByLabel('Дистанция', { exact: true }).fill('0')
  const changed = await updateWorkout(page, () => button(page, 'Применить').click())
  expect(changed.startedAt).toBe(created.startedAt)
  expect(changed.exercises[0]).toMatchObject({ id: expect.any(String), sets: [{ type: 'strength', repetitions: 13, weightGrams: 12345 }] })
  expect(changed.exercises[1]).toMatchObject({ id: expect.any(String), sets: [{ type: 'cardio', durationSeconds: 510, distanceMeters: 0 }] })
  await page.reload()
  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('13 повт.')
  await button(page, 'Действия тренировки').click()
  await action(page, 'Удалить тренировку').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  const deleted = page.waitForResponse(response => response.request().method() === 'DELETE' && response.url().includes('/api/v1/workouts/'))
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  expect((await deleted).status()).toBe(204)
  await expect(page).toHaveURL(/\/calendar\?month=2026-11&day=2026-11-30$/)
  await expect(page.getByText('Тренировка удалена', { exact: true })).toBeVisible()
  await expect(workoutLink).toHaveCount(0)
  await page.goto(detailsUrl)
  await expect(page.getByText('Тренировка недоступна', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('пропущенное время, неоднозначное время и подтверждение ухода с черновиком', async ({ page }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Профиль', exact: true }).filter({ visible: true }).click()
  await page.getByLabel('Часовой пояс', { exact: true }).selectOption('Europe/Vilnius')
  await button(page, 'Сохранить').click()
  await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
  await page.getByRole('link', { name: 'Календарь', exact: true }).filter({ visible: true }).click()
  await newWorkout(page)
  await page.getByRole('button', { name: /Начало тренировки/ }).click()
  const date = page.getByLabel('Дата', { exact: true })
  const time = page.getByLabel('Время', { exact: true })
  await fillStrength(page)
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  await date.fill('2026-03-29')
  await time.fill('03:30')
  await time.press('Enter')
  await expect(time).toHaveAttribute('aria-invalid', 'true')
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)

  await date.fill('2026-10-25')
  await time.fill('03:30')
  await time.press('Enter')
  const offset = page.getByLabel('Смещение UTC')
  await expect(offset).toBeVisible()
  await expect(offset.locator('option[value="+03:00"]')).toHaveCount(1)
  await expect(offset.locator('option[value="+02:00"]')).toHaveCount(1)

  const detailUrl = page.url()
  await page.goBack()
  const guard = page.getByRole('dialog')
  await expect(guard).toBeVisible()
  await guard.getByRole('button', { name: 'Продолжить редактирование' }).click()
  await expect(page).toHaveURL(detailUrl)
  await expect(date).toHaveValue('2026-10-25')
  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('12 повт.')
  await offset.selectOption('+02:00')
  const stored = await updateWorkout(page, () => time.press('Enter'))
  expect(new Date(stored.startedAt).toISOString()).toBe('2026-10-25T01:30:00.000Z')
})

test('потеря ответа на создание не создаёт дубликат, результат доступен из календаря', async ({ page, context }) => {
  await signIn(page)
  const statuses: number[] = []
  let writes = 0
  await page.route(workoutsEndpoint, async route => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    writes++
    const response = await route.fetch({ maxRetries: 0 })
    statuses.push(response.status())
    await route.abort()
  })
  await button(page, 'Создать тренировку').click()
  const verify = page.getByRole('link', { name: /проверьте календарь/i })
  await expect(verify).toBeVisible()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  const otherPromise = context.waitForEvent('page')
  await verify.click()
  const other = await otherPromise
  await expect(other).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(other.locator('a[href^="/workouts/"]').filter({ visible: true })).toHaveCount(1)
  expect(statuses).toEqual([201])
  expect(writes).toBe(1)
})

test('календарь показывает все тренировки дня и восстанавливает выбранную запись по возврату', async ({ page }, testInfo) => {
  const tokenPromise = page.waitForRequest(request =>
    request.url().endsWith('/api/v1/profile') && !!request.headers().authorization,
  )
  await signIn(page)
  const token = (await tokenPromise).headers().authorization
  const origin = new URL(page.url()).origin
  const headers = { authorization: token, origin }
  const catalogResponse = await page.request.get(`${origin}/api/v1/exercises`, { headers })
  expect(catalogResponse.status()).toBe(200)
  const exercise = (await catalogResponse.json()).find((entry: { name: string }) => entry.name === 'Жим гантелей лёжа')
  const ids: string[] = []
  for (let i = 0; i < 21; i++) {
    const response = await page.request.post(`${origin}/api/v1/workouts`, {
      headers,
      data: {
        startedAt: `2026-11-01T${String(i).padStart(2, '0')}:30:00Z`,
        exercises: [{ exerciseId: exercise.id, sets: [{ type: 'strength', repetitions: 10, weightGrams: 0 }] }],
      },
    })
    expect(response.status()).toBe(201)
    ids.push((await response.json()).id)
  }
  await page.goto('/calendar?month=2026-11&day=2026-11-01')
  const rows = page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')
  await expect(rows).toHaveCount(21)
  await expect(rows.first()).toHaveAttribute('href', `/workouts/${ids[0]}`)
  const last = rows.last()
  await expect(last).toHaveAttribute('href', `/workouts/${ids[20]}`)
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`workout-calendar-${width}.png`) })
  }
  await last.click()
  await action(page, 'Назад').click()
  await expect(rows).toHaveCount(21)
  await expect(last).toBeFocused()
  await expect(last).toBeInViewport()
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: testInfo.outputPath(`workout-calendar-top-${width}.png`) })
  }
})

test('личное упражнение из редактора, несколько подходов и сохранение ввода после ошибки API', async ({ page }) => {
  await signIn(page)
  await newWorkout(page)
  await fillStrength(page)
  await button(page, 'Добавить упражнение').click()
  await button(page, 'Создать личное упражнение').click()
  const dialog = page.getByRole('dialog', { name: 'Создать личное упражнение' })
  const name = `Личный бег ${randomUUID()}`
  await dialog.getByLabel('Название', { exact: true }).fill(name)
  await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Кардио' })
  await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Кардио' })
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByText(name, { exact: true })).toBeVisible()
  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('12 повт.')
  await button(page, 'Добавить подход').last().click()
  await page.getByRole('dialog').getByLabel('Минуты', { exact: true }).fill('1')
  await page.getByRole('dialog').getByLabel('Секунды', { exact: true }).fill('0')
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('button', { name: 'Добавить подход', exact: true }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  await setButton(page, 2, 'Жим гантелей лёжа').click()
  await page.getByRole('button', { name: 'Удалить подход', exact: true }).click()
  await expect(setButton(page, 2, 'Жим гантелей лёжа')).toHaveCount(0)
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()

  await page.route('**/api/v1/workouts/*', async route => {
    if (route.request().method() !== 'PATCH') return route.continue()
    await route.fulfill({
      status: 422,
      json: {
        code: 'validation_failed',
        message: 'Проверьте значения полей.',
        requestId: randomUUID(),
        fieldErrors: [{ location: 'body', field: '/exercises/0/sets/0/weightGrams', message: 'Проверьте вес.' }],
      },
    })
  }, { times: 1 })
  await setButton(page, 1, 'Жим гантелей лёжа').click()
  await page.getByLabel('Вес', { exact: true }).fill('13')
  await button(page, 'Применить').click()
  const invalidSet = setButton(page, 1, 'Жим гантелей лёжа')
  await expect(invalidSet).toHaveAttribute('aria-invalid', 'true')
  await expect(invalidSet).toBeFocused()
  await invalidSet.click()
  await expect(page.getByRole('dialog').getByText('Проверьте вес.', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Повторения', { exact: true })).toHaveValue('12')
  await page.getByLabel('Вес', { exact: true }).fill('0')
  await button(page, 'Применить').click()
  const stored = await readWorkout(page)
  expect(stored.exercises[0].sets).toEqual([{ type: 'strength', repetitions: 12, weightGrams: 0 }])
  expect(stored.exercises[1].sets).toEqual([{ type: 'cardio', durationSeconds: 60 }])
  await expect(page.getByText(name, { exact: true })).toBeVisible()
})

test('потерянный ответ DELETE: сохранённая запись разрешает повтор, удалённая — нет', async ({ page }) => {
  await signIn(page)
  await newWorkout(page)
  await fillStrength(page)
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  const url = page.url()
  const pattern = '**/api/v1/workouts/*'
  const statuses: number[] = []
  let deletes = 0
  await page.route(pattern, async route => {
    if (route.request().method() !== 'DELETE') {
      await route.continue()
      return
    }
    deletes++
    // First request never reaches the server; the second commits but its reply is lost.
    if (deletes === 2) {
      const response = await route.fetch({ maxRetries: 0 })
      statuses.push(response.status())
    }
    await route.abort()
  })
  await button(page, 'Действия тренировки').click()
  await action(page, 'Удалить тренировку').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  const check = dialog.getByRole('button', { name: 'Проверить тренировку' })
  await expect(check).toBeFocused()
  const firstRead = page.waitForResponse(response =>
    response.request().method() === 'GET' && response.url().includes('/api/v1/workouts/') && response.status() === 200,
  )
  await check.click()
  await firstRead
  await expect(dialog.getByText(/Запись ещё доступна/)).toBeVisible()
  expect(deletes).toBe(1)
  await dialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(check).toBeVisible()
  const secondRead = page.waitForResponse(response =>
    response.request().method() === 'GET' && response.url().includes('/api/v1/workouts/') && response.status() === 404,
  )
  await check.click()
  await secondRead
  await expect(page.getByText('Тренировка недоступна', { exact: true })).toBeVisible()
  expect(statuses).toEqual([204])
  expect(deletes).toBe(2)
  await page.getByRole('link', { name: 'В календарь', exact: true }).click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await expect(page.locator(`a[href="${new URL(url).pathname}"]`)).toHaveCount(0)
})

test('смена сессии в другой вкладке очищает черновик и календарь', async ({ page, context }) => {
  await signIn(page)
  await newWorkout(page)
  await fillStrength(page)
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  await action(page, 'Назад').click()
  await newWorkout(page)
  await fillStrength(page)
  await setButton(page, 1, 'Жим гантелей лёжа').click()
  await page.getByLabel('Повторения', { exact: true }).fill('999')
  await button(page, 'Применить').click()
  const other = await context.newPage()
  await other.goto('/profile')
  await other.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await signIn(page)
  await expect(page.getByText('В этот день нет тренировок', { exact: true })).toBeVisible()
  await newWorkout(page)
  await expect(page.getByRole('button', { name: /^Подход №/ })).toHaveCount(0)
  await expect(page.getByText('Пока нет упражнений', { exact: true })).toBeVisible()
})

test('сохраняет упражнения без подходов, пустые строки и частичные результаты', async ({ page }, info) => {
  await signIn(page)
  await newWorkout(page)
  await selectExercise(page, 'Квадрицепс', 'Приседания со штангой')
  await selectExercise(page, 'Грудь', 'Жим гантелей лёжа')
  const addSet = button(page, 'Добавить подход')
  await addSet.last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  await addSet.last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(addSet.last()).toBeFocused()
  await setButton(page, 2, 'Жим гантелей лёжа').click()
  await page.getByLabel('Повторения', { exact: true }).fill('8')
  await button(page, 'Применить').click()
  await fillCardio(page)
  const created = await readWorkout(page)
  expect(created.exercises.map((exercise: { sets: unknown[] }) => exercise.sets)).toEqual([
    [], [{ type: 'strength' }, { type: 'strength', repetitions: 8 }],
    [{ type: 'cardio', durationSeconds: 510, distanceMeters: 1234 }],
  ])

  const path = new URL(page.url()).pathname
  await page.reload()
  const cards = page.locator('[data-exercise-key]')
  await expect(cards.getByRole('heading')).toHaveText([/Приседания/, /Жим гантелей лёжа/, /Бег/])
  await expect(cards.first().getByRole('button', { name: /^Подход №/ })).toHaveCount(0)
  await expect(cards.nth(1).locator('[data-set-key]')).toContainText(['——', '—8 повт.'])
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath(`partial-workout-${width}.png`) })
  }

  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('—')
  await setButton(page, 2, 'Жим гантелей лёжа').click()
  const weight = page.getByLabel('Вес', { exact: true })
  await expect(weight).toHaveValue('')
  await weight.fill('0')
  await updateWorkout(page, () => button(page, 'Применить').click())
  await setButton(page, 1, 'Бег').click()
  await updateWorkout(page, () => button(page, 'Удалить подход').click())
  await action(page, 'Назад').click()
  await page.locator(`a[href="${path}"]`).click()
  await page.reload()
  await expect(cards.nth(1).locator('[data-set-key]')).toContainText(['——', '0 кг8 повт.'])
  await expect(cards.last().getByRole('button', { name: /^Подход №/ })).toHaveCount(0)
})

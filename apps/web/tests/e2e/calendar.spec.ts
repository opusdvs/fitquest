import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'
import { newWorkout, selectExercise, updateWorkout } from './workout-helpers'

test.use({ locale: 'ru-RU', timezoneId: 'America/New_York' })

const password = 'FitQuest test account password'
const monthUrl = '/calendar?month=2026-10'
const selectedUrl = `${monthUrl}&day=2026-10-25`
const viewports = [[320, 844], [359, 844], [360, 844], [390, 844], [768, 1024], [1023, 800], [1024, 800], [1280, 800], [1440, 900]]

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

function nav(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true }).filter({ visible: true })
}

function day(page: Page, number: number, month = 'октября') {
  return page.getByRole('grid').getByRole('button', { name: new RegExp(`\\b${number} ${month}`) })
}

function workouts(page: Page) {
  return page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')
}

async function signIn(page: Page, fromLanding = false) {
  const email = `fitquest-${randomUUID()}@example.test`
  if (fromLanding) await page.getByRole('link', { name: 'Создать аккаунт', exact: true }).first().click()
  else await page.goto('/register')
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await expect(page.getByLabel('Электронная почта', { exact: true })).toBeVisible()
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await button(page, 'Зарегистрироваться').click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await button(page, 'Войти').click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
}

async function setZone(page: Page, zone: string) {
  await nav(page, 'Профиль').click()
  await page.getByLabel('Часовой пояс', { exact: true }).selectOption(zone)
  await button(page, 'Сохранить').click()
  await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
}

async function createExercise(page: Page) {
  const name = `Календарь ${randomUUID()}`
  await nav(page, 'Упражнения').click()
  await button(page, 'Создать личное упражнение').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название', { exact: true }).fill(name)
  await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Грудь' })
  await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  return name
}

async function createWorkout(page: Page, exercise: string, date: string, time: string, offset?: string) {
  await nav(page, 'Календарь').click()
  await newWorkout(page)
  await page.getByRole('button', { name: /Начало тренировки/ }).click()
  await page.getByLabel('Дата', { exact: true }).fill(date)
  const timeField = page.getByLabel('Время', { exact: true })
  await timeField.fill(time)
  if (offset) await page.getByLabel('Смещение UTC').selectOption(offset)
  await updateWorkout(page, () => timeField.press('Enter'))
  await updateWorkout(page, () => selectExercise(page, 'Грудь', exercise))
  await button(page, 'Добавить подход').click()
  await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('8')
  await page.getByRole('dialog').getByLabel('Вес', { exact: true }).fill('15')
  await updateWorkout(page, () => page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true }).click())
  return new URL(page.url()).pathname
}

test('календарь реальных тренировок: DST, ссылки, URL, часовой пояс, обновление и изоляция', async ({ page, browser }, testInfo) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' && !/status of 401\b/.test(message.text())) errors.push(message.text())
  })
  page.on('response', response => {
    if (response.status() >= 400 && !(response.status() === 401 && response.url().endsWith('/auth/refresh'))) {
      errors.push(`${response.status()} ${new URL(response.url()).pathname}`)
    }
  })
  await page.clock.setFixedTime(new Date('2026-10-25T12:00:00Z'))
  await signIn(page)
  await setZone(page, 'Europe/Vilnius')
  const exercise = await createExercise(page)
  const first = await createWorkout(page, exercise, '2026-10-25', '03:30', '+03:00')
  const second = await createWorkout(page, exercise, '2026-10-25', '03:30', '+02:00')
  // A local midnight entry belongs to September in UTC.
  const midnight = await createWorkout(page, exercise, '2026-10-01', '00:00')
  await nav(page, 'Календарь').click()
  await expect(page.getByRole('grid')).toBeVisible()
  await day(page, 25).click()
  await expect(workouts(page)).toHaveCount(2)
  await expect(workouts(page).nth(0)).toHaveAttribute('href', first)
  await expect(workouts(page).nth(1)).toHaveAttribute('href', second)
  await expect(page.getByText('03:30', { exact: true })).toHaveCount(2)
  await expect(day(page, 1)).toHaveAccessibleName(/есть тренировки/)
  await expect(day(page, 25)).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(workouts(page)).toHaveCount(2)

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page.getByRole('columnheader')).toHaveCount(7)
    const dimensions = await day(page, 25).boundingBox()
    expect(dimensions?.width).toBeGreaterThanOrEqual(width < 390 ? 38 : 45)
    expect(dimensions?.height).toBeGreaterThanOrEqual(44)
    await page.screenshot({ path: testInfo.outputPath(`calendar-${width}.png`) })
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  for (const [width, height] of [[320, 844], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(workouts(page)).toHaveCount(2)
    await page.screenshot({ path: testInfo.outputPath(`calendar-${width}-200-percent.png`) })
    await workouts(page).last().scrollIntoViewIfNeeded()
    await expect(workouts(page).last()).toBeInViewport()
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.setViewportSize({ width: 390, height: 844 })
  await day(page, 25).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(day(page, 24)).toBeFocused()
  await expect(day(page, 25)).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Space')
  await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
  await expect(day(page, 24)).toHaveAttribute('aria-pressed', 'true')
  await expect(day(page, 24)).toBeFocused()
  await expect(day(page, 24).locator('.fq-calendar-day__face')).not.toHaveCSS('box-shadow', 'none')
  await page.screenshot({ path: testInfo.outputPath('calendar-empty-day-focus-390.png') })
  await button(page, 'Следующий месяц').click()
  await expect(page).toHaveURL(/\/calendar\?month=2026-11$/)
  await expect(page.getByText('В этом месяце нет тренировок')).toBeVisible()
  await page.goBack()
  await expect(day(page, 24)).toHaveAttribute('aria-pressed', 'true')
  await page.goForward()
  await expect(page.getByText('В этом месяце нет тренировок')).toBeVisible()
  await page.goBack()
  await expect(day(page, 24)).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(workouts(page)).toHaveCount(2)

  await workouts(page).nth(0).click()
  await expect(page).toHaveURL(new RegExp(`${first}$`))
  await expect(page.getByText(exercise, { exact: true })).toBeVisible()
  await button(page, 'Назад').click()
  await expect(page).toHaveURL(new RegExp(selectedUrl.replace('?', '\\?') + '$'))
  await expect(workouts(page).nth(0)).toBeFocused()
  await workouts(page).nth(1).click()
  await expect(page).toHaveURL(new RegExp(`${second}$`))
  await page.getByRole('button', { name: /Начало тренировки/ }).click()
  await page.getByLabel('Дата', { exact: true }).fill('2026-10-26')
  await updateWorkout(page, () => page.getByLabel('Дата', { exact: true }).press('Enter'))
  await button(page, 'Назад').click()
  await expect(workouts(page)).toHaveCount(1)
  await day(page, 26).click()
  await expect(workouts(page)).toHaveCount(1)
  await expect(workouts(page).first()).toHaveAttribute('href', second)
  await workouts(page).first().click()
  await button(page, 'Действия тренировки').click()
  await button(page, 'Удалить тренировку').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page).toHaveURL(/\/calendar\?month=2026-10&day=2026-10-26$/)
  await expect(page.getByText('Тренировка удалена', { exact: true })).toBeVisible()
  await expect(page.getByText('В этот день нет тренировок')).toBeVisible()

  await setZone(page, 'UTC')
  await nav(page, 'Календарь').click()
  await day(page, 1).click()
  await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
  await button(page, 'Предыдущий месяц').click()
  await day(page, 30, 'сентября').click()
  await expect(workouts(page)).toHaveCount(1)
  await expect(workouts(page).first()).toHaveAttribute('href', midnight)
  await expect(workouts(page).first()).toContainText('21:00')
  await button(page, 'Следующий месяц').click()
  await day(page, 25).click()
  await expect(workouts(page)).toHaveCount(1)
  await expect(workouts(page).first()).toContainText('00:30')
  const separate = await browser.newContext({ baseURL: new URL(page.url()).origin, locale: 'ru-RU', timezoneId: 'America/New_York' })
  try {
    const other = await separate.newPage()
    await signIn(other)
    await other.goto(selectedUrl)
    await expect(other.getByText('В этот день нет тренировок')).toBeVisible()
    await expect(workouts(other)).toHaveCount(0)
  } finally {
    await separate.close()
  }
  await expect(workouts(page)).toHaveCount(1)
  await nav(page, 'Профиль').click()
  await button(page, 'Выйти').click()
  await expect(page).toHaveURL(url => url.pathname === '/')
  await signIn(page, true)
  await nav(page, 'Календарь').click()
  await day(page, 25).click()
  await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
  await expect(workouts(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test('ошибка чтения, повтор и границы месяца', async ({ page }, testInfo) => {
  await signIn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  let fail = true
  await page.route(/\/api\/v1\/calendar(?:\?|$)/, async route => {
    if (fail) await route.abort()
    else await route.continue()
  })
  await page.goto('/calendar?month=0001-01&day=0001-02-01')
  await expect(page).toHaveURL(/\/calendar\?month=0001-01$/)
  await expect(page.getByText('Не удалось загрузить месяц')).toBeVisible()
  await expect(button(page, 'Предыдущий месяц')).toBeDisabled()
  await page.screenshot({ path: testInfo.outputPath('calendar-error-390.png') })
  fail = false
  await button(page, 'Повторить').click()
  await expect(page.getByText('В этом месяце нет тренировок')).toBeVisible()
  await expect(page.getByRole('grid', { name: 'Январь 0001' })).toBeVisible()
  await page.goto('/calendar?month=9999-12')
  await expect(page.getByText('В этом месяце нет тренировок')).toBeVisible()
  await expect(button(page, 'Следующий месяц')).toBeDisabled()
  await expect(button(page, 'Предыдущий месяц')).toBeEnabled()
  await page.screenshot({ path: testInfo.outputPath('calendar-empty-bound-390.png') })
})

for (const [width, height] of [[390, 844], [1440, 900]]) {
  test(`создание из выбранного дня календаря (${width}px)`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height })
    await page.clock.setFixedTime(new Date('2026-12-02T22:30:00Z'))
    await signIn(page)
    await setZone(page, 'Europe/Vilnius')
    const exercise = await createExercise(page)
    await page.goto(monthUrl)
    await expect(page.getByRole('heading', { name: 'Календарь', level: 1 })).toHaveCSS('position', 'absolute')
    await expect(page.getByRole('heading', { name: 'Тренировки дня', level: 2 })).toHaveCSS('position', 'absolute')
    await expect(page.getByRole('link', { name: 'История', exact: true })).toHaveCount(0)
    await expect(button(page, 'Создать тренировку')).toHaveCount(0)
    await day(page, 25).click()
    await expect(page.getByRole('heading', { name: '25 октября, воскресенье', level: 2 })).toHaveCSS('clip-path', 'inset(50%)')
    await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`calendar-create-empty-${width}.png`) })
    const created = await newWorkout(page, true)
    expect(created.startedAt).toBe('2026-10-24T21:30:00Z')
    await page.getByRole('button', { name: /Начало тренировки/ }).click()
    await expect(page.getByLabel('Дата', { exact: true })).toHaveValue('2026-10-25')
    await expect(page.getByLabel('Время', { exact: true })).toHaveValue('00:30')
    await updateWorkout(page, () => selectExercise(page, 'Грудь', exercise))
    const detailPath = new URL(page.url()).pathname
    await button(page, 'Назад').click()
    await expect(workouts(page)).toHaveCount(1)
    await expect(workouts(page).first()).toHaveAttribute('href', detailPath)
    await expect(workouts(page).first()).toContainText('00:30')
    await expect(workouts(page).first()).toBeFocused()
    await page.reload()
    await expect(workouts(page).first()).toHaveAttribute('href', detailPath)
    await page.screenshot({ path: testInfo.outputPath(`calendar-created-${width}.png`) })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

    await newWorkout(page)
    await page.getByRole('button', { name: /Начало тренировки/ }).click()
    await page.getByLabel('Дата', { exact: true }).fill('2026-11-01')
    await page.getByLabel('Время', { exact: true }).fill('12:15')
    await updateWorkout(page, () => page.getByLabel('Время', { exact: true }).press('Enter'))
    await updateWorkout(page, () => selectExercise(page, 'Грудь', exercise))
    const movedPath = new URL(page.url()).pathname
    await button(page, 'Назад').click()
    await expect(page).toHaveURL(new RegExp(`${selectedUrl.replace('?', '\\?')}$`))
    await expect(workouts(page)).toHaveCount(1)
    await page.goto('/calendar?month=2026-11&day=2026-11-01')
    await expect(workouts(page).first()).toHaveAttribute('href', movedPath)
    await page.reload()
    await expect(workouts(page).first()).toHaveAttribute('href', movedPath)
    await button(page, 'Предыдущий месяц').click()
    await day(page, 25).click()
    await expect(workouts(page).first()).toHaveAttribute('href', detailPath)
    await page.reload()
    await expect(workouts(page).first()).toHaveAttribute('href', detailPath)
  })
}

test('создание в ожидании ответа не меняет выбранный позже день или страницу', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-02T22:30:00Z'))
  await signIn(page)
  await page.goto(selectedUrl)
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  let writes = 0
  await page.route('**/api/v1/workouts', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    writes++
    await pending
    await route.continue()
  })
  try {
    const requested = page.waitForRequest(request => request.url().endsWith('/api/v1/workouts') && request.method() === 'POST')
    await button(page, 'Создать тренировку').click()
    await requested
    await day(page, 26).click()
    await expect(page).toHaveURL(/day=2026-10-26$/)
    await nav(page, 'Упражнения').click()
    await expect(page).toHaveURL(/\/exercises$/)
    await nav(page, 'Календарь').click()
    await expect(page).toHaveURL(/day=2026-12-02$/)
    // A different calendar day also blocks creation during the pending write.
    await expect(page.locator('button[data-loading="true"]')).toHaveCount(1)
  } finally {
    release()
  }
  await expect(button(page, 'Создать тренировку')).toBeEnabled()
  await expect(page).toHaveURL(/day=2026-12-02$/)
  await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
  await page.goto(selectedUrl)
  await expect(workouts(page)).toHaveCount(1)
  expect(writes).toBe(1)
  await expect(page).toHaveURL(/day=2026-10-25$/)
})

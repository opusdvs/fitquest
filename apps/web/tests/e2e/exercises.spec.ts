import { randomUUID } from 'node:crypto'
import { type Page, expect, test } from '@playwright/test'
import { button, newWorkout, readWorkout } from './workout-helpers'

const password = 'FitQuest test account password'
const viewports = [[320, 844], [359, 844], [360, 844], [390, 844], [768, 1024], [1023, 800], [1024, 800], [1280, 800], [1440, 900]]
const createLabel = 'Создать личное упражнение'

async function registerAndSignIn(page: Page) {
  const email = `fitquest-${randomUUID()}@example.test`
  await page.goto('/register')
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  await page.getByRole('link', { name: 'Упражнения', exact: true }).click()
  const heading = page.getByRole('heading', { name: 'Упражнения', exact: true })
  await expect(heading).toHaveCSS('position', 'absolute')
  await expect(heading).toHaveCSS('height', '1px')
  const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
  await expect(search).toHaveAttribute('placeholder', 'Поиск упражнений')
  const label = page.locator('label').filter({ hasText: 'Поиск упражнений' })
  await expect(label).toHaveCSS('position', 'absolute')
  await expect(label).toHaveCSS('height', '1px')
  await expect(page.getByText('Жим гантелей лёжа', { exact: true }).filter({ visible: true })).toBeVisible()
}

function category(page: Page) {
  return page.getByLabel('Категория', { exact: true })
}

async function expandFilters(page: Page) {
  const filters = page.getByRole('button', { name: 'Фильтры', exact: true })
  if (await filters.getAttribute('aria-expanded') === 'false') await filters.click()
}

async function selectCategory(page: Page, label: string) {
  await expandFilters(page)
  await category(page).selectOption({ label })
}

function createButton(page: Page) {
  return page.getByRole('button', { name: createLabel, exact: true })
}

async function openCreate(page: Page) {
  await createButton(page).click()
  const dialog = page.getByRole('dialog', { name: createLabel })
  await expect(dialog).toBeVisible()
  return dialog
}

async function createExercise(page: Page, name: string, categoryLabel: string, typeLabel: string) {
  const dialog = await openCreate(page)
  await dialog.getByLabel('Название', { exact: true }).fill(name)
  await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: categoryLabel })
  await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: typeLabel })
  const response = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/exercises') && response.request().method() === 'POST',
  )
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
  expect((await response).status()).toBe(201)
  await expect(dialog).not.toBeVisible()
}

test('каталог, фильтр, создание обоих типов, адаптивность и сохранение после перезагрузки', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('401')) errors.push(message.text())
  })
  await registerAndSignIn(page)
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem')).toHaveCount(300)
  await expect(page.getByText(/^Найдено:/)).toHaveCount(0)
  await selectCategory(page, 'Кардио')
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByText('Жим гантелей лёжа', { exact: true }).filter({ visible: true })).not.toBeVisible()
  await expect(category(page)).toHaveValue(/^[0-9a-f-]{36}$/)
  const filteredUrl = page.url()
  expect(new URL(filteredUrl).searchParams.get('categoryId')).toMatch(/^[0-9a-f-]{36}$/)
  await page.reload()
  await expect(category(page)).toHaveValue(/^[0-9a-f-]{36}$/)
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()

  const strengthName = `Личное силовое ${randomUUID()}`
  const cardioName = `Личное кардио ${randomUUID()}`
  await createExercise(page, strengthName, 'Грудь', 'Силовое')
  await expect(page).toHaveURL(filteredUrl)
  await expect(page.getByRole('status').filter({ hasText: 'Упражнение добавлено.' })).toContainText('Грудь')
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).not.toBeVisible()
  await createExercise(page, cardioName, 'Кардио', 'Кардио')
  await expect(page.getByText(cardioName, { exact: true }).filter({ visible: true })).toBeVisible()
  await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click()
  await expect(page).toHaveURL(/\/exercises$/)
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem').filter({ hasText: strengthName })).toContainText('Силовое')
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem').filter({ hasText: strengthName })).toContainText('Личный')
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem').filter({ hasText: cardioName })).toContainText('Кардио')
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem').filter({ has: page.getByText('Жим гантелей лёжа', { exact: true }) })).toContainText('Общий')
  await page.goBack()
  await expect(page).toHaveURL(filteredUrl)
  await expect(category(page)).toHaveValue(/^[0-9a-f-]{36}$/)
  await page.goForward()
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText(strengthName, { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByText(cardioName, { exact: true }).filter({ visible: true })).toBeVisible()

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`exercises-${width}.png`) })
    const dialog = await openCreate(page)
    const name = dialog.getByLabel('Название', { exact: true })
    await expect(name).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(name).toBeFocused()
    await name.fill('Пример личного упражнения')
    await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Квадрицепс' })
    await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
    await page.screenshot({ path: testInfo.outputPath(`exercise-dialog-${width}.png`) })
    await page.keyboard.press('Escape')
    await expect(dialog).not.toBeVisible()
    await expect(createButton(page)).toBeFocused()
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  for (const [width, height] of [[320, 844], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(createButton(page)).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath(`exercises-${width}-200-percent.png`) })
    const dialog = await openCreate(page)
    const name = dialog.getByLabel('Название', { exact: true })
    await name.fill('Пример личного упражнения')
    await dialog.getByLabel('Категория', { exact: true }).selectOption({ label: 'Кардио' })
    await dialog.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Кардио' })
    await expect.poll(() => dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`exercise-dialog-${width}-200-percent.png`) })
    await dialog.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expect(dialog).not.toBeVisible()
  }
  expect(errors).toEqual([])
})

test('поиск по альтернативному названию, совместные фильтры и избранное', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  await registerAndSignIn(page)
  const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
  const exercise = 'Жим гантелей лёжа'
  const favorite = page.getByRole('button', { name: `Избранное: ${exercise}`, exact: true })
  await search.fill('  DUMBBELL BENCH PRESS  ')
  await expect(page.getByText(exercise, { exact: true }).filter({ visible: true })).toBeVisible()
  await selectCategory(page, 'Грудь')
  await page.getByLabel('Оборудование', { exact: true }).selectOption('dumbbell')
  await page.getByLabel('Тип упражнения', { exact: true }).selectOption('strength')
  await page.getByLabel('Характер упражнения', { exact: true }).selectOption('multi_joint')
  await expect(page.getByText(exercise, { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).not.toBeVisible()
  const params = new URL(page.url()).searchParams
  expect(params.get('equipment')).toBe('dumbbell')
  expect(params.get('type')).toBe('strength')
  expect(params.get('movementType')).toBe('multi_joint')
  await expect(favorite).toHaveAttribute('aria-pressed', 'false')
  await favorite.click()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Избранное', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem')).toHaveCount(1)
  await page.reload()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  for (const [width, height] of [[390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: testInfo.outputPath(`catalog-filters-${width}.png`) })
  }
  await favorite.click()
  await expect(page.getByText('По вашему запросу ничего не найдено', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).first().click()
  await expect(page).toHaveURL(/\/exercises$/)
  await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem')).toHaveCount(300)
  await expect(page.getByText(/^Найдено:/)).toHaveCount(0)

  await page.getByRole('link', { name: 'Календарь', exact: true }).click()
  await newWorkout(page)
  const add = button(page, 'Добавить упражнение')
  const requests: URL[] = []
  page.on('request', request => {
    const url = new URL(request.url())
    if (request.method() === 'GET' && url.pathname === '/api/v1/exercises') requests.push(url)
  })
  await add.click()
  const picker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
  await expect(picker.getByRole('heading', { name: 'Выбрать упражнение', exact: true })).toHaveCSS('clip-path', 'inset(50%)')
  await expect(picker.getByRole('heading', { name: 'Категории упражнений', exact: true })).toHaveCSS('clip-path', 'inset(50%)')
  const categories = picker.getByRole('list', { name: 'Категории упражнений' })
  const allCategories = [
    'Грудь', 'Спина', 'Плечи', 'Бицепс', 'Трицепс', 'Квадрицепс', 'Ягодичные',
    'Задняя поверхность бедра', 'Икры', 'Пресс', 'Предплечья', 'Приводящие мышцы', 'Кардио',
  ]
  await expect(categories.getByRole('button')).toHaveText(['Избранное', ...allCategories])
  for (const category of [...allCategories, 'Избранное']) {
    await expect(categories.getByRole('button', { name: category, exact: true })).toBeVisible()
  }
  const firstCategory = categories.getByRole('button', { name: 'Избранное', exact: true })
  await expect(firstCategory).toBeFocused()
  // The dialog wraps keyboard focus in both directions without reaching the workout behind it.
  const firstAction = picker.getByRole('button', { name: 'Создать личное упражнение', exact: true })
  const lastCategory = categories.getByRole('button').last()
  await expect(firstAction).toBeEnabled()
  await page.keyboard.press('Shift+Tab')
  await expect(picker.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(firstAction).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(lastCategory).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(firstAction).toBeFocused()
  async function assertNoSearchOrOverflow() {
    await expect(picker.getByRole('searchbox')).toHaveCount(0)
    await expect(picker.getByRole('button', { name: /^Фильтры/ })).toHaveCount(0)
    await expect.poll(() => picker.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
    if (page.viewportSize()!.width < 1024) {
      await expect.poll(() => picker.evaluate(dialog => {
        const bounds = dialog.getBoundingClientRect()
        const style = getComputedStyle(document.documentElement)
        const gap = Number.parseFloat(style.getPropertyValue('--fq-space-stack-standard'))
        const headerBottom = document.querySelector('.fq-app-navigation__header')!.getBoundingClientRect().bottom
        return Math.abs(bounds.top - headerBottom - gap) <= 1 && Math.abs(window.innerHeight - bounds.bottom - gap) <= 1
      })).toBe(true)
      const list = picker.getByRole('list', { name: /^(Категории упражнений|Доступные упражнения)$/ })
      await expect.poll(() => list.evaluate(element => {
        const dialog = element.closest('dialog')!
        const bounds = dialog.getBoundingClientRect()
        const style = getComputedStyle(dialog)
        const bottomInset = Number.parseFloat(style.paddingBottom) + Number.parseFloat(style.borderBottomWidth)
        return Math.abs(bounds.bottom - element.getBoundingClientRect().bottom - bottomInset) <= 1
      })).toBe(true)
    }
  }
  async function assertCategoryColumns(columns: number, fits: boolean) {
    await expect.poll(() => categories.evaluate(list => {
      const style = getComputedStyle(list)
      const bounds = list.getBoundingClientRect()
      const rows = Array.from(list.querySelectorAll('button')).map(button => button.getBoundingClientRect())
      const first = Math.min(...rows.map(row => row.top))
      const last = Math.max(...rows.map(row => row.bottom))
      return {
        columns: style.gridTemplateColumns.split(' ').length,
        fits: list.scrollHeight <= list.clientHeight + 1,
        fillsHeight: Math.abs(first - bounds.top - Number.parseFloat(style.paddingTop)) <= 1
          && Math.abs(bounds.bottom - last - Number.parseFloat(style.paddingBottom)) <= 1,
      }
    })).toMatchObject({ columns, fits, ...(fits ? { fillsHeight: true } : {}) })
  }
  const chest = categories.getByRole('button', { name: 'Грудь', exact: true })
  expect(requests).toEqual([])
  await page.setViewportSize({ width: 390, height: 1100 })
  await assertCategoryColumns(1, true)
  await page.screenshot({ path: testInfo.outputPath('picker-categories-one-column.png') })
  await page.setViewportSize({ width: 390, height: 560 })
  await assertCategoryColumns(2, false)
  await lastCategory.scrollIntoViewIfNeeded()
  await expect(lastCategory).toBeInViewport()
  await expect(firstAction).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await assertCategoryColumns(2, true)
  for (const mode of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: mode })
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    for (const [width, height] of [[320, 844], [390, 844], [768, 1024], [1280, 800], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await assertNoSearchOrOverflow()
      if (width < 1024) await assertCategoryColumns(width === 768 ? 1 : 2, true)
      await page.screenshot({ path: testInfo.outputPath(`picker-categories-${mode}-${width}.png`) })
      await chest.click()
      const row = picker.getByRole('button', { name: new RegExp(`^${exercise}`) })
      await expect(row).toBeVisible()
      await expect(picker.getByRole('heading', { name: 'Грудь', exact: true })).not.toHaveCSS('clip-path', 'inset(50%)')
      await expect(picker.getByRole('heading', { name: 'Выбрать упражнение', exact: true })).toHaveCSS('clip-path', 'inset(50%)')
      const title = (await row.getByText(exercise, { exact: true }).boundingBox())!
      const metadata = (await row.locator('.fq-list-row__metadata').boundingBox())!
      expect(metadata.y).toBeGreaterThanOrEqual(title.y + title.height)
      await expect(picker.getByText('Бег', { exact: true })).toHaveCount(0)
      await assertNoSearchOrOverflow()
      await page.screenshot({ path: testInfo.outputPath(`picker-exercises-${mode}-${width}.png`) })
      if (width === 390) {
        const results = picker.getByRole('list', { name: 'Доступные упражнения' })
        const lastExercise = results.getByRole('listitem').last()
        await lastExercise.scrollIntoViewIfNeeded()
        await expect(lastExercise).toBeInViewport()
        await expect.poll(() => results.evaluate(element => element.scrollTop)).toBeGreaterThan(0)
        await expect(picker.getByRole('button', { name: 'Назад', exact: true })).toBeInViewport()
      }
      await picker.getByRole('button', { name: 'Назад', exact: true }).click()
      await expect(chest).toBeFocused()
    }
  }
  await page.setViewportSize({ width: 320, height: 844 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await assertNoSearchOrOverflow()
  await assertCategoryColumns(1, false)
  await page.screenshot({ path: testInfo.outputPath('picker-categories-text200.png') })
  await chest.click()
  await expect(picker.getByText(exercise, { exact: true })).toBeVisible()
  await assertNoSearchOrOverflow()
  await page.screenshot({ path: testInfo.outputPath('picker-exercises-text200.png') })
  await picker.getByRole('button', { name: 'Назад', exact: true }).click()
  await expect(chest).toBeFocused()
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.setViewportSize({ width: 1440, height: 900 })
  expect(requests.length).toBeGreaterThan(0)
  expect(requests.every(url => !!url.searchParams.get('categoryId') && !url.searchParams.has('q'))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(picker).not.toBeVisible()
  await expect(add).toBeFocused()
  await expect(page.locator('[data-exercise-key]')).toHaveCount(0)
  await add.click()
  await chest.click()
  const pickerFavorite = picker.getByRole('button', { name: `Избранное: ${exercise}`, exact: true })
  await pickerFavorite.click()
  await expect(pickerFavorite).toHaveAttribute('aria-pressed', 'true')
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: 'Назад', exact: true }).click()
  await categories.getByRole('button', { name: 'Избранное', exact: true }).click()
  await expect(picker.getByText(exercise, { exact: true })).toBeVisible()
  expect(requests.some(url => url.searchParams.get('favoritesOnly') === 'true')).toBe(true)
  await picker.getByText(exercise, { exact: true }).click()
  await expect(picker).not.toBeVisible()
  await expect(page.getByRole('heading', { name: exercise, exact: true })).toBeVisible()
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  const saved = await readWorkout(page)
  expect(saved.exercises).toHaveLength(1)
  expect(saved.exercises[0]).toMatchObject({ name: exercise, sets: [] })
})

test('личный каталог и черновик очищаются при смене аккаунта в той же вкладке', async ({ page, context }, testInfo) => {
  await registerAndSignIn(page)
  const exerciseName = `Только владелец ${randomUUID()}`
  const personal = await openCreate(page)
  await personal.getByLabel('Название', { exact: true }).fill(exerciseName)
  await personal.getByLabel('Категория', { exact: true }).selectOption({ label: 'Квадрицепс' })
  await personal.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
  await personal.getByRole('button', { name: 'Дополнительные сведения' }).click()
  const alias = `Пример владельца ${randomUUID()}`
  await personal.getByLabel('Альтернативные названия', { exact: true }).fill(alias)
  await personal.getByRole('checkbox', { name: 'Гантели', exact: true }).check()
  await personal.getByLabel('Характер упражнения', { exact: true }).selectOption('multi_joint')
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => personal.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
    await page.screenshot({ path: testInfo.outputPath(`exercise-metadata-${width}.png`) })
  }
  await personal.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(personal).not.toBeVisible()
  const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
  await search.fill(alias)
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).toBeVisible()
  const personalFavorite = page.getByRole('button', { name: `Избранное: ${exerciseName}`, exact: true })
  await personalFavorite.click()
  await expect(personalFavorite).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Сбросить фильтры', exact: true }).click()
  const presetFavorite = page.getByRole('button', { name: 'Избранное: Жим гантелей лёжа', exact: true })
  await presetFavorite.click()
  await expect(presetFavorite).toHaveAttribute('aria-pressed', 'true')
  const draftName = 'Несохранённый черновик первого аккаунта'
  const dialog = await openCreate(page)
  await dialog.getByLabel('Название', { exact: true }).fill(draftName)

  const other = await context.newPage()
  await other.goto('/profile')
  await other.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expect(dialog).not.toBeVisible()
  await registerAndSignIn(page)
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).not.toBeVisible()
  await expect(presetFavorite).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('Жим гантелей лёжа', { exact: true }).filter({ visible: true })).toBeVisible()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  const newDialog = await openCreate(page)
  await expect(newDialog.getByLabel('Название', { exact: true })).toHaveValue('')
  await expect(page.getByText(draftName, { exact: true }).filter({ visible: true })).not.toBeVisible()
})

test('ошибки чтения и создания не теряют введённые значения', async ({ page }) => {
  await registerAndSignIn(page)
  // Сбой чтения моделируется браузером, а повтор идёт в настоящий API.
  await page.route('**/api/v1/exercises*', async (route) => {
    await route.abort('failed')
  }, { times: 1 })
  await selectCategory(page, 'Кардио')
  await page.getByRole('button', { name: 'Повторить', exact: true }).click()
  await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()

  const dialog = await openCreate(page)
  const name = dialog.getByLabel('Название', { exact: true })
  const categorySelect = dialog.getByLabel('Категория', { exact: true })
  const type = dialog.getByLabel('Тип упражнения', { exact: true })
  const save = dialog.getByRole('button', { name: 'Сохранить', exact: true })
  const exerciseName = `Упражнение после повтора ${randomUUID()}`
  await name.fill('   ')
  await categorySelect.selectOption({ label: 'Кардио' })
  await type.selectOption({ label: 'Кардио' })
  await save.click()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(name).toBeFocused()
  await name.fill(exerciseName)

  for (const [field, control] of [['/categoryId', categorySelect], ['/type', type]] as const) {
    const message = field === '/categoryId' ? 'Проверьте категорию.' : 'Проверьте тип.'
    await page.route('**/api/v1/exercises', async (route) => {
      await route.fulfill({
        status: 422,
        json: {
          code: 'validation_failed',
          message: 'Проверьте значения полей.',
          requestId: randomUUID(),
          fieldErrors: [{ location: 'body', field, message }],
        },
      })
    }, { times: 1 })
    await save.click()
    await expect(control).toHaveAttribute('aria-invalid', 'true')
    await expect(control).toBeFocused()
    await expect(dialog.getByText(message, { exact: true })).toBeVisible()
    await expect(name).toHaveValue(exerciseName)
    await expect(type).toHaveValue('cardio')
  }

  let attempts = 0
  await page.route('**/api/v1/exercises', async (route) => {
    attempts++
    await route.fulfill({
      status: 404,
      json: { code: 'not_found', message: 'Категория недоступна', requestId: randomUUID() },
    })
  }, { times: 1 })
  const categoriesResponse = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/exercise-categories') && response.status() === 200,
  )
  await save.click()
  await categoriesResponse
  await expect(dialog).toBeVisible()
  await expect(name).toHaveValue(exerciseName)
  await expect(type).toHaveValue('cardio')
  expect(attempts).toBe(1)
  await categorySelect.selectOption({ label: 'Кардио' })
  await save.click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByText(exerciseName, { exact: true }).filter({ visible: true })).toBeVisible()
})

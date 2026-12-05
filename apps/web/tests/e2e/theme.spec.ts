import AxeBuilder from '@axe-core/playwright'
import { type Locator, type Page, type TestInfo, expect, test } from '@playwright/test'
import { button, newWorkout, selectExercise, setButton, signIn, updateWorkout } from './workout-helpers'

const labels = { light: 'Светлая', dark: 'Тёмная', system: 'Системная' } as const
type Mode = keyof typeof labels
type Appearance = Exclude<Mode, 'system'>
const viewports = [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test.use({ colorScheme: 'light', locale: 'ru-RU', timezoneId: 'UTC', reducedMotion: 'reduce' })

function switcher(page: Page) {
  return page.getByRole('button', { name: /^Тема:/ })
}

function option(page: Page, mode: Mode) {
  return page.getByRole('menuitemradio', { name: labels[mode], exact: true })
}

async function choose(page: Page, mode: Mode) {
  await switcher(page).click()
  await option(page, mode).click()
  await expect(switcher(page)).toHaveAttribute('aria-expanded', 'false')
}

async function applied(page: Page, mode: Mode, appearance: Appearance) {
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme-mode', mode)
  await expect(root).toHaveAttribute('data-theme', appearance)
  await expect(root).toHaveCSS('color-scheme', appearance)
  await expect(root).toHaveCSS('background-color', appearance === 'dark' ? 'rgb(16, 18, 17)' : 'rgb(248, 247, 242)')
  await expect(switcher(page)).toHaveAccessibleName(`Тема: ${labels[mode]}`)
}

async function stored(page: Page, mode: Mode) {
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fitquest.theme'))).toBe(mode)
}

test('выбор темы, клавиатура, перезагрузка, ОС и синхронизация вкладок', async ({ page, context }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
  await applied(page, 'system', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await applied(page, 'system', 'dark')

  const trigger = switcher(page)
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(option(page, 'system')).toHaveAttribute('aria-checked', 'true')
  await expect(option(page, 'system')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(option(page, 'light')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(option(page, 'dark')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(trigger).toBeFocused()
  await applied(page, 'dark', 'dark')
  await stored(page, 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await applied(page, 'dark', 'dark')
  await page.reload()
  await applied(page, 'dark', 'dark')

  await trigger.press('Enter')
  await expect(option(page, 'dark')).toHaveAttribute('aria-checked', 'true')
  await page.keyboard.press('End')
  await expect(option(page, 'system')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(trigger).toBeFocused()
  await applied(page, 'dark', 'dark')
  await trigger.click()
  await page.getByRole('heading', { name: 'Вход', exact: true }).click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  const second = await context.newPage()
  try {
    await second.emulateMedia({ colorScheme: 'dark' })
    await second.goto('/register')
    await applied(second, 'dark', 'dark')
    await choose(page, 'light')
    await applied(page, 'light', 'light')
    await applied(second, 'light', 'light')
    await stored(second, 'light')
    await choose(second, 'system')
    await applied(second, 'system', 'dark')
    await applied(page, 'system', 'light')
    await stored(page, 'system')
    await page.reload()
    await applied(page, 'system', 'light')
    await second.evaluate(() => localStorage.setItem('fitquest.theme', 'invalid-mode'))
    await applied(page, 'system', 'light')
    await second.reload()
    await applied(second, 'system', 'dark')
    await page.emulateMedia({ colorScheme: 'dark' })
    await applied(page, 'system', 'dark')
  } finally {
    await second.close()
  }
})

for (const scenario of [
  { mode: 'dark', os: 'light', appearance: 'dark' },
  { mode: 'light', os: 'dark', appearance: 'light' },
  { mode: 'invalid-mode', os: 'dark', appearance: 'dark' },
  { mode: null, os: 'dark', appearance: 'dark' },
] as const) {
  test(`тема до запуска React: ${scenario.mode ?? 'по умолчанию'}, ОС ${scenario.os}`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scenario.os })
    await page.addInitScript(mode => {
      if (mode !== null) localStorage.setItem('fitquest.theme', mode)
    }, scenario.mode)
    // Не допускаем выполнения React и его импортов: фон должен быть готов
    // даже при задержке или ошибке загрузки основного модуля приложения.
    await page.route(/\/(?:src\/app\/main\.tsx|assets\/index-[^/]+\.js)(?:\?|$)/, route => route.abort())
    await page.goto('/login')
    const root = page.locator('html')
    await expect(root).toHaveAttribute('data-theme-mode', scenario.mode === 'dark' || scenario.mode === 'light' ? scenario.mode : 'system')
    await expect(root).toHaveAttribute('data-theme', scenario.appearance)
    await expect(root).toHaveCSS('color-scheme', scenario.appearance)
    await expect(root).toHaveCSS('background-color', scenario.appearance === 'dark' ? 'rgb(16, 18, 17)' : 'rgb(248, 247, 242)')
    await expect(page.locator('#root')).toBeEmpty()
    await page.screenshot({ path: info.outputPath('before-react.png') })
  })
}

test('недоступное хранилище не мешает переключению темы в текущем сеансе', async ({ page }) => {
  // Блокируем только ключ темы, чтобы не затрагивать отдельный механизм
  // миграции хранилища сессий.
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem
    const set = Storage.prototype.setItem
    Storage.prototype.getItem = function(key: string) {
      if (key === 'fitquest.theme') throw new DOMException('Storage unavailable', 'SecurityError')
      return get.call(this, key)
    }
    Storage.prototype.setItem = function(key: string, value: string) {
      if (key === 'fitquest.theme') throw new DOMException('Storage unavailable', 'QuotaExceededError')
      set.call(this, key, value)
    }
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/login')
  await applied(page, 'system', 'dark')
  await choose(page, 'light')
  await applied(page, 'light', 'light')
  await page.getByRole('link', { name: 'Создать аккаунт' }).click()
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await applied(page, 'light', 'light')
  await choose(page, 'system')
  await applied(page, 'system', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await applied(page, 'system', 'light')
})

async function contrast(page: Page, info: TestInfo, appearance: Appearance) {
  const results = await page.evaluate(() => {
    const root = document.documentElement
    const swatch = document.createElement('span')
    root.appendChild(swatch)
    const styles = getComputedStyle(root)
    function luminance(role: string) {
      const property = `--fq-color-${role}`
      if (!styles.getPropertyValue(property).trim()) throw new Error(`Не задан токен ${property}`)
      swatch.style.color = `var(${property})`
      const channels = getComputedStyle(swatch).color.match(/[\d.]+/g)?.map(Number)
      if (!channels || channels.length !== 3) throw new Error(`Неожиданное значение токена ${property}`)
      return channels.map(channel => channel / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
    }
    const results: { foreground: string, background: string, ratio: number, minimum: number }[] = []
    function measure(foreground: string, background: string, minimum = 4.5) {
      const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x)
      results.push({ foreground, background, ratio: (a + 0.05) / (b + 0.05), minimum })
    }
    try {
      for (const bg of ['bg-page', 'bg-surface', 'bg-accent-subtle']) {
        measure('text-primary', bg)
        measure('text-secondary', bg)
        measure('focus-ring', bg, 3)
        measure('border-control', bg, 3)
        measure('icon-default', bg, 3)
      }
      for (const tone of ['primary', 'secondary', 'destructive']) {
        for (const state of ['default', 'hover', 'active']) {
          measure(`action-${tone}-text`, `action-${tone}-bg-${state}`)
        }
      }
      measure('action-loading-text', 'action-loading-bg')
      measure('status-error-text', 'status-error-bg')
      measure('status-error-border', 'status-error-bg', 3)
      measure('status-error-border', 'bg-surface', 3)
      measure('status-success-text', 'status-success-bg')
      measure('icon-error', 'status-error-bg', 3)
      measure('icon-success', 'status-success-bg', 3)
      measure('nav-current-text', 'nav-current-bg')
      measure('calendar-selected-text', 'calendar-selected-bg')
      for (const bg of ['bg-surface', 'action-secondary-bg-hover', 'action-secondary-bg-active']) {
        measure('calendar-today-border', bg, 3)
        measure('calendar-record-dot', bg, 3)
      }
      measure('bg-surface', 'calendar-selected-bg', 3)
      measure('icon-on-accent', 'action-primary-bg-default', 3)
    } finally {
      swatch.remove()
    }
    return results
  })
  await info.attach(`token-contrast-${appearance}`, { body: JSON.stringify(results, null, 2), contentType: 'application/json' })
  expect.soft(results.filter(result => result.ratio < result.minimum), `Контраст токенов: ${appearance}`).toEqual([])
}

async function scan(page: Page, info: TestInfo, state: string) {
  const results = await new AxeBuilder({ page }).withTags(tags).analyze()
  await info.attach(`axe-${state}`, {
    body: JSON.stringify({ violations: results.violations, incomplete: results.incomplete }, null, 2),
    contentType: 'application/json',
  })
  expect.soft(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) })), state).toEqual([])
}

async function capture(page: Page, info: TestInfo, state: string, full = false) {
  const original = page.viewportSize()!
  await page.evaluate(() => document.fonts.ready)
  for (const appearance of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: appearance })
    await expect(page.locator('html')).toHaveAttribute('data-theme', appearance)
    for (const [width, height] of full ? viewports : [[390, 844], [1440, 900]]) {
      const name = `${state}-${appearance}-${width}`
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      expect.soft(await page.locator('dialog[open]').evaluateAll(elements => elements.every(el => el.scrollWidth === el.clientWidth)), name).toBe(true)
      if (width === 390 || width === 1440) await scan(page, info, name)
      await page.screenshot({ path: info.outputPath(`${name}.png`) })
    }
  }
  await page.setViewportSize(original)
}

async function captureFocusedField(page: Page, info: TestInfo, state: string, field: Locator) {
  const original = page.viewportSize()!
  try {
    for (const appearance of ['light', 'dark'] as const) {
      for (const scenario of [
        { width: 320, scale: '200%', forcedColors: 'none', suffix: 'text200' },
        { width: 390, scale: '', forcedColors: 'active', suffix: 'forced-colors' },
      ] as const) {
        await page.emulateMedia({ colorScheme: appearance, forcedColors: scenario.forcedColors })
        await page.evaluate(scale => { document.documentElement.style.fontSize = scale }, scenario.scale)
        await page.setViewportSize({ width: scenario.width, height: 844 })
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(scenario.width)
        expect.soft(await page.locator('dialog[open]').evaluateAll(elements => elements.every(el => el.scrollWidth === el.clientWidth))).toBe(true)
        await field.focus()
        await page.keyboard.press('Tab')
        await page.keyboard.press('Shift+Tab')
        await expect(field).toBeFocused()
        const focus = await field.evaluate(el => {
          const ring = el.closest('.fq-field-control') ?? el
          const rect = ring.getBoundingClientRect()
          const style = getComputedStyle(ring)
          return {
            keyboard: el.matches(':focus-visible'),
            ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2,
            visible: rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight,
            unobscured: ring.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
          }
        })
        expect.soft(focus, `${state}-${appearance}-${scenario.suffix}`).toEqual({ keyboard: true, ring: true, visible: true, unobscured: true })
        await page.screenshot({ path: info.outputPath(`${state}-${appearance}-${scenario.suffix}.png`) })
      }
    }
  } finally {
    await page.emulateMedia({ forcedColors: 'none' })
    await page.evaluate(() => { document.documentElement.style.fontSize = '' })
    await page.setViewportSize(original)
  }
}

function nav(page: Page, label: string) {
  return page.getByRole('link', { name: label, exact: true }).filter({ visible: true })
}

test('светлые и тёмные экраны, состояния, диалоги и сохранность данных', async ({ page }, info) => {
  test.setTimeout(300_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400 && !(response.status() === 401 && response.url().endsWith('/auth/refresh'))) {
      errors.push(`${response.status()} ${response.request().method()} ${new URL(response.url()).pathname}`)
    }
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(`${request.method()} ${new URL(request.url()).pathname}: ${request.failure()?.errorText}`)
  })
  page.on('console', message => {
    if (message.type() === 'error' && !/status of 401\b/.test(message.text())) errors.push(message.text())
  })
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Вход', exact: true })).toBeVisible()
  for (const appearance of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: appearance })
    await applied(page, 'system', appearance)
    await contrast(page, info, appearance)
  }
  await capture(page, info, 'login', true)
  await button(page, 'Войти').click()
  await expect(page.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await capture(page, info, 'login-invalid')
  await captureFocusedField(page, info, 'login-invalid', page.getByLabel('Электронная почта', { exact: true }))
  await page.getByRole('link', { name: 'Создать аккаунт' }).click()
  await expect(page.getByRole('heading', { name: 'Регистрация', exact: true })).toBeVisible()
  await capture(page, info, 'register', true)

  await choose(page, 'dark')
  await signIn(page)
  await applied(page, 'dark', 'dark')
  await choose(page, 'system')
  await expect(page.getByText('Пока нет тренировок', { exact: true })).toBeVisible()
  await capture(page, info, 'history-empty', true)

  await nav(page, 'Профиль').click()
  await expect(page.getByLabel('Часовой пояс', { exact: true })).toBeVisible()
  await page.getByLabel('Часовой пояс', { exact: true }).selectOption('Europe/Vilnius')
  await choose(page, 'light')
  await applied(page, 'light', 'light')
  await expect(page.getByLabel('Часовой пояс', { exact: true })).toHaveValue('Europe/Vilnius')
  await choose(page, 'system')
  await button(page, 'Сохранить').click()
  await expect(page.getByText('Часовой пояс сохранён')).toBeVisible()
  await capture(page, info, 'profile-success', true)

  await nav(page, 'Упражнения').click()
  await expect(page.getByText('Жим гантелей лёжа', { exact: true }).filter({ visible: true })).toBeVisible()
  await capture(page, info, 'catalog', true)
  const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
  await search.fill('Жим гантелей лёжа')
  await choose(page, 'light')
  await expect(search).toHaveValue('Жим гантелей лёжа')
  await choose(page, 'system')
  await button(page, 'Создать личное упражнение').click()
  await expect(page.getByRole('dialog', { name: 'Создать личное упражнение' })).toBeVisible()
  await capture(page, info, 'create-exercise-dialog', true)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await nav(page, 'История').click()
  await newWorkout(page)
  await expect(page.getByText('Пока нет упражнений', { exact: true })).toBeVisible()
  await capture(page, info, 'workout-empty')
  await updateWorkout(page, () => selectExercise(page, 'Грудь', 'Жим гантелей лёжа'))
  await button(page, 'Добавить подход').click()
  const dialog = page.getByRole('dialog', { name: 'Подход №1' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Повторения', { exact: true }).fill('12')
  const weight = dialog.getByLabel('Вес', { exact: true })
  await weight.fill('24,5')
  await weight.focus()
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(weight).toBeFocused()
  await expect(weight).toHaveValue('24,5')
  await expect(dialog.getByLabel('Повторения', { exact: true })).toHaveValue('12')
  await capture(page, info, 'set-dialog', true)
  await captureFocusedField(page, info, 'set-dialog', weight)
  await expect(weight).toHaveValue('24,5')
  await updateWorkout(page, () => dialog.getByRole('button', { name: 'Добавить', exact: true }).click())
  await expect(setButton(page, 1, 'Жим гантелей лёжа')).toContainText('24,5 кг')
  await updateWorkout(page, () => selectExercise(page, 'Кардио', 'Бег'))
  await capture(page, info, 'workout', true)

  // In a short viewport the fixed add-exercise button must not cover menu options.
  await page.setViewportSize({ width: 390, height: 300 })
  await switcher(page).click()
  for (const mode of Object.keys(labels) as Mode[]) {
    await expect(option(page, mode)).toBeInViewport({ ratio: 1 })
    expect(await option(page, mode).evaluate(element => {
      const rect = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    })).toBe(true)
  }
  await option(page, 'system').click()
  await expect(switcher(page)).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })

  await nav(page, 'История').click()
  await expect(page.getByRole('list', { name: 'Тренировки', exact: true })).toBeVisible()
  await capture(page, info, 'history', true)
  await nav(page, 'Календарь').click()
  const day = page.getByRole('grid').getByRole('button', { name: /есть тренировки/ }).first()
  await day.click()
  await expect(page.getByRole('list', { name: 'Тренировки дня' })).toBeVisible()
  await capture(page, info, 'calendar', true)

  // Проверяем открытие выбора при увеличенном тексте и повышенном контрасте.
  for (const appearance of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: appearance })
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await switcher(page).focus()
      await page.keyboard.press('Enter')
      await expect(option(page, 'system')).toBeFocused()
      const bounds = await switcher(page).boundingBox()
      expect(bounds?.width).toBeGreaterThanOrEqual(44)
      expect(bounds?.height).toBeGreaterThanOrEqual(44)
      for (const mode of Object.keys(labels) as Mode[]) await expect(option(page, mode)).toBeInViewport({ ratio: 1 })
      await page.screenshot({ path: info.outputPath(`theme-menu-${appearance}-${width}-text200.png`) })
      await page.keyboard.press('Escape')
      await expect(switcher(page)).toBeFocused()
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: appearance, forcedColors: 'active' })
    await switcher(page).press('Enter')
    await expect(option(page, 'system')).toHaveAttribute('aria-checked', 'true')
    await expect(option(page, 'system')).toBeFocused()
    await page.screenshot({ path: info.outputPath(`forced-colors-${appearance}.png`) })
    await page.keyboard.press('Escape')
    await page.emulateMedia({ forcedColors: 'none' })
  }

  await choose(page, 'dark')
  await nav(page, 'Профиль').click()
  await button(page, 'Выйти').click()
  await expect(page).toHaveURL(/\/login$/)
  await applied(page, 'dark', 'dark')
  expect(errors).toEqual([])
})

test('темы применяются к загрузке, ошибке и восстановлению календаря', async ({ page }, info) => {
  test.setTimeout(120_000)
  await signIn(page)
  let finish!: () => void
  const gate = new Promise<void>(resolve => { finish = resolve })
  let fail = true
  await page.route(/\/api\/v1\/calendar(?:\?|$)/, async route => {
    await gate
    if (fail) await route.abort()
    else await route.continue()
  })
  await nav(page, 'Календарь').click()
  try {
    await expect(page.getByText('Загружаем месяц…', { exact: true })).toBeVisible()
    await capture(page, info, 'calendar-loading')
  } finally {
    finish()
  }
  await expect(page.getByText('Не удалось загрузить месяц', { exact: true })).toBeVisible()
  await capture(page, info, 'calendar-error')
  fail = false
  await button(page, 'Повторить').click()
  await expect(page.getByText('В этом месяце нет тренировок', { exact: true })).toBeVisible()
  await capture(page, info, 'calendar-empty')
})

test('витрина Design System переключается с темой и сохраняет состояния компонентов', async ({ page }, info) => {
  test.setTimeout(90_000)
  await page.goto('/design-system.dev.html')
  await expect(page.getByRole('heading', { name: 'Компоненты FitQuest' })).toBeVisible()
  await applied(page, 'system', 'light')
  const weight = page.getByLabel('Вес', { exact: true })
  await weight.fill('25,5')
  for (const appearance of ['light', 'dark'] as const) {
    await choose(page, appearance)
    await applied(page, appearance, appearance)
    await expect(weight).toHaveValue('25,5')
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const name = `preview-${appearance}-${width}`
      await scan(page, info, name)
      await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true })
    }
    await page.getByRole('button', { name: 'Широкий диалог', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Удалить тренировку?' })
    await expect(dialog).toBeVisible()
    await scan(page, info, `preview-dialog-${appearance}`)
    await page.screenshot({ path: info.outputPath(`preview-dialog-${appearance}.png`) })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await page.evaluate(() => window.scrollTo(0, 0))
  }
  await choose(page, 'system')
  await page.emulateMedia({ colorScheme: 'dark' })
  await applied(page, 'system', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await applied(page, 'system', 'light')
})

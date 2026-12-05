import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { type Locator, type Page, type TestInfo, expect, test } from '@playwright/test'
import { setButton, updateWorkout } from './workout-helpers'

const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']
const password = 'FitQuest test account password'
const viewports = [[320, 844], [359, 844], [360, 844], [390, 844], [768, 1024], [1023, 800], [1024, 800], [1280, 800], [1440, 900]]

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

function nav(page: Page, name: string) {
  return page.getByRole('link', { name, exact: true })
}

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible()
  for (let i = 0; i < 100; i++) {
    if (await target.evaluate(el => el === document.activeElement)) break
    await page.keyboard.press('Tab')
  }
  await expect(target).toBeFocused()
  const focus = await target.evaluate(async el => {
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const ring = el.closest('.fq-field-control') ?? el
    const style = getComputedStyle(ring)
    const { left, top, right, bottom } = ring.getBoundingClientRect()
    const x = (left + right) / 2
    const y = (top + bottom) / 2
    const inset = 1
    // Sample midpoints so rounded corners do not produce false occlusion.
    const points = [[x, top + inset], [x, bottom - inset], [left + inset, y], [right - inset, y], [x, y]]
    const fieldLabel = el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.labels?.[0]?.textContent : undefined
    return {
      name: el.getAttribute('aria-label') ?? fieldLabel ?? el.textContent?.trim().slice(0, 80) ?? el.tagName,
      visible: el.matches(':focus-visible') && style.outlineStyle !== 'none' &&
        Number.parseFloat(style.outlineWidth) >= 2,
      unobscured: points.every(([x, y]) => {
        const hit = document.elementFromPoint(x, y)
        return hit === ring || (hit != null && ring.contains(hit))
      }),
    }
  })
  expect.soft(focus.visible, `Индикатор фокуса: ${focus.name}`).toBe(true)
  expect.soft(focus.unobscured, `Перекрытие фокуса: ${focus.name}`).toBe(true)
}

async function activate(page: Page, target: Locator, key = 'Enter') {
  await tabTo(page, target)
  await page.keyboard.press(key)
}

async function type(page: Page, target: Locator, value: string) {
  await tabTo(page, target)
  await page.keyboard.press('Control+A')
  await page.keyboard.insertText(value)
}

async function scan(page: Page, info: TestInfo, state: string) {
  await page.evaluate(() => document.fonts.ready)
  const results = await new AxeBuilder({ page }).withTags(tags).analyze()
  await info.attach(`axe-${state}`, {
    contentType: 'application/json',
    body: JSON.stringify({
      violations: results.violations,
      incomplete: results.incomplete,
      contrast: results.passes.filter(rule => rule.id === 'color-contrast'),
    }, null, 2),
  })
  expect.soft(results.violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })), state).toEqual([])
  const cdp = await page.context().newCDPSession(page)
  try {
    const tree = await cdp.send('Accessibility.getFullAXTree')
    await info.attach(`aria-${state}`, { contentType: 'application/json', body: JSON.stringify(tree.nodes.filter(node => !node.ignored), null, 2) })
  } finally {
    await cdp.detach()
  }
  await geometry(page, info, state)
  await computedContrast(page, info, state)
  await page.screenshot({ path: info.outputPath(`${state}.png`) })

  // Axe cannot infer a background under sticky navigation. Retest such
  // nodes with their content visible, preserving the original scroll.
  const contrastIncomplete = results.incomplete.find(rule => rule.id === 'color-contrast')
  if (contrastIncomplete) {
    const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }))
    try {
      for (const node of contrastIncomplete.nodes) {
        const selector = node.target[0]
        if (node.target.length !== 1 || typeof selector !== 'string') continue
        await page.locator(selector).evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
        const repeated = await new AxeBuilder({ page }).include(selector).withRules(['color-contrast']).analyze()
        await info.attach(`contrast-recheck-${state}-${selector}`, {
          contentType: 'application/json',
          body: JSON.stringify({
            target: selector, violations: repeated.violations,
            incomplete: repeated.incomplete, passes: repeated.passes,
          }, null, 2),
        })
        expect.soft(repeated.violations, `Контраст после прокрутки: ${selector}`).toEqual([])
      }
    } finally {
      await page.evaluate(({ x, y }) => window.scrollTo(x, y), scroll)
    }
  }
}

async function describedError(field: Locator) {
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toBeFocused()
  await expect(field).toHaveAccessibleDescription(/\S/)
  expect(await field.evaluate(el => (el.getAttribute('aria-describedby') ?? '').split(' ').every(id => !!document.getElementById(id)))).toBe(true)
}

async function computedContrast(page: Page, info: TestInfo, state: string) {
  const measurements = await page.evaluate(() => {
    type RGB = [number, number, number]
    function channels(color: string): [number, number, number, number] {
      // FitQuest uses sRGB tokens. Chromium resolves them to rgb()/rgba().
      const parts = color.match(/[\d.]+/g)?.map(Number)
      if (!parts || parts.length < 3) throw new Error(`Unexpected computed color: ${color}`)
      return [parts[0], parts[1], parts[2], parts[3] ?? 1]
    }
    function background(el: Element | null): RGB {
      if (!el) return [255, 255, 255]
      const [r, g, b, a] = channels(getComputedStyle(el).backgroundColor)
      if (a === 1) return [r, g, b]
      const under = background(el.parentElement)
      return [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a)]
    }
    function luminance(rgb: RGB) {
      return rgb.map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
    }
    const results: { kind: string; foreground: string; background: RGB; ratio: number }[] = []
    function measure(kind: string, color: string, bg: RGB) {
      const [r, g, b, a] = channels(color)
      const fg: RGB = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)]
      const [l1, l2] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
      results.push({ kind, foreground: color, background: bg, ratio: (l1 + 0.05) / (l2 + 0.05) })
    }
    const modal = document.querySelector('dialog[open]')
    const root = modal ?? document.body
    function visible(el: Element) {
      return el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible'
    }
    for (const field of root.querySelectorAll('.fq-field-control')) {
      const input = field.querySelector('input, select')
      if (!input || !visible(field) || input.matches(':disabled')) continue
      const kind = input.getAttribute('aria-invalid') === 'true' ? 'error-field-border' : 'field-border'
      const border = getComputedStyle(field, '::after').borderTopColor
      measure(kind, border, background(field))
      measure(kind, border, background(field.parentElement))
    }
    for (const icon of root.querySelectorAll('.fq-icon')) {
      if (!visible(icon) || icon.closest(':disabled, [aria-disabled="true"]')) continue
      measure(`icon-${icon.getAttribute('data-icon')}`, getComputedStyle(icon).backgroundColor, background(icon.parentElement))
    }
    for (const face of root.querySelectorAll('.fq-calendar-day[aria-current="date"] .fq-calendar-day__face')) {
      if (visible(face)) measure('calendar-today-border', getComputedStyle(face).borderTopColor, background(face))
    }
    for (const record of root.querySelectorAll('.fq-calendar-day__record')) {
      if (visible(record)) measure('calendar-record', getComputedStyle(record).backgroundColor, background(record.parentElement))
    }
    const focused = document.activeElement
    if (focused?.matches('a, button, input, select') && root.contains(focused) && focused.matches(':focus-visible')) {
      const ring = focused.closest('.fq-field-control') ?? focused
      const style = getComputedStyle(ring)
      if (style.outlineStyle !== 'none') {
        const face = ring.querySelector('.fq-calendar-day__face')
        if (face) {
          // Selected calendar days have an inset light gap around the ring.
          const shadow = getComputedStyle(face).boxShadow.match(/rgba?\([^)]*\)/)?.[0]
          if (shadow) measure('calendar-focused-selected-gap', shadow, background(face))
          else measure('calendar-focus-ring', style.outlineColor, background(face))
        } else measure('focus-ring', style.outlineColor, background(ring.parentElement))
      }
    }
    return results
  })
  await info.attach(`nontext-contrast-${state}`, {
    contentType: 'application/json',
    body: JSON.stringify(measurements, null, 2),
  })
  expect.soft(measurements.filter(item => item.ratio < 3), `Графический контраст: ${state}`).toEqual([])
}

async function geometry(page: Page, info: TestInfo, state: string) {
  const measurements = await page.locator('button, input, select, a[href]').evaluateAll(elements => elements
    .filter(el => el.getClientRects().length && !el.matches(':disabled') && getComputedStyle(el).visibility === 'visible')
    .filter(el => el.closest('dialog[open]') || !document.querySelector('dialog[open]'))
    .filter(el => !el.matches('.account-skip:not(:focus)'))
    .map(el => {
      const { width, height } = el.getBoundingClientRect()
      return { name: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName, width, height, day: el.matches('.fq-calendar-day'), inline: el.matches('a:not([class])') && getComputedStyle(el).display === 'inline' }
    }))
  await info.attach(`geometry-${state}`, { contentType: 'application/json', body: JSON.stringify(measurements, null, 2) })
  expect.soft(measurements.filter(m => !m.inline && (m.width < (m.day && (page.viewportSize()?.width ?? 0) < 390 ? 38 : 44) - 0.1 || m.height < 43.9)), state).toEqual([])
}

async function responsive(page: Page, info: TestInfo, state: string, action: Locator, additional?: Locator) {
  const original = page.viewportSize()!
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await geometry(page, info, `${state}-${width}`)
    await computedContrast(page, info, `${state}-${width}`)
    await page.screenshot({ path: info.outputPath(`${state}-${width}.png`) })
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect.soft(await page.locator('dialog[open]').evaluateAll(elements => elements.every(el => el.scrollWidth === el.clientWidth))).toBe(true)
    await expect(action).toBeEnabled()
    if (additional) {
      await tabTo(page, additional)
      await page.screenshot({ path: info.outputPath(`${state}-${width}-text200-field.png`) })
    }
    await tabTo(page, action)
    await page.screenshot({ path: info.outputPath(`${state}-${width}-text200.png`) })
  }
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })
  await page.setViewportSize(original)
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`доступность ${viewport.width}`, () => {
    test.use({ viewport, locale: 'ru-RU', timezoneId: 'UTC' })
    test('клавиатурный сценарий, axe, семантика и компоновка MVP', async ({ page }, info) => {
      test.setTimeout(240_000)
      const email = `a11y-${randomUUID()}@example.test`
      const errors: string[] = []
      page.on('pageerror', e => errors.push(e.message))
      await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'))
      await page.goto('/register')
      await expect(page).toHaveTitle('Регистрация — FitQuest')
      const emailField = page.getByRole('textbox', { name: 'Электронная почта' }).or(page.getByLabel('Электронная почта', { exact: true }))
      const passwordField = page.getByLabel('Пароль', { exact: true })
      await activate(page, button(page, 'Зарегистрироваться'))
      await describedError(emailField)
      await scan(page, info, 'register-invalid')
      if (viewport.width === 390) await responsive(page, info, 'register-invalid', button(page, 'Зарегистрироваться'), emailField)
      await type(page, emailField, email)
      await type(page, passwordField, password)
      await activate(page, button(page, 'Зарегистрироваться'))
      await expect(page).toHaveURL(/\/login$/)
      await expect(page).toHaveTitle('Вход — FitQuest')
      await expect(page.getByRole('status').filter({ hasText: 'Аккаунт создан' })).toBeVisible()
      await scan(page, info, 'login')
      if (viewport.width === 390) await responsive(page, info, 'login', button(page, 'Войти'), passwordField)
      await type(page, emailField, email)
      await type(page, passwordField, password)
      await activate(page, button(page, 'Войти'))
      await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
      await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
      await expect(page).toHaveTitle('Календарь — FitQuest')
      await expect(page.getByRole('heading', { name: 'Календарь', exact: true })).toHaveCSS('height', '1px')
      await expect(nav(page, 'История')).toHaveCount(0)
      await scan(page, info, 'calendar-empty')
      const skip = nav(page, 'К основному содержимому')
      await tabTo(page, skip)
      const theme = button(page, 'Тема: Системная')
      await expect(theme).toHaveAttribute('aria-expanded', 'false')
      await expect(theme).toHaveAttribute('aria-haspopup', 'menu')
      const calendarControls = [button(page, 'Предыдущий месяц'), button(page, 'Следующий месяц'),
        page.getByRole('grid').getByRole('button', { name: /20 октября/ }), button(page, 'Создать тренировку')]
      const expectedTabOrder = viewport.width === 390
        ? [nav(page, 'Профиль'), theme, ...calendarControls, nav(page, 'Календарь'), nav(page, 'Упражнения')]
        : [nav(page, 'Календарь'), nav(page, 'Упражнения'), nav(page, 'Профиль'), theme, ...calendarControls]
      for (const target of expectedTabOrder) {
        await page.keyboard.press('Tab')
        await expect(target).toBeFocused()
        if (target === theme) await tabTo(page, theme)
      }
      for (const target of [...expectedTabOrder.slice(0, -1)].reverse()) {
        await page.keyboard.press('Shift+Tab')
        await expect(target).toBeFocused()
      }
      await page.keyboard.press('Shift+Tab')
      await expect(skip).toBeFocused()
      await expect(nav(page, 'Календарь').locator('.fq-nav-item__label')).toHaveCSS('text-decoration-line', 'underline')
      await page.keyboard.press('Enter')
      await expect(page.locator('main')).toBeFocused()
      await activate(page, nav(page, 'Профиль'))
      await expect(page.getByRole('heading', { name: 'Профиль' })).toBeVisible()
      await expect(nav(page, 'Профиль')).toHaveAttribute('aria-current', 'page')
      const timezone = page.getByLabel('Часовой пояс')
      await tabTo(page, timezone)
      await timezone.selectOption('Europe/Vilnius')
      await activate(page, button(page, 'Сохранить'))
      await expect(page.getByRole('status').filter({ hasText: 'Часовой пояс сохранён' })).toBeVisible()
      await scan(page, info, 'profile')
      if (viewport.width === 390) await responsive(page, info, 'profile', button(page, 'Сохранить'), timezone)
      let failRead!: () => void
      const pendingRead = new Promise<void>(resolve => { failRead = resolve })
      const readEndpoint = '**/api/v1/exercise-categories'
      await page.route(readEndpoint, async route => {
        await pendingRead
        await route.abort()
      })
      await activate(page, nav(page, 'Упражнения'))
      try {
        await expect(page.getByRole('status').filter({ hasText: 'Загружаем упражнения' })).toBeVisible()
        await expect(button(page, 'Создать личное упражнение')).toBeDisabled()
        await scan(page, info, 'catalog-loading')
      } finally {
        failRead()
      }
      await expect(page.getByRole('status').filter({ hasText: 'Не удалось загрузить каталог' })).toBeVisible()
      await page.unroute(readEndpoint)
      await scan(page, info, 'catalog-error')
      await activate(page, button(page, 'Повторить'))
      await expect(page.getByText('Жим гантелей лёжа', { exact: true }).filter({ visible: true })).toBeVisible()
      await activate(page, button(page, 'Фильтры'))
      const catalogCategory = page.getByLabel('Категория', { exact: true })
      await tabTo(page, catalogCategory)
      await catalogCategory.selectOption({ label: 'Кардио' })
      await expect(page.getByText('Бег', { exact: true }).filter({ visible: true })).toBeVisible()
      await activate(page, button(page, 'Сбросить фильтры'))
      await type(page, page.getByRole('searchbox', { name: 'Поиск упражнений' }), 'Жим гантелей лёжа')
      await expect(page.getByRole('list', { name: 'Упражнения', exact: true }).getByRole('listitem')).toHaveCount(1)
      await scan(page, info, 'catalog')
      if (viewport.width === 390) await responsive(page, info, 'catalog', button(page, 'Создать личное упражнение'))
      const opener = button(page, 'Создать личное упражнение')
      await activate(page, opener)
      const dialog = page.getByRole('dialog', { name: 'Создать личное упражнение' })
      const name = dialog.getByLabel('Название')
      const cancel = dialog.getByRole('button', { name: 'Отмена' })
      await expect(name).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(cancel).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(name).toBeFocused()
      const cdp = await page.context().newCDPSession(page)
      const tree = await cdp.send('Accessibility.getFullAXTree')
      expect(tree.nodes.filter(node => !node.ignored && node.role?.value === 'main')).toHaveLength(0)
      await cdp.detach()
      await opener.evaluate(el => (el as HTMLElement).focus())
      await expect(name).toBeFocused()
      await scan(page, info, 'exercise-dialog')
      if (viewport.width === 390) await responsive(page, info, 'exercise-dialog', dialog.getByRole('button', { name: 'Сохранить' }), name)
      await page.keyboard.press('Escape')
      await expect(dialog).not.toBeVisible()
      await expect(opener).toBeFocused()
      await activate(page, opener)
      await activate(page, dialog.getByRole('button', { name: 'Сохранить' }))
      await describedError(name)
      await scan(page, info, 'exercise-invalid')
      const exercise = 'Доступное личное упражнение'
      await type(page, name, exercise)
      const category = dialog.getByLabel('Категория')
      await tabTo(page, category)
      await category.selectOption({ label: 'Грудь' })
      const exerciseType = dialog.getByLabel('Тип упражнения')
      await tabTo(page, exerciseType)
      await exerciseType.selectOption({ label: 'Силовое' })
      await activate(page, dialog.getByRole('button', { name: 'Сохранить' }))
      await expect(dialog).not.toBeVisible()
      await expect(page.getByRole('status').filter({ hasText: 'Упражнение добавлено' })).toBeVisible()
      await activate(page, nav(page, 'Календарь'))
      await activate(page, button(page, 'Создать тренировку'))
      await expect(page.getByRole('heading', { name: 'Тренировка', exact: true })).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Упражнения', exact: true })).toHaveCSS('height', '1px')
      await activate(page, page.getByRole('button', { name: /Начало тренировки/ }))
      const date = page.getByLabel('Дата', { exact: true })
      await tabTo(page, date)
      await date.fill('2026-10-20')
      const time = page.getByLabel('Время', { exact: true })
      await tabTo(page, time)
      await time.fill('12:15')
      const add = button(page, 'Добавить упражнение')
      await activate(page, add)
      const picker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
      await expect(picker).toBeVisible()
      await activate(page, picker.getByRole('button', { name: 'Грудь', exact: true }))
      await expect(picker.getByText(exercise, { exact: true })).toBeVisible()
      await scan(page, info, 'picker')
      await activate(page, picker.getByRole('button', { name: 'Назад', exact: true }))
      await expect(picker.getByRole('button', { name: 'Грудь', exact: true })).toBeFocused()
      await scan(page, info, 'picker-categories')
      await page.keyboard.press('Escape')
      await expect(add).toBeFocused()
      await activate(page, add)
      await activate(page, picker.getByRole('button', { name: 'Грудь', exact: true }))
      await activate(page, picker.getByRole('button', { name: new RegExp('^' + exercise) }))
      await activate(page, button(page, 'Добавить подход').last())
      await scan(page, info, 'add-strength-set-dialog')
      const addSet = page.getByRole('dialog').getByRole('button', { name: 'Добавить', exact: true })
      const repetitions = page.getByLabel('Повторения', { exact: true })
      const weight = page.getByLabel('Вес', { exact: true })
      await expect(weight).toHaveAccessibleDescription(/кг/)
      await type(page, repetitions, '12')
      await type(page, weight, '-1')
      await activate(page, addSet)
      await describedError(weight)
      await expect(repetitions).toHaveValue('12')
      await scan(page, info, 'workout-invalid')
      if (viewport.width === 390) await responsive(page, info, 'workout-invalid', addSet, weight)
      await type(page, weight, '12,345')
      await activate(page, addSet)
      await activate(page, add)
      await activate(page, picker.getByRole('button', { name: 'Кардио', exact: true }))
      await activate(page, picker.getByRole('button', { name: /^Бег Кардио/ }))
      await activate(page, button(page, 'Добавить подход').last())
      await type(page, page.getByLabel('Минуты', { exact: true }), '8')
      await type(page, page.getByLabel('Секунды', { exact: true }), '30')
      const distance = page.getByLabel('Дистанция', { exact: true })
      await expect(distance).toHaveAccessibleDescription(/км/)
      await type(page, distance, '1,234')
      await activate(page, addSet)
      await expect(setButton(page, 1, 'Бег')).toBeVisible()
      await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
      await expect(page).toHaveURL(/\/workouts\/[\da-f-]{36}$/)
      await expect(page.getByText(exercise, { exact: true })).toBeVisible()
      await expect(page).toHaveTitle('Тренировка — FitQuest')
      const path = new URL(page.url()).pathname
      await scan(page, info, 'workout-details')
      if (viewport.width === 390) await responsive(page, info, 'workout-details', button(page, 'Действия упражнения').first())
      await activate(page, setButton(page, 1, exercise))
      await type(page, repetitions, '13')
      await updateWorkout(page, () => activate(page, button(page, 'Применить')))
      await expect(page).toHaveURL(new RegExp(path + '$'))
      await activate(page, button(page, 'Назад'))
      const row = page.locator(`a[href="${path}"]`)
      await expect(row).toBeVisible()
      await activate(page, row)
      await expect(page.getByText(exercise, { exact: true })).toBeVisible()
      await activate(page, button(page, 'Назад'))
      await expect(row).toBeFocused()
      await activate(page, nav(page, 'Календарь'))
      const grid = page.getByRole('grid')
      const selected = grid.getByRole('button', { name: /20 октября/ })
      await expect(selected).toHaveAccessibleName(/есть тренировки/)
      await expect(selected).toHaveAttribute('aria-current', 'date')
      await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1)
      await expect(selected).toHaveAttribute('tabindex', '0')
      await tabTo(page, button(page, 'Следующий месяц'))
      await page.keyboard.press('Tab')
      await expect(selected).toBeFocused()
      await computedContrast(page, info, 'calendar-today')
      await page.keyboard.press('Shift+Tab')
      await expect(button(page, 'Следующий месяц')).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(selected).toBeFocused()
      await page.keyboard.press('ArrowLeft')
      const previous = grid.getByRole('button', { name: /19 октября/ })
      await expect(previous).toBeFocused()
      await expect(previous).toHaveAttribute('tabindex', '0')
      await expect(selected).toHaveAttribute('tabindex', '-1')
      await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1)
      await page.keyboard.press('Space')
      await expect(previous).toHaveAttribute('aria-pressed', 'true')
      await page.keyboard.press('ArrowRight')
      await expect(selected).toBeFocused()
      await page.keyboard.press('Enter')
      await expect(selected).toHaveAttribute('aria-pressed', 'true')
      const calendarLink = page.getByRole('list', { name: 'Тренировки дня' }).getByRole('link')
      await expect(calendarLink).toBeVisible()
      await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1)
      await expect(selected).toHaveAttribute('tabindex', '0')
      await page.keyboard.press('Tab')
      const createWorkout = button(page, 'Создать тренировку')
      await expect(createWorkout).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(calendarLink).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(createWorkout).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(selected).toBeFocused()
      await scan(page, info, 'calendar-selected')
      if (viewport.width === 390) await responsive(page, info, 'calendar', button(page, 'Следующий месяц'))
      await activate(page, button(page, 'Следующий месяц'))
      await expect(button(page, 'Следующий месяц')).toBeFocused()
      await activate(page, button(page, 'Предыдущий месяц'))
      await tabTo(page, selected)
      await page.keyboard.press('Space')
      await expect(calendarLink).toBeVisible()
      await activate(page, calendarLink)
      await expect(page).toHaveURL(new RegExp(path + '$'))
      await activate(page, button(page, 'Назад'))
      await expect(calendarLink).toBeFocused()
      await activate(page, calendarLink)
      const remove = button(page, 'Действия тренировки')
      await activate(page, remove)
      await activate(page, button(page, 'Удалить тренировку'))
      const confirm = page.getByRole('dialog', { name: 'Удалить тренировку?' })
      await expect(confirm.getByRole('button', { name: 'Отмена' })).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(confirm.getByRole('button', { name: 'Удалить', exact: true })).toBeFocused()
      await scan(page, info, 'delete-dialog')
      await page.keyboard.press('Escape')
      await expect(remove).toBeFocused()
      await activate(page, remove)
      await activate(page, button(page, 'Удалить тренировку'))
      await activate(page, confirm.getByRole('button', { name: 'Удалить', exact: true }))
      await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
      await expect(page.getByText('В этот день нет тренировок')).toBeVisible()
      await expect(selected).toBeFocused()
      await expect(page.getByRole('status').filter({ hasText: 'Тренировка удалена' })).toBeVisible()
      await activate(page, nav(page, 'Профиль'))
      await activate(page, button(page, 'Выйти'))
      await expect(page).toHaveURL(url => url.pathname === '/')
      expect(errors).toEqual([])
    })
  })
}

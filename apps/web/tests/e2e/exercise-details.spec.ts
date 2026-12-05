import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { button, signIn, updateWorkout } from './workout-helpers'

const name = 'Жим гантелей лёжа'
const widths = [[360, 800], [390, 844], [768, 1024], [1280, 800], [1440, 900]]
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

test('3D-анимации: локальные файлы, ручное воспроизведение и ошибка видео', async ({ page }, info) => {
  test.setTimeout(120_000)
  await signIn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const samples = [
    ['50fcfdbe-c90f-5eef-bc04-cc794b1f0330', 'Жим гантелей лёжа'],
    ['df69b983-cd11-571d-9db9-c627ead75623', 'Приседания без отягощения'],
    ['dc3feff0-3e6c-57e8-9d4f-0a84b3e312c9', 'Бег на беговой дорожке'],
    ['1b4161e7-e219-570d-be4b-5de3e3eb65d3', 'Сгибание рук с EZ-грифом стоя'],
    ['afab7143-c452-5e40-8a73-702a0cd0a61c', 'Приседания с гантелями по бокам'],
    ['4b85b363-d275-58da-b0e4-d40651d80260', 'Подъём корпуса на наклонной скамье'],
    ['3b3a2ade-dcac-5864-bf59-59427892ad2a', 'Гребной тренажёр'],
  ]
  const mediaRequests: string[] = []
  page.on('request', request => {
    if (request.resourceType() === 'media' && /\.webm(?:\?|$)/.test(request.url())) mediaRequests.push(request.url())
  })
  for (const [exerciseId, title] of samples) {
    mediaRequests.length = 0
    await page.goto(`/exercises/${exerciseId}`)
    const video = page.getByLabel(`Анимация: ${title}`)
    await expect(video).toBeVisible()
    await expect(video).toHaveAttribute('preload', 'none')
    await expect(video).not.toHaveAttribute('autoplay', '')
    expect(await video.evaluate((element: HTMLVideoElement) => ({
      paused: element.paused, time: element.currentTime, controls: element.controls, loop: element.loop,
      local: new URL(element.src).origin === location.origin && new URL(element.poster).origin === location.origin,
    }))).toEqual({ paused: true, time: 0, controls: true, loop: true, local: true })
    expect(await video.evaluate(async (element: HTMLVideoElement) => {
      const poster = new Image()
      poster.src = element.poster
      await poster.decode()
      return [poster.naturalWidth, poster.naturalHeight]
    })).toEqual([768, 432])

    expect(mediaRequests).toEqual([])
    await video.focus()
    await page.keyboard.press('Space')
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2)
    const videoUrl = await video.evaluate((element: HTMLVideoElement) => element.src)
    expect(new Set(mediaRequests)).toEqual(new Set([videoUrl]))
    expect(await video.evaluate((element: HTMLVideoElement) => [element.videoWidth, element.videoHeight])).toEqual([768, 432])
    expect(await video.evaluate((element: HTMLVideoElement) => Number.isFinite(element.duration) && element.duration > 1)).toBe(true)
    await video.evaluate(async (element: HTMLVideoElement) => {
      const seeked = new Promise<void>(resolve => element.addEventListener('seeked', () => resolve(), { once: true }))
      element.currentTime = element.duration - 0.2
      await seeked
    })
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime < 1 && !element.paused)).toBe(true)
    await video.focus()
    await page.keyboard.press('Space')
    await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
    await page.screenshot({ path: info.outputPath(`animation-${exerciseId}.png`), fullPage: true })
  }

  const media = /dumbbell-bench-press[^/]*\.webm(?:\?|$)/
  await page.route(media, route => route.request().resourceType() === 'media' ? route.abort() : route.continue())
  await page.goto(`/exercises/${samples[0][0]}`)
  const video = page.getByLabel(`Анимация: ${samples[0][1]}`)
  await expect(video).toBeVisible()
  await video.focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('Не удалось загрузить анимацию.', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Техника выполнения' })).toBeVisible()
  const retry = button(page, 'Повторить загрузку анимации')
  await expect(retry).toBeFocused()
  await page.unroute(media)
  await retry.press('Enter')
  await expect(video).toBeVisible()
  await expect(video).toBeFocused()
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused)).toBe(true)
  await page.keyboard.press('Space')
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2)
})

test('карточка каталога, темы, создание тренировки, история и диалоги', async ({ page }, info) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await signIn(page)
  await page.getByRole('link', { name: 'Упражнения', exact: true }).click()
  const search = page.getByRole('searchbox', { name: 'Поиск упражнений' })
  await search.fill('Dumbbell bench press')
  const row = page.getByRole('link', { name: new RegExp(name) })
  await expect(row).toBeVisible()
  const filterUrl = page.url()
  const historyPath = /\/api\/v1\/exercises\/[\da-f-]+\/history(?:\?|$)/
  await page.route(historyPath, route => route.abort())
  await row.press('Enter')
  await expect(page).toHaveURL(/\/exercises\/[\da-f-]+$/)
  const detailsUrl = page.url()
  const exerciseId = detailsUrl.split('/').at(-1)!
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  for (const heading of ['Работающие мышцы', 'Техника выполнения', 'Частые ошибки', 'Альтернативные упражнения', 'Личная история']) {
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
  }

  await expect(page.getByText('Не удалось загрузить историю.')).toBeVisible()
  await page.unroute(historyPath)
  await button(page, 'Повторить').click()
  await expect(page.getByText('За этот период записанных результатов нет.')).toBeVisible()
  const favorite = button(page, `Избранное: ${name}`)
  await favorite.click()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(page).toHaveURL(filterUrl)
  await expect(search).toHaveValue('Dumbbell bench press')
  await expect(row).toBeFocused()
  await expect(favorite).toHaveAttribute('aria-pressed', 'true')
  await row.click()
  const alternative = page.getByRole('heading', { name: 'Альтернативные упражнения' }).locator('..').getByRole('link').first()
  const alternativeName = await alternative.innerText()
  await alternative.click()
  await expect(page.getByRole('heading', { name: alternativeName, exact: true })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(detailsUrl)

  for (const mode of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: mode })
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      await page.screenshot({ path: info.outputPath(`exercise-details-${mode}-${width}.png`), fullPage: true })
    }
    const audit = await new AxeBuilder({ page }).withTags(tags).analyze()
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await page.evaluate(() => { document.documentElement.style.fontSize = '' })

  const created = page.waitForResponse(response => response.url().endsWith('/api/v1/workouts') && response.request().method() === 'POST')
  await button(page, 'Добавить в тренировку').click()
  const response = await created
  expect(response.status()).toBe(201)
  expect(response.request().postDataJSON().exercises).toEqual([{ exerciseId, sets: [] }])
  const workout = await response.json()
  await expect(page).toHaveURL(new RegExp(`/workouts/${workout.id}$`))
  const item = page.locator('[data-exercise-key]').first()

  await item.getByRole('button', { name: 'Добавить подход', exact: true }).click()
  const set = page.getByRole('dialog')
  await set.getByLabel('Повторения', { exact: true }).fill('7')
  await updateWorkout(page, () => set.getByRole('button', { name: /Добавить|Сохранить/ }).click())
  await expect(item.getByText('7 повт.')).toBeVisible()
  // A rejected save leaves a genuinely unsaved draft in the editor.
  const workoutEndpoint = `**/api/v1/workouts/${workout.id}`
  await page.route(workoutEndpoint, route => route.request().method() === 'PATCH'
    ? route.fulfill({ status: 422, json: { code: 'validation_failed', requestId: randomUUID(), message: 'Тестовый отказ сохранения.' } })
    : route.continue())
  await item.getByRole('button', { name: `Подход №1: ${name}` }).click()
  await page.getByRole('dialog').getByLabel('Повторения', { exact: true }).fill('8')
  await page.getByRole('dialog').getByRole('button', { name: 'Применить' }).click()
  await expect(page.getByText('Тестовый отказ сохранения.')).toBeVisible()
  await page.unroute(workoutEndpoint)
  await expect(item.getByText('8 повт.')).toBeVisible()
  await item.getByRole('button', { name, exact: true }).click()
  const detail = page.getByRole('dialog', { name: `Упражнение: ${name}` })
  await expect(detail.getByRole('heading', { name: 'Техника выполнения' })).toBeVisible()
  const editorVideo = detail.getByLabel(`Анимация: ${name}`)
  await expect(editorVideo).toBeVisible()
  await editorVideo.focus()
  await page.keyboard.press('Space')
  await expect.poll(() => editorVideo.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2)
  await page.keyboard.press('Space')
  const relatedButton = detail.getByRole('region', { name: 'Альтернативные упражнения' }).getByRole('button').first()
  await relatedButton.click()
  await button(page, 'Назад к упражнению').click()
  await expect(detail).toBeVisible()
  for (const mode of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: mode })
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height })
      await expect.poll(() => detail.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
      await page.screenshot({ path: info.outputPath(`exercise-dialog-${mode}-${width}.png`) })
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const dialogAudit = await new AxeBuilder({ page }).withTags(tags).analyze()
  expect(dialogAudit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  await page.keyboard.press('Escape')
  await expect(detail).not.toBeVisible()
  await expect(item.getByRole('button', { name, exact: true })).toBeFocused()
  await expect(item.getByText('8 повт.')).toBeVisible()
  await expect(page.getByText('Тестовый отказ сохранения.')).toBeVisible()
  await updateWorkout(page, () => button(page, 'Повторить сохранение').click())
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()

  await button(page, 'Добавить упражнение').click()
  const picker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
  await picker.getByRole('button', { name: 'Кардио', exact: true }).click()
  const cardio = 'Бег на беговой дорожке'
  await picker.getByRole('button', { name: `Подробнее: ${cardio}` }).click()
  const cardioDetail = page.getByRole('dialog', { name: `Упражнение: ${cardio}` })
  await expect(cardioDetail.getByRole('heading', { name: 'Техника выполнения' })).toBeVisible()
  const pickerVideo = cardioDetail.getByLabel(`Анимация: ${cardio}`)
  await expect(pickerVideo).toBeVisible()
  await pickerVideo.focus()
  await page.keyboard.press('Space')
  await expect.poll(() => pickerVideo.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2)
  await page.keyboard.press('Space')
  await updateWorkout(page, () => cardioDetail.getByRole('button', { name: 'Добавить в тренировку' }).click())
  await expect(picker).not.toBeVisible()
  await expect(page.getByRole('heading', { name: cardio, exact: true })).toBeVisible()
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  await button(page, 'Назад').click()
  await expect(page).toHaveURL(detailsUrl)
  await expect(page.getByText('8 повт.', { exact: true })).toBeVisible()
  await page.getByLabel('С даты').fill('9998-01-01')
  await expect(page.getByText('За этот период записанных результатов нет.')).toBeVisible()
  expect(errors).toEqual([])
})

test('личное упражнение без описания, ошибка детали, изоляция владельцев', async ({ page, browser, baseURL }) => {
  await signIn(page)
  await page.getByRole('link', { name: 'Упражнения', exact: true }).click()
  const personalName = `Личное упражнение ${randomUUID()}`
  await button(page, 'Создать личное упражнение').click()
  const form = page.getByRole('dialog', { name: 'Создать личное упражнение' })
  await form.getByLabel('Название', { exact: true }).fill(personalName)
  await form.getByLabel('Категория', { exact: true }).selectOption({ label: 'Грудь' })
  await form.getByLabel('Тип упражнения', { exact: true }).selectOption({ label: 'Силовое' })
  await form.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(form).not.toBeVisible()
  await page.getByRole('searchbox').fill(personalName)
  const link = page.getByRole('link', { name: new RegExp(personalName) })
  await expect(link).toBeVisible()
  const detailPath = /\/api\/v1\/exercises\/[\da-f-]+$/
  await page.route(detailPath, route => route.abort())
  await link.click()
  await expect(page.getByText('Не удалось загрузить упражнение', { exact: true })).toBeVisible()
  await page.unroute(detailPath)
  await button(page, 'Повторить').click()
  await expect(page.getByRole('heading', { name: personalName })).toBeVisible()
  await expect(page.getByText(/описание.*(нет|добавлено|отсутствует)|нет описания/i)).toBeVisible()
  await expect(page.getByText('Иллюстрации и видео пока недоступны.')).toBeVisible()
  await expect(page.locator('video')).toHaveCount(0)
  const url = page.url()
  const other = await browser.newPage({ baseURL })
  try {
    await signIn(other)
    const denied = other.waitForResponse(response => /\/api\/v1\/exercises\/[\da-f-]+$/.test(response.url()))
    await other.goto(url)
    expect((await denied).status()).toBe(404)
    await expect(other.getByText('Упражнение недоступно', { exact: true })).toBeVisible()
    await expect(other.getByRole('heading', { name: personalName })).toHaveCount(0)
  } finally {
    await other.close()
  }
})

test('индивидуальные миниатюры в каталоге, тренировке, выборе и альтернативах', async ({ page }, info) => {
  test.setTimeout(90_000)
  const samples = [
    ['2115e800-4a65-5a3c-8821-2a99ae99c58b', 'Жим штанги на наклонной скамье', 'Грудь'],
    ['f67088d3-ad7b-593c-a3cc-333f6654e92a', 'Жим гантелей на наклонной скамье', 'Грудь'],
    ['a5fd7b1d-dbce-51b3-ac44-c21b5681754d', 'Разведение гантелей на наклонной скамье', 'Грудь'],
    ['a4c49e80-f73c-5a29-b8e4-b0d60b46285c', 'Разгибание одной руки с гантелью из-за головы', 'Трицепс'],
    ['f15eced6-e015-5b26-b734-53be3890fa56', 'Разгибание рук на верхнем блоке с канатом', 'Трицепс'],
  ]
  const [barbellId, barbellName] = samples[0]
  const [dumbbellId, dumbbellName] = samples[1]
  const mediaRequests: string[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => {
    if (request.resourceType() === 'media') mediaRequests.push(request.url())
  })
  await signIn(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })

  async function checkThumbnail(row: import('@playwright/test').Locator, id: string) {
    const thumbnail = row.locator('.exercise-thumbnail')
    const image = thumbnail.locator('img')
    await image.scrollIntoViewIfNeeded()
    await expect(thumbnail).toHaveAttribute('aria-hidden', 'true')
    await expect(image).toHaveAttribute('alt', '')
    await expect(image).toHaveAttribute('loading', 'lazy')
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => ({
      dimensions: [element.naturalWidth, element.naturalHeight],
      displaySize: [element.width, element.height],
      local: new URL(element.src).origin === location.origin,
    }))).toEqual({ dimensions: [128, 128], displaySize: [44, 44], local: true })
    await expect(image).toHaveAttribute('src', new RegExp(id))
  }

  await page.goto(`/exercises?q=${encodeURIComponent('на наклонной скамье')}`)
  const catalogRow = page.getByRole('link', { name: new RegExp(barbellName) })
  await checkThumbnail(catalogRow, barbellId)
  await checkThumbnail(page.getByRole('link', { name: new RegExp(dumbbellName) }), dumbbellId)
  expect(mediaRequests).toEqual([])
  await page.screenshot({ path: info.outputPath('exercise-thumbnails-catalog-dark.png') })

  // A failed image must not remove the name, actions or reserved thumbnail space.
  const imageRoute = new RegExp(`${barbellId}[^/]*\\.png(?:\\?|$)`)
  await page.route(imageRoute, route => route.request().resourceType() === 'image' ? route.abort() : route.continue())
  await page.reload()
  await catalogRow.scrollIntoViewIfNeeded()
  await expect(catalogRow.locator('.exercise-thumbnail [data-icon="dumbbell"]')).toBeVisible()
  await expect(catalogRow.locator('.exercise-thumbnail')).toHaveCSS('width', '44px')
  await page.unroute(imageRoute)
  await page.reload()
  await checkThumbnail(catalogRow, barbellId)

  await catalogRow.click()
  const relatedRegion = page.getByRole('region', { name: 'Альтернативные упражнения' })
  await checkThumbnail(relatedRegion.getByRole('link', { name: dumbbellName, exact: true }), dumbbellId)

  await button(page, 'Добавить в тренировку').click()
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]+$/)
  const rows = page.locator('[data-exercise-key]')
  await checkThumbnail(rows.first(), barbellId)

  for (const [index, [id, name, category]] of samples.entries()) {
    if (!index) continue
    await button(page, 'Добавить упражнение').click()
    const picker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
    await picker.getByRole('button', { name: category, exact: true }).click()
    const choice = picker.getByRole('button', { name: new RegExp(`^${name}`) })
    await checkThumbnail(choice, id)
    await updateWorkout(page, () => choice.click())
    await checkThumbnail(rows.nth(index), id)
  }

  const actions = rows.first().getByRole('button', { name: 'Действия упражнения' })
  await actions.click()
  await button(page, 'Заменить упражнение').click()
  const replacePicker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
  await replacePicker.getByRole('button', { name: 'Грудь', exact: true }).click()
  await checkThumbnail(replacePicker.getByRole('button', { name: new RegExp(`^${dumbbellName}`) }), dumbbellId)

  // Replacing with a personal exercise must not keep the previous preset image.
  await replacePicker.getByRole('button', { name: 'Создать личное упражнение', exact: true }).click()
  const create = page.getByRole('dialog', { name: 'Создать личное упражнение' })
  const personalName = 'Личный вариант жима'
  await create.getByLabel('Название', { exact: true }).fill(personalName)
  await expect(create.getByLabel('Категория', { exact: true }).locator('option:checked')).toHaveText('Грудь')
  await create.getByLabel('Тип упражнения', { exact: true }).selectOption('strength')
  await updateWorkout(page, () => create.getByRole('button', { name: 'Сохранить', exact: true }).click())
  await expect(rows.first().getByRole('heading', { name: personalName })).toBeVisible()
  await expect(rows.first().locator('.exercise-thumbnail [data-icon="dumbbell"]')).toBeVisible()
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  await page.reload()
  await expect(rows.first().getByRole('heading', { name: personalName })).toBeVisible()
  await expect(rows.first().locator('.exercise-thumbnail [data-icon="dumbbell"]')).toBeVisible()
  await expect(rows.first().locator('.exercise-thumbnail img')).toHaveCount(0)

  // Restore the original exercise to check that switching UUIDs restores the image.
  await actions.click()
  await button(page, 'Заменить упражнение').click()
  await replacePicker.getByRole('button', { name: 'Грудь', exact: true }).click()
  const originalChoice = replacePicker.getByRole('button', { name: new RegExp(`^${barbellName}`) })
  await checkThumbnail(originalChoice, barbellId)
  await updateWorkout(page, () => originalChoice.click())
  await checkThumbnail(rows.first(), barbellId)

  await rows.first().getByRole('button', { name: barbellName, exact: true }).click()
  const detail = page.getByRole('dialog', { name: `Упражнение: ${barbellName}` })
  await checkThumbnail(detail.getByRole('region', { name: 'Альтернативные упражнения' }).getByRole('button', { name: dumbbellName, exact: true }), dumbbellId)
  await button(page, 'Закрыть').click()

  // Reload a saved workout: the same UUIDs must resolve to the same images.
  await page.reload()
  await expect(rows).toHaveCount(samples.length)
  for (const [index, [id]] of samples.entries()) await checkThumbnail(rows.nth(index), id)

  for (const mode of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: mode })
    await expect(page.locator('html')).toHaveAttribute('data-theme', mode)
    for (const [width, height] of widths) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => window.scrollTo(0, 0))
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      for (const row of await rows.all()) {
        const card = (await row.boundingBox())!
        const thumbnail = (await row.locator('.exercise-thumbnail').boundingBox())!
        const top = thumbnail.y - card.y
        const bottom = card.y + card.height - thumbnail.y - thumbnail.height
        expect(top).toBeGreaterThan(0)
        expect(Math.abs(top - bottom)).toBeLessThanOrEqual(1)
      }
      await page.screenshot({ path: info.outputPath(`exercise-thumbnails-editor-${mode}-${width}.png`) })
    }
    const audit = await new AxeBuilder({ page }).withTags(tags).analyze()
    expect(audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target) }))).toEqual([])
  }
  expect(mediaRequests).toEqual([])
  expect(errors).toEqual([])
})

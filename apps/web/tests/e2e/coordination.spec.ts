import { randomUUID } from 'node:crypto'
import { type BrowserContext, type Page, type Response, expect, test } from '@playwright/test'

const password = 'FitQuest test account password'
const legacyKey = 'fitquest:session-pending'

async function createLegacySession(context: BrowserContext, baseURL: string | undefined) {
  if (!baseURL) throw new Error('Не задан адрес тестового приложения')
  const email = `fitquest-${randomUUID()}@example.test`
  const options = { data: { email, password }, headers: { Origin: new URL(baseURL).origin } }
  // The session cookie comes from the real API, without running the new frontend.
  expect((await context.request.post('/api/v1/auth/register', options)).status()).toBe(201)
  expect((await context.request.post('/api/v1/auth/login', options)).status()).toBe(200)
  return email
}

async function seedLegacyMarker(page: Page, marker: 'refresh' | 'logout') {
  // A blank same-origin document simulates storage left by the previous version.
  const fixture = '**/legacy-session-fixture'
  await page.route(fixture, route => route.fulfill({ contentType: 'text/html', body: '<html></html>' }))
  await page.goto('/legacy-session-fixture')
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: legacyKey, value: marker })
  await page.unroute(fixture)
}

function watchApiRequests(page: Page) {
  const requests: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/v1/')) requests.push(`${request.method()} ${path}`)
  })
  return requests
}

async function expectPrivateUiHidden(page: Page, email: string) {
  await expect(page.getByText(email, { exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Календарь', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Профиль', exact: true })).toHaveCount(0)
}

test('старый признак обновления сохраняется после миграции и не разрешает автоматическое обновление', async ({ page, context, baseURL }) => {
  const email = await createLegacySession(context, baseURL)
  await seedLegacyMarker(page, 'refresh')
  const requests = watchApiRequests(page)

  await page.goto('/profile')
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expect(page.getByText(/войдите снова/i)).toBeVisible()
  await expectPrivateUiHidden(page, email)
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()

  await page.reload()
  await expect(page.getByText(/войдите снова/i)).toBeVisible()
  await expectPrivateUiHidden(page, email)
  expect(requests).toEqual([])

  await page.getByRole('link', { name: 'Войти', exact: true }).click()
  await expect(page.getByText(/войдите снова/i)).toBeVisible()
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Войти', exact: true }).click()
  await expect(page).toHaveURL(/\/calendar\?month=\d{4}-\d{2}&day=\d{4}-\d{2}-\d{2}$/)
  expect(requests).toContain('POST /api/v1/auth/login')
  expect(requests).not.toContain('POST /api/v1/auth/refresh')
})

test('старый признак выхода после миграции требует повторить выход и скрывает личные экраны', async ({ page, context, baseURL }) => {
  const email = await createLegacySession(context, baseURL)
  await seedLegacyMarker(page, 'logout')
  const requests = watchApiRequests(page)
  const retry = page.getByRole('button', { name: 'Повторить выход', exact: true })

  await page.goto('/profile')
  await expect(retry).toBeVisible()
  await expectPrivateUiHidden(page, email)
  expect(await page.evaluate(key => localStorage.getItem(key), legacyKey)).toBeNull()

  await page.reload()
  await expect(retry).toBeVisible()
  await expectPrivateUiHidden(page, email)
  expect(requests).toEqual([])

  const logout = page.waitForResponse(response => response.url().endsWith('/api/v1/auth/logout'))
  await retry.click()
  expect((await logout).status()).toBe(204)
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expectPrivateUiHidden(page, email)
  expect(requests).toEqual(['POST /api/v1/auth/logout'])

  await page.goto('/profile')
  await expect(page).toHaveURL(url => url.pathname === '/')
  await expectPrivateUiHidden(page, email)
  await expect(retry).toHaveCount(0)
})

test('недоступное хранилище не разрешает запросы сессии и личные экраны', async ({ page, context, baseURL }) => {
  const email = await createLegacySession(context, baseURL)
  const requests = watchApiRequests(page)
  await page.addInitScript(() => {
    Object.defineProperty(IDBFactory.prototype, 'open', {
      value() { throw new DOMException('Test storage failure', 'SecurityError') },
    })
  })

  await page.goto('/profile')
  await expect(page.getByText('Браузер не поддерживает безопасную работу со вкладками')).toBeVisible()
  await expectPrivateUiHidden(page, email)
  expect(requests).toEqual([])
})

async function expectOnlyIdleServiceMarker(page: Page) {
  const storage = await page.evaluate(() => navigator.locks.request('fitquest:session', () =>
    new Promise<{ stores: string[]; keys: IDBValidKey[]; markerIsNull: boolean }>((resolve, reject) => {
      const open = indexedDB.open('fitquest-session', 1)
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const database = open.result
        const stores = Array.from(database.objectStoreNames)
        const transaction = database.transaction('coordination', 'readonly')
        const store = transaction.objectStore('coordination')
        const keys = store.getAllKeys()
        const values = store.getAll()
        transaction.oncomplete = () => {
          database.close()
          resolve({ stores, keys: keys.result, markerIsNull: values.result.length === 1 && values.result[0] === null })
        }
        transaction.onabort = () => {
          database.close()
          reject(transaction.error)
        }
      }
    }),
  ))
  expect(storage).toEqual({ stores: ['coordination'], keys: ['pending'], markerIsNull: true })
}

test('три вкладки последовательно обновляют общую cookie в двух циклах входа и выхода', async ({ page, context, baseURL }) => {
  const tabs = [page, await context.newPage(), await context.newPage()]
  for (let cycle = 0; cycle < 2; cycle++) {
    const email = await createLegacySession(context, baseURL)
    const refreshStatuses: number[] = []
    const onResponse = (response: Response) => {
      if (response.url().endsWith('/api/v1/auth/refresh')) refreshStatuses.push(response.status())
    }
    context.on('response', onResponse)
    await Promise.all(tabs.map(tab => tab.goto('/profile')))
    await Promise.all(tabs.map(async tab => {
      await expect(tab).toHaveURL(/\/profile$/)
      await expect(tab.getByRole('heading', { name: 'Профиль', exact: true })).toBeVisible()
      await expect(tab.getByText(email, { exact: true })).toBeVisible()
    }))
    context.off('response', onResponse)
    expect(refreshStatuses).toEqual([200, 200, 200])
    await expectOnlyIdleServiceMarker(page)

    const logoutTab = tabs[cycle]
    const logout = logoutTab.waitForResponse(response => response.url().endsWith('/api/v1/auth/logout'))
    await logoutTab.getByRole('button', { name: 'Выйти', exact: true }).click()
    expect((await logout).status()).toBe(204)
    await Promise.all(tabs.map(async tab => {
      await expect(tab).toHaveURL(url => url.pathname === '/')
      await expectPrivateUiHidden(tab, email)
    }))
    await expectOnlyIdleServiceMarker(page)
  }
})

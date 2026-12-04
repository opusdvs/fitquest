import { randomUUID } from 'node:crypto'
import { type Page, expect } from '@playwright/test'

const password = 'FitQuest test account password'

export async function signIn(page: Page) {
  const email = `fitquest-${randomUUID()}@example.test`
  await page.goto('/register')
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel('Электронная почта', { exact: true }).fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await button(page, 'Войти').click()
  await expect(page).toHaveURL(/\/workouts$/)
}

export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

export function action(page: Page, name: string) {
  return button(page, name).or(page.getByRole('link', { name, exact: true }))
}

export async function newWorkout(page: Page) {
  await action(page, 'Записать тренировку').click()
  await expect(page).toHaveURL(/\/workouts\/new$/)
}

export async function selectExercise(page: Page, name: string) {
  await button(page, 'Добавить упражнение').click()
  await page.getByText(name, { exact: true }).filter({ visible: true }).click()
}

export async function saveWorkout(page: Page, method: 'POST' | 'PATCH') {
  const responsePromise = page.waitForResponse(response =>
    /\/api\/v1\/workouts(?:\/[^/?]+)?$/.test(response.url()) && response.request().method() === method,
  )
  await button(page, 'Сохранить').click()
  const response = await responsePromise
  expect(response.status()).toBe(method === 'POST' ? 201 : 200)
  await expect(page).toHaveURL(/\/workouts\/[0-9a-f-]{36}$/)
  return response.request().postDataJSON()
}

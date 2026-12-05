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

export function setButton(page: Page, number: number, exercise: string) {
  return page.getByRole('button', { name: `Подход №${number}: ${exercise}` })
}

export function action(page: Page, name: string) {
  return button(page, name).or(page.getByRole('link', { name, exact: true }))
}

export async function newWorkout(page: Page, source: 'history' | 'calendar' = 'history', keyboard = false) {
  const created = page.waitForResponse(response => response.url().endsWith('/api/v1/workouts') && response.request().method() === 'POST')
  const create = button(page, source === 'history' ? 'Записать тренировку' : 'Создать тренировку')
  if (keyboard) await create.press('Enter')
  else await create.click()
  const response = await created
  expect(response.status()).toBe(201)
  expect(response.request().postDataJSON().exercises).toEqual([])
  const workout = await response.json()
  expect(workout.exercises).toEqual([])
  await expect(page).toHaveURL(new RegExp(`/workouts/${workout.id}$`))
  await expect(page.getByText('Пока нет упражнений', { exact: true })).toBeVisible()
  return workout
}

export async function selectExercise(page: Page, category: string, name: string) {
  await button(page, 'Добавить упражнение').click()
  const picker = page.getByRole('dialog', { name: 'Выбрать упражнение' })
  await picker.getByRole('button', { name: category, exact: true }).click()
  await picker.getByText(name, { exact: true }).click()
}

export async function readWorkout(page: Page) {
  await expect(page.getByText('Изменения сохранены', { exact: true })).toBeVisible()
  const endpoint = '/api/v1' + new URL(page.url()).pathname
  const read = page.waitForResponse(response => response.url().endsWith(endpoint) && response.request().method() === 'GET')
  await page.reload()
  const response = await read
  expect(response.status()).toBe(200)
  return response.json()
}

export async function updateWorkout(page: Page, action: () => Promise<void>) {
  const endpoint = '/api/v1' + new URL(page.url()).pathname
  const updated = page.waitForResponse(response => response.url().endsWith(endpoint) && response.request().method() === 'PATCH')
  await action()
  const response = await updated
  expect(response.status()).toBe(200)
  return response.request().postDataJSON()
}

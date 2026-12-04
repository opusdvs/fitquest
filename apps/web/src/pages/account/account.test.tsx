import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CredentialPage } from './credentials'
import { ProfilePage } from './profile'

const email = 'account@example.test'
const password = 'synthetic-password'
const profile = { id: 'account-a', email, timeZone: 'UTC' }

afterEach(cleanup)

function credentials(mode: 'login' | 'register', submit = vi.fn().mockResolvedValue(undefined)) {
  render(<MemoryRouter><CredentialPage mode={mode} submit={submit} /></MemoryRouter>)
  const emailInput = screen.getByLabelText('Электронная почта') as HTMLInputElement
  const passwordInput = screen.getByLabelText('Пароль') as HTMLInputElement
  const button = screen.getByRole('button', { name: mode === 'login' ? 'Войти' : 'Зарегистрироваться' })
  fireEvent.change(emailInput, { target: { value: email } })
  fireEvent.change(passwordInput, { target: { value: password } })
  return { emailInput, passwordInput, button, submit }
}

describe('account forms', () => {
  it('validates registration before sending and focuses the invalid field', () => {
    const { passwordInput, button, submit } = credentials('register')
    fireEvent.change(passwordInput, { target: { value: 'short' } })
    fireEvent.click(button)
    expect(submit).not.toHaveBeenCalled()
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(passwordInput)
  })

  it('shows an email conflict without discarding entered credentials', async () => {
    const { emailInput, passwordInput, button, submit } = credentials('register', vi.fn().mockRejectedValue({ status: 409, code: 'email_conflict', message: 'Conflict' }))
    fireEvent.click(button)
    await screen.findByText('Этот адрес уже используется. Войдите или укажите другой адрес.')
    expect(submit).toHaveBeenCalledWith({ email, password })
    expect(emailInput.value).toBe(email)
    expect(passwordInput.value).toBe(password)
    expect(document.activeElement).toBe(emailInput)
  })

  it('shows the generic invalid credentials message', async () => {
    const { button } = credentials('login', vi.fn().mockRejectedValue({ status: 401, code: 'invalid_credentials', message: 'Invalid' }))
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Неверная электронная почта или пароль.')
  })

  it('blocks retries during rate limiting', async () => {
    const { button, submit } = credentials('login', vi.fn().mockRejectedValue({ status: 429, code: 'rate_limited', message: 'Limited', retryAfter: 60 }))
    fireEvent.click(button)
    await screen.findByRole('alert')
    expect((button as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(button)
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate pending submissions', async () => {
    let finish!: () => void
    const { button, submit } = credentials('login', vi.fn(() => new Promise<void>((resolve) => { finish = resolve })))
    fireEvent.click(button)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(submit).toHaveBeenCalledTimes(1)
    finish()
    await waitFor(() => expect(button.getAttribute('aria-disabled')).not.toBe('true'))
  })

  it('preserves the selected time zone after a rejected save, then confirms success', async () => {
    const save = vi.fn().mockRejectedValueOnce({ status: 422, code: 'validation_failed', message: 'Invalid', fieldErrors: [{ field: '/timeZone', message: 'Недопустимый пояс' }] }).mockResolvedValueOnce(undefined)
    render(<ProfilePage profile={profile} save={save} logout={vi.fn()} />)
    const selector = screen.getByLabelText('Часовой пояс') as HTMLSelectElement
    fireEvent.change(selector, { target: { value: 'Europe/Vilnius' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await screen.findByText('Недопустимый пояс')
    expect(selector.value).toBe('Europe/Vilnius')
    expect(document.activeElement).toBe(selector)
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await screen.findByText('Часовой пояс сохранён')
    expect(save).toHaveBeenLastCalledWith('Europe/Vilnius')
  })

  it('clears a draft when the profile belongs to a new account', () => {
    const save = vi.fn()
    const logout = vi.fn()
    const { rerender } = render(<ProfilePage profile={profile} save={save} logout={logout} />)
    fireEvent.change(screen.getByLabelText('Часовой пояс'), { target: { value: 'Europe/Vilnius' } })
    rerender(<ProfilePage profile={{ id: 'account-b', email: 'other@example.test', timeZone: 'UTC' }} save={save} logout={logout} />)
    expect((screen.getByLabelText('Часовой пояс') as HTMLSelectElement).value).toBe('UTC')
    expect(screen.queryByText(email)).toBeNull()
  })
})

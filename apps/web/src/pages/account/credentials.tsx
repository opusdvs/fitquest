import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button, Notice, TextField } from '../../shared/ui'
import { GuestHeader } from '../../widgets/app-navigation'
import { asRequestError, fieldMessage, generalMessage } from './errors'
import './styles.css'

type Credentials = { email: string; password: string }
type CredentialField = keyof Credentials
type Issues = Partial<Credentials> & { general?: string }

type CredentialPageProps = {
  mode: 'login' | 'register'
  notice?: string
  noticeTone?: 'success' | 'error'
  submit: (credentials: Credentials) => Promise<void>
}

const retryTimeFormatter = new Intl.DateTimeFormat('ru', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

export function CredentialPage({
  mode,
  notice,
  noticeTone = 'success',
  submit,
}: CredentialPageProps) {
  const registering = mode === 'register'
  const title = registering ? 'Регистрация' : 'Вход'
  const submitLabel = registering ? 'Зарегистрироваться' : 'Войти'
  const fallbackMessage = registering
    ? 'Не удалось создать аккаунт. Повторите попытку.'
    : 'Не удалось войти. Повторите попытку.'
  const [issues, setIssues] = useState<Issues>({})
  const [pending, setPending] = useState(false)
  const [rateLimit, setRateLimit] = useState<{ deadline: number }>()
  const [focusRequest, setFocusRequest] = useState<{ field: CredentialField }>()
  const running = useRef(false)
  const emailInput = useRef<HTMLInputElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    if (focusRequest) {
      const field = focusRequest.field === 'email' ? emailInput : passwordInput
      field.current?.focus()
    }
  }, [focusRequest])

  useEffect(() => {
    if (!rateLimit) return
    const delay = Math.max(0, rateLimit.deadline - Date.now())
    const timer = window.setTimeout(() => setRateLimit(undefined), delay)
    return () => window.clearTimeout(timer)
  }, [rateLimit])

  function showIssues(nextIssues: Issues) {
    setIssues(nextIssues)
    if (nextIssues.email || nextIssues.password) {
      setFocusRequest({ field: nextIssues.email ? 'email' : 'password' })
    }
  }

  function clearField(field: CredentialField) {
    setIssues((current) => ({ ...current, [field]: undefined }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || (rateLimit && rateLimit.deadline > Date.now())) return

    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    const passwordLength = Array.from(password).length
    const minimum = registering ? 15 : 1
    const validation: Issues = {}

    if (!email || email.length > 254 || emailInput.current?.validity.typeMismatch) {
      validation.email = 'Проверьте адрес электронной почты.'
    }
    if (passwordLength < minimum || passwordLength > 128) {
      validation.password = passwordLength === 0
        ? 'Введите пароль.'
        : registering
          ? 'Пароль должен содержать от 15 до 128 символов.'
          : 'Пароль должен содержать не более 128 символов.'
    }
    if (validation.email || validation.password) {
      showIssues(validation)
      return
    }

    running.current = true
    setPending(true)
    setIssues({})
    try {
      await submit({ email, password })
    } catch (failure) {
      const error = asRequestError(failure)
      if (error?.status === 429) {
        const seconds = error.retryAfter ?? 0
        if (Number.isSafeInteger(seconds) && seconds > 0) {
          const duration = Math.min(seconds * 1000, 2_147_483_647)
          setRateLimit({ deadline: Date.now() + duration })
        } else {
          showIssues({ general: 'Слишком много попыток. Повторите позже.' })
        }
        return
      }
      if (error?.status === 401 && error.code === 'invalid_credentials') {
        showIssues({ general: 'Неверная электронная почта или пароль.' })
        return
      }

      const emailError = error?.status === 409 && error.code === 'email_conflict'
        ? 'Этот адрес уже используется. Войдите или укажите другой адрес.'
        : fieldMessage(error, '/email')
      const passwordError = fieldMessage(error, '/password')
      const general = generalMessage(error, ['/email', '/password'])
        ?? (emailError || passwordError ? undefined : error?.message || fallbackMessage)
      showIssues({ email: emailError, password: passwordError, general })
    } finally {
      running.current = false
      setPending(false)
    }
  }

  const alert = rateLimit
    ? `Слишком много попыток. Повторите после ${retryTimeFormatter.format(rateLimit.deadline)}.`
    : issues.general
  return (
    <div className="account-guest">
      <GuestHeader homeLink />
      <main className="account-credential">
        <form className="account-credential__form" aria-label={title} noValidate onSubmit={handleSubmit}>
          <h1 className="account-heading" tabIndex={-1}>{title}</h1>
          {alert ? (
            <Notice tone="error" role="alert">{alert}</Notice>
          ) : notice && (
            <Notice tone={noticeTone} role={noticeTone === 'error' ? 'alert' : 'status'}>{notice}</Notice>
          )}
          <TextField
            ref={emailInput}
            name="email"
            type="email"
            label="Электронная почта"
            placeholder="name@example.com"
            autoComplete="username"
            error={issues.email}
            readOnly={pending}
            onChange={() => clearField('email')}
            required
          />
          <TextField
            ref={passwordInput}
            name="password"
            type="password"
            label="Пароль"
            placeholder="Введите пароль"
            autoComplete={registering ? 'new-password' : 'current-password'}
            aria-describedby={registering ? 'register-password-hint' : undefined}
            error={issues.password}
            readOnly={pending}
            onChange={() => clearField('password')}
            required
          />
          {registering && <p className="account-hint" id="register-password-hint">От 15 до 128 символов.</p>}
          <Button
            type="submit"
            disabled={Boolean(rateLimit)}
            loadingLabel={pending ? (registering ? 'Создаём аккаунт…' : 'Входим…') : undefined}
          >
            {submitLabel}
          </Button>
          <Link className="account-credential__link" to={registering ? '/login' : '/register'}>
            {registering ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
          </Link>
        </form>
      </main>
    </div>
  )
}

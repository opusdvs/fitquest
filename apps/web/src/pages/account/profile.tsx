import { type FormEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button, Card, ContentState, Notice, Select } from '../../shared/ui'
import { asRequestError, fieldMessage, generalMessage } from './errors'
import './styles.css'

type ProfilePageProps = {
  profile: { id: string; email: string; timeZone: string }
  save: (timeZone: string) => Promise<void>
  logout: () => void
  refreshError?: string
  retry?: () => void
}

const timeZones = typeof Intl.supportedValuesOf === 'function'
  ? ['UTC', ...Intl.supportedValuesOf('timeZone').filter((zone) => zone !== 'UTC')]
  : ['UTC']

export function ProfilePage(props: ProfilePageProps) {
  return <ProfileForm key={props.profile.id} {...props} />
}

function ProfileForm({ profile, save, logout, refreshError, retry }: ProfilePageProps) {
  const [draft, setDraft] = useState<string>()
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<{ error?: string; fieldError?: string; success?: boolean }>({})
  const running = useRef(false)
  const selector = useRef<HTMLSelectElement>(null)
  const options = timeZones.includes(profile.timeZone)
    ? timeZones
    : [...timeZones, profile.timeZone]
  const selectedZone = draft ?? profile.timeZone

  useLayoutEffect(() => {
    if (result.fieldError) selector.current?.focus()
  }, [result])

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current) return
    running.current = true
    setPending(true)
    setResult({})
    try {
      await save(selectedZone)
      setDraft(undefined)
      setResult({ success: true })
    } catch (failure) {
      const error = asRequestError(failure)
      const fieldError = fieldMessage(error, '/timeZone')
        ?? (error?.status === 422 ? 'Выберите часовой пояс из списка.' : undefined)
      setResult({
        fieldError,
        error: generalMessage(error, ['/timeZone'])
          ?? (fieldError ? undefined : error?.message || 'Не удалось сохранить часовой пояс. Повторите попытку.'),
      })
    } finally {
      running.current = false
      setPending(false)
    }
  }

  return (
    <section className="account-profile">
      <h1 className="fq-visually-hidden" tabIndex={-1}>Профиль</h1>
      {refreshError && (
        <ContentState
          state="refresh-error"
          title="Не удалось обновить профиль"
          message={refreshError}
          action={retry && <Button tone="text" onClick={retry}>Повторить</Button>}
        />
      )}
      <Card className="account-profile__card">
        <form className="account-profile__form" aria-label="Настройки профиля" onSubmit={handleSave}>
          {result.success && <Notice tone="success">Часовой пояс сохранён</Notice>}
          {result.error && <Notice tone="error" role="alert">{result.error}</Notice>}
          <dl className="account-profile__email">
            <dt>Электронная почта</dt>
            <dd>{profile.email}</dd>
          </dl>
          <Select
            ref={selector}
            name="timeZone"
            label="Часовой пояс"
            value={selectedZone}
            aria-describedby="account-saved-zone"
            error={result.fieldError}
            disabled={pending}
            onChange={(event) => {
              setDraft(event.currentTarget.value)
              setResult({})
            }}
          >
            {options.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
          </Select>
          <p className="account-hint" id="account-saved-zone">
            Сохранённый пояс: {profile.timeZone}. Даты тренировок отображаются в этом поясе.
          </p>
          <Button className="account-profile__action" type="submit" loadingLabel={pending ? 'Сохраняем…' : undefined}>
            Сохранить
          </Button>
        </form>
      </Card>
      <Button className="account-profile__action" tone="secondary" onClick={logout}>Выйти</Button>
    </section>
  )
}

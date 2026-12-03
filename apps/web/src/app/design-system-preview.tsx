import { StrictMode, useRef, useState, type KeyboardEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Button,
  CalendarDay,
  CalendarMonthHeader,
  Card,
  Checkbox,
  ContentState,
  Dialog,
  Icon,
  IconButton,
  ListRow,
  Notice,
  NumberField,
  Select,
  TableHeader,
  TableRow,
  TextField,
} from '../shared/ui'
import { AppNavigation } from '../widgets/app-navigation'
import './styles/base.css'
import './styles/design-system-preview.css'

const months = [
  { title: 'Ноябрь 2026', date: 'ноября 2026', days: 30, offset: 6 },
  { title: 'Декабрь 2026', date: 'декабря 2026', days: 31, offset: 1 },
  { title: 'Январь 2027', date: 'января 2027', days: 31, offset: 4 },
] as const
const weekdays = [
  ['Пн', 'Понедельник'],
  ['Вт', 'Вторник'],
  ['Ср', 'Среда'],
  ['Чт', 'Четверг'],
  ['Пт', 'Пятница'],
  ['Сб', 'Суббота'],
  ['Вс', 'Воскресенье'],
] as const
const arrowOffsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const daysWithRecords = new Set([2, 6, 9, 13, 16, 20, 27])

function CalendarPreview() {
  const [month, setMonth] = useState(1)
  const [selectedDay, setSelectedDay] = useState(2)
  const [focusedDay, setFocusedDay] = useState(2)
  const dayButtons = useRef(new Map<number, HTMLButtonElement>())
  const previousMonth = useRef<HTMLButtonElement>(null)
  const nextMonth = useRef<HTMLButtonElement>(null)
  const { title, date, days, offset } = months[month]
  const weeks = Array.from({ length: Math.ceil((days + offset) / 7) }, (_, index) => index)
  const hasRecords = (day: number) => month === 1 && daysWithRecords.has(day)

  function changeMonth(next: number) {
    if (next === 0) nextMonth.current?.focus()
    if (next === months.length - 1) previousMonth.current?.focus()

    setMonth(next)
    setSelectedDay(Math.min(selectedDay, months[next].days))
    setFocusedDay(Math.min(focusedDay, months[next].days))
  }

  function focusDay(event: KeyboardEvent<HTMLButtonElement>, day: number) {
    if (!(event.key in arrowOffsets)) return

    event.preventDefault()
    const next = day + arrowOffsets[event.key as keyof typeof arrowOffsets]
    dayButtons.current.get(next)?.focus()
  }

  return (
    <section id="calendar" className="preview__section">
      <h2>Календарь</h2>
      <div className="preview__calendar-layout">
        <div className="preview__calendar">
          <CalendarMonthHeader
            month={title}
            previousRef={previousMonth}
            nextRef={nextMonth}
            onPrevious={month > 0 ? () => changeMonth(month - 1) : undefined}
            onNext={month < months.length - 1 ? () => changeMonth(month + 1) : undefined}
          />
          {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: The WAI-ARIA date-picker pattern uses a table with roving keyboard focus. */}
          <table className="preview__days" role="grid" aria-label={title}>
            <thead><tr>
              {weekdays.map(([short, full]) => (
                  <th key={short} scope="col" aria-label={full}>{short}</th>
                ))}
            </tr></thead>
            <tbody>{weeks.map((week) => (
              <tr key={week}>
                {weekdays.map(([weekday], column) => {
                  const day = week * 7 + column - offset + 1
                  if (day < 1 || day > days) return <td key={weekday} />

                  return (
                    <td key={weekday}>
                      <CalendarDay
                        ref={(button) => {
                          if (button) dayButtons.current.set(day, button)
                          else dayButtons.current.delete(day)
                        }}
                        day={day}
                        label={`${day} ${date}, ${hasRecords(day) ? 'есть тренировки' : 'тренировок нет'}`}
                        today={month === 1 && day === 2}
                        selected={day === selectedDay}
                        hasRecords={hasRecords(day)}
                        tabIndex={day === focusedDay ? 0 : -1}
                        onFocus={() => setFocusedDay(day)}
                        onKeyDown={(event) => focusDay(event, day)}
                        onClick={() => setSelectedDay(day)}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}</tbody>
          </table>
          <p className="preview__legend">Точка — есть тренировки</p>
        </div>
        <Card heading={`${selectedDay} ${date}`} headingLevel={3}>
          {hasRecords(selectedDay) ? (
            <ul className="preview__list">
              <li><ListRow variant="link" href="#history" title="Тренировка" metadata={<time className="preview__time" dateTime="08:30">08:30</time>} /></li>
              {selectedDay === 2 && (
                <li><ListRow variant="link" href="#history" title="Тренировка" metadata={<time className="preview__time" dateTime="18:15">18:15</time>} /></li>
              )}
              <li><ListRow title="Жим гантелей" metadata="Длинное описание для проверки переноса строки" /></li>
              <li>
                <ListRow
                  variant="button"
                  title="Другой день с тренировкой"
                  onClick={() => setSelectedDay(selectedDay === 2 ? 6 : 2)}
                />
              </li>
            </ul>
          ) : (
            <ContentState state="empty" title="В этот день нет тренировок" message="Выберите другую дату." />
          )}
        </Card>
      </div>
    </section>
  )
}

function DesignSystemPreview() {
  const [dialog, setDialog] = useState<'compact' | 'wide' | null>(null)
  const [loading, setLoading] = useState(false)
  const [deletion, setDeletion] = useState<'idle' | 'pending' | 'error'>('idle')
  const cancel = useRef<HTMLButtonElement>(null)
  const confirm = useRef<HTMLButtonElement>(null)

  function openDialog(layout: 'compact' | 'wide') {
    setDeletion('idle')
    setDialog(layout)
  }

  return (
    <AppNavigation
      current="calendar"
      links={{
        history: '#history',
        calendar: '#calendar',
        exercises: '#exercises',
        profile: '#profile',
      }}
    >
      <main className="preview">
        <h1>Компоненты FitQuest</h1>

        <section id="exercises" className="preview__section">
          <h2>Подходы</h2>
          <Card heading="Жим гантелей на наклонной скамье" headingLevel={3}>
            <div className="preview__fields">
              <NumberField label="Повторения" defaultValue="0" error="Минимум 1" />
              <NumberField label="Вес" kind="decimal" defaultValue="22,5" unit="кг" />
              <IconButton label="Удалить силовой подход" icon={<Icon name="trash-2" />} />
            </div>
          </Card>
          <Card heading="Велотренажёр" headingLevel={3}>
            <div className="preview__fields preview__fields--cardio">
              <NumberField label="Минуты" defaultValue="12" />
              <NumberField label="Секунды" defaultValue="30" />
              <NumberField label="Дистанция" kind="decimal" placeholder="—" unit="км" />
              <IconButton label="Удалить кардиоподход" icon={<Icon name="trash-2" />} disabled />
            </div>
          </Card>
          <div className="preview__actions">
            <Button loadingLabel={loading ? 'Сохраняем…' : undefined} onClick={() => setLoading(true)}>
              Сохранить
            </Button>
            <Button tone="secondary" onClick={() => setLoading(false)}>Отмена</Button>
            <Button tone="text">Подробности</Button>
            <IconButton label="Следующий подход" icon={<Icon name="arrow-right" />} />
          </div>
        </section>

        <CalendarPreview />

        <section id="profile" className="preview__section">
          <h2>Поля профиля</h2>
          <Card heading="Профиль" headingLevel={3}>
            <div className="preview__form">
              <TextField label="Электронная почта" type="email" placeholder="name@example.com" autoComplete="email" />
              <TextField label="Пароль" type="password" defaultValue="example" autoComplete="current-password" />
              <TextField label="Недоступное поле" defaultValue="FitQuest" disabled />
              <Select label="Категория" placeholder="Выберите категорию" defaultValue="">
                <option value="strength">Силовые</option>
                <option value="cardio">Кардио</option>
              </Select>
              <Select label="Часовой пояс" defaultValue="utc" disabled>
                <option value="utc">UTC</option>
              </Select>
              <Select label="Тип упражнения" error="Выберите тип" placeholder="Выберите тип" defaultValue="">
                <option value="strength">Силовое</option>
              </Select>
              <Checkbox label="Сохранить настройки" defaultChecked />
              <Checkbox label="Дополнительные настройки" />
              <Checkbox label="Недоступная настройка" disabled />
            </div>
          </Card>
        </section>

        <section id="history" className="preview__section">
          <h2>История и статусы</h2>
          <Card heading="Тренировки" headingLevel={3}>
            <table className="preview__table" aria-label="Примеры упражнений">
              <thead>
                <TableRow>
                  <TableHeader>Упражнение</TableHeader>
                  <TableHeader>Категория</TableHeader>
                  <TableHeader>Тип</TableHeader>
                  <TableHeader>Каталог</TableHeader>
                </TableRow>
              </thead>
              <tbody>
                <TableRow>
                  <td>Жим гантелей</td><td>Грудь</td><td>Силовое</td><td>Общий</td>
                </TableRow>
              </tbody>
            </table>
          </Card>
          <Notice tone="success">Изменения сохранены</Notice>
          <Notice tone="error">Не удалось сохранить тренировку</Notice>
          <ContentState state="loading" title="Загружаем…" message="Это займёт немного времени." />
          <ContentState state="empty" title="В этот день нет тренировок" message="Выберите другую дату." />
          <ContentState
            state="error"
            title="Не удалось загрузить данные"
            message="Проверьте соединение и повторите."
            action={<Button tone="text">Повторить</Button>}
          />
          <ContentState state="refresh-error" title="Не удалось обновить данные" />
          <div className="preview__actions">
            <Button tone="danger" onClick={() => openDialog('compact')}>Удалить</Button>
            <Button tone="secondary" onClick={() => openDialog('wide')}>Широкий диалог</Button>
            <Button disabled>Недоступное действие</Button>
          </div>
        </section>

        <Dialog
          open={dialog !== null}
          layout={dialog ?? 'compact'}
          title="Удалить тренировку?"
          onClose={() => setDialog(null)}
          initialFocusRef={cancel}
          closeOnEscape={deletion !== 'pending'}
          actions={
            <>
              {deletion === 'pending' && (
                <Button
                  tone="text"
                  onClick={() => {
                    confirm.current?.focus()
                    setDeletion('error')
                  }}
                >
                  Показать ошибку
                </Button>
              )}
              <Button ref={cancel} tone="secondary" disabled={deletion === 'pending'} onClick={() => setDialog(null)}>
                Отмена
              </Button>
              <Button
                ref={confirm}
                tone="danger"
                loadingLabel={deletion === 'pending' ? 'Удаляем…' : undefined}
                onClick={() => setDeletion('pending')}
              >
                Удалить
              </Button>
            </>
          }
        >
          <p>Тренировка 2 декабря, 08:30 и её подходы будут удалены.</p>
          {deletion === 'error' && <Notice tone="error" role="alert">Не удалось удалить тренировку</Notice>}
        </Dialog>
      </main>
    </AppNavigation>
  )
}

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <DesignSystemPreview />
    </StrictMode>,
  )
}

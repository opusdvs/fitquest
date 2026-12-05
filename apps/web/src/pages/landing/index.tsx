import { Link } from 'react-router'
import { ExerciseThumbnail } from '../../entities/exercise'
import { Icon, Notice } from '../../shared/ui'
import { GuestHeader } from '../../widgets/app-navigation'
import './styles.css'

const features = [
  {
    icon: 'dumbbell',
    title: 'Каталог упражнений',
    description: 'Находите упражнения и сохраняйте избранное.',
  },
  {
    icon: 'history',
    title: 'Запись тренировок',
    description: 'Записывайте вес, повторения, время и дистанцию.',
  },
  {
    icon: 'calendar-days',
    title: 'Календарь и история',
    description: 'Возвращайтесь к занятиям и сравнивайте результаты.',
  },
] as const

// Illustrative data only: the preview does not use the session or the API.
const exampleExercises = [
  {
    id: '50fcfdbe-c90f-5eef-bc04-cc794b1f0330',
    name: 'Жим гантелей лёжа',
    sets: [
      { number: 1, value: '12 кг', detail: '10 повт.' },
      { number: 2, value: '14 кг', detail: '10 повт.' },
      { number: 3, value: '14 кг', detail: '8 повт.' },
    ],
  },
  {
    id: '31114a1c-91db-5f94-9012-4c057336f45c',
    name: 'Бег',
    sets: [{ number: 1, value: '15:00', detail: '2 км' }],
  },
]

function WorkoutExample() {
  return (
    <figure className="landing-example">
      <figcaption className="landing-example__caption">
        <span>Пример записи</span>
        <span>Силовая + кардио</span>
      </figcaption>
      <div className="landing-example__workout">
        <div className="landing-example__date">
          <time dateTime="2026-12-05T13:01">5 декабря 2026 г. · 13:01</time>
          <Icon name="chevron-right" size="small" />
        </div>
        {exampleExercises.map((exercise) => (
          <div className="landing-example__exercise" key={exercise.id}>
            <div className="landing-example__exercise-header">
              <ExerciseThumbnail exerciseId={exercise.id} />
              <p className="landing-example__exercise-name">{exercise.name}</p>
              <span className="landing-example__action"><Icon name="plus" /></span>
              <span className="landing-example__action"><Icon name="ellipsis-vertical" /></span>
            </div>
            <ul className="landing-example__sets">
              {exercise.sets.map(({ number, value, detail }) => (
                <li key={number}>
                  <strong>{value}</strong>
                  <span>{detail}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </figure>
  )
}

function RegisterLink() {
  return (
    <Link className="fq-button" data-tone="primary" to="/register">
      <span className="fq-button-label">Создать аккаунт</span>
    </Link>
  )
}

export function LandingPage({ notice }: { notice?: string }) {
  return (
    <div className="landing">
      <GuestHeader />
      <main className="landing__content" id="main-content">
        {notice && <Notice tone="error" role="alert">{notice}</Notice>}
        <section className="landing__hero">
          <div className="landing__intro">
            <h1>Ваш дневник тренировок</h1>
            <p>Записывайте силовые и кардиотренировки, отслеживайте результаты и возвращайтесь к прошлым занятиям.</p>
            <div className="landing__actions">
              <RegisterLink />
              <Link className="fq-button" data-tone="secondary" to="/login">
                <span className="fq-button-label">Войти</span>
              </Link>
            </div>
          </div>
          <WorkoutExample />
        </section>
        <section className="landing__features">
          <h2>Возможности FitQuest</h2>
          <ul className="landing__feature-list">
            {features.map(({ icon, title, description }) => (
              <li className="landing__feature" key={icon}>
                <span className="landing__feature-icon"><Icon name={icon} /></span>
                <div className="landing__feature-text">
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="landing__signup">
          <div className="landing__signup-text">
            <h2>Начните с первой тренировки</h2>
            <p>Создайте аккаунт и ведите свой дневник.</p>
          </div>
          <RegisterLink />
        </section>
      </main>
    </div>
  )
}

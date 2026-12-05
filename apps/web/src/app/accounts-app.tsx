import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useRef, useSyncExternalStore, type MouseEvent } from 'react'
import { createBrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { profileQueryKey } from '../entities/profile'
import { LogoutState } from '../features/logout'
import { CredentialPage, ProfilePage } from '../pages/account'
import { CalendarPage } from '../pages/calendar'
import { ExerciseDetailsPage, ExercisesPage } from '../pages/exercises'
import { WorkoutHistoryPage, WorkoutDetailsPage, WorkoutEditRedirect } from '../pages/workouts'
import { calendarQueryKey, calendarViewQueryKey, historyViewQueryKey, type CalendarApi, type WorkoutApi } from '../entities/workout'
import { exerciseCatalogViewQueryKey, type ExerciseApi } from '../entities/exercise'
import { accountApi, exerciseApi, workoutApi, type Profile } from '../shared/api'
import { createSessionController, type SessionTransport } from '../shared/api/session'
import { createBrowserCoordination } from '../shared/api/session-coordination'
import { Button, ContentState } from '../shared/ui'
import { AppNavigation, GuestHeader } from '../widgets/app-navigation'
import './styles/accounts-app.css'

const navigation = {
  history: '/workouts',
  exercises: '/exercises',
  calendar: '/calendar',
  profile: '/profile',
}

export function createAccountsRuntime(
  transport: SessionTransport = accountApi,
  coordination = createBrowserCoordination(),
) {
  const createQueryClient = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    // List return positions only live in this session's cache.
    client.setQueryDefaults(historyViewQueryKey, { gcTime: Infinity })
    client.setQueryDefaults(calendarViewQueryKey, { gcTime: Infinity })
    client.setQueryDefaults(exerciseCatalogViewQueryKey, { gcTime: Infinity })
    return client
  }
  let queryClient = createQueryClient()
  const session = createSessionController(transport, coordination, () => {
    void queryClient.cancelQueries()
    queryClient.clear()
    queryClient = createQueryClient()
  })

  session.subscribe(() => {
    const { state, profile } = session.getSnapshot()
    if (state === 'authenticated' && profile) {
      const previous = queryClient.getQueryData<Profile>(profileQueryKey)
      if (previous && previous.timeZone !== profile.timeZone) {
        void queryClient.cancelQueries({ queryKey: calendarQueryKey })
        void queryClient.invalidateQueries({ queryKey: calendarQueryKey, refetchType: 'none' })
      }
      queryClient.setQueryData(profileQueryKey, profile)
    }
  })

  const exercises: ExerciseApi = {
    listCategories: (signal) => session.authorized((token, requestSignal) =>
      exerciseApi.listCategories(token, requestSignal), signal),
    listExercises: (filters, signal) => session.authorized((token, requestSignal) =>
      exerciseApi.listExercises(filters, token, requestSignal), signal),
    getExerciseDetails: (exerciseId, signal) => session.authorized((token, requestSignal) =>
      exerciseApi.getExerciseDetails(exerciseId, token, requestSignal), signal),
    listExerciseHistory: (exerciseId, query, signal) => session.authorized((token, requestSignal) =>
      exerciseApi.listExerciseHistory(exerciseId, query, token, requestSignal), signal),
    createExercise: (body) => session.authorized((token, signal) =>
      exerciseApi.createExercise(body, token, signal)),
    setFavorite: (exerciseId, favorite) => session.authorized((token, signal) =>
      exerciseApi.setFavorite(exerciseId, favorite, token, signal)),
  }
  const workouts: WorkoutApi = {
    listWorkouts: (cursor, signal) => session.authorized((token, requestSignal) =>
      workoutApi.listWorkouts(cursor, token, requestSignal), signal),
    getWorkout: (id, signal) => session.authorized((token, requestSignal) =>
      workoutApi.getWorkout(id, token, requestSignal), signal),
    createWorkout: (body) => session.authorized((token, signal) =>
      workoutApi.createWorkout(body, token, signal)),
    replaceWorkout: (id, body) => session.authorized((token, signal) =>
      workoutApi.replaceWorkout(id, body, token, signal)),
    deleteWorkout: (id) => session.authorized((token, signal) =>
      workoutApi.deleteWorkout(id, token, signal)),
  }

  const calendar: CalendarApi = {
    getCalendarMonth: async (month, signal) => {
      const result = await session.authorized((token, requestSignal) =>
        workoutApi.getCalendarMonth(month, token, requestSignal), signal)
      if (result.timeZone !== session.getSnapshot().profile?.timeZone && !signal?.aborted) {
        await session.recheck()
      }
      return result
    },
  }

  return { session, exercises, workouts, calendar, getQueryClient: () => queryClient }
}

type Runtime = ReturnType<typeof createAccountsRuntime>

const routers = new WeakMap<Runtime, ReturnType<typeof createBrowserRouter>>()

export function AccountsApp({ runtime }: { runtime: Runtime }) {
  let router = routers.get(runtime)
  if (!router) {
    router = createBrowserRouter([{ path: '*', element: <SessionRoot runtime={runtime} /> }])
    routers.set(runtime, router)
  }
  return <RouterProvider router={router} />
}

function SessionRoot({ runtime }: { runtime: Runtime }) {
  const { session } = runtime
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot)

  useEffect(() => {
    void session.start()
    function recheck() {
      if (document.visibilityState === 'visible') void session.recheck()
    }
    window.addEventListener('focus', recheck)
    window.addEventListener('pageshow', recheck)
    document.addEventListener('visibilitychange', recheck)
    return () => {
      window.removeEventListener('focus', recheck)
      window.removeEventListener('pageshow', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [session])

  return (
    <QueryClientProvider key={snapshot.generation} client={runtime.getQueryClient()}>
      <AccountRoutes runtime={runtime} snapshot={snapshot} />
    </QueryClientProvider>
  )
}

type Snapshot = ReturnType<Runtime['session']['getSnapshot']>

function PublicContent({ children }: { children: React.ReactNode }) {
  return (
    <div className="account-public">
      <GuestHeader />
      <main className="account-content" id="main-content">{children}</main>
    </div>
  )
}

function AccountRoutes({ runtime, snapshot }: { runtime: Runtime; snapshot: Snapshot }) {
  const { session } = runtime
  const { state, profile, message, refreshing } = snapshot
  const navigate = useNavigate()
  const location = useLocation()
  const previousLocation = useRef(location.pathname)

  useEffect(() => {
    const path = location.pathname.replace(/\/+$/, '').toLowerCase() || '/'
    const title = path === '/login' ? 'Вход'
      : path === '/register' ? 'Регистрация'
      : path === '/profile' ? 'Профиль'
      : path === '/exercises' ? 'Упражнения'
      : /^\/exercises\/[^/]+$/.test(path) ? 'Упражнение'
      : path === '/calendar' ? 'Календарь'
      : path === '/workouts' ? 'История'
      : /^\/workouts\/[^/]+$/.test(path) ? 'Тренировка'
      : path === '/' ? undefined : 'Страница не найдена'
    document.title = title ? `${title} — FitQuest` : 'FitQuest'
  }, [location.pathname])

  useEffect(() => {
    if (previousLocation.current === location.pathname) return
    previousLocation.current = location.pathname
    const heading = document.querySelector<HTMLElement>('main h1') ?? document.querySelector<HTMLElement>('main')
    if (heading) {
      heading.tabIndex = -1
      heading.focus()
    }
  }, [location.pathname])

  function navigateWithinApp(event: MouseEvent<HTMLAnchorElement>, target: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void navigate(target)
  }

  if (state === 'checking') {
    return <PublicContent><ContentState state="loading" title="Проверяем сессию…" message="Открываем FitQuest." /></PublicContent>
  }

  if (state === 'profile-error') {
    return (
      <PublicContent>
        <ContentState
          state="error"
          title="Не удалось загрузить профиль"
          message={message}
          action={<Button onClick={() => void session.retryProfile()}>Повторить</Button>}
        />
      </PublicContent>
    )
  }

  if (state === 'unsupported') {
    return (
      <PublicContent>
        <ContentState
          state="error"
          title="Браузер не поддерживает безопасную работу со вкладками"
          message="Откройте FitQuest в актуальном браузере."
        />
      </PublicContent>
    )
  }

  if (state === 'logging-out' || state === 'logout-error') {
    return (
      <PublicContent>
        <LogoutState failed={state === 'logout-error'} retry={() => void session.logout()} />
      </PublicContent>
    )
  }

  if (state === 'authenticated' && profile) {
    const current = location.pathname.startsWith('/workouts/') ? 'history' : location.pathname.startsWith('/exercises/') ? 'exercises' : Object.entries(navigation).find(([, target]) => location.pathname === target)?.[0]
    const section = current as keyof typeof navigation | undefined
    return (
      <>
        <a className="account-skip" href="#main-content">К основному содержимому</a>
        <AppNavigation links={navigation} current={section} onNavigate={navigateWithinApp}>
          <main className="account-private" id="main-content" tabIndex={-1}>
            {refreshing && <ContentState state="loading" title="Восстанавливаем сессию…" />}
            <Routes>
              <Route path="/" element={<Navigate to="/workouts" replace />} />
              <Route path="/login" element={<Navigate to="/workouts" replace />} />
              <Route path="/register" element={<Navigate to="/workouts" replace />} />
              <Route
                path="/profile"
                element={
                  <ProfilePage
                    profile={profile}
                    refreshError={message}
                    retry={() => void session.recheck()}
                    save={async (timeZone) => {
                      const result = await session.authorized((token, signal) =>
                        accountApi.updateProfile(timeZone, token, signal),
                      )
                      session.updateProfile(result)
                    }}
                    logout={() => void session.logout()}
                  />
                }
              />
              <Route path="/exercises" element={<ExercisesPage api={runtime.exercises} />} />
              <Route path="/exercises/:exerciseId" element={<ExerciseDetailsPage api={runtime.exercises} workoutApi={runtime.workouts} timeZone={profile.timeZone} />} />
              <Route path="/calendar" element={<CalendarPage api={runtime.calendar} workoutApi={runtime.workouts} timeZone={profile.timeZone} />} />
              <Route path="/workouts" element={<WorkoutHistoryPage api={runtime.workouts} timeZone={profile.timeZone} />} />
              <Route path="/workouts/new" element={<Navigate to="/calendar" replace />} />
              <Route path="/workouts/:workoutId" element={<WorkoutDetailsPage api={runtime.workouts} exerciseApi={runtime.exercises} timeZone={profile.timeZone} />} />
              <Route path="/workouts/:workoutId/edit" element={<WorkoutEditRedirect />} />
              <Route path="*" element={<><h1>Страница не найдена</h1><Link to="/workouts">В историю</Link></>} />
            </Routes>
          </main>
        </AppNavigation>
      </>
    )
  }

  const registrationComplete = location.state?.registered === true
  return (
    <Routes>
        <Route
          path="/login"
          element={
            <CredentialPage
              key="login"
              mode="login"
              notice={message ?? (registrationComplete ? 'Аккаунт создан. Войдите в FitQuest.' : undefined)}
              noticeTone={message ? 'error' : 'success'}
              submit={session.login}
            />
          }
        />
        <Route
          path="/register"
          element={
            <CredentialPage
              key="register"
              mode="register"
              submit={async (credentials) => {
                await accountApi.register(credentials)
                if (session.getSnapshot().state === 'anonymous') {
                  void navigate('/login', { replace: true, state: { registered: true } })
                }
              }}
            />
          }
        />
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/profile" element={<Navigate to="/login" replace />} />
        <Route path="/workouts/*" element={<Navigate to="/login" replace />} />
        <Route path="/exercises/*" element={<Navigate to="/login" replace />} />
        <Route path="/calendar" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<PublicContent><h1>Страница не найдена</h1><Link to="/login">Войти</Link></PublicContent>} />
    </Routes>
  )
}

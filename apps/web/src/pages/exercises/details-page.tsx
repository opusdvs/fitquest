import type { MouseEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router'
import {
  exerciseCatalogViewQueryKey, ExerciseDetailsContent, ExerciseThumbnail, isExerciseId, isExerciseUnavailable,
  useExerciseDetails, type ExerciseApi, type ExerciseCatalogView,
} from '../../entities/exercise'
import type { WorkoutApi } from '../../entities/workout'
import { useCreateWorkout } from '../../features/create-workout'
import { Button, Icon, ListRow } from '../../shared/ui'
import './styles.css'

function catalogUrl(state: unknown, view?: ExerciseCatalogView) {
  const from = (state as { catalogFrom?: unknown } | undefined)?.catalogFrom
  return typeof from === 'string' && /^\/exercises(?:\?[^#]*)?$/.test(from)
    ? from
    : view ? `/exercises${view.search}` : '/exercises'
}

export function ExerciseDetailsPage(props: { api: ExerciseApi; workoutApi: WorkoutApi; timeZone: string }) {
  const { exerciseId = '' } = useParams()
  return <Details key={exerciseId} id={exerciseId.toLowerCase()} {...props} />
}

function Details({ id, api, workoutApi, timeZone }: {
  id: string
  api: ExerciseApi
  workoutApi: WorkoutApi
  timeZone: string
}) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  const query = useExerciseDetails(api, id, isExerciseId(id))
  const back = catalogUrl(location.state, client.getQueryData<ExerciseCatalogView>(exerciseCatalogViewQueryKey))
  const creation = useCreateWorkout(workoutApi, timeZone, `/exercises/${id}`, undefined, id)
  const action = query.data && !isExerciseUnavailable(query) && <>
    <Button loadingLabel={creation.loadingLabel} onClick={creation.create}>
      {creation.retry ? 'Повторить создание' : 'Добавить в тренировку'}
    </Button>
    {creation.message}
  </>

  function openRelated(event: MouseEvent<HTMLAnchorElement>, relatedId: string) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return
    event.preventDefault()
    void navigate(`/exercises/${relatedId}`, { state: { catalogFrom: back } })
  }

  return <section className="exercise-detail-page">
    <Button tone="text" className="exercise-detail-page__back" onClick={() => void navigate(back)}>
      <Icon name="chevron-left" size="small" /> К упражнениям
    </Button>
    <h1 tabIndex={-1}>{query.data && !isExerciseUnavailable(query) ? query.data.exercise.name : 'Упражнение'}</h1>
    <ExerciseDetailsContent api={api} id={id} query={query} timeZone={timeZone} action={action}
      renderRelated={related => <ListRow variant="link" href={`/exercises/${related.id}`} title={related.name} leading={<ExerciseThumbnail exerciseId={related.id} />}
        onClick={event => openRelated(event, related.id)} />} />
  </section>
}
